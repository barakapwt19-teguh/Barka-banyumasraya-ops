import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import { getSession } from '@/lib/auth';
import {
  formatDateID,
  hitungFeeBarangKirim,
  hitungFeeBarangTerima,
  hitungLeadTimeHari,
  normalizeDateISO,
  parseNum,
} from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

async function ensurePenampungTable() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS kas_penampung (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tanggal TEXT NOT NULL,
      cabang_terkait TEXT DEFAULT 'ALL',
      jenis TEXT NOT NULL,
      kategori TEXT NOT NULL,
      metode TEXT DEFAULT 'TRANSFER',
      uraian TEXT NOT NULL,
      nominal REAL NOT NULL DEFAULT 0,
      admin TEXT DEFAULT '',
      external_ref TEXT DEFAULT NULL,
      created_at TEXT DEFAULT ''
    )
  `);

  const info = await db.execute(`PRAGMA table_info(kas_penampung)`);
  const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
  if (!cols.has('external_ref')) {
    try {
      await db.execute(`ALTER TABLE kas_penampung ADD COLUMN external_ref TEXT DEFAULT NULL`);
    } catch {}
  }
  if (!cols.has('metode')) {
    try {
      await db.execute(`ALTER TABLE kas_penampung ADD COLUMN metode TEXT DEFAULT 'TRANSFER'`);
    } catch {}
  }
  try {
    await db.execute(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_penampung_external_ref ON kas_penampung(external_ref)`
    );
  } catch {}
}

async function getBarangKirimCols() {
  try {
    const info = await db.execute(`PRAGMA table_info(barang_kirim)`);
    const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
    if (cols.size === 0) return null;
    return {
      tglBrg: cols.has('tgl_barang') ? 'tgl_barang' : 'tgl_brg',
    };
  } catch {
    return null;
  }
}

function addDaysISO(iso: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  await ensurePenampungTable();

  const { searchParams } = new URL(req.url);
  const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const rawBulan = String(searchParams.get('bulan') || '').trim();
  const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayWib.slice(0, 7);

  // 1. Setoran cabang masuk ke penampung
  const setorCabRes = await db.execute({
    sql: `SELECT id, cabang, tanggal, kategori, uraian, nominal, admin
          FROM kas_gudang
          WHERE substr(tanggal, 1, 7) = ?
            AND UPPER(COALESCE(kategori, '')) IN ('SETOR_CASH', 'SETOR_TRANSFER')
          ORDER BY tanggal DESC, id DESC`,
    args: [bulan],
  });

  // 2. Mutasi Kas Penampung
  const penampungRes = await db.execute({
    sql: `SELECT * FROM kas_penampung
          WHERE substr(tanggal, 1, 7) = ?
          ORDER BY tanggal DESC, id DESC`,
    args: [bulan],
  });

  // 3. Kewajiban Setor Pusat bulan ini + Estimasi Jatuh Tempo H+4
  const distRes = await db.execute({
    sql: `SELECT d.cabang, d.tanggal, d.no_resi, d.tujuan_nom, m.tgl_masuk, m.kg, m.m3, m.tujuan_nom AS m_tujuan
          FROM distribusi d
          LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
          WHERE substr(d.tanggal, 1, 7) = ?`,
    args: [bulan],
  });

  // 4. Saldo Awal Kas Penampung & Kewajiban Setoran 4 Hari Terakhir
  let saldoAwalCash = 0;
  let saldoAwalRekening = 0;
  let saldoAwalSetoran4Hari = 0;
  try {
    const saRes = await db.execute(
      `SELECT UPPER(kategori) AS kat, SUM(nominal_cash) AS cash, SUM(nominal_rekening) AS rek
       FROM saldo_awal_migrasi
       WHERE UPPER(kategori) IN ('PENAMPUNG', 'SETORAN_4HARI')
       GROUP BY UPPER(kategori)`
    );
    for (const r of saRes.rows) {
      if (r.kat === 'PENAMPUNG') {
        saldoAwalCash += Number(r.cash || 0);
        saldoAwalRekening += Number(r.rek || 0);
      } else if (r.kat === 'SETORAN_4HARI') {
        saldoAwalSetoran4Hari += Number(r.cash || 0);
      }
    }
  } catch {
    // Abaikan jika tabel saldo_awal_migrasi belum dibuat
  }

  const bkCols = await getBarangKirimCols();
  let krmRows: any[] = [];
  if (bkCols) {
    const krmRes = await db.execute({
      sql: `SELECT cabang, ${bkCols.tglBrg} AS tanggal, kg, m3, tunai
            FROM barang_kirim
            WHERE substr(${bkCols.tglBrg}, 1, 7) = ?`,
      args: [bulan],
    });
    krmRows = krmRes.rows;
  }

  const cabangSetorMap: Record<
    string,
    { cabang: string; setorCash: number; setorTransfer: number; totalMasuk: number }
  > = {};
  for (const c of CABANG_LIST) {
    cabangSetorMap[c] = { cabang: c, setorCash: 0, setorTransfer: 0, totalMasuk: 0 };
  }

  let totalSetorCashCabang = 0;
  let totalSetorTransferCabang = 0;

  const setoranCabangRows = setorCabRes.rows.map((r) => {
    const cab = String(r.cabang || '').toUpperCase();
    const kat = String(r.kategori || '').toUpperCase();
    const nom = Number(r.nominal || 0);
    const tgl = String(r.tanggal || '').slice(0, 10);

    if (kat === 'SETOR_CASH') {
      totalSetorCashCabang += nom;
      if (cabangSetorMap[cab]) cabangSetorMap[cab].setorCash += nom;
    } else if (kat === 'SETOR_TRANSFER') {
      totalSetorTransferCabang += nom;
      if (cabangSetorMap[cab]) cabangSetorMap[cab].setorTransfer += nom;
    }
    if (cabangSetorMap[cab]) cabangSetorMap[cab].totalMasuk += nom;

    return {
      id: Number(r.id),
      cabang: cab,
      tanggal: formatDateID(tgl),
      tanggalISO: tgl,
      kategori: kat,
      uraian: String(r.uraian || ''),
      nominal: nom,
      admin: String(r.admin || ''),
    };
  });

  // Hitung mutasi kas penampung (memisahkan CASH vs TRANSFER)
  let totalMasukLainCash = 0;
  let totalMasukLainTransfer = 0;
  let totalKeluarCash = 0;
  let totalKeluarTransfer = 0;
  let totalSetorPusat = 0;
  let totalSetorBank = 0;

  const mutasiPenampungRows = penampungRes.rows.map((r) => {
    const tgl = String(r.tanggal || '').slice(0, 10);
    const jenis = String(r.jenis || 'KELUAR').toUpperCase();
    const kat = String(r.kategori || '').toUpperCase();
    const rawMetode = String(r.metode || '').toUpperCase();
    const metode = rawMetode === 'CASH' ? 'CASH' : 'TRANSFER';
    const nom = Number(r.nominal || 0);

    if (kat === 'SETOR_TUNAI_BANK') {
      totalSetorBank += nom;
    } else if (jenis === 'MASUK') {
      if (metode === 'CASH') totalMasukLainCash += nom;
      else totalMasukLainTransfer += nom;
    } else if (kat === 'SETOR_PUSAT') {
      totalSetorPusat += nom;
    } else {
      if (metode === 'CASH') totalKeluarCash += nom;
      else totalKeluarTransfer += nom;
    }

    return {
      id: Number(r.id),
      tanggal: formatDateID(tgl),
      tanggalISO: tgl,
      cabangTerkait: String(r.cabang_terkait || 'ALL'),
      jenis,
      kategori: kat,
      metode: kat === 'SETOR_TUNAI_BANK' ? 'CASH' : metode,
      uraian: String(r.uraian || ''),
      nominal: nom,
      admin: String(r.admin || ''),
      externalRef: String(r.external_ref || ''),
    };
  });

  const totalMasukLainPenampung = totalMasukLainCash + totalMasukLainTransfer;
  const totalKeluarNonGudang = totalKeluarCash + totalKeluarTransfer;

  // Pengelompokan kewajiban per (TANGGAL JATUH TEMPO H+4 + CABANG)
  let totalKewajibanBulanIni = 0;
  let estimasiJatuhTempoSampaiHariIni = 0;
  const kewajibanByDueCab: Record<
    string,
    {
      key: string;
      tglJatuhTempoISO: string;
      tglTransaksiISO: string;
      cabang: string;
      kewajiban: number;
    }
  > = {};

  const pushKewajiban = (cabangName: string, tglTrx: string, nominal: number) => {
    const cab = (cabangName || 'LAINNYA').trim().toUpperCase();
    totalKewajibanBulanIni += nominal;
    const dueISO = addDaysISO(tglTrx, 4);
    if (dueISO <= todayWib) {
      estimasiJatuhTempoSampaiHariIni += nominal;
    }
    if (dueISO.startsWith(bulan)) {
      const key = `${dueISO}__${cab}`;
      if (!kewajibanByDueCab[key]) {
        kewajibanByDueCab[key] = {
          key,
          tglJatuhTempoISO: dueISO,
          tglTransaksiISO: tglTrx,
          cabang: cab,
          kewajiban: 0,
        };
      }
      kewajibanByDueCab[key].kewajiban += nominal;
    }
  };

  for (const r of distRes.rows) {
    const cab = String(r.cabang || '').trim().toUpperCase();
    const tglKirim = String(r.tanggal || '').slice(0, 10);
    const tglMasuk = String(r.tgl_masuk || '');
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tujuan = Number(r.tujuan_nom || r.m_tujuan || 0);
    const lt = tglMasuk ? hitungLeadTimeHari(tglMasuk, tglKirim) : 1;
    const feeT = tglMasuk ? hitungFeeBarangTerima(kg, m3, lt, String(r.no_resi || '')) : 0;
    pushKewajiban(cab, tglKirim, tujuan - feeT);
  }

  for (const r of krmRows) {
    const cab = String(r.cabang || '').trim().toUpperCase();
    const tgl = String(r.tanggal || '').slice(0, 10);
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tunai = Number(r.tunai || 0);
    const feeK = hitungFeeBarangKirim(kg, m3);
    pushKewajiban(cab, tgl, tunai - feeK);
  }

  const setorPusatByTglCab: Record<string, number> = {};
  for (const m of mutasiPenampungRows) {
    if (m.kategori === 'SETOR_PUSAT') {
      const key = `${m.tanggalISO}__${m.cabangTerkait || 'ALL'}`;
      setorPusatByTglCab[key] = (setorPusatByTglCab[key] || 0) + m.nominal;
    }
  }

  const allKeys = Array.from(
    new Set([...Object.keys(kewajibanByDueCab), ...Object.keys(setorPusatByTglCab)])
  ).sort();

  const jadwalSetorPusatPerTanggal = allKeys.map((key) => {
    const [dueISO, cab] = key.split('__');
    const item = kewajibanByDueCab[key];
    const kewajiban = Math.round(item?.kewajiban || 0);
    const sudahSetor = Math.round(setorPusatByTglCab[key] || 0);
    return {
      key,
      tglJatuhTempoISO: dueISO,
      tglJatuhTempo: formatDateID(dueISO),
      tglTransaksi: item?.tglTransaksiISO ? formatDateID(item.tglTransaksiISO) : '-',
      cabang: cab || '-',
      kewajiban,
      sudahSetor,
      sisa: Math.max(0, kewajiban - sudahSetor),
      isLewat: dueISO <= todayWib,
    };
  });

  // Perhitungan Saldo Cash & Rekening (memisahkan CASH vs TRANSFER)
  const totalDanaMasukPenampung =
    saldoAwalCash +
    saldoAwalRekening +
    totalSetorCashCabang +
    totalSetorTransferCabang +
    totalMasukLainPenampung;

  const saldoCash =
    saldoAwalCash +
    totalSetorCashCabang +
    totalMasukLainCash -
    totalSetorBank -
    totalKeluarCash;

  const saldoRekening =
    saldoAwalRekening +
    totalSetorTransferCabang +
    totalMasukLainTransfer +
    totalSetorBank -
    totalSetorPusat -
    totalKeluarTransfer;

  const totalSaldo = saldoCash + saldoRekening;
  const sisaKewajibanJatuhTempoH4 = Math.max(
    0,
    saldoAwalSetoran4Hari + estimasiJatuhTempoSampaiHariIni - totalSetorPusat
  );

  return NextResponse.json({
    ok: true,
    bulan,
    summary: {
      saldoAwalCash,
      saldoAwalRekening,
      saldoAwalSetoran4Hari,
      totalSetorCashCabang,
      totalSetorTransferCabang,
      totalMasukLainCash,
      totalMasukLainTransfer,
      totalMasukLainPenampung,
      totalDanaMasukPenampung,
      totalSetorBank,
      totalSetorPusat,
      totalKeluarCash,
      totalKeluarTransfer,
      totalKeluarNonGudang,
      saldoCash,
      saldoRekening,
      totalSaldo,
      saldoRiilPenampung: totalSaldo,
      totalKewajibanBulanIni,
      estimasiJatuhTempoSampaiHariIni,
      sisaKewajibanJatuhTempoH4,
      selisihLikuiditasH4: totalSaldo - sisaKewajibanJatuhTempoH4,
    },
    rekapPerCabang: Object.values(cabangSetorMap),
    setoranCabangRows,
    mutasiPenampungRows,
    jadwalSetorPusatPerTanggal,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  await ensurePenampungTable();

  try {
    const body = await req.json();
    const tanggal = normalizeDateISO(body.tanggal);
    const cabangTerkait = String(body.cabangTerkait || 'ALL').trim().toUpperCase();
    const kategori = String(body.kategori || 'SETOR_PUSAT').trim().toUpperCase();
    const jenis = kategori === 'MASUK_LAIN' ? 'MASUK' : 'KELUAR';
    const rawMetode = String(body.metode || '').trim().toUpperCase();
    const metode =
      kategori === 'SETOR_TUNAI_BANK'
        ? 'CASH'
        : kategori === 'SETOR_PUSAT'
        ? 'TRANSFER'
        : rawMetode === 'CASH'
        ? 'CASH'
        : 'TRANSFER';
    const uraian = String(body.uraian || '').trim();
    const nominal = parseNum(body.nominal);

    if (!tanggal || !uraian || nominal <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Tanggal, uraian, dan nominal (> 0) wajib diisi.' },
        { status: 400 }
      );
    }

    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    const insertRes = await db.execute({
      sql: `INSERT INTO kas_penampung
            (tanggal, cabang_terkait, jenis, kategori, metode, uraian, nominal, admin, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [tanggal, cabangTerkait, jenis, kategori, metode, uraian, nominal, session.nama, nowWib],
    });

    await logAudit({
      user: session,
      modul: 'PENAMPUNG',
      aksi: 'TAMBAH',
      targetId: insertRes.lastInsertRowid ? String(insertRes.lastInsertRowid) : null,
      ringkasan: `${kategori} [${metode}] (${cabangTerkait}) — ${uraian} Rp ${nominal.toLocaleString('id-ID')}`,
      dataBaru: { tanggal, cabangTerkait, jenis, kategori, metode, uraian, nominal },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      message:
        kategori === 'SETOR_PUSAT'
          ? 'Setoran ke Pusat (Transfer) berhasil dicatat.'
          : kategori === 'SETOR_TUNAI_BANK'
          ? 'Setor Tunai ke Bank berhasil dicatat.'
          : `Mutasi Kas Penampung (${metode}) berhasil disimpan.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan mutasi penampung';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id') || 0);
    if (!id) return NextResponse.json({ ok: false, error: 'ID tidak valid.' }, { status: 400 });

    const existingRes = await db.execute({
      sql: `SELECT id, tanggal, cabang_terkait, jenis, kategori, metode, uraian, nominal, admin
            FROM kas_penampung WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = existingRes.rows[0] || null;

    await db.execute({ sql: 'DELETE FROM kas_penampung WHERE id = ?', args: [id] });

    if (oldRow) {
      await logAudit({
        user: session,
        modul: 'PENAMPUNG',
        aksi: 'HAPUS',
        targetId: String(id),
        ringkasan: `Hapus ${String(oldRow.kategori)} [${String(oldRow.metode || 'TRANSFER')}] (${String(oldRow.cabang_terkait)}) — ${String(oldRow.uraian)} Rp ${Number(oldRow.nominal || 0).toLocaleString('id-ID')}`,
        dataLama: {
          tanggal: oldRow.tanggal,
          cabangTerkait: oldRow.cabang_terkait,
          jenis: oldRow.jenis,
          kategori: oldRow.kategori,
          metode: oldRow.metode,
          uraian: oldRow.uraian,
          nominal: Number(oldRow.nominal || 0),
        },
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json({ ok: true, message: 'Mutasi Kas Penampung dihapus.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghapus mutasi penampung';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
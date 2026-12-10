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

async function ensurePenampungTable() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS kas_penampung (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tanggal TEXT NOT NULL,
      cabang_terkait TEXT DEFAULT 'ALL',
      jenis TEXT NOT NULL,
      kategori TEXT NOT NULL,
      uraian TEXT NOT NULL,
      nominal REAL NOT NULL DEFAULT 0,
      admin TEXT DEFAULT '',
      created_at TEXT DEFAULT ''
    )
  `);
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

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensurePenampungTable();

  const { searchParams } = new URL(req.url);
  const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const rawBulan = String(searchParams.get('bulan') || '').trim();
  const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayWib.slice(0, 7);

  // 1. Setoran cabang masuk ke penampung (SETOR_CASH & SETOR_TRANSFER dari kas_gudang)
  const setorCabRes = await db.execute({
    sql: `SELECT id, cabang, tanggal, kategori, uraian, nominal, admin
          FROM kas_gudang
          WHERE substr(tanggal, 1, 7) = ?
            AND UPPER(COALESCE(kategori, '')) IN ('SETOR_CASH', 'SETOR_TRANSFER')
          ORDER BY tanggal DESC, id DESC`,
    args: [bulan],
  });

  // 2. Mutasi Kas Penampung (MASUK_LAIN, SETOR_PUSAT, PENGELUARAN_NON_GUDANG)
  const penampungRes = await db.execute({
    sql: `SELECT * FROM kas_penampung
          WHERE substr(tanggal, 1, 7) = ?
          ORDER BY tanggal DESC, id DESC`,
    args: [bulan],
  });

  // 3. Hitung Kewajiban Setor Pusat bulan ini + Estimasi Jatuh Tempo H+4
  const distRes = await db.execute({
    sql: `SELECT d.cabang, d.tanggal, d.no_resi, d.tujuan_nom, m.tgl_masuk, m.kg, m.m3, m.tujuan_nom AS m_tujuan
          FROM distribusi d
          LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
          WHERE substr(d.tanggal, 1, 7) = ?`,
    args: [bulan],
  });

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

  // Rekap setoran per cabang ke penampung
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

  // Hitung mutasi kas penampung
  let totalMasukLainPenampung = 0;
  let totalSetorPusat = 0;
  let totalKeluarNonGudang = 0;

  const mutasiPenampungRows = penampungRes.rows.map((r) => {
    const tgl = String(r.tanggal || '').slice(0, 10);
    const jenis = String(r.jenis || 'KELUAR').toUpperCase();
    const kat = String(r.kategori || '').toUpperCase();
    const nom = Number(r.nominal || 0);

    if (jenis === 'MASUK') {
      totalMasukLainPenampung += nom;
    } else if (kat === 'SETOR_PUSAT') {
      totalSetorPusat += nom;
    } else {
      totalKeluarNonGudang += nom;
    }

    return {
      id: Number(r.id),
      tanggal: formatDateID(tgl),
      tanggalISO: tgl,
      cabangTerkait: String(r.cabang_terkait || 'ALL'),
      jenis,
      kategori: kat,
      uraian: String(r.uraian || ''),
      nominal: nom,
      admin: String(r.admin || ''),
    };
  });

  // Hitung kewajiban setor riil & estimasi jatuh tempo s/d hari ini (H+4)
  let totalKewajibanBulanIni = 0;
  let estimasiJatuhTempoSampaiHariIni = 0;

  for (const r of distRes.rows) {
    const tglKirim = String(r.tanggal || '').slice(0, 10);
    const tglMasuk = String(r.tgl_masuk || '');
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tujuan = Number(r.tujuan_nom || r.m_tujuan || 0);
    const lt = tglMasuk ? hitungLeadTimeHari(tglMasuk, tglKirim) : 1;
    const feeT = tglMasuk ? hitungFeeBarangTerima(kg, m3, lt, String(r.no_resi || '')) : 0;
    const kewajiban = tujuan - feeT;

    totalKewajibanBulanIni += kewajiban;
    if (hitungLeadTimeHari(tglKirim, todayWib) >= 4) {
      estimasiJatuhTempoSampaiHariIni += kewajiban;
    }
  }

  for (const r of krmRows) {
    const tgl = String(r.tanggal || '').slice(0, 10);
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tunai = Number(r.tunai || 0);
    const feeK = hitungFeeBarangKirim(kg, m3);
    const kewajiban = tunai - feeK;

    totalKewajibanBulanIni += kewajiban;
    if (hitungLeadTimeHari(tgl, todayWib) >= 4) {
      estimasiJatuhTempoSampaiHariIni += kewajiban;
    }
  }

  const totalDanaMasukPenampung =
    totalSetorCashCabang + totalSetorTransferCabang + totalMasukLainPenampung;
  const saldoRiilPenampung =
    totalDanaMasukPenampung - totalSetorPusat - totalKeluarNonGudang;
  const sisaKewajibanJatuhTempoH4 = Math.max(
    0,
    estimasiJatuhTempoSampaiHariIni - totalSetorPusat
  );

  return NextResponse.json({
    ok: true,
    bulan,
    summary: {
      totalSetorCashCabang,
      totalSetorTransferCabang,
      totalMasukLainPenampung,
      totalDanaMasukPenampung,
      totalSetorPusat,
      totalKeluarNonGudang,
      saldoRiilPenampung,
      totalKewajibanBulanIni,
      estimasiJatuhTempoSampaiHariIni,
      sisaKewajibanJatuhTempoH4,
      selisihLikuiditasH4: saldoRiilPenampung - sisaKewajibanJatuhTempoH4,
    },
    rekapPerCabang: Object.values(cabangSetorMap),
    setoranCabangRows,
    mutasiPenampungRows,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensurePenampungTable();

  try {
    const body = await req.json();
    const tanggal = normalizeDateISO(body.tanggal);
    const cabangTerkait = String(body.cabangTerkait || 'ALL').trim().toUpperCase();
    const kategori = String(body.kategori || 'SETOR_PUSAT').trim().toUpperCase();
    const jenis = kategori === 'MASUK_LAIN' ? 'MASUK' : 'KELUAR';
    const uraian = String(body.uraian || '').trim();
    const nominal = parseNum(body.nominal);

    if (!tanggal || !uraian || nominal <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Tanggal, uraian, dan nominal (> 0) wajib diisi.' },
        { status: 400 }
      );
    }

    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    await db.execute({
      sql: `INSERT INTO kas_penampung
            (tanggal, cabang_terkait, jenis, kategori, uraian, nominal, admin, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [tanggal, cabangTerkait, jenis, kategori, uraian, nominal, session.nama, nowWib],
    });

    return NextResponse.json({
      ok: true,
      message:
        kategori === 'SETOR_PUSAT'
          ? 'Setoran ke Pusat (Transfer) berhasil dicatat.'
          : 'Mutasi Kas Penampung berhasil disimpan.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan mutasi penampung';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id') || 0);
    if (!id) return NextResponse.json({ ok: false, error: 'ID tidak valid.' }, { status: 400 });

    await db.execute({ sql: 'DELETE FROM kas_penampung WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true, message: 'Mutasi Kas Penampung dihapus.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghapus mutasi penampung';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
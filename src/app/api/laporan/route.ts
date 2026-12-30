import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import { canAccessRestricted, getSession, resolveAllowedCabang } from '@/lib/auth';
import { getClientIp, logAudit } from '@/lib/audit';
import {
  hitungFeeBarangTerima,
  hitungFeeBarangKirim,
  hitungLeadTimeHari,
  parseNum,
} from '@/lib/business-rules';

async function ensureLaporanTables() {
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS laporan_bulanan_adj (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cabang TEXT NOT NULL,
        bulan TEXT NOT NULL,
        hutang_aplikasi REAL DEFAULT 0,
        saldo_awal REAL DEFAULT 0,
        order_atk REAL DEFAULT 0,
        cicilan_kendaraan REAL DEFAULT 0,
        klaim_barang REAL DEFAULT 0,
        penyesuaian_lain REAL DEFAULT 0,
        catatan TEXT DEFAULT '',
        updated_at TEXT DEFAULT ''
      )`,
      `CREATE TABLE IF NOT EXISTS laporan_penyesuaian_harian (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cabang TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        kategori TEXT DEFAULT 'PENYESUAIAN',
        nominal REAL NOT NULL DEFAULT 0,
        keterangan TEXT DEFAULT '',
        created_at TEXT DEFAULT ''
      )`,
      `CREATE TABLE IF NOT EXISTS kas_penampung (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tanggal TEXT NOT NULL,
        cabang_terkait TEXT DEFAULT 'ALL',
        jenis TEXT NOT NULL,
        kategori TEXT NOT NULL,
        uraian TEXT NOT NULL,
        nominal REAL NOT NULL DEFAULT 0,
        admin TEXT DEFAULT '',
        created_at TEXT DEFAULT ''
      )`,
    ],
    'write'
  );
}

async function getBarangKirimCols() {
  try {
    const info = await db.execute(`PRAGMA table_info(barang_kirim)`);
    const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
    if (cols.size === 0) return null;
    return {
      tglBrg: cols.has('tgl_barang') ? 'tgl_barang' : 'tgl_brg',
      colyCol: cols.has('coly') ? 'coly' : cols.has('koli') ? 'koli' : '0',
      hasBayar: cols.has('bayar'),
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (!canAccessRestricted(session.role)) {
    return NextResponse.json({ ok: false, error: 'Laporan bulanan hanya dapat diakses oleh Admin Cabang atau PUSAT.' }, { status: 403 });
  }

  await ensureLaporanTables();

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const rawBulan = String(searchParams.get('bulan') || '').trim();
  const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayWib.slice(0, 7);

  const cabList = cab === 'ALL' ? [...CABANG_LIST] : [cab];

  // 1. Ambil distribusi + data manifes untuk bulan aktif
  const distSql =
    cab === 'ALL'
      ? `SELECT d.cabang, d.tanggal, d.no_resi, d.tunai, d.tujuan_nom, d.va, d.bayar, d.bbm, d.lb, d.lain_lain,
                m.tgl_masuk, m.coly, m.kg, m.m3, m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
         FROM distribusi d
         LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
         WHERE substr(d.tanggal, 1, 7) = ?`
      : `SELECT d.cabang, d.tanggal, d.no_resi, d.tunai, d.tujuan_nom, d.va, d.bayar, d.bbm, d.lb, d.lain_lain,
                m.tgl_masuk, m.coly, m.kg, m.m3, m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
         FROM distribusi d
         LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
         WHERE d.cabang = ? AND substr(d.tanggal, 1, 7) = ?`;

  const distRes = await db.execute({
    sql: distSql,
    args: cab === 'ALL' ? [bulan] : [cab, bulan],
  });

  // 2. Ambil barang kirim bulan terpilih
  const bkCols = await getBarangKirimCols();
  let krmRows: any[] = [];
  if (bkCols) {
    const krmSql =
      cab === 'ALL'
        ? `SELECT cabang, ${bkCols.tglBrg} AS tanggal, ${bkCols.colyCol} AS coly, kg, m3, tunai, tujuan_nom, va, ${
            bkCols.hasBayar ? 'bayar' : "'LUNAS' AS bayar"
          } FROM barang_kirim WHERE substr(${bkCols.tglBrg}, 1, 7) = ?`
        : `SELECT cabang, ${bkCols.tglBrg} AS tanggal, ${bkCols.colyCol} AS coly, kg, m3, tunai, tujuan_nom, va, ${
            bkCols.hasBayar ? 'bayar' : "'LUNAS' AS bayar"
          } FROM barang_kirim WHERE cabang = ? AND substr(${bkCols.tglBrg}, 1, 7) = ?`;

    const krmRes = await db.execute({
      sql: krmSql,
      args: cab === 'ALL' ? [bulan] : [cab, bulan],
    });
    krmRows = krmRes.rows;
  }

  // 3. Ambil mutasi kas gudang
  const kasSql =
    cab === 'ALL'
      ? `SELECT cabang, tanggal, jenis, kategori, nominal FROM kas_gudang WHERE substr(tanggal, 1, 7) = ?`
      : `SELECT cabang, tanggal, jenis, kategori, nominal FROM kas_gudang WHERE cabang = ? AND substr(tanggal, 1, 7) = ?`;

  const kasRes = await db.execute({
    sql: kasSql,
    args: cab === 'ALL' ? [bulan] : [cab, bulan],
  });

  // 4. Ambil Setor Pusat (Transfer) dari Kas Penampung
  const setorPusatSql =
    cab === 'ALL'
      ? `SELECT tanggal, cabang_terkait, nominal FROM kas_penampung
         WHERE substr(tanggal, 1, 7) = ? AND UPPER(kategori) = 'SETOR_PUSAT'`
      : `SELECT tanggal, cabang_terkait, nominal FROM kas_penampung
         WHERE substr(tanggal, 1, 7) = ? AND UPPER(kategori) = 'SETOR_PUSAT'
           AND (UPPER(cabang_terkait) = ? OR UPPER(cabang_terkait) = 'ALL')`;

  const setorPusatRes = await db.execute({
    sql: setorPusatSql,
    args: cab === 'ALL' ? [bulan] : [bulan, cab],
  });

  // 5. Ambil penyesuaian harian
  const adjDailySql =
    cab === 'ALL'
      ? `SELECT id, cabang, tanggal, kategori, nominal, keterangan FROM laporan_penyesuaian_harian WHERE substr(tanggal, 1, 7) = ? ORDER BY tanggal ASC, id ASC`
      : `SELECT id, cabang, tanggal, kategori, nominal, keterangan FROM laporan_penyesuaian_harian WHERE cabang = ? AND substr(tanggal, 1, 7) = ? ORDER BY tanggal ASC, id ASC`;

  const adjDailyRes = await db.execute({
    sql: adjDailySql,
    args: cab === 'ALL' ? [bulan] : [cab, bulan],
  });

  // 6. Ambil data penyesuaian bulanan lama (jika masih ada)
  const adjSql =
    cab === 'ALL'
      ? `SELECT * FROM laporan_bulanan_adj WHERE bulan = ?`
      : `SELECT * FROM laporan_bulanan_adj WHERE cabang = ? AND bulan = ?`;
  const adjRes = await db.execute({
    sql: adjSql,
    args: cab === 'ALL' ? [bulan] : [cab, bulan],
  });

  const adjTotals = {
    hutangAplikasi: 0,
    saldoAwal: 0,
    orderAtk: 0,
    cicilanKendaraan: 0,
    klaimBarang: 0,
    penyesuaianLain: 0,
    catatan: '',
  };

  adjRes.rows.forEach((r) => {
    adjTotals.hutangAplikasi += Number(r.hutang_aplikasi || 0);
    adjTotals.saldoAwal += Number(r.saldo_awal || 0);
    adjTotals.orderAtk += Number(r.order_atk || 0);
    adjTotals.cicilanKendaraan += Number(r.cicilan_kendaraan || 0);
    adjTotals.klaimBarang += Number(r.klaim_barang || 0);
    adjTotals.penyesuaianLain += Number(r.penyesuaian_lain || 0);
  });

  // 7. Ambil Estimasi Setoran 4 Hari Terakhir dari saldo_awal_migrasi
  let saldoAwalSetoranRows: any[] = [];
  try {
    const saSql =
      cab === 'ALL'
        ? `SELECT cabang, tanggal, nominal_cash
           FROM saldo_awal_migrasi
           WHERE UPPER(kategori) = 'SETORAN_4HARI' AND substr(tanggal, 1, 7) = ?`
        : `SELECT cabang, tanggal, nominal_cash
           FROM saldo_awal_migrasi
           WHERE UPPER(kategori) = 'SETORAN_4HARI'
             AND UPPER(cabang) = ?
             AND substr(tanggal, 1, 7) = ?`;
    const saRes = await db.execute({
      sql: saSql,
      args: cab === 'ALL' ? [bulan] : [cab.toUpperCase(), bulan],
    });
    saldoAwalSetoranRows = saRes.rows;
  } catch {
    // Abaikan jika tabel saldo_awal_migrasi belum dibuat
  }

  // Kerangka harian 01 s/d akhir bulan
  const [yrStr, moStr] = bulan.split('-');
  const year = Number(yrStr);
  const month = Number(moStr);
  const daysInMonth = new Date(year, month, 0).getDate();

  const dailyMap: Record<string, any> = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const dd = String(d).padStart(2, '0');
    const iso = `${bulan}-${dd}`;
    dailyMap[iso] = {
      tanggalISO: iso,
      tanggal: `${dd}/${moStr}/${yrStr.slice(2)}`,
      terimaTunai: 0,
      terimaTujuan: 0,
      terimaVa: 0,
      terimaTotal: 0,
      kirimTunai: 0,
      kirimTujuan: 0,
      kirimVa: 0,
      kirimTotal: 0,
      feeTerima: 0,
      feeKirim: 0,
      penyesuaianNominal: 0,
      penyesuaianKetList: [] as string[],
      penyesuaianItems: [] as any[],
      kewajibanSetor: 0,
      estimasiSetorH4: 0,
      setorPusatTransfer: 0,
    };
  }

  const rekapMap: Record<string, any> = {};
  cabList.forEach((c) => {
    rekapMap[c] = {
      cabang: c,
      resiTerimaSelesai: 0,
      kgTerima: 0,
      totalLt: 0,
      feeTerima: 0,
      omzetTerima: 0,
      setoranDistribusi: 0,
      resiKirim: 0,
      kgKirim: 0,
      omzetKirim: 0,
      feeKirim: 0,
      tunaiKirim: 0,
      penyesuaianNominal: 0,
      kewajibanSetor: 0,
      setorTransfer: 0,
      setorCash: 0,
      pengeluaranKas: 0,
    };
  });

  const volTerima = { resi: 0, coly: 0, kg: 0, m3: 0 };
  const volKirim = { resi: 0, coly: 0, kg: 0, m3: 0 };

  // A. Proses Distribusi (Barang Terima Terkirim)
  distRes.rows.forEach((r) => {
    const c = String(r.cabang || '').toUpperCase();
    const tglKirim = String(r.tanggal || '').slice(0, 10);
    const tglMasuk = String(r.tgl_masuk || '');
    const coly = Number(r.coly || 0);
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const beratEq = kg + m3 * 250;

    const tunai = Number(r.tunai || r.m_tunai || 0);
    const tujuan = Number(r.tujuan_nom || r.m_tujuan || 0);
    const va = Number(r.va || r.m_va || 0);
    const bayar = String(r.bayar || '').toUpperCase();

    volTerima.resi += 1;
    volTerima.coly += coly;
    volTerima.kg += kg;
    volTerima.m3 += m3;

    let feeT = 0;
    let lt = 1;
    if (tglMasuk) {
      lt = hitungLeadTimeHari(tglMasuk, tglKirim);
      feeT = hitungFeeBarangTerima(kg, m3, lt, String(r.no_resi || ''));
    }

    const kewajibanRow = tujuan - feeT;

    if (rekapMap[c]) {
      const row = rekapMap[c];
      row.resiTerimaSelesai += 1;
      row.kgTerima += beratEq;
      row.totalLt += lt;
      row.feeTerima += feeT;
      row.omzetTerima += tunai + tujuan + va;
      row.kewajibanSetor += kewajibanRow;

      const lunas = bayar === 'LUNAS' ? tujuan : 0;
      row.setoranDistribusi += lunas - Number(r.bbm || 0) + Number(r.lb || 0) + Number(r.lain_lain || 0);
    }

    if (dailyMap[tglKirim]) {
      const d = dailyMap[tglKirim];
      d.terimaTunai += tunai;
      d.terimaTujuan += tujuan;
      d.terimaVa += va;
      d.terimaTotal += tunai + tujuan + va;
      d.feeTerima += feeT;
      d.kewajibanSetor += kewajibanRow;
    }
  });

  // B. Proses Barang Kirim
  krmRows.forEach((r) => {
    const c = String(r.cabang || '').toUpperCase();
    const tgl = String(r.tanggal || '').slice(0, 10);
    const coly = Number(r.coly || 0);
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tunai = Number(r.tunai || 0);
    const tujuan = Number(r.tujuan_nom || 0);
    const va = Number(r.va || 0);
    const omzetRow = tunai + tujuan + va;
    const feeK = hitungFeeBarangKirim(kg, m3);
    const kewajibanRow = tunai - feeK;

    volKirim.resi += 1;
    volKirim.coly += coly;
    volKirim.kg += kg;
    volKirim.m3 += m3;

    if (rekapMap[c]) {
      const row = rekapMap[c];
      row.resiKirim += 1;
      row.kgKirim += kg + m3 * 250;
      row.tunaiKirim += tunai;
      row.omzetKirim += omzetRow;
      row.feeKirim += feeK;
      row.kewajibanSetor += kewajibanRow;
    }

    if (dailyMap[tgl]) {
      const d = dailyMap[tgl];
      d.kirimTunai += tunai;
      d.kirimTujuan += tujuan;
      d.kirimVa += va;
      d.kirimTotal += omzetRow;
      d.feeKirim += feeK;
      d.kewajibanSetor += kewajibanRow;
    }
  });

  // C. Proses Penyesuaian Harian -> Dijumlahkan ke dalam Kewajiban Setor
  adjDailyRes.rows.forEach((r) => {
    const c = String(r.cabang || '').toUpperCase();
    const tgl = String(r.tanggal || '').slice(0, 10);
    const nom = Number(r.nominal || 0);
    const kat = String(r.kategori || '').trim();
    const ket = String(r.keterangan || '').trim();
    const label = [
      cab === 'ALL' ? `[${c}]` : '',
      kat && kat !== 'PENYESUAIAN' ? kat : '',
      ket,
    ]
      .filter(Boolean)
      .join(' ');

    if (rekapMap[c]) {
      rekapMap[c].penyesuaianNominal += nom;
      rekapMap[c].kewajibanSetor += nom;
    }

    if (dailyMap[tgl]) {
      const d = dailyMap[tgl];
      d.penyesuaianNominal += nom;
      d.kewajibanSetor += nom;
      if (label) d.penyesuaianKetList.push(label);
      d.penyesuaianItems.push({
        id: Number(r.id),
        cabang: c,
        tanggal: tgl,
        kategori: kat,
        nominal: nom,
        keterangan: ket,
      });
    }
  });

  // D. Proses Kas Gudang
  kasRes.rows.forEach((r) => {
    const c = String(r.cabang || '').toUpperCase();
    const jenis = String(r.jenis || '').toUpperCase();
    const kat = String(r.kategori || '').toUpperCase();
    const nom = Number(r.nominal || 0);

    if (rekapMap[c]) {
      if (kat === 'SETOR_CASH') rekapMap[c].setorCash += nom;
      else if (jenis === 'KELUAR') rekapMap[c].pengeluaranKas += nom;
    }
  });

  // E. Proses Setor Pusat (Transfer)
  setorPusatRes.rows.forEach((r) => {
    const tgl = String(r.tanggal || '').slice(0, 10);
    const cabTerkait = String(r.cabang_terkait || 'ALL').toUpperCase();
    const nom = Number(r.nominal || 0);

    if (dailyMap[tgl]) {
      dailyMap[tgl].setorPusatTransfer += nom;
    }
    if (rekapMap[cabTerkait]) {
      rekapMap[cabTerkait].setorTransfer += nom;
    }
  });

  // F. Hitung Estimasi Setor H+4 pada tabel harian
  const dailyRows = Object.values(dailyMap).map((d: any) => ({
    ...d,
    penyesuaianKeterangan: d.penyesuaianKetList.join('; '),
  }));

  for (let i = 0; i < dailyRows.length; i++) {
    if (i >= 4) {
      dailyRows[i].estimasiSetorH4 = dailyRows[i - 4].kewajibanSetor;
    }
  }

  // Tambahkan saldo awal Kewajiban Setoran 4 Hari Terakhir langsung ke kolom Estimasi (H+4)
  saldoAwalSetoranRows.forEach((r) => {
    const tgl = String(r.tanggal || '').slice(0, 10);
    const nom = Number(r.nominal_cash || 0);
    const row = dailyRows.find((d: any) => d.tanggalISO === tgl);
    if (row) {
      row.estimasiSetorH4 += nom;
    }
  });

  const dailyTotals = dailyRows.reduce(
    (acc, d) => ({
      terimaTunai: acc.terimaTunai + d.terimaTunai,
      terimaTujuan: acc.terimaTujuan + d.terimaTujuan,
      terimaVa: acc.terimaVa + d.terimaVa,
      terimaTotal: acc.terimaTotal + d.terimaTotal,
      kirimTunai: acc.kirimTunai + d.kirimTunai,
      kirimTujuan: acc.kirimTujuan + d.kirimTujuan,
      kirimVa: acc.kirimVa + d.kirimVa,
      kirimTotal: acc.kirimTotal + d.kirimTotal,
      feeTerima: acc.feeTerima + d.feeTerima,
      feeKirim: acc.feeKirim + d.feeKirim,
      penyesuaianNominal: acc.penyesuaianNominal + d.penyesuaianNominal,
      kewajibanSetor: acc.kewajibanSetor + d.kewajibanSetor,
      estimasiSetorH4: acc.estimasiSetorH4 + d.estimasiSetorH4,
      setorPusatTransfer: acc.setorPusatTransfer + d.setorPusatTransfer,
    }),
    {
      terimaTunai: 0,
      terimaTujuan: 0,
      terimaVa: 0,
      terimaTotal: 0,
      kirimTunai: 0,
      kirimTujuan: 0,
      kirimVa: 0,
      kirimTotal: 0,
      feeTerima: 0,
      feeKirim: 0,
      penyesuaianNominal: 0,
      kewajibanSetor: 0,
      estimasiSetorH4: 0,
      setorPusatTransfer: 0,
    }
  );

  const summaryPerCabang = Object.values(rekapMap).map((x: any) => ({
    ...x,
    rataLt: x.resiTerimaSelesai > 0 ? Number((x.totalLt / x.resiTerimaSelesai).toFixed(2)) : 0,
  }));

  const totalPendapatanBruto = dailyTotals.terimaTotal + dailyTotals.kirimTotal;
  const totalFeeCabang = dailyTotals.feeTerima + dailyTotals.feeKirim;
  const totalSetorTransfer = dailyTotals.setorPusatTransfer;

  const saldoAkhirBulan =
    dailyTotals.kewajibanSetor +
    adjTotals.orderAtk +
    adjTotals.cicilanKendaraan +
    adjTotals.penyesuaianLain -
    adjTotals.klaimBarang -
    totalSetorTransfer;

  const totalDiterimaPusat = adjTotals.saldoAwal + saldoAkhirBulan;

  return NextResponse.json({
    ok: true,
    bulan,
    dailyRows,
    dailyTotals,
    summaryPerCabang,
    reconciliation: {
      ...adjTotals,
      volTerima,
      volKirim,
      omsetTerima: dailyTotals.terimaTotal,
      omsetKirim: dailyTotals.kirimTotal,
      totalPendapatanBruto,
      feeTerima: dailyTotals.feeTerima,
      feeKirim: dailyTotals.feeKirim,
      totalFeeCabang,
      penyesuaianNominal: dailyTotals.penyesuaianNominal,
      kewajibanSetorRiil: dailyTotals.kewajibanSetor,
      totalSetorTransfer,
      saldoAkhirBulan,
      totalDiterimaPusat,
    },
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (!canAccessRestricted(session.role)) {
    return NextResponse.json({ ok: false, error: 'Akses ditolak.' }, { status: 403 });
  }

  await ensureLaporanTables();

  try {
    const body = await req.json();
    const action = String(body.action || 'ADD_DAILY_ADJ').toUpperCase();
    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    if (action === 'DELETE_DAILY_ADJ') {
      const id = Number(body.id || 0);
      if (!id) return NextResponse.json({ ok: false, error: 'ID tidak valid.' }, { status: 400 });

      const oldRes = await db.execute({
        sql: `SELECT id, cabang, tanggal, kategori, nominal, keterangan FROM laporan_penyesuaian_harian WHERE id = ? LIMIT 1`,
        args: [id],
      });
      const oldRow = oldRes.rows[0] || null;
      if (!oldRow) {
        return NextResponse.json({ ok: false, error: 'Item penyesuaian tidak ditemukan.' }, { status: 404 });
      }
      if (session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
        return NextResponse.json(
          { ok: false, error: 'Anda tidak dapat menghapus penyesuaian laporan milik cabang lain.' },
          { status: 403 }
        );
      }

      await db.execute({
        sql: `DELETE FROM laporan_penyesuaian_harian WHERE id = ?`,
        args: [id],
      });

      await logAudit({
        user: session,
        modul: 'LAPORAN',
        aksi: 'HAPUS',
        targetId: String(id),
        ringkasan: `Hapus penyesuaian ${String(oldRow.kategori)} (${String(oldRow.cabang)} • ${String(oldRow.tanggal)}) Rp ${Number(oldRow.nominal || 0).toLocaleString('id-ID')}`,
        dataLama: oldRow,
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({ ok: true, message: 'Item penyesuaian berhasil dihapus.' });
    }

    if (action === 'ADD_DAILY_ADJ') {
      const cab = resolveAllowedCabang(session, body.cabang);
      const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
      const tanggal = String(body.tanggal || '').trim();
      const kategori = String(body.kategori || 'ORDER ATK').trim().toUpperCase();
      const nominal = parseNum(body.nominal);
      const keterangan = String(body.keterangan || '').trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        return NextResponse.json({ ok: false, error: 'Tanggal penyesuaian tidak valid.' }, { status: 400 });
      }
      if (nominal === 0) {
        return NextResponse.json({ ok: false, error: 'Nominal penyesuaian tidak boleh 0.' }, { status: 400 });
      }

      const ins = await db.execute({
        sql: `INSERT INTO laporan_penyesuaian_harian
              (cabang, tanggal, kategori, nominal, keterangan, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [targetCab, tanggal, kategori, nominal, keterangan, nowWib],
      });

      await logAudit({
        user: session,
        modul: 'LAPORAN',
        aksi: 'TAMBAH',
        targetId: ins.lastInsertRowid ? String(ins.lastInsertRowid) : `${targetCab}:${tanggal}`,
        ringkasan: `Tambah penyesuaian ${kategori} (${targetCab} • ${tanggal}) Rp ${nominal.toLocaleString('id-ID')}`,
        dataBaru: { cabang: targetCab, tanggal, kategori, nominal, keterangan },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({
        ok: true,
        message: `Penyesuaian ${kategori} (${targetCab} • ${tanggal}) berhasil ditambahkan.`,
      });
    }

    // Fallback simpan penyesuaian bulanan lama
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const bulan = String(body.bulan || '').trim();

    if (!/^\d{4}-\d{2}$/.test(bulan)) {
      return NextResponse.json({ ok: false, error: 'Format bulan tidak valid.' }, { status: 400 });
    }

    await db.batch(
      [
        {
          sql: `DELETE FROM laporan_bulanan_adj WHERE cabang = ? AND bulan = ?`,
          args: [targetCab, bulan],
        },
        {
          sql: `INSERT INTO laporan_bulanan_adj
                (cabang, bulan, hutang_aplikasi, saldo_awal, order_atk, cicilan_kendaraan, klaim_barang, penyesuaian_lain, catatan, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            targetCab,
            bulan,
            parseNum(body.hutangAplikasi),
            parseNum(body.saldoAwal),
            parseNum(body.orderAtk),
            parseNum(body.cicilanKendaraan),
            parseNum(body.klaimBarang),
            parseNum(body.penyesuaianLain),
            String(body.catatan || '').trim(),
            nowWib,
          ],
        },
      ],
      'write'
    );

    return NextResponse.json({
      ok: true,
      message: `Penyesuaian Laporan Bulanan (${targetCab} • ${bulan}) berhasil disimpan.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan penyesuaian laporan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
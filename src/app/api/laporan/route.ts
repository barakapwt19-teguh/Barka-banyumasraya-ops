import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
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
      hasBayar: cols.has('bayar'),
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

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
                m.tgl_masuk, m.kg, m.m3, m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
         FROM distribusi d
         LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
         WHERE substr(d.tanggal, 1, 7) = ?`
      : `SELECT d.cabang, d.tanggal, d.no_resi, d.tunai, d.tujuan_nom, d.va, d.bayar, d.bbm, d.lb, d.lain_lain,
                m.tgl_masuk, m.kg, m.m3, m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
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
        ? `SELECT cabang, ${bkCols.tglBrg} AS tanggal, kg, m3, tunai, tujuan_nom, va, ${
            bkCols.hasBayar ? 'bayar' : "'LUNAS' AS bayar"
          } FROM barang_kirim WHERE substr(${bkCols.tglBrg}, 1, 7) = ?`
        : `SELECT cabang, ${bkCols.tglBrg} AS tanggal, kg, m3, tunai, tujuan_nom, va, ${
            bkCols.hasBayar ? 'bayar' : "'LUNAS' AS bayar"
          } FROM barang_kirim WHERE cabang = ? AND substr(${bkCols.tglBrg}, 1, 7) = ?`;

    const krmRes = await db.execute({
      sql: krmSql,
      args: cab === 'ALL' ? [bulan] : [cab, bulan],
    });
    krmRows = krmRes.rows;
  }

  // 3. Ambil mutasi kas gudang (untuk rekap biaya & setoran cabang ke penampung)
  const kasSql =
    cab === 'ALL'
      ? `SELECT cabang, tanggal, jenis, kategori, nominal FROM kas_gudang WHERE substr(tanggal, 1, 7) = ?`
      : `SELECT cabang, tanggal, jenis, kategori, nominal FROM kas_gudang WHERE cabang = ? AND substr(tanggal, 1, 7) = ?`;

  const kasRes = await db.execute({
    sql: kasSql,
    args: cab === 'ALL' ? [bulan] : [cab, bulan],
  });

  // 4. Ambil Setor Pusat (Transfer) yang dicatat manual oleh Accounting di Kas Penampung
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

  // 5. Ambil data penyesuaian bulanan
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
    if (String(r.catatan || '').trim()) {
      adjTotals.catatan = adjTotals.catatan
        ? `${adjTotals.catatan}; ${String(r.cabang)}: ${String(r.catatan)}`
        : String(r.catatan);
    }
  });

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
      kewajibanSetor: 0,
      setorTransfer: 0,
      setorCash: 0,
      pengeluaranKas: 0,
    };
  });

  // A. Proses Distribusi (Barang Terima Terkirim)
  distRes.rows.forEach((r) => {
    const c = String(r.cabang || '').toUpperCase();
    const tglKirim = String(r.tanggal || '').slice(0, 10);
    const tglMasuk = String(r.tgl_masuk || '');
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const beratEq = kg + m3 * 250;

    const tunai = Number(r.tunai || r.m_tunai || 0);
    const tujuan = Number(r.tujuan_nom || r.m_tujuan || 0);
    const va = Number(r.va || r.m_va || 0);
    const bayar = String(r.bayar || '').toUpperCase();

    let feeT = 0;
    let lt = 1;
    if (tglMasuk) {
      lt = hitungLeadTimeHari(tglMasuk, tglKirim);
      feeT = hitungFeeBarangTerima(kg, m3, lt, String(r.no_resi || ''));
    }

    // Kewajiban setor riil dari barang terima = Tujuan (COD) - Fee Terima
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
    const kg = Number(r.kg || 0);
    const m3 = Number(r.m3 || 0);
    const tunai = Number(r.tunai || 0);
    const tujuan = Number(r.tujuan_nom || 0);
    const va = Number(r.va || 0);
    const omzetRow = tunai + tujuan + va;
    const feeK = hitungFeeBarangKirim(kg, m3);

    // Kewajiban setor riil dari barang kirim = Tunai Kirim - Fee Kirim
    const kewajibanRow = tunai - feeK;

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

  // C. Proses Kas Gudang (biaya operasional & setoran cabang ke penampung)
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

  // D. Proses Setor Pusat (Transfer) murni dari input manual Kas Penampung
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

  // E. Hitung Estimasi Setor H+4 pada tabel harian
  const dailyRows = Object.values(dailyMap);
  for (let i = 0; i < dailyRows.length; i++) {
    if (i >= 4) {
      dailyRows[i].estimasiSetorH4 = dailyRows[i - 4].kewajibanSetor;
    }
  }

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
      kewajibanSetor: 0,
      estimasiSetorH4: 0,
      setorPusatTransfer: 0,
    }
  );

  const summaryPerCabang = Object.values(rekapMap).map((x: any) => ({
    ...x,
    rataLt: x.resiTerimaSelesai > 0 ? Number((x.totalLt / x.resiTerimaSelesai).toFixed(2)) : 0,
  }));

  // Rekonsiliasi Bulanan Bersih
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
      omsetTerima: dailyTotals.terimaTotal,
      omsetKirim: dailyTotals.kirimTotal,
      totalPendapatanBruto,
      feeTerima: dailyTotals.feeTerima,
      feeKirim: dailyTotals.feeKirim,
      totalFeeCabang,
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

  await ensureLaporanTables();

  try {
    const body = await req.json();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const bulan = String(body.bulan || '').trim();

    if (!/^\d{4}-\d{2}$/.test(bulan)) {
      return NextResponse.json({ ok: false, error: 'Format bulan tidak valid.' }, { status: 400 });
    }

    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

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
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan penyesuaian laporan bulanan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
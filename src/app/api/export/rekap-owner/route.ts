import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

const CABANG_LIST = [
  'PURWOKERTO',
  'BANYUMAS SELATAN',
  'CILACAP',
  'PURBALINGGA',
  'BANJARNEGARA',
  'KEBUMEN',
];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token') || '';
  const expectedToken = process.env.OWNER_REPORT_TOKEN || '';

  if (!expectedToken || token !== expectedToken) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized: token tidak valid.' },
      { status: 401 }
    );
  }

  const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const bulan = (searchParams.get('bulan') || nowWib.slice(0, 7)).trim();
  const bulanLike = `${bulan}%`;

  try {
    const [
      terimaRes,
      belumTerkirimRes,
      kirimRes,
      distRes,
      kasGudangRes,
      lunasRes,
      saldoAktualRes,
      kasPenampungRes,
      tagihanRes,
      payrollRes,
    ] = await Promise.all([
      // 1a. Terima Bulan Ini per Cabang
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            COUNT(*) AS resi_terima,
            ROUND(SUM(coly), 2) AS coly_terima,
            ROUND(SUM(kg), 2) AS kg_terima,
            ROUND(SUM(m3), 3) AS m3_terima,
            ROUND(SUM(tunai), 0) AS terima_tunai,
            ROUND(SUM(tujuan_nom), 0) AS terima_tujuan,
            ROUND(SUM(va), 0) AS terima_va,
            ROUND(SUM(tunai + tujuan_nom + va), 0) AS omset_terima
          FROM manifes_terima
          WHERE tgl_masuk LIKE ?
          GROUP BY UPPER(cabang)
        `,
        args: [bulanLike],
      }),
      // 1b. Total Barang Terima yang BELUM TERKIRIM (Waiting List) per Cabang
      db.execute({
        sql: `
          SELECT
            UPPER(m.cabang) AS cabang,
            COUNT(*) AS waiting_resi,
            ROUND(SUM(m.coly), 2) AS waiting_coly,
            ROUND(SUM(m.kg), 2) AS waiting_kg,
            ROUND(SUM(m.m3), 3) AS waiting_m3,
            ROUND(SUM(m.tunai + m.tujuan_nom + m.va), 0) AS waiting_nominal
          FROM manifes_terima m
          LEFT JOIN distribusi d ON m.no_resi = d.no_resi
          WHERE d.no_resi IS NULL
          GROUP BY UPPER(m.cabang)
        `,
      }),
      // 1c. Barang Kirim Bulan Ini per Cabang
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            COUNT(*) AS resi_kirim,
            ROUND(SUM(tunai), 0) AS kirim_tunai,
            ROUND(SUM(tujuan_nom), 0) AS kirim_tujuan,
            ROUND(SUM(va), 0) AS kirim_va,
            ROUND(SUM(tunai + tujuan_nom + va), 0) AS omset_kirim
          FROM barang_kirim
          WHERE tgl_brg LIKE ?
          GROUP BY UPPER(cabang)
        `,
        args: [bulanLike],
      }),
      // 1d & 2a. Distribusi Bulan Ini (per tanggal & cabang)
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            substr(tanggal, 1, 10) AS tanggal,
            UPPER(COALESCE(bayar, '')) AS bayar,
            ROUND(COALESCE(tujuan_nom, 0), 0) AS tujuan_nom,
            ROUND(COALESCE(bbm, 0), 0) AS bbm,
            ROUND(COALESCE(lb, 0), 0) AS lb,
            ROUND(COALESCE(lain_lain, 0), 0) AS lain_lain
          FROM distribusi
          WHERE tanggal LIKE ?
        `,
        args: [bulanLike],
      }),
      // 2b. Mutasi Kas Gudang Bulan Ini
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            substr(tanggal, 1, 10) AS tanggal,
            UPPER(COALESCE(kategori, '')) AS kategori,
            ROUND(COALESCE(nominal, 0), 0) AS nominal
          FROM kas_gudang
          WHERE tanggal LIKE ?
            AND UPPER(COALESCE(kategori, '')) <> 'PELUNASAN_TAGIHAN'
        `,
        args: [bulanLike],
      }),
      // 2c. Pelunasan Tagihan Bulan Ini
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            substr(tgl_lunas, 1, 10) AS tanggal,
            UPPER(COALESCE(metode_bayar, 'TUNAI')) AS metode_bayar,
            ROUND(COALESCE(nominal_bayar, 0), 0) AS nominal_bayar
          FROM pelunasan_tagihan
          WHERE tgl_lunas LIKE ?
        `,
        args: [bulanLike],
      }),
      // 2d. Saldo Aktual Cash Fisik Harian
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            substr(tanggal, 1, 10) AS tanggal,
            ROUND(COALESCE(nominal, 0), 0) AS cash_fisik
          FROM kas_saldo_aktual
          WHERE tanggal LIKE ?
        `,
        args: [bulanLike],
      }).catch(() => ({ rows: [] })),
      // 4. Kas Penampung (seluruh komponen)
      db.execute({
        sql: `
          SELECT
            tanggal,
            UPPER(cabang_terkait) AS cabang,
            jenis,
            kategori,
            uraian,
            ROUND(nominal, 0) AS nominal,
            admin
          FROM kas_penampung
          WHERE tanggal LIKE ?
          ORDER BY tanggal ASC, id ASC
        `,
        args: [bulanLike],
      }),
      // 3. Total Tagihan Belum Lunas per Cabang
      db.execute({
        sql: `
          SELECT cabang, ROUND(SUM(nominal), 0) AS total_tagihan, COUNT(*) AS jumlah_item
          FROM (
            SELECT UPPER(cabang) AS cabang, tujuan_nom AS nominal
            FROM distribusi
            WHERE UPPER(bayar) = 'TAGIHAN' AND substr(tanggal, 1, 7) = ?
            UNION ALL
            SELECT UPPER(cabang) AS cabang, nominal_cash AS nominal
            FROM saldo_awal_migrasi
            WHERE UPPER(kategori) IN ('TAGIHAN_DISTRIBUSI', 'TAGIHAN_KIRIM')
          )
          GROUP BY cabang
          ORDER BY cabang ASC
        `,
        args: [bulan],
      }).catch(() => ({ rows: [] })),
      // 1e. Payroll Bulan Ini per Cabang
      db.execute({
        sql: `
          SELECT
            UPPER(cabang) AS cabang,
            ROUND(SUM(total_gaji_bersih), 0) AS total_payroll
          FROM gas_payroll_recap
          WHERE tgl_bayar LIKE ?
          GROUP BY UPPER(cabang)
        `,
        args: [bulanLike],
      }).catch(() => ({ rows: [] })),
    ]);

    // --- Susun 1. REKAP_LAPORAN_BULANAN per cabang ---
    const byCab = (rows: any[]) => {
      const m: Record<string, any> = {};
      for (const r of rows) m[String(r.cabang || '').toUpperCase()] = r;
      return m;
    };

    const mTerima = byCab(terimaRes.rows);
    const mWaiting = byCab(belumTerkirimRes.rows);
    const mKirim = byCab(kirimRes.rows);
    const mPayroll = byCab(payrollRes.rows);

    const distCabSum: Record<string, { resi: number; omset: number; bbm: number; lb: number; lain: number }> = {};
    for (const r of distRes.rows) {
      const c = String(r.cabang || '');
      if (!distCabSum[c]) distCabSum[c] = { resi: 0, omset: 0, bbm: 0, lb: 0, lain: 0 };
      distCabSum[c].resi += 1;
      distCabSum[c].omset += Number(r.tujuan_nom || 0);
      distCabSum[c].bbm += Number(r.bbm || 0);
      distCabSum[c].lb += Number(r.lb || 0);
      distCabSum[c].lain += Number(r.lain_lain || 0);
    }

    const kasKeluarCabSum: Record<string, { operasional: number; setorCash: number; setorTransfer: number }> = {};
    for (const r of kasGudangRes.rows) {
      const c = String(r.cabang || '');
      const kat = String(r.kategori || '');
      const nom = Number(r.nominal || 0);
      if (!kasKeluarCabSum[c]) kasKeluarCabSum[c] = { operasional: 0, setorCash: 0, setorTransfer: 0 };
      if (kat === 'SETOR_CASH') kasKeluarCabSum[c].setorCash += nom;
      else if (kat === 'SETOR_TRANSFER') kasKeluarCabSum[c].setorTransfer += nom;
      else kasKeluarCabSum[c].operasional += nom;
    }

    const laporanBulanan = CABANG_LIST.map((cab) => {
      const t = mTerima[cab] || {};
      const w = mWaiting[cab] || {};
      const k = mKirim[cab] || {};
      const d = distCabSum[cab] || { resi: 0, omset: 0, bbm: 0, lb: 0, lain: 0 };
      const kg = kasKeluarCabSum[cab] || { operasional: 0, setorCash: 0, setorTransfer: 0 };
      const p = mPayroll[cab] || {};

      return {
        bulan,
        cabang: cab,
        resi_terima: Number(t.resi_terima || 0),
        coly_terima: Number(t.coly_terima || 0),
        omset_terima: Number(t.omset_terima || 0),
        terima_belum_terkirim_resi: Number(w.waiting_resi || 0),
        terima_belum_terkirim_coly: Number(w.waiting_coly || 0),
        terima_belum_terkirim_nominal: Number(w.waiting_nominal || 0),
        resi_kirim: Number(k.resi_kirim || 0),
        omset_kirim: Number(k.omset_kirim || 0),
        resi_distribusi: d.resi,
        omset_distribusi: d.omset,
        bbm_distribusi: d.bbm,
        lb_distribusi: d.lb,
        lain_distribusi: d.lain,
        kas_keluar_operasional: kg.operasional,
        setor_cash: kg.setorCash,
        setor_transfer: kg.setorTransfer,
        total_payroll: Number(p.total_payroll || 0),
      };
    });

    // --- Susun 2. REKAP_KAS_GUDANG_HARIAN per cabang ---
    const [yrStr, moStr] = bulan.split('-');
    const daysInMonth = new Date(Number(yrStr), Number(moStr), 0).getDate();

    const kasHarianMap: Record<string, any> = {};
    const getOrInitHarian = (cab: string, tgl: string) => {
      const key = `${cab}|${tgl}`;
      if (!kasHarianMap[key]) {
        kasHarianMap[key] = {
          cabang: cab,
          tanggal: tgl,
          setoran_msk: 0,
          bbm: 0,
          lb: 0,
          total_setoran: 0,
          tagihan_masuk_cash: 0,
          tagihan_masuk_transfer: 0,
          tagihan_dist_kirim: 0,
          setor_cash: 0,
          setor_transfer: 0,
          cash_fisik: '',
        };
      }
      return kasHarianMap[key];
    };

    for (const cab of CABANG_LIST) {
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${bulan}-${String(d).padStart(2, '0')}`;
        getOrInitHarian(cab, iso);
      }
    }

    for (const r of distRes.rows) {
      const row = getOrInitHarian(String(r.cabang), String(r.tanggal));
      const bayar = String(r.bayar || '');
      const nom = Number(r.tujuan_nom || 0);
      const msk = bayar === 'LUNAS' ? nom : 0;
      const bbm = Number(r.bbm || 0);
      const lb = Number(r.lb || 0);
      const lain = Number(r.lain_lain || 0);
      row.setoran_msk += msk;
      row.bbm += bbm;
      row.lb += lb;
      row.total_setoran += msk - bbm + lb + lain;
      if (bayar === 'TAGIHAN') row.tagihan_dist_kirim += nom;
      if (bayar === 'TRANSFER' && String(r.cabang) === 'PURWOKERTO') row.setor_transfer += nom;
    }

    for (const r of lunasRes.rows) {
      const row = getOrInitHarian(String(r.cabang), String(r.tanggal));
      const nom = Number(r.nominal_bayar || 0);
      if (String(r.metode_bayar) === 'TRANSFER') {
        if (String(r.cabang) === 'PURWOKERTO') row.setor_transfer += nom;
        else row.tagihan_masuk_transfer += nom;
      } else {
        row.tagihan_masuk_cash += nom;
      }
    }

    for (const r of kasGudangRes.rows) {
      const row = getOrInitHarian(String(r.cabang), String(r.tanggal));
      const kat = String(r.kategori || '');
      const nom = Number(r.nominal || 0);
      if (kat === 'SETOR_CASH') row.setor_cash += nom;
      else if (kat === 'SETOR_TRANSFER') row.setor_transfer += nom;
    }

    for (const r of saldoAktualRes.rows) {
      const row = getOrInitHarian(String(r.cabang), String(r.tanggal));
      row.cash_fisik = Number(r.cash_fisik || 0);
    }

    const kasGudangHarian = Object.values(kasHarianMap).sort((a, b) =>
      a.cabang === b.cabang ? a.tanggal.localeCompare(b.tanggal) : a.cabang.localeCompare(b.cabang)
    );

    return NextResponse.json({
      ok: true,
      bulan,
      generatedAtWib: nowWib.replace('T', ' ').slice(0, 19),
      sheets: {
        REKAP_LAPORAN_BULANAN: laporanBulanan,
        REKAP_KAS_GUDANG_HARIAN: kasGudangHarian,
        REKAP_TAGIHAN_CABANG: tagihanRes.rows,
        REKAP_KAS_PENAMPUNG: kasPenampungRes.rows,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengambil rekap owner';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
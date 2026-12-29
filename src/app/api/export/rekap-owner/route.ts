import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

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

  // Default bulan berjalan (WIB) format YYYY-MM
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const bulan = (searchParams.get('bulan') || nowWib.slice(0, 7)).trim();
  const bulanLike = `${bulan}%`;

  try {
    const [
      terimaRes,
      kirimRes,
      kasGudangRes,
      kasPenampungRes,
      tagihanRes,
      armadaRes,
      payrollRes,
      distribusiRes,
      tagihanBelumLunasRes,
      cashFisikRes,
      saldoAwalRes,
      laporanBulananRes,
    ] = await Promise.all([
      db.execute({
        sql: `
          SELECT
            tgl_masuk AS tanggal,
            cabang,
            COUNT(*) AS total_resi,
            ROUND(SUM(coly), 2) AS total_coly,
            ROUND(SUM(kg), 2) AS total_kg,
            ROUND(SUM(m3), 3) AS total_m3,
            ROUND(SUM(tunai), 0) AS omset_tunai,
            ROUND(SUM(tujuan_nom), 0) AS omset_tujuan,
            ROUND(SUM(va), 0) AS omset_va,
            ROUND(SUM(tunai + tujuan_nom + va), 0) AS omset_total
          FROM manifes_terima
          WHERE tgl_masuk LIKE ?
          GROUP BY tgl_masuk, cabang
          ORDER BY tgl_masuk ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tgl_brg AS tanggal,
            cabang,
            COUNT(*) AS total_resi,
            ROUND(SUM(kg), 2) AS total_kg,
            ROUND(SUM(m3), 3) AS total_m3,
            ROUND(SUM(tunai), 0) AS omset_tunai,
            ROUND(SUM(tujuan_nom), 0) AS omset_tujuan,
            ROUND(SUM(va), 0) AS omset_va,
            ROUND(SUM(tunai + tujuan_nom + va), 0) AS omset_total
          FROM barang_kirim
          WHERE tgl_brg LIKE ?
          GROUP BY tgl_brg, cabang
          ORDER BY tgl_brg ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang,
            jenis,
            kategori,
            ROUND(SUM(nominal), 0) AS total_nominal,
            COUNT(*) AS jumlah_transaksi
          FROM kas_gudang
          WHERE tanggal LIKE ?
          GROUP BY tanggal, cabang, jenis, kategori
          ORDER BY tanggal ASC, cabang ASC, jenis ASC, kategori ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang_terkait AS cabang,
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
      db.execute({
        sql: `
          SELECT
            tgl_lunas AS tanggal,
            cabang,
            sumber,
            metode_bayar,
            COUNT(*) AS jumlah_resi,
            ROUND(SUM(nominal_tagihan), 0) AS total_tagihan,
            ROUND(SUM(nominal_bayar), 0) AS total_bayar
          FROM pelunasan_tagihan
          WHERE tgl_lunas LIKE ?
          GROUP BY tgl_lunas, cabang, sumber, metode_bayar
          ORDER BY tgl_lunas ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang,
            nopol,
            kategori,
            sumber_dana,
            ROUND(SUM(nominal), 0) AS total_biaya
          FROM armada_maintenance
          WHERE tanggal LIKE ?
          GROUP BY tanggal, cabang, nopol, kategori, sumber_dana
          ORDER BY tanggal ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tgl_bayar,
            periode_label,
            cabang,
            lokasi_bayar,
            total_karyawan,
            ROUND(total_gaji_kotor, 0) AS total_gaji_kotor,
            ROUND(total_potongan_kasbon, 0) AS total_potongan_kasbon,
            ROUND(total_gaji_bersih, 0) AS total_gaji_bersih
          FROM gas_payroll_recap
          WHERE tgl_bayar LIKE ?
          ORDER BY tgl_bayar ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang,
            COUNT(*) AS total_resi,
            ROUND(SUM(koli), 2) AS total_koli,
            ROUND(SUM(tunai), 0) AS tunai,
            ROUND(SUM(tujuan_nom), 0) AS tujuan_nom,
            ROUND(SUM(va), 0) AS va,
            ROUND(SUM(bbm), 0) AS total_bbm,
            ROUND(SUM(lb), 0) AS total_lb,
            ROUND(SUM(lain_lain), 0) AS total_lain,
            SUM(CASE WHEN lead_time <= 1 THEN 1 ELSE 0 END) AS lt_1_hari,
            SUM(CASE WHEN lead_time = 2 THEN 1 ELSE 0 END) AS lt_2_hari,
            SUM(CASE WHEN lead_time = 3 THEN 1 ELSE 0 END) AS lt_3_hari,
            SUM(CASE WHEN lead_time >= 4 THEN 1 ELSE 0 END) AS lt_4_plus
          FROM distribusi
          WHERE tanggal LIKE ?
          GROUP BY tanggal, cabang
          ORDER BY tanggal ASC, cabang ASC
        `,
        args: [bulanLike],
      }),
      db.execute({
        sql: `
          SELECT cabang, tanggal, no_resi, penerima AS customer, ROUND(tujuan_nom, 0) AS nominal, 'DISTRIBUSI' AS sumber
          FROM distribusi
          WHERE UPPER(bayar) = 'TAGIHAN' AND substr(tanggal, 1, 7) = ?
          UNION ALL
          SELECT cabang, tanggal, ref_kode AS no_resi, nama AS customer, ROUND(nominal_cash, 0) AS nominal, kategori AS sumber
          FROM saldo_awal_migrasi
          WHERE UPPER(kategori) IN ('TAGIHAN_DISTRIBUSI', 'TAGIHAN_KIRIM')
          ORDER BY tanggal ASC, cabang ASC
        `,
        args: [bulan],
      }).catch(() => ({ rows: [] })),
      // TAB BARU: Cash Fisik (Opname Harian Kas Gudang)
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang,
            ROUND(nominal, 0) AS saldo_cash_fisik,
            updated_by,
            updated_at
          FROM kas_saldo_aktual
          WHERE tanggal LIKE ?
          ORDER BY tanggal ASC, cabang ASC
        `,
        args: [bulanLike],
      }).catch(() => ({ rows: [] })),
      // TAB BARU: Saldo Awal Migrasi
      db.execute({
        sql: `
          SELECT
            tanggal,
            cabang,
            kategori,
            ref_kode,
            nama,
            ROUND(nominal_cash, 0) AS nominal_cash,
            ROUND(nominal_rekening, 0) AS nominal_rekening
          FROM saldo_awal_migrasi
          ORDER BY cabang ASC, kategori ASC
        `,
      }).catch(() => ({ rows: [] })),
      // TAB BARU: Ringkasan Laporan Bulanan per Cabang
      db.execute({
        sql: `
          WITH cabang_list AS (
            SELECT cabang FROM manifes_terima WHERE tgl_masuk LIKE ?
            UNION SELECT cabang FROM barang_kirim WHERE tgl_brg LIKE ?
            UNION SELECT cabang FROM distribusi WHERE tanggal LIKE ?
            UNION SELECT cabang FROM kas_gudang WHERE tanggal LIKE ?
            UNION SELECT cabang_terkait AS cabang FROM kas_penampung WHERE tanggal LIKE ?
            UNION SELECT cabang FROM gas_payroll_recap WHERE tgl_bayar LIKE ?
          )
          SELECT
            ? AS bulan,
            c.cabang,
            COALESCE((SELECT ROUND(SUM(tunai + tujuan_nom + va), 0) FROM manifes_terima WHERE cabang = c.cabang AND tgl_masuk LIKE ?), 0) AS omset_terima,
            COALESCE((SELECT ROUND(SUM(tunai + tujuan_nom + va), 0) FROM barang_kirim WHERE cabang = c.cabang AND tgl_brg LIKE ?), 0) AS omset_kirim,
            COALESCE((SELECT ROUND(SUM(tujuan_nom), 0) FROM distribusi WHERE cabang = c.cabang AND tanggal LIKE ?), 0) AS total_distribusi,
            COALESCE((SELECT ROUND(SUM(bbm), 0) FROM distribusi WHERE cabang = c.cabang AND tanggal LIKE ?), 0) AS total_bbm_dist,
            COALESCE((SELECT ROUND(SUM(nominal), 0) FROM kas_gudang WHERE cabang = c.cabang AND tanggal LIKE ? AND UPPER(kategori) NOT IN ('SETOR_CASH', 'SETOR_TRANSFER', 'PELUNASAN_TAGIHAN')), 0) AS kas_keluar_gudang,
            COALESCE((SELECT ROUND(SUM(nominal), 0) FROM kas_gudang WHERE cabang = c.cabang AND tanggal LIKE ? AND UPPER(kategori) IN ('SETOR_CASH', 'SETOR_TRANSFER')), 0) AS setor_ke_penampung,
            COALESCE((SELECT ROUND(SUM(total_gaji_bersih), 0) FROM gas_payroll_recap WHERE cabang = c.cabang AND tgl_bayar LIKE ?), 0) AS total_payroll
          FROM cabang_list c
          WHERE c.cabang IS NOT NULL AND c.cabang <> ''
          ORDER BY c.cabang ASC
        `,
        args: [
          bulanLike, bulanLike, bulanLike, bulanLike, bulanLike, bulanLike,
          bulan,
          bulanLike, bulanLike, bulanLike, bulanLike, bulanLike, bulanLike, bulanLike,
        ],
      }).catch(() => ({ rows: [] })),
    ]);

    return NextResponse.json({
      ok: true,
      bulan,
      generatedAtWib: nowWib.replace('T', ' ').slice(0, 19),
      sheets: {
        REKAP_LAPORAN_BULANAN: laporanBulananRes.rows,
        REKAP_CASH_FISIK: cashFisikRes.rows,
        REKAP_SALDO_AWAL: saldoAwalRes.rows,
        REKAP_TERIMA: terimaRes.rows,
        REKAP_KIRIM: kirimRes.rows,
        REKAP_DISTRIBUSI_LT: distribusiRes.rows,
        REKAP_KAS_GUDANG: kasGudangRes.rows,
        REKAP_KAS_PENAMPUNG: kasPenampungRes.rows,
        REKAP_TAGIHAN_BELUM_LUNAS: tagihanBelumLunasRes.rows,
        REKAP_TAGIHAN: tagihanRes.rows,
        REKAP_ARMADA: armadaRes.rows,
        REKAP_PAYROLL: payrollRes.rows,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengambil rekap owner';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
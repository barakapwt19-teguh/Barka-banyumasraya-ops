import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import {
  hitungFeeBarangTerima,
  hitungFeeBarangKirim,
  hitungLeadTimeHari,
} from '@/lib/business-rules';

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
  const { searchParams } = new URL(req.url);
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const token = bearerToken || searchParams.get('token') || '';
  const expectedToken = process.env.OWNER_REPORT_TOKEN || '';
  const tokenBuf = Buffer.from(token);
  const expBuf = Buffer.from(expectedToken);
  const validToken =
    expectedToken.length > 0 &&
    tokenBuf.length === expBuf.length &&
    crypto.timingSafeEqual(tokenBuf, expBuf);

  if (!validToken) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized: token tidak valid.' },
      { status: 401 }
    );
  }

  const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const bulan = (searchParams.get('bulan') || nowWib.slice(0, 7)).trim();
  const bulanLike = `${bulan}%`;
  const cabList = [...CABANG_LIST];

  try {
    const bkCols = await getBarangKirimCols();
    const bkTglCol = bkCols?.tglBrg || 'tgl_brg';
    const bkColyCol = bkCols?.colyCol || '0';
    const bkBayarExpr = bkCols?.hasBayar ? 'bayar' : "'LUNAS' AS bayar";

    const [
      distRes,
      krmRes,
      kasRes,
      lunasRes,
      saldoAktualRes,
      saldoAwalRekRes,
      adjDailyRes,
      kasPenampungRes,
      waitingTerimaRes,
      saldoAwalSetoranRes,
      tagihanRes,
    ] = await Promise.all([
      // 1a. Distribusi + join manifes
      db.execute({
        sql: `SELECT d.cabang, d.tanggal, d.no_resi, d.tunai, d.tujuan_nom, d.va, d.bayar, d.bbm, d.lb, d.lain_lain,
                     m.tgl_masuk, m.coly, m.kg, m.m3, m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
              FROM distribusi d
              LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
              WHERE substr(d.tanggal, 1, 7) = ?`,
        args: [bulan],
      }),
      // 1b. Barang Kirim bulan aktif
      bkCols
        ? db.execute({
            sql: `SELECT cabang, ${bkTglCol} AS tanggal, ${bkColyCol} AS coly, kg, m3, tunai, tujuan_nom, va, ${bkBayarExpr}
                  FROM barang_kirim
                  WHERE substr(${bkTglCol}, 1, 7) = ?`,
            args: [bulan],
          })
        : Promise.resolve({ rows: [] }),
      // 1c. Mutasi Kas Gudang
      db.execute({
        sql: `SELECT cabang, tanggal, jenis, kategori, nominal
              FROM kas_gudang
              WHERE substr(tanggal, 1, 7) = ?
                AND UPPER(COALESCE(kategori, '')) <> 'PELUNASAN_TAGIHAN'`,
        args: [bulan],
      }),
      // 2a. Pelunasan Tagihan bulan aktif
      db.execute({
        sql: `SELECT cabang, tgl_lunas, nominal_bayar, metode_bayar
              FROM pelunasan_tagihan
              WHERE substr(tgl_lunas, 1, 7) = ?`,
        args: [bulan],
      }),
      // 2b. Saldo Aktual Cash Fisik Harian
      db
        .execute({
          sql: `SELECT UPPER(cabang) AS cabang, substr(tanggal, 1, 10) AS tanggal, ROUND(COALESCE(nominal, 0), 0) AS cash_fisik
                FROM kas_saldo_aktual
                WHERE substr(tanggal, 1, 7) = ?`,
          args: [bulan],
        })
        .catch(() => ({ rows: [] })),
      // 1d. Saldo Awal Rekening Kas Gudang per cabang
      db
        .execute({
          sql: `SELECT UPPER(cabang) AS cabang, ROUND(SUM(nominal_rekening), 0) AS saldo_awal_rek
                FROM saldo_awal_migrasi
                WHERE UPPER(kategori) = 'KAS_GUDANG'
                GROUP BY UPPER(cabang)`,
        })
        .catch(() => ({ rows: [] })),
      // 1e. Penyesuaian Harian Laporan Bulanan
      db
        .execute({
          sql: `SELECT cabang, tanggal, nominal FROM laporan_penyesuaian_harian WHERE substr(tanggal, 1, 7) = ?`,
          args: [bulan],
        })
        .catch(() => ({ rows: [] })),
      // 5. Kas Penampung (seluruh komponen)
      db.execute({
        sql: `SELECT tanggal, UPPER(cabang_terkait) AS cabang, jenis, kategori, COALESCE(UPPER(metode), 'TRANSFER') AS metode, uraian, ROUND(nominal, 0) AS nominal, admin
              FROM kas_penampung
              WHERE tanggal LIKE ?
              ORDER BY tanggal ASC, id ASC`,
        args: [bulanLike],
      }),
      // 2 (tab terpisah). Total Barang Terima Belum Terkirim (Waiting List) per cabang
      db.execute({
        sql: `SELECT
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
              ORDER BY UPPER(m.cabang) ASC`,
      }),
      // Estimasi Setoran 4 Hari Terakhir dari saldo_awal_migrasi
      db
        .execute({
          sql: `SELECT UPPER(cabang) AS cabang, substr(tanggal, 1, 10) AS tanggal, ROUND(COALESCE(nominal_cash, 0), 0) AS nominal_cash
                FROM saldo_awal_migrasi
                WHERE UPPER(kategori) = 'SETORAN_4HARI' AND substr(tanggal, 1, 7) = ?`,
          args: [bulan],
        })
        .catch(() => ({ rows: [] })),
      // 4. Total Tagihan Belum Lunas per Cabang (Distribusi + Barang Kirim + Saldo Awal)
      db
        .execute({
          sql: `SELECT cabang, ROUND(SUM(nominal), 0) AS total_tagihan, COUNT(*) AS jumlah_item
                FROM (
                  SELECT UPPER(cabang) AS cabang, tujuan_nom AS nominal
                  FROM distribusi
                  WHERE UPPER(bayar) = 'TAGIHAN' AND substr(tanggal, 1, 7) = ?
                  UNION ALL
                  SELECT UPPER(cabang) AS cabang, tunai AS nominal
                  FROM barang_kirim
                  WHERE ${bkCols?.hasBayar ? "UPPER(bayar) = 'TAGIHAN'" : '1 = 0'} AND substr(${bkTglCol}, 1, 7) = ?
                  UNION ALL
                  SELECT UPPER(cabang) AS cabang, nominal_cash AS nominal
                  FROM saldo_awal_migrasi
                  WHERE UPPER(kategori) IN ('TAGIHAN_DISTRIBUSI', 'TAGIHAN_KIRIM')
                )
                GROUP BY cabang
                ORDER BY cabang ASC`,
          args: [bulan, bulan],
        })
        .catch(() => ({ rows: [] })),
    ]);

    // --- 1. Susun kerangka REKAP_LAPORAN_BULANAN ---
    const rekapMap: Record<string, any> = {};
    const transferMasukCabMap: Record<string, number> = {};
    const saldoAwalRekMap: Record<string, number> = {};

    for (const r of saldoAwalRekRes.rows) {
      saldoAwalRekMap[String(r.cabang || '').toUpperCase()] = Number(r.saldo_awal_rek || 0);
    }

    cabList.forEach((c) => {
      rekapMap[c] = {
        bulan,
        cabang: c,
        resi_terima_selesai: 0,
        kg_terima: 0,
        total_lt: 0,
        rata_lt: 0,
        fee_terima: 0,
        omset_terima: 0,
        setoran_distribusi: 0,
        resi_kirim: 0,
        kg_kirim: 0,
        omset_kirim: 0,
        fee_kirim: 0,
        tunai_kirim: 0,
        penyesuaian_nominal: 0,
        kewajiban_setor: 0,
        setor_transfer: 0,
        setor_cash: 0,
        pengeluaran_kas: 0,
        saldo_rekening_cabang: 0,
      };
      transferMasukCabMap[c] = 0;
    });

    // --- 2. Kerangka REKAP_KAS_GUDANG_HARIAN & REKAP_LAPORAN_HARIAN (WAJIB DI ATAS LOOP) ---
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
          lokalan_tunai: 0,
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

    const laporanHarianMap: Record<string, any> = {};
    const getOrInitLapHarian = (cab: string, tgl: string) => {
      const key = `${cab}|${tgl}`;
      if (!laporanHarianMap[key]) {
        laporanHarianMap[key] = {
          cabang: cab,
          tanggal: tgl,
          terima_tunai: 0,
          terima_tujuan: 0,
          terima_va: 0,
          terima_total: 0,
          kirim_tunai: 0,
          kirim_tujuan: 0,
          kirim_va: 0,
          kirim_total: 0,
          fee_terima: 0,
          fee_kirim: 0,
          penyesuaian_nominal: 0,
          kewajiban_setor: 0,
          estimasi_setor_h4: 0,
          setor_pusat_transfer: 0,
        };
      }
      return laporanHarianMap[key];
    };

    for (const c of cabList) {
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${bulan}-${String(d).padStart(2, '0')}`;
        getOrInitHarian(c, iso);
        getOrInitLapHarian(c, iso);
      }
    }

    // A. Distribusi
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
      const bbm = Number(r.bbm || 0);
      const lb = Number(r.lb || 0);
      const lain = Number(r.lain_lain || 0);

      let feeT = 0;
      let lt = 1;
      if (tglMasuk) {
        lt = hitungLeadTimeHari(tglMasuk, tglKirim);
        feeT = hitungFeeBarangTerima(kg, m3, lt, String(r.no_resi || ''));
      }

      const lh = getOrInitLapHarian(c, tglKirim);
      lh.terima_tunai += tunai;
      lh.terima_tujuan += tujuan;
      lh.terima_va += va;
      lh.terima_total += tunai + tujuan + va;
      lh.fee_terima += feeT;
      lh.kewajiban_setor += tujuan - feeT;

      const lunas = bayar === 'LUNAS' ? tujuan : 0;
      const netSetoran = lunas - bbm + lb + lain;

      if (rekapMap[c]) {
        const row = rekapMap[c];
        row.resi_terima_selesai += 1;
        row.kg_terima += beratEq;
        row.total_lt += lt;
        row.fee_terima += feeT;
        row.omset_terima += tunai + tujuan + va;
        row.kewajiban_setor += tujuan - feeT;
        row.setoran_distribusi += netSetoran;
      }

      if (bayar === 'TRANSFER' && c !== 'PURWOKERTO') {
        transferMasukCabMap[c] = (transferMasukCabMap[c] || 0) + tujuan;
      }

      const h = getOrInitHarian(c, tglKirim);
      h.setoran_msk += lunas;
      h.bbm += bbm;
      h.lb += lb;
      h.total_setoran += netSetoran;
      if (bayar === 'TAGIHAN') h.tagihan_dist_kirim += tujuan;
      if (bayar === 'TRANSFER' && c === 'PURWOKERTO') h.setor_transfer += tujuan;
    });

    // B. Barang Kirim
    krmRes.rows.forEach((r) => {
      const c = String(r.cabang || '').toUpperCase();
      const tgl = String(r.tanggal || '').slice(0, 10);
      const kg = Number(r.kg || 0);
      const m3 = Number(r.m3 || 0);
      const tunai = Number(r.tunai || 0);
      const tujuan = Number(r.tujuan_nom || 0);
      const va = Number(r.va || 0);
      const bayar = String(r.bayar || 'LUNAS').toUpperCase();
      const feeK = hitungFeeBarangKirim(kg, m3);

      const lh = getOrInitLapHarian(c, tgl);
      lh.kirim_tunai += tunai;
      lh.kirim_tujuan += tujuan;
      lh.kirim_va += va;
      lh.kirim_total += tunai + tujuan + va;
      lh.fee_kirim += feeK;
      lh.kewajiban_setor += tunai - feeK;

      if (rekapMap[c]) {
        const row = rekapMap[c];
        row.resi_kirim += 1;
        row.kg_kirim += kg + m3 * 250;
        row.tunai_kirim += tunai;
        row.omset_kirim += tunai + tujuan + va;
        row.fee_kirim += feeK;
        row.kewajiban_setor += tunai - feeK;
      }

      if (bayar === 'TRANSFER' && c !== 'PURWOKERTO') {
        transferMasukCabMap[c] = (transferMasukCabMap[c] || 0) + tunai;
      }

      const h = getOrInitHarian(c, tgl);
      if (bayar === 'LUNAS') h.lokalan_tunai += tunai;
      else if (bayar === 'TAGIHAN') h.tagihan_dist_kirim += tunai;
      else if (bayar === 'TRANSFER' && c === 'PURWOKERTO') h.setor_transfer += tunai;
    });

    // C. Penyesuaian Harian
    adjDailyRes.rows.forEach((r) => {
      const c = String(r.cabang || '').toUpperCase();
      const nom = Number(r.nominal || 0);
      if (rekapMap[c]) {
        rekapMap[c].penyesuaian_nominal += nom;
        rekapMap[c].kewajiban_setor += nom;
      }
      const tgl = String(r.tanggal || '').slice(0, 10);
      const lh = getOrInitLapHarian(c, tgl);
      lh.penyesuaian_nominal += nom;
      lh.kewajiban_setor += nom;
    });

    // D. Kas Gudang (Setor Cash, Setor Transfer, Pengeluaran)
    const setorTransferAdminCabMap: Record<string, number> = {};
    kasRes.rows.forEach((r) => {
      const c = String(r.cabang || '').toUpperCase();
      const tgl = String(r.tanggal || '').slice(0, 10);
      const jenis = String(r.jenis || '').toUpperCase();
      const kat = String(r.kategori || '').toUpperCase();
      const nom = Number(r.nominal || 0);

      if (rekapMap[c]) {
        if (kat === 'SETOR_CASH') rekapMap[c].setor_cash += nom;
        else if (kat === 'SETOR_TRANSFER') {
          setorTransferAdminCabMap[c] = (setorTransferAdminCabMap[c] || 0) + nom;
        } else if (jenis === 'KELUAR') rekapMap[c].pengeluaran_kas += nom;
      }

      const h = getOrInitHarian(c, tgl);
      if (kat === 'SETOR_CASH') h.setor_cash += nom;
      else if (kat === 'SETOR_TRANSFER') h.setor_transfer += nom;
    });

    // E. Pelunasan Tagihan
    lunasRes.rows.forEach((r) => {
      const c = String(r.cabang || '').toUpperCase();
      const tgl = String(r.tgl_lunas || '').slice(0, 10);
      const nom = Number(r.nominal_bayar || 0);
      const metode = String(r.metode_bayar || 'TUNAI').toUpperCase();

      const h = getOrInitHarian(c, tgl);
      if (metode === 'TRANSFER') {
        if (c === 'PURWOKERTO') {
          h.setor_transfer += nom;
        } else {
          transferMasukCabMap[c] = (transferMasukCabMap[c] || 0) + nom;
          h.tagihan_masuk_transfer += nom;
        }
      } else {
        h.tagihan_masuk_cash += nom;
      }
    });

    // F. Setor Pusat (Transfer) dari Kas Penampung
    kasPenampungRes.rows.forEach((r) => {
      if (String(r.kategori || '').toUpperCase() === 'SETOR_PUSAT') {
        const cabTerkait = String(r.cabang || 'ALL').toUpperCase();
        const tgl = String(r.tanggal || '').slice(0, 10);
        const nom = Number(r.nominal || 0);
        if (rekapMap[cabTerkait]) rekapMap[cabTerkait].setor_transfer += nom;
        if (cabTerkait !== 'ALL') {
          getOrInitLapHarian(cabTerkait, tgl).setor_pusat_transfer += nom;
        }
      }
    });

    // G. Cash Fisik
    saldoAktualRes.rows.forEach((r) => {
      const h = getOrInitHarian(String(r.cabang || ''), String(r.tanggal || ''));
      h.cash_fisik = Number(r.cash_fisik || 0);
    });

    const laporanBulanan = Object.values(rekapMap).map((x: any) => {
      const c = String(x.cabang);
      const saldoRek =
        c === 'PURWOKERTO'
          ? 0
          : Math.max(
              0,
              (saldoAwalRekMap[c] || 0) +
                (transferMasukCabMap[c] || 0) -
                (setorTransferAdminCabMap[c] || 0)
            );
      return {
        bulan: x.bulan,
        cabang: c,
        resi_terima_selesai: x.resi_terima_selesai,
        kg_terima: Math.round(x.kg_terima * 100) / 100,
        rata_lt:
          x.resi_terima_selesai > 0
            ? Number((x.total_lt / x.resi_terima_selesai).toFixed(2))
            : 0,
        fee_terima: Math.round(x.fee_terima),
        omset_terima: Math.round(x.omset_terima),
        setoran_distribusi: Math.round(x.setoran_distribusi),
        resi_kirim: x.resi_kirim,
        kg_kirim: Math.round(x.kg_kirim * 100) / 100,
        omset_kirim: Math.round(x.omset_kirim),
        fee_kirim: Math.round(x.fee_kirim),
        tunai_kirim: Math.round(x.tunai_kirim),
        penyesuaian_nominal: Math.round(x.penyesuaian_nominal),
        kewajiban_setor: Math.round(x.kewajiban_setor),
        setor_transfer: Math.round(x.setor_transfer),
        setor_cash: Math.round(x.setor_cash),
        pengeluaran_kas: Math.round(x.pengeluaran_kas),
        saldo_rekening_cabang: Math.round(saldoRek),
      };
    });

    const laporanHarian: any[] = [];
    for (const c of cabList) {
      const rowsCab = Object.values(laporanHarianMap)
        .filter((x: any) => x.cabang === c)
        .sort((a: any, b: any) => a.tanggal.localeCompare(b.tanggal));

      for (let i = 0; i < rowsCab.length; i++) {
        if (i >= 4) {
          rowsCab[i].estimasi_setor_h4 = Math.round(rowsCab[i - 4].kewajiban_setor);
        }
      }

      for (const sa of saldoAwalSetoranRes.rows) {
        if (String(sa.cabang || '') === c) {
          const target = rowsCab.find((x: any) => x.tanggal === String(sa.tanggal || ''));
          if (target) target.estimasi_setor_h4 += Number(sa.nominal_cash || 0);
        }
      }

      laporanHarian.push(...rowsCab);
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
        REKAP_WAITING_TERIMA: waitingTerimaRes.rows,
        REKAP_KAS_GUDANG_HARIAN: kasGudangHarian,
        REKAP_TAGIHAN_CABANG: tagihanRes.rows,
        REKAP_KAS_PENAMPUNG: kasPenampungRes.rows,
        REKAP_LAPORAN_HARIAN: laporanHarian,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengambil rekap owner';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { hitungLeadTimeHari } from '@/lib/business-rules';

async function getTableCols(tableName: string) {
  try {
    const info = await db.execute(`PRAGMA table_info(${tableName})`);
    return new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
  } catch {
    return new Set<string>();
  }
}

export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
    const todayISO = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const bulanISO = todayISO.slice(0, 7);

    // Filter periode Lead Time: TODAY | MONTH | RANGE
    const ltMode = String(searchParams.get('ltMode') || 'MONTH').toUpperCase();
    const ltStart = String(searchParams.get('ltStart') || todayISO).slice(0, 10);
    const ltEnd = String(searchParams.get('ltEnd') || todayISO).slice(0, 10);

    const cabArgs = cab === 'ALL' ? [] : [cab];
    const mtCols = await getTableCols('manifes_terima');
    const distCols = await getTableCols('distribusi');

    const pickCol = (cols: Set<string>, candidates: string[], fallback = '0') => {
      for (const c of candidates) {
        if (cols.has(c)) return c;
      }
      return fallback;
    };

    const mtTglCol = pickCol(mtCols, ['tgl_masuk', 'tanggal', 'tgl'], "''");
    const mtResiCol = pickCol(mtCols, ['no_resi', 'resi'], 'no_resi');
    const mtColyCol = pickCol(mtCols, ['coly', 'koli']);
    const mtKgCol = pickCol(mtCols, ['kg', 'berat']);
    const mtM3Col = pickCol(mtCols, ['m3', 'kubikasi']);

    const distTglCol = pickCol(distCols, ['tanggal', 'tgl_kirim', 'tgl'], "''");
    const distResiCol = pickCol(distCols, ['no_resi', 'resi'], 'no_resi');
    const distKoliCol = pickCol(distCols, ['koli', 'coly']);
    const distLtCol = pickCol(distCols, ['lead_time', 'leadtime'], '');

    // 1. WAITING LIST BARANG TERIMA (Belum Terkirim / Belum Distribusi)
    const waitSql =
      cab === 'ALL'
        ? `SELECT m.${mtTglCol} AS tgl_masuk,
                  ${mtColyCol !== '0' ? `m.${mtColyCol}` : '0'} AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM manifes_terima m
           LEFT JOIN distribusi d ON m.${mtResiCol} = d.${distResiCol}
           WHERE d.${distResiCol} IS NULL`
        : `SELECT m.${mtTglCol} AS tgl_masuk,
                  ${mtColyCol !== '0' ? `m.${mtColyCol}` : '0'} AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM manifes_terima m
           LEFT JOIN distribusi d ON m.${mtResiCol} = d.${distResiCol}
           WHERE d.${distResiCol} IS NULL AND m.cabang = ?`;
    const waitRes = await db.execute({ sql: waitSql, args: cabArgs });

    const waitingResi = waitRes.rows.length;
    let waitingColy = 0;
    let waitingKg = 0;
    let waitingM3 = 0;
    let waiting2Hari = 0;
    let waiting3Hari = 0;
    let waiting4PlusHari = 0;

    waitRes.rows.forEach((r) => {
      const umur = hitungLeadTimeHari(String(r.tgl_masuk || ''), todayISO);
      if (umur === 2) waiting2Hari += 1;
      else if (umur === 3) waiting3Hari += 1;
      else if (umur >= 4) waiting4PlusHari += 1;

      waitingColy += Number(r.coly || 0);
      waitingKg += Number(r.kg || 0);
      waitingM3 += Number(r.m3 || 0);
    });

    // 2. BARANG MASUK (TERIMA) HARI INI & BULAN INI (VOLUME OPERASIONAL)
    const terimaSql =
      cab === 'ALL'
        ? `SELECT
             COUNT(*) AS resi_bulan,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN 1 ELSE 0 END), 0) AS resi_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtColyCol} ELSE 0 END), 0) AS coly_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtKgCol} ELSE 0 END), 0) AS kg_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtM3Col} ELSE 0 END), 0) AS m3_hari_ini
           FROM manifes_terima
           WHERE substr(${mtTglCol}, 1, 7) = ?`
        : `SELECT
             COUNT(*) AS resi_bulan,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN 1 ELSE 0 END), 0) AS resi_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtColyCol} ELSE 0 END), 0) AS coly_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtKgCol} ELSE 0 END), 0) AS kg_hari_ini,
             COALESCE(SUM(CASE WHEN ${mtTglCol} = ? THEN ${mtM3Col} ELSE 0 END), 0) AS m3_hari_ini
           FROM manifes_terima
           WHERE cabang = ? AND substr(${mtTglCol}, 1, 7) = ?`;

    const terimaRes = await db.execute({
      sql: terimaSql,
      args:
        cab === 'ALL'
          ? [todayISO, todayISO, todayISO, todayISO, bulanISO]
          : [todayISO, todayISO, todayISO, todayISO, cab, bulanISO],
    });
    const trRow = terimaRes.rows[0] || {};
    const terimaHariIni = {
      resi: Number(trRow.resi_hari_ini || 0),
      coly: Number(trRow.coly_hari_ini || 0),
      kg: Number(trRow.kg_hari_ini || 0),
      m3: Number(trRow.m3_hari_ini || 0),
      resiBulan: Number(trRow.resi_bulan || 0),
    };

    // 3. PERFORMA DISTRIBUSI HARI INI (VOLUME & KETEPATAN HARI INI)
    const distTodaySql =
      cab === 'ALL'
        ? `SELECT d.${distTglCol} AS tanggal,
                  m.${mtTglCol} AS tgl_masuk,
                  ${distLtCol ? `d.${distLtCol}` : 'NULL'} AS lead_time,
                  COALESCE(NULLIF(m.${mtColyCol}, 0), ${distKoliCol !== '0' ? `d.${distKoliCol}` : '0'}, 0) AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM distribusi d
           LEFT JOIN manifes_terima m ON d.${distResiCol} = m.${mtResiCol}
           WHERE d.${distTglCol} = ?`
        : `SELECT d.${distTglCol} AS tanggal,
                  m.${mtTglCol} AS tgl_masuk,
                  ${distLtCol ? `d.${distLtCol}` : 'NULL'} AS lead_time,
                  COALESCE(NULLIF(m.${mtColyCol}, 0), ${distKoliCol !== '0' ? `d.${distKoliCol}` : '0'}, 0) AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM distribusi d
           LEFT JOIN manifes_terima m ON d.${distResiCol} = m.${mtResiCol}
           WHERE d.cabang = ? AND d.${distTglCol} = ?`;

    const distTodayRes = await db.execute({
      sql: distTodaySql,
      args: cab === 'ALL' ? [todayISO] : [cab, todayISO],
    });

    let distTodayColy = 0;
    let distTodayKg = 0;
    let distTodayM3 = 0;
    let distTodayOnTime = 0;

    distTodayRes.rows.forEach((r) => {
      distTodayColy += Number(r.coly || 0);
      distTodayKg += Number(r.kg || 0);
      distTodayM3 += Number(r.m3 || 0);

      const rawLt = r.lead_time;
      const hasLt =
        rawLt !== null &&
        rawLt !== undefined &&
        String(rawLt).trim() !== '' &&
        !isNaN(Number(rawLt)) &&
        Number(rawLt) >= 0;

      const lt = hasLt
        ? Number(rawLt)
        : hitungLeadTimeHari(String(r.tgl_masuk || r.tanggal || ''), String(r.tanggal || ''));

      if (lt <= 3) distTodayOnTime += 1;
    });

    const distTodayResi = distTodayRes.rows.length;
    const distribusiHariIni = {
      resi: distTodayResi,
      coly: distTodayColy,
      kg: distTodayKg,
      m3: distTodayM3,
      onTimeResi: distTodayOnTime,
      slaPersen: distTodayResi > 0 ? Math.round((distTodayOnTime / distTodayResi) * 1000) / 10 : 0,
    };

    // 4. PERFORMA LEAD TIME DISTRIBUSI (SESUAI FILTER: HARI INI / BULAN INI / RENTANG TANGGAL)
    let whereDateClause = `substr(d.${distTglCol}, 1, 7) = ?`;
    let dateArgs: string[] = [bulanISO];
    let periodLabel = `Bulan ${bulanISO}`;

    if (ltMode === 'TODAY') {
      whereDateClause = `d.${distTglCol} = ?`;
      dateArgs = [todayISO];
      periodLabel = `Hari Ini (${todayISO})`;
    } else if (ltMode === 'RANGE') {
      const startOk = ltStart <= ltEnd ? ltStart : ltEnd;
      const endOk = ltStart <= ltEnd ? ltEnd : ltStart;
      whereDateClause = `d.${distTglCol} >= ? AND d.${distTglCol} <= ?`;
      dateArgs = [startOk, endOk];
      periodLabel = `${startOk} s/d ${endOk}`;
    }

    const distLtSql =
      cab === 'ALL'
        ? `SELECT d.${distTglCol} AS tanggal,
                  m.${mtTglCol} AS tgl_masuk,
                  ${distLtCol ? `d.${distLtCol}` : 'NULL'} AS lead_time,
                  COALESCE(NULLIF(m.${mtColyCol}, 0), ${distKoliCol !== '0' ? `d.${distKoliCol}` : '0'}, 0) AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM distribusi d
           LEFT JOIN manifes_terima m ON d.${distResiCol} = m.${mtResiCol}
           WHERE ${whereDateClause}`
        : `SELECT d.${distTglCol} AS tanggal,
                  m.${mtTglCol} AS tgl_masuk,
                  ${distLtCol ? `d.${distLtCol}` : 'NULL'} AS lead_time,
                  COALESCE(NULLIF(m.${mtColyCol}, 0), ${distKoliCol !== '0' ? `d.${distKoliCol}` : '0'}, 0) AS coly,
                  ${mtKgCol !== '0' ? `m.${mtKgCol}` : '0'} AS kg,
                  ${mtM3Col !== '0' ? `m.${mtM3Col}` : '0'} AS m3
           FROM distribusi d
           LEFT JOIN manifes_terima m ON d.${distResiCol} = m.${mtResiCol}
           WHERE d.cabang = ? AND ${whereDateClause}`;

    const distLtRes = await db.execute({
      sql: distLtSql,
      args: cab === 'ALL' ? dateArgs : [cab, ...dateArgs],
    });

    const buckets = [
      { key: 'H1', label: 'H+1 (1 Hari)', desc: 'Sangat Cepat', resi: 0, coly: 0, kg: 0, m3: 0 },
      { key: 'H2', label: 'H+2 (2 Hari)', desc: 'Tepat Waktu Standar', resi: 0, coly: 0, kg: 0, m3: 0 },
      { key: 'H3', label: 'H+3 (3 Hari)', desc: 'Batas Akhir Pengiriman Normal', resi: 0, coly: 0, kg: 0, m3: 0 },
      { key: 'H4', label: 'H+4 (4 Hari)', desc: 'Terlambat 1 Hari', resi: 0, coly: 0, kg: 0, m3: 0 },
      { key: 'H5_PLUS', label: '> H+4 (5+ Hari)', desc: 'Over Lead Time', resi: 0, coly: 0, kg: 0, m3: 0 },
    ];

    let totalTerkirimBulan = 0;
    let totalHariLt = 0;
    let countLtValid = 0;

    distLtRes.rows.forEach((r) => {
      totalTerkirimBulan += 1;
      const tglMasuk = String(r.tgl_masuk || r.tanggal || '');
      const tglKirim = String(r.tanggal || '');

      const rawLt = r.lead_time;
      const hasLt =
        rawLt !== null &&
        rawLt !== undefined &&
        String(rawLt).trim() !== '' &&
        !isNaN(Number(rawLt)) &&
        Number(rawLt) >= 0;

      const lt = hasLt
        ? Number(rawLt)
        : hitungLeadTimeHari(tglMasuk, tglKirim);

      if (hasLt || (tglMasuk && tglKirim)) {
        totalHariLt += Math.max(0, lt);
        countLtValid += 1;
      }

      let idx = 0;
      if (lt <= 1) idx = 0;
      else if (lt === 2) idx = 1;
      else if (lt === 3) idx = 2;
      else if (lt === 4) idx = 3;
      else idx = 4;

      buckets[idx].resi += 1;
      buckets[idx].coly += Number(r.coly || 0);
      buckets[idx].kg += Number(r.kg || 0);
      buckets[idx].m3 += Number(r.m3 || 0);
    });

    const leadTimeStats = buckets.map((b) => ({
      ...b,
      persen: totalTerkirimBulan > 0 ? Math.round((b.resi / totalTerkirimBulan) * 1000) / 10 : 0,
    }));

    const onTimeCount = buckets[0].resi + buckets[1].resi + buckets[2].resi;
    const slaPersen =
      totalTerkirimBulan > 0 ? Math.round((onTimeCount / totalTerkirimBulan) * 1000) / 10 : 0;
    const avgLeadTime =
      countLtValid > 0 ? Math.round((totalHariLt / countLtValid) * 10) / 10 : 0;

    // 5. PENGINGAT JADWAL ARMADA (PAJAK TAHUNAN, 5 TAHUNAN, KIR, SERVIS)
    const armadaAlerts: {
      nopol: string;
      cabang: string;
      jenis: string;
      tanggal: string;
      sisaHari: number;
      status: 'TERLEWAT' | 'MENDESAK' | 'SEGERA';
    }[] = [];

    let armadaTable = 'armada';
    let armadaCols = await getTableCols('armada');
    if (armadaCols.size === 0) {
      armadaTable = 'master_armada';
      armadaCols = await getTableCols('master_armada');
    }

    if (armadaCols.size > 0) {
      const aNopol = pickCol(armadaCols, ['nopol', 'no_pol', 'plat'], "''");
      const aCab = pickCol(armadaCols, ['cabang'], "''");
      const aPajak1 = pickCol(
        armadaCols,
        ['tgl_pajak', 'tgl_pajak_tahunan', 'pajak_tahunan', 'jatuh_tempo_pajak', 'pajak'],
        'NULL'
      );
      const aPajak5 = pickCol(
        armadaCols,
        ['tgl_stnk', 'tgl_pajak_5th', 'pajak_5_tahunan', 'stnk'],
        'NULL'
      );
      const aKir = pickCol(
        armadaCols,
        ['tgl_kir', 'kir', 'jatuh_tempo_kir'],
        'NULL'
      );
      const aServis = pickCol(
        armadaCols,
        ['tgl_servis_berkala', 'tgl_servis', 'tgl_oli', 'servis_berikutnya', 'next_servis'],
        'NULL'
      );

      const armadaRes = await db
        .execute({
          sql: `SELECT ${aNopol} AS nopol, ${aCab} AS cabang,
                       ${aPajak1} AS tgl_pajak_tahunan,
                       ${aPajak5} AS tgl_pajak_5th,
                       ${aKir} AS tgl_kir,
                       ${aServis} AS tgl_servis_berkala
                FROM ${armadaTable}
                ${cab === 'ALL' ? '' : `WHERE ${aCab} = ?`}`,
          args: cabArgs,
        })
        .catch(() => ({ rows: [] }));

      const todayMs = new Date(todayISO).getTime();

      for (const a of armadaRes.rows) {
        const cekList = [
          { jenis: 'PAJAK TAHUNAN', tgl: a.tgl_pajak_tahunan },
          { jenis: 'PAJAK 5 TAHUNAN', tgl: a.tgl_pajak_5th },
          { jenis: 'KIR', tgl: a.tgl_kir },
          { jenis: 'SERVIS BERKALA', tgl: a.tgl_servis_berkala },
        ];

        for (const c of cekList) {
          if (!c.tgl) continue;
          const tglStr = String(c.tgl).slice(0, 10);
          const dueMs = new Date(tglStr).getTime();
          if (Number.isNaN(dueMs)) continue;

          const sisaHari = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
          if (sisaHari <= 30) {
            armadaAlerts.push({
              nopol: String(a.nopol || '-').toUpperCase(),
              cabang: String(a.cabang || '').toUpperCase(),
              jenis: c.jenis,
              tanggal: tglStr,
              sisaHari,
              status: sisaHari < 0 ? 'TERLEWAT' : sisaHari <= 7 ? 'MENDESAK' : 'SEGERA',
            });
          }
        }
      }

      armadaAlerts.sort((x, y) => x.sisaHari - y.sisaHari);
    }

    return NextResponse.json({
      ok: true,
      todayISO,
      bulanISO,
      armadaAlerts,
      kpi: {
        waitingResi,
        waitingColy,
        waitingKg,
        waitingM3,
        waiting2Hari,
        waiting3Hari,
        waiting4PlusHari,
        terimaHariIni,
        distribusiHariIni,
        leadTime: {
          periodLabel,
          totalTerkirimBulan,
          slaPersen,
          avgLeadTime,
          buckets: leadTimeStats,
        },
      },
    });
  } catch (err) {
    console.error('Error /api/dashboard:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
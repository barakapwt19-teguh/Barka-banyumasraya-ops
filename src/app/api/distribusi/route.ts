import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import {
  formatDateID,
  getPersenFeeLeadTime,
  hitungFeeBarangTerima,
  hitungLeadTimeHari,
  normalizeDateISO,
  parseNum,
} from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

let distIndexesReady = false;

async function ensureDistIndexes() {
  if (distIndexesReady) return;
  try {
    await db.batch(
      [
        `CREATE INDEX IF NOT EXISTS idx_dist_cab_tgl ON distribusi(cabang, tanggal)`,
        `CREATE INDEX IF NOT EXISTS idx_dist_resi ON distribusi(no_resi)`,
        `CREATE INDEX IF NOT EXISTS idx_manifes_resi ON manifes_terima(no_resi)`,
      ],
      'write'
    );
  } catch {
    // Abaikan jika index sudah ada
  } finally {
    distIndexesReady = true;
  }
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureDistIndexes();

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const startDate = normalizeDateISO(searchParams.get('startDate'));
  const endDate = normalizeDateISO(searchParams.get('endDate'));
  const q = String(searchParams.get('q') || '').trim().toUpperCase();
  const requireFilter = searchParams.get('requireFilter') === '1';
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const pageSize = Math.min(200, Math.max(10, Number(searchParams.get('pageSize') || 50)));

  const sql =
    cab === 'ALL'
      ? `SELECT d.*, m.tgl_masuk, m.kg, m.m3, m.penerima AS penerima_manifes, m.pengirim AS pengirim_manifes,
                m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
         FROM distribusi d
         LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
         ORDER BY d.tanggal DESC, d.id DESC`
      : `SELECT d.*, m.tgl_masuk, m.kg, m.m3, m.penerima AS penerima_manifes, m.pengirim AS pengirim_manifes,
                m.tunai AS m_tunai, m.tujuan_nom AS m_tujuan, m.va AS m_va
         FROM distribusi d
         LEFT JOIN manifes_terima m ON d.no_resi = m.no_resi
         WHERE d.cabang = ?
         ORDER BY d.tanggal DESC, d.id DESC`;

  const result = await db.execute({
    sql,
    args: cab === 'ALL' ? [] : [cab],
  });

  const allItems: any[] = [];
  const suratMap: Record<string, any> = {};
  const sopirMap: Record<string, any> = {};

  result.rows.forEach((r) => {
    const tglKirimISO = String(r.tanggal || '').slice(0, 10);
    const tglKirimID = formatDateID(tglKirimISO);
    const tglMasukISO = String(r.tgl_masuk || '').slice(0, 10);
    const tglMasukID = tglMasukISO ? formatDateID(tglMasukISO) : '-';

    const resi = String(r.no_resi || '');
    const hasManifes = Boolean(tglMasukISO);
    const rawLtInput = r.lead_time;
    const hasLtInput =
      rawLtInput !== null &&
      rawLtInput !== undefined &&
      String(rawLtInput).trim() !== '' &&
      !isNaN(Number(rawLtInput)) &&
      Number(rawLtInput) >= 0;

    const ltHitung = hasLtInput
      ? Number(rawLtInput)
      : hasManifes
        ? hitungLeadTimeHari(tglMasukISO, tglKirimISO)
        : 1;
    const pctFee = hasManifes ? Math.round(getPersenFeeLeadTime(ltHitung) * 100) : 0;
    const feeTerima = hasManifes
      ? hitungFeeBarangTerima(Number(r.kg || 0), Number(r.m3 || 0), ltHitung, resi)
      : 0;

    const tunaiNom = Number(r.tunai || r.m_tunai || 0);
    const tujuanNom = Number(r.tujuan_nom || r.m_tujuan || 0);
    const vaNom = Number(r.va || r.m_va || 0);
    const bayar = String(r.bayar || '').toUpperCase();
    const bbm = Number(r.bbm || 0);
    const lb = Number(r.lb || 0);
    const lainLain = Number(r.lain_lain || 0);
    const sopir = String(r.sopir || 'TANPA SOPIR').toUpperCase();
    const noSurat = String(r.no_surat || '');

    const item = {
      id: Number(r.id),
      cabang: String(r.cabang),
      noSurat,
      tglMasuk: tglMasukID,
      tanggal: tglKirimID,
      tanggalISO: tglKirimISO,
      resi,
      pengirim: String(r.pengirim_manifes || r.pengirim || ''),
      penerima: String(r.penerima_manifes || r.penerima || ''),
      tujuanArea: String(r.tujuan_area || ''),
      koli: Number(r.koli || 0),
      kg: Number(r.kg || 0),
      m3: Number(r.m3 || 0),
      muat: String(r.muat || ''),
      tunai: tunaiNom,
      tujuanNominal: tujuanNom,
      va: vaNom,
      penerimaAktual: String(r.penerima_aktual || ''),
      ltHitung,
      persenFee: pctFee,
      feeTerima,
      area: String(r.area || ''),
      bayar,
      lainLain,
      ketDist: String(r.ket_dist || ''),
      sopir,
      kenek: String(r.kenek || ''),
      admin: String(r.admin || ''),
      bbm,
      lb,
    };
    allItems.push(item);

    // 1. Kelompokkan per Surat Jalan
    if (!suratMap[noSurat]) {
      suratMap[noSurat] = {
        noSurat,
        tanggal: tglKirimID,
        tanggalISO: tglKirimISO,
        sopir,
        kenek: String(r.kenek || ''),
        totalTujuanBruto: 0,
        tujuanLunas: 0,
        tujuanTagihan: 0,
        tujuanTransfer: 0,
        bbm: 0,
        lb: 0,
        lainLain: 0,
        netSetoran: 0,
        resiList: [],
      };
    }

    const sm = suratMap[noSurat];
    sm.resiList.push({
      id: Number(r.id),
      tanggal: tglKirimID,
      tanggalISO: tglKirimISO,
      sopir,
      resi,
      penerimaAktual: item.penerimaAktual,
      tujuanNominal: tujuanNom,
      bayar,
      bbm,
      lb,
      lainLain,
      ketDist: String(r.ket_dist || ''),
    });

    sm.totalTujuanBruto += tujuanNom;
    if (bayar === 'LUNAS') sm.tujuanLunas += tujuanNom;
    else if (bayar === 'TAGIHAN') sm.tujuanTagihan += tujuanNom;
    else if (bayar === 'TRANSFER') sm.tujuanTransfer += tujuanNom;
    sm.bbm += bbm;
    sm.lb += lb;
    sm.lainLain += lainLain;

    // 2. Kelompokkan per Tanggal + Sopir / AG
    const keySopirHarian = `${tglKirimISO}_${sopir}`;
    if (!sopirMap[keySopirHarian]) {
      sopirMap[keySopirHarian] = {
        tanggal: tglKirimID,
        tanggalISO: tglKirimISO,
        sopir,
        suratSet: new Set<string>(),
        totalResi: 0,
        tujuanLunas: 0,
        tujuanTagihan: 0,
        tujuanTransfer: 0,
        bbm: 0,
        lb: 0,
        lainLain: 0,
      };
    }
    const sp = sopirMap[keySopirHarian];
    sp.suratSet.add(noSurat);
    sp.totalResi += 1;
    if (bayar === 'LUNAS') sp.tujuanLunas += tujuanNom;
    else if (bayar === 'TAGIHAN') sp.tujuanTagihan += tujuanNom;
    else if (bayar === 'TRANSFER') sp.tujuanTransfer += tujuanNom;
    sp.bbm += bbm;
    sp.lb += lb;
    sp.lainLain += lainLain;
  });

  // Filter data berdasarkan rentang tanggal & kata kunci pencarian
  const hasActiveFilter = Boolean(startDate || endDate || q);
  const filteredItems = allItems.filter((it) => {
    if (startDate && it.tanggalISO < startDate) return false;
    if (endDate && it.tanggalISO > endDate) return false;
    if (q) {
      const hay = `${it.resi} ${it.penerimaAktual} ${it.penerima} ${it.pengirim} ${it.sopir} ${it.noSurat}`.toUpperCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Hitung ringkasan KPI atas dari item yang sesuai filter (atau seluruh cabang jika filter belum diisi)
  const summarySource = hasActiveFilter ? filteredItems : allItems;
  const summary = summarySource.reduce(
    (acc, it) => {
      acc.totalResi += 1;
      acc.totalColy += it.koli;
      acc.totalKg += it.kg;
      acc.totalM3 += it.m3;
      acc.totalFeeTerima += it.feeTerima;
      acc.totalTunai += it.tunai;
      acc.totalVa += it.va;
      acc.totalOmset += it.tunai + it.tujuanNominal + it.va;
      if (it.bayar === 'LUNAS') acc.tujuanLunas += it.tujuanNominal;
      else if (it.bayar === 'TAGIHAN') acc.tujuanTagihan += it.tujuanNominal;
      else if (it.bayar === 'TRANSFER') acc.tujuanTransfer += it.tujuanNominal;
      return acc;
    },
    {
      totalResi: 0,
      totalColy: 0,
      totalKg: 0,
      totalM3: 0,
      totalFeeTerima: 0,
      totalTunai: 0,
      totalVa: 0,
      totalOmset: 0,
      tujuanLunas: 0,
      tujuanTagihan: 0,
      tujuanTransfer: 0,
    }
  );

  // Jika mode requireFilter aktif dan belum ada rentang tanggal / pencarian, jangan kirim baris tabel dulu
  const effectiveList = requireFilter && !hasActiveFilter ? [] : filteredItems;
  const totalFiltered = effectiveList.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedRows = effectiveList.slice(startIdx, startIdx + pageSize);

  const suratList = Object.values(suratMap).map((sm: any) => ({
    ...sm,
    netSetoran: sm.tujuanLunas - sm.bbm + sm.lb + sm.lainLain,
  }));

  const sopirSummary = Object.values(sopirMap)
    .sort((a: any, b: any) => b.tanggalISO.localeCompare(a.tanggalISO) || a.sopir.localeCompare(b.sopir))
    .map((sp: any) => ({
      tanggal: sp.tanggal,
      sopir: sp.sopir,
      totalSurat: sp.suratSet.size,
      totalResi: sp.totalResi,
      tujuanLunas: sp.tujuanLunas,
      tujuanTagihan: sp.tujuanTagihan,
      tujuanTransfer: sp.tujuanTransfer,
      bbm: sp.bbm,
      lb: sp.lb,
      lainLain: sp.lainLain,
      netSetoran: sp.tujuanLunas - sp.bbm + sp.lb + sp.lainLain,
    }));

  return NextResponse.json({
    ok: true,
    rows: pagedRows,
    summary,
    pagination: {
      page: safePage,
      pageSize,
      totalRows: totalFiltered,
      totalPages,
      hasActiveFilter,
    },
    suratList,
    sopirSummary,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems.filter((it: any) => String(it.resi || '').trim() !== '');

    if (items.length === 0) {
      return NextResponse.json({ ok: false, error: 'Tidak ada data distribusi untuk disimpan.' }, { status: 400 });
    }

    const sopir = String(body.sopir || '').trim().toUpperCase();
    const kenek = String(body.kenek || '-').trim().toUpperCase();
    const admin = String(body.admin || session.nama).trim().toUpperCase();
    const bbmTrip = parseNum(body.bbm);
    const lbTrip = parseNum(body.lb);

    if (!sopir) {
      return NextResponse.json({ ok: false, error: 'Nama Sopir / AG wajib diisi.' }, { status: 400 });
    }

    const invalidBayar: string[] = [];
    for (const it of items) {
      const resi = String(it.resi || '').trim().toUpperCase();
      const bayarVal = String(it.bayar || '').trim().toUpperCase();
      const tujuanNomVal = parseNum(it.tujuanNom);
      if (tujuanNomVal > 0 && !['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(bayarVal)) {
        invalidBayar.push(resi);
      }
    }
    if (invalidBayar.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Kolom BAYAR wajib diisi (LUNAS / TAGIHAN / TRANSFER) pada resi: ${invalidBayar.join(', ')}`,
        },
        { status: 400 }
      );
    }

    const loscheckItems = Array.isArray(body.loscheckItems) ? body.loscheckItems : [];
    const loscheckMap = new Map<string, any>(
      loscheckItems.map((lc: any) => [String(lc.resi || '').trim().toUpperCase(), lc])
    );

    const uniqueResis: string[] = Array.from(
      new Set<string>(items.map((it: any) => String(it.resi || '').trim().toUpperCase()))
    );
    const placeholders = uniqueResis.map(() => '?').join(',');
    const existingRes = await db.execute({
      sql: `SELECT no_resi, cabang, tgl_masuk, kg, m3 FROM manifes_terima WHERE UPPER(TRIM(no_resi)) IN (${placeholders})`,
      args: uniqueResis,
    });

    const existingMap = new Map<string, any>(
      existingRes.rows.map((r) => [String(r.no_resi || '').trim().toUpperCase(), r])
    );    

    const missingResis: any[] = [];
    for (const it of items) {
      const resi = String(it.resi || '').trim().toUpperCase();
      const mf = existingMap.get(resi);
      const lc = loscheckMap.get(resi);

      const hasValidManifes =
        mf &&
        String(mf.tgl_masuk || '').trim() !== '' &&
        (Number(mf.kg || 0) > 0 || Number(mf.m3 || 0) > 0);

      const hasValidLoscheck =
        lc &&
        normalizeDateISO(lc.tglMasuk) !== '' &&
        (parseNum(lc.kg) > 0 || parseNum(lc.m3) > 0) &&
        (parseNum(lc.tunai) + parseNum(lc.tujuanNom) + parseNum(lc.va) > 0);

      if (!hasValidManifes && !hasValidLoscheck) {
        if (!missingResis.some((m) => m.resi === resi)) {
          missingResis.push({
            resi,
            tglMasuk: normalizeDateISO(it.tanggal) || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
            pengirim: String(it.pengirim || 'LOSCHECK').trim().toUpperCase(),
            penerima: String(it.penerima || it.penerimaAktual || '').trim().toUpperCase(),
            tujuan: String(it.tujuan || targetCab).trim().toUpperCase(),
            koli: Math.max(1, Math.round(parseNum(it.koli) || 1)),
            kg: 0,
            m3: 0,
            tunai: parseNum(it.tunai) > 0 ? String(parseNum(it.tunai)) : '',
            tujuanNom: parseNum(it.tujuanNom) > 0 ? String(parseNum(it.tujuanNom)) : '',
            va: parseNum(it.va) > 0 ? String(parseNum(it.va)) : '',
          });
        }
      }
    }

    if (missingResis.length > 0) {
      return NextResponse.json({
        ok: false,
        needLoscheck: true,
        missingResis,
        message: `Ditemukan ${missingResis.length} resi loscheck (belum ada di Barang Terima). Lengkapi Tgl Masuk, Kg/M3, dan Nominal Bayar.`,
      });
    }

    const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
    const stamp = nowWib.toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const noSurat = String(body.noSurat || `SJ-${stamp.slice(0, 8)}-${stamp.slice(8)}`).trim();

    const stmts: { sql: string; args: (string | number)[] }[] = [];

    for (const lc of loscheckItems) {
      const resi = String(lc.resi || '').trim().toUpperCase();
      if (!resi) continue;
      const existingMf = existingMap.get(resi);
      if (
        existingMf &&
        session.role !== 'PUSAT' &&
        String(existingMf.cabang || '').toUpperCase() !== session.cabang.toUpperCase()
      ) {
        return NextResponse.json(
          { ok: false, error: `Resi loscheck ${resi} sudah terdaftar di cabang lain.` },
          { status: 403 }
        );
      }
      const tglMasuk = normalizeDateISO(lc.tglMasuk);
      const kg = parseNum(lc.kg);
      const m3 = parseNum(lc.m3);
      const tunaiLc = parseNum(lc.tunai);
      const tujuanNomLc = parseNum(lc.tujuanNom);
      const vaLc = parseNum(lc.va);
      const koli = Math.max(1, Math.round(parseNum(lc.koli) || 1));

      stmts.push({
        sql: `INSERT INTO manifes_terima
              (cabang, tgl_resi, tgl_masuk, no_resi, pengirim, penerima, tujuan_area, coly, kg, m3, tunai, tujuan_nom, va, keterangan)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOSCHECK')
              ON CONFLICT(no_resi) DO UPDATE SET
                tgl_masuk = excluded.tgl_masuk,
                kg = excluded.kg,
                m3 = excluded.m3,
                tunai = CASE WHEN excluded.tunai > 0 THEN excluded.tunai ELSE manifes_terima.tunai END,
                tujuan_nom = CASE WHEN excluded.tujuan_nom > 0 THEN excluded.tujuan_nom ELSE manifes_terima.tujuan_nom END,
                va = CASE WHEN excluded.va > 0 THEN excluded.va ELSE manifes_terima.va END,
                keterangan = COALESCE(NULLIF(manifes_terima.keterangan, ''), 'LOSCHECK')`,
        args: [
          targetCab,
          tglMasuk, // <-- isi untuk tgl_resi
          tglMasuk, // <-- isi untuk tgl_masuk
          resi,
          String(lc.pengirim || 'LOSCHECK').trim().toUpperCase(),
          String(lc.penerima || '').trim().toUpperCase(),
          String(lc.tujuan || targetCab).trim().toUpperCase(),
          koli,
          kg,
          m3,
          tunaiLc,
          tujuanNomLc,
          vaLc,
        ],
      });
    }

    items.forEach((it: any, idx: number) => {
      const resi = String(it.resi || '').trim().toUpperCase();
      const lc = loscheckMap.get(resi);
      const bbmRow = idx === 0 ? bbmTrip : 0;
      const lbRow = idx === 0 ? lbTrip : 0;
      const finalTujuanNom =
        parseNum(it.tujuanNom) > 0 ? parseNum(it.tujuanNom) : lc ? parseNum(lc.tujuanNom) : 0;

      stmts.push({
        sql: `INSERT OR IGNORE INTO distribusi
              (cabang, no_surat, tanggal, no_resi, pengirim, penerima, tujuan_area, koli, muat,
               tunai, tujuan_nom, va, penerima_aktual, lead_time, area, bayar, lain_lain, ket_dist,
               sopir, kenek, admin, bbm, lb)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          targetCab,
          noSurat,
          normalizeDateISO(it.tanggal),
          resi,
          String(it.pengirim || (lc ? lc.pengirim : '')).trim().toUpperCase(),
          String(it.penerima || (lc ? lc.penerima : '')).trim().toUpperCase(),
          String(it.tujuan || targetCab).trim().toUpperCase(),
          parseNum(it.koli) || (lc ? parseNum(lc.koli) : 1),
          String(it.muat || '').trim().toUpperCase(),
          parseNum(it.tunai),
          finalTujuanNom,
          parseNum(it.va),
          String(it.penerimaAktual || '').trim().toUpperCase(),
          Math.max(0, Math.round(parseNum(it.leadTimeSheet ?? it.leadTime))),
          String(it.area || '').trim().toUpperCase(),
          String(it.bayar || '').trim().toUpperCase(),
          parseNum(it.lainLain),
          String(it.ketDist || (lc ? 'LOSCHECK' : '')).trim(),
          sopir,
          kenek,
          admin,
          bbmRow,
          lbRow,
        ],
      });
    });

    const batchRes = await db.batch(stmts, 'write');
    const distStartIdx = loscheckItems.length;
    const inserted = batchRes
      .slice(distStartIdx)
      .reduce((acc, r) => acc + (r.rowsAffected || 0), 0);
    const skipped = items.length - inserted;

    await logAudit({
      user: session,
      modul: 'KIRIM',
      aksi: 'TAMBAH',
      targetId: noSurat,
      ringkasan: `Distribusi ${noSurat} (${targetCab}) • Sopir: ${sopir} • ${inserted} resi${
        loscheckItems.length > 0 ? ` (${loscheckItems.length} loscheck)` : ''
      }${skipped > 0 ? `, ${skipped} dobel dilewati` : ''}`,
      dataBaru: {
        noSurat,
        cabang: targetCab,
        sopir,
        kenek,
        bbmTrip,
        lbTrip,
        inserted,
        loscheck: loscheckItems.length,
        skipped,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      noSurat,
      inserted,
      skipped,
      message: `Surat ${noSurat}: ${inserted} resi tersimpan${
        loscheckItems.length > 0 ? ` (${loscheckItems.length} loscheck dilengkapi)` : ''
      }${skipped > 0 ? `, ${skipped} resi dobel dilewati` : ''}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan distribusi';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const id = Number(body.id);
    const tanggal = normalizeDateISO(body.tanggalISO || body.tanggal);
    const resi = String(body.resi || '').trim().toUpperCase();
    const sopir = String(body.sopir || '').trim().toUpperCase();
    const penerimaAktual = String(body.penerimaAktual || '').trim().toUpperCase();
    const bayar = String(body.bayar || '').trim().toUpperCase();
    const tujuanNominal = parseNum(body.tujuanNominal);
    const bbm = parseNum(body.bbm);
    const lb = parseNum(body.lb);
    const lainLain = parseNum(body.lainLain);
    const ketDist = String(body.ketDist || '').trim();

    if (!id || !tanggal || !resi || !sopir || !penerimaAktual) {
      return NextResponse.json(
        { ok: false, error: 'Tanggal, No. Resi, Sopir, dan Penerima Aktual wajib diisi.' },
        { status: 400 }
      );
    }

    if (!['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(bayar)) {
      return NextResponse.json(
        { ok: false, error: 'Metode bayar harus LUNAS, TAGIHAN, atau TRANSFER.' },
        { status: 400 }
      );
    }

    const oldRes = await db.execute({
      sql: `SELECT cabang, no_surat, tanggal, no_resi, sopir, penerima_aktual, tujuan_nom, bayar, bbm, lb, lain_lain, ket_dist
            FROM distribusi WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = oldRes.rows[0] || null;
    if (!oldRow) {
      return NextResponse.json({ ok: false, error: 'Data distribusi tidak ditemukan.' }, { status: 404 });
    }
    if (session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat mengedit data distribusi milik cabang lain.' },
        { status: 403 }
      );
    }

    await db.execute({
      sql: `UPDATE distribusi
            SET tanggal = ?, no_resi = ?, sopir = ?, penerima_aktual = ?,
                tujuan_nom = ?, bayar = ?, bbm = ?, lb = ?, lain_lain = ?, ket_dist = ?
            WHERE id = ?`,
      args: [
        tanggal,
        resi,
        sopir,
        penerimaAktual,
        tujuanNominal,
        bayar,
        bbm,
        lb,
        lainLain,
        ketDist,
        id,
      ],
    });

    await logAudit({
      user: session,
      modul: 'KIRIM',
      aksi: 'EDIT',
      targetId: resi,
      ringkasan: `Edit distribusi ${resi} (${String(oldRow?.cabang || session.cabang)}) • ${bayar} Rp ${tujuanNominal.toLocaleString('id-ID')}`,
      dataLama: oldRow
        ? {
            noSurat: oldRow.no_surat,
            tanggal: oldRow.tanggal,
            resi: oldRow.no_resi,
            sopir: oldRow.sopir,
            penerimaAktual: oldRow.penerima_aktual,
            tujuanNominal: Number(oldRow.tujuan_nom || 0),
            bayar: oldRow.bayar,
            bbm: Number(oldRow.bbm || 0),
            lb: Number(oldRow.lb || 0),
            lainLain: Number(oldRow.lain_lain || 0),
            ketDist: oldRow.ket_dist,
          }
        : null,
      dataBaru: {
        tanggal,
        resi,
        sopir,
        penerimaAktual,
        tujuanNominal,
        bayar,
        bbm,
        lb,
        lainLain,
        ketDist,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      message: `Data distribusi resi ${resi} diperbarui (Rekap Setoran & Tagihan otomatis menyesuaikan).`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memperbarui data distribusi';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
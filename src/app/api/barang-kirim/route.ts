import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang, UserSession } from '@/lib/auth';
import { hitungFeeBarangKirim } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

function parseNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val ?? '').trim();
  if (!s || s === '-') return 0;
  const isParenNeg = /^\(.*\)$/.test(s);
  if (isParenNeg) s = s.slice(1, -1);
  const isNeg = isParenNeg || s.startsWith('-');
  const cleaned = s.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return isNeg ? -n : n;
}

function parseDecimalID(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const s = String(val ?? '').trim();
  if (!s || s === '-') return 0;
  const cleaned = s.replace(/\./g, '').replace(',', '.').replace(/[^\d.\-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizeDateISO(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function formatDateID(iso: string): string {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function resolveCabang(user: UserSession, requested?: string | null): string {
  return resolveAllowedCabang(user, requested);
}

interface BkCols {
  tglBrg: string;
  tglBrkt: string;
  resi: string;
  coly: string;
  ket: string;
}

async function getBarangKirimSchema(): Promise<BkCols> {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS barang_kirim (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      tgl_brg TEXT,
      tgl_brkt TEXT,
      resi TEXT NOT NULL,
      pengirim TEXT NOT NULL,
      penerima TEXT NOT NULL,
      tujuan TEXT NOT NULL,
      partai INTEGER DEFAULT 0,
      kg REAL DEFAULT 0,
      m3 REAL DEFAULT 0,
      tunai REAL DEFAULT 0,
      tujuan_nom REAL DEFAULT 0,
      va REAL DEFAULT 0,
      bayar TEXT DEFAULT '',
      keterangan TEXT DEFAULT '',
      created_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const info = await db.execute(`PRAGMA table_info(barang_kirim)`);
  const existing = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));

  const requiredAdditions: [string, string][] = [
    ['bayar', "TEXT DEFAULT ''"],
    ['keterangan', "TEXT DEFAULT ''"],
    ['created_by', "TEXT DEFAULT ''"],
  ];

  if (!existing.has('tgl_barang') && !existing.has('tgl_brg')) {
    requiredAdditions.push(['tgl_brg', "TEXT DEFAULT ''"]);
  }
  if (!existing.has('tgl_berangkat') && !existing.has('tgl_brkt')) {
    requiredAdditions.push(['tgl_brkt', "TEXT DEFAULT ''"]);
  }

  for (const [col, def] of requiredAdditions) {
    if (!existing.has(col)) {
      try {
        await db.execute(`ALTER TABLE barang_kirim ADD COLUMN ${col} ${def}`);
        existing.add(col);
      } catch {
        // Abaikan jika sudah ada
      }
    }
  }

  const cols = {
    tglBrg: existing.has('tgl_barang') ? 'tgl_barang' : 'tgl_brg',
    tglBrkt: existing.has('tgl_berangkat') ? 'tgl_berangkat' : 'tgl_brkt',
    resi: existing.has('no_resi') ? 'no_resi' : 'resi',
    coly: existing.has('coly') ? 'coly' : existing.has('partai') ? 'partai' : 'koli',
    ket: existing.has('keterangan') ? 'keterangan' : 'ket',
  };

  try {
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_bk_cab_tgl ON barang_kirim(cabang, ${cols.tglBrg})`);
  } catch {
    // Abaikan jika index sudah ada
  }

  return cols;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const cols = await getBarangKirimSchema();
    const cabang = resolveCabang(user, req.nextUrl.searchParams.get('cabang'));
    const startDate = normalizeDateISO(req.nextUrl.searchParams.get('startDate'));
    const endDate = normalizeDateISO(req.nextUrl.searchParams.get('endDate'));
    const q = String(req.nextUrl.searchParams.get('q') || '').trim().toUpperCase();
    const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
    const pageSize = Math.min(200, Math.max(10, Number(req.nextUrl.searchParams.get('pageSize') || 50)));

    const conds: string[] = [];
    const args: (string | number)[] = [];

    if (cabang !== 'ALL') {
      conds.push('cabang = ?');
      args.push(cabang);
    }
    if (startDate) {
      conds.push(`substr(${cols.tglBrg}, 1, 10) >= ?`);
      args.push(startDate);
    }
    if (endDate) {
      conds.push(`substr(${cols.tglBrg}, 1, 10) <= ?`);
      args.push(endDate);
    }
    if (q) {
      conds.push(
        `(UPPER(${cols.resi}) LIKE ? OR UPPER(pengirim) LIKE ? OR UPPER(penerima) LIKE ? OR UPPER(tujuan) LIKE ?)`
      );
      const likeQ = `%${q}%`;
      args.push(likeQ, likeQ, likeQ, likeQ);
    }

    const whereClause = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const res = await db.execute({
      sql: `SELECT * FROM barang_kirim ${whereClause} ORDER BY ${cols.tglBrg} DESC, id DESC`,
      args,
    });

    let totalTunaiLunas = 0;
    let totalTunaiTagihan = 0;
    let totalTunaiTransfer = 0;
    let totalTujuan = 0;
    let totalVa = 0;
    let totalColy = 0;
    let totalKg = 0;
    let totalM3 = 0;
    let totalFeeKirim = 0;

    const allMapped = res.rows.map((r) => {
      const tunai = Number(r.tunai || 0);
      const tujuanNom = Number(r.tujuan_nom || 0);
      const va = Number(r.va || 0);
      const coly = Number(r[cols.coly] ?? r.coly ?? r.partai ?? 0);
      const kg = Number(r.kg || 0);
      const m3 = Number(r.m3 || 0);
      const feeKirim = hitungFeeBarangKirim(kg, m3);
      const bayar = String(r.bayar || '').toUpperCase();
      const rawTglBrg = String(r[cols.tglBrg] ?? r.tgl_barang ?? r.tgl_brg ?? '');
      const rawTglBrkt = String(r[cols.tglBrkt] ?? r.tgl_berangkat ?? r.tgl_brkt ?? rawTglBrg);

      totalColy += coly;
      totalKg += kg;
      totalM3 += m3;
      totalTujuan += tujuanNom;
      totalVa += va;
      totalFeeKirim += feeKirim;

      if (tunai > 0) {
        if (bayar === 'TAGIHAN') totalTunaiTagihan += tunai;
        else if (bayar === 'TRANSFER') totalTunaiTransfer += tunai;
        else totalTunaiLunas += tunai;
      }

      return {
        id: Number(r.id),
        cabang: String(r.cabang || ''),
        tglBarang: formatDateID(rawTglBrg),
        tglBarangISO: rawTglBrg,
        tglBerangkat: formatDateID(rawTglBrkt),
        tglBerangkatISO: rawTglBrkt,
        resi: String(r[cols.resi] ?? r.no_resi ?? r.resi ?? ''),
        pengirim: String(r.pengirim || ''),
        penerima: String(r.penerima || ''),
        tujuan: String(r.tujuan || ''),
        coly,
        kg,
        m3,
        tunai,
        tujuanNom,
        va,
        feeKirim,
        bayar,
        keterangan: String(r[cols.ket] ?? r.keterangan ?? r.ket ?? ''),
      };
    });

    const totalRows = allMapped.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pagedRows = allMapped.slice(startIdx, startIdx + pageSize);

    return NextResponse.json({
      ok: true,
      rows: pagedRows,
      pagination: {
        page: safePage,
        pageSize,
        totalRows,
        totalPages,
      },
      summary: {
        totalResi: totalRows,
        totalColy,
        totalKg,
        totalM3,
        totalTunaiLunas,
        totalTunaiTagihan,
        totalTunaiTransfer,
        totalTujuan,
        totalVa,
        totalFeeKirim,
        totalOmsetKirim:
          totalTunaiLunas + totalTunaiTagihan + totalTunaiTransfer + totalTujuan + totalVa,
      },
    });
  } catch (err: any) {
    console.error('GET /api/barang-kirim error:', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Gagal memuat barang kirim', rows: [] },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const cols = await getBarangKirimSchema();
    const body = await req.json();
    const cabang = resolveCabang(user, body.cabang);
    if (cabang === 'ALL') {
      return NextResponse.json({ ok: false, error: 'Pilih cabang spesifik terlebih dahulu.' }, { status: 400 });
    }

    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      return NextResponse.json({ ok: false, error: 'Tidak ada baris barang kirim untuk disimpan.' }, { status: 400 });
    }

    const existingRes = await db.execute({
      sql: `SELECT UPPER(${cols.resi}) as resi FROM barang_kirim`,
    });
    const existingSet = new Set(existingRes.rows.map((r) => String(r.resi || '')));
    const seenBatch = new Set<string>();
    const validMethods = ['LUNAS', 'TAGIHAN', 'TRANSFER'];

    const cleanRows: any[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const tglBarang = normalizeDateISO(it.tglBarang || it.tglBrg);
      const tglBerangkat = normalizeDateISO(it.tglBerangkat || it.tglBrkt || tglBarang);
      const resi = String(it.resi || '').trim().toUpperCase();
      const pengirim = String(it.pengirim || '').trim().toUpperCase();
      const penerima = String(it.penerima || '').trim().toUpperCase();
      const tujuan = String(it.tujuan || '').trim().toUpperCase().replace(/^\d{3}/, '');
      const coly = Math.round(parseNum(it.coly ?? it.partai));
      const kg = parseDecimalID(it.kg);
      const m3 = parseDecimalID(it.m3);
      const tunai = parseNum(it.tunai);
      const tujuanNom = parseNum(it.tujuanNom);
      const va = parseNum(it.va);
      const bayar = String(it.bayar || '').trim().toUpperCase();
      const keterangan = String(it.keterangan ?? it.ket ?? '').trim();

      if (!tglBarang || !resi || !pengirim || !penerima || !tujuan) {
        return NextResponse.json(
          { ok: false, error: `Baris ${i + 1}: Tgl Barang, Resi, Pengirim, Penerima, dan Tujuan wajib diisi.` },
          { status: 400 }
        );
      }
      if (coly <= 0 || (kg <= 0 && m3 <= 0)) {
        return NextResponse.json(
          { ok: false, error: `Baris ${i + 1} (${resi}): Partai/Coly dan Berat (Kg atau M3) wajib diisi.` },
          { status: 400 }
        );
      }
      if (tunai <= 0 && tujuanNom <= 0 && va <= 0) {
        return NextResponse.json(
          { ok: false, error: `Baris ${i + 1} (${resi}): Nominal Tunai, Tujuan, atau VA wajib diisi.` },
          { status: 400 }
        );
      }
      if (tunai > 0 && !validMethods.includes(bayar)) {
        return NextResponse.json(
          { ok: false, error: `Baris ${i + 1} (${resi}): Bayar Tunai wajib diisi LUNAS, TAGIHAN, atau TRANSFER.` },
          { status: 400 }
        );
      }
      if (existingSet.has(resi) || seenBatch.has(resi)) {
        return NextResponse.json(
          { ok: false, error: `Baris ${i + 1}: No. Resi ${resi} sudah ada (dobel).` },
          { status: 400 }
        );
      }
      seenBatch.add(resi);

      cleanRows.push([
        cabang,
        tglBarang,
        tglBerangkat,
        resi,
        pengirim,
        penerima,
        tujuan,
        coly,
        kg,
        m3,
        tunai,
        tujuanNom,
        va,
        bayar,
        keterangan,
        user.nama || 'Admin',
      ]);
    }

    for (const args of cleanRows) {
      await db.execute({
        sql: `INSERT INTO barang_kirim
              (cabang, ${cols.tglBrg}, ${cols.tglBrkt}, ${cols.resi}, pengirim, penerima, tujuan, ${cols.coly}, kg, m3, tunai, tujuan_nom, va, bayar, ${cols.ket}, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args,
      });
    }

    const sampleResis = cleanRows.slice(0, 5).map((r) => String(r[3] || ''));

    await logAudit({
      user,
      modul: 'KIRIM',
      aksi: 'TAMBAH',
      targetId: `${cabang}:${cleanRows.length}resi`,
      ringkasan: `Input ${cleanRows.length} resi barang kirim (${cabang}) — ${sampleResis.join(', ')}${
        cleanRows.length > 5 ? ', ...' : ''
      }`,
      dataBaru: { cabang, jumlahResi: cleanRows.length, sampleResis },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      inserted: cleanRows.length,
      message: `Berhasil menyimpan ${cleanRows.length} resi Barang Kirim.`,
    });   
  } catch (err: any) {
    console.error('POST /api/barang-kirim error:', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Gagal menyimpan barang kirim' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const cols = await getBarangKirimSchema();
    const body = await req.json();
    const id = Number(body.id || 0);
    if (!id) return NextResponse.json({ ok: false, error: 'ID baris tidak valid.' }, { status: 400 });

    const tglBarang = normalizeDateISO(body.tglBarangISO || body.tglBarang || body.tglBrg);
    const tglBerangkat = normalizeDateISO(body.tglBerangkatISO || body.tglBerangkat || body.tglBrkt || tglBarang);
    const resi = String(body.resi || '').trim().toUpperCase();
    const pengirim = String(body.pengirim || '').trim().toUpperCase();
    const penerima = String(body.penerima || '').trim().toUpperCase();
    const tujuan = String(body.tujuan || '').trim().toUpperCase().replace(/^\d{3}/, '');
    const coly = Math.round(parseNum(body.coly ?? body.partai));
    const kg = parseDecimalID(body.kg);
    const m3 = parseDecimalID(body.m3);
    const tunai = parseNum(body.tunai);
    const tujuanNom = parseNum(body.tujuanNom);
    const va = parseNum(body.va);
    const bayar = String(body.bayar || '').trim().toUpperCase();
    const keterangan = String(body.keterangan ?? body.ket ?? '').trim();

    if (!tglBarang || !resi || !pengirim || !penerima || !tujuan) {
      return NextResponse.json({ ok: false, error: 'Tanggal, Resi, Pengirim, Penerima, dan Tujuan wajib diisi.' }, { status: 400 });
    }
    if (tunai > 0 && !['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(bayar)) {
      return NextResponse.json({ ok: false, error: 'Untuk bayar Tunai, kolom Bayar wajib LUNAS, TAGIHAN, atau TRANSFER.' }, { status: 400 });
    }

    const oldRes = await db.execute({
      sql: `SELECT cabang, ${cols.tglBrg} AS tgl_brg, ${cols.tglBrkt} AS tgl_brkt, ${cols.resi} AS resi,
                   pengirim, penerima, tujuan, ${cols.coly} AS coly, kg, m3, tunai, tujuan_nom, va, bayar, ${cols.ket} AS ket
            FROM barang_kirim WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = oldRes.rows[0] || null;
    if (!oldRow) {
      return NextResponse.json({ ok: false, error: 'Data barang kirim tidak ditemukan.' }, { status: 404 });
    }
    if (user.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== user.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat mengedit barang kirim milik cabang lain.' },
        { status: 403 }
      );
    }

    await db.execute({
      sql: `UPDATE barang_kirim
            SET ${cols.tglBrg} = ?, ${cols.tglBrkt} = ?, ${cols.resi} = ?, pengirim = ?, penerima = ?,
                tujuan = ?, ${cols.coly} = ?, kg = ?, m3 = ?, tunai = ?, tujuan_nom = ?, va = ?, bayar = ?, ${cols.ket} = ?
            WHERE id = ?`,
      args: [tglBarang, tglBerangkat, resi, pengirim, penerima, tujuan, coly, kg, m3, tunai, tujuanNom, va, bayar, keterangan, id],
    });

    await logAudit({
      user,
      modul: 'KIRIM',
      aksi: 'EDIT',
      targetId: resi,
      ringkasan: `Edit barang kirim ${resi} (${String(oldRow?.cabang || user.cabang)})`,
      dataLama: oldRow
        ? {
            tglBarang: oldRow.tgl_brg,
            tglBerangkat: oldRow.tgl_brkt,
            resi: oldRow.resi,
            pengirim: oldRow.pengirim,
            penerima: oldRow.penerima,
            tujuan: oldRow.tujuan,
            coly: Number(oldRow.coly || 0),
            kg: Number(oldRow.kg || 0),
            m3: Number(oldRow.m3 || 0),
            tunai: Number(oldRow.tunai || 0),
            tujuanNom: Number(oldRow.tujuan_nom || 0),
            va: Number(oldRow.va || 0),
            bayar: oldRow.bayar,
            keterangan: oldRow.ket,
          }
        : null,
      dataBaru: {
        tglBarang,
        tglBerangkat,
        resi,
        pengirim,
        penerima,
        tujuan,
        coly,
        kg,
        m3,
        tunai,
        tujuanNom,
        va,
        bayar,
        keterangan,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('PUT /api/barang-kirim error:', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Gagal mengedit barang kirim' }, { status: 500 });
  }
}
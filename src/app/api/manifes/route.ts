import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, hitungLeadTimeHari, normalizeDateISO, parseNum } from '@/lib/business-rules';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));

  // 1. Ambil daftar waiting list (belum ada di tabel distribusi)
  const waitSql =
    cab === 'ALL'
      ? `SELECT m.* FROM manifes_terima m
         LEFT JOIN distribusi d ON m.no_resi = d.no_resi
         WHERE d.no_resi IS NULL
         ORDER BY m.tgl_masuk ASC, m.id ASC`
      : `SELECT m.* FROM manifes_terima m
         LEFT JOIN distribusi d ON m.no_resi = d.no_resi
         WHERE d.no_resi IS NULL AND m.cabang = ?
         ORDER BY m.tgl_masuk ASC, m.id ASC`;

  const waitRes = await db.execute({ sql: waitSql, args: cab === 'ALL' ? [] : [cab] });

  // 2. Ambil semua nomor resi yang pernah masuk di manifes_terima untuk validasi anti-dobel di Smart Paste
  const allResiRes = await db.execute(`SELECT no_resi FROM manifes_terima`);
  const existingResis = allResiRes.rows.map((r) => String(r.no_resi || '').toUpperCase());

  const todayISO = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

  const rows = waitRes.rows.map((r) => {
    const tglMasukISO = String(r.tgl_masuk || '');
    const tglResiISO = String(r.tgl_resi || '');
    return {
      id: Number(r.id),
      cabang: String(r.cabang),
      supir: String(r.supir || ''),
      tglResi: formatDateID(tglResiISO),
      tglResiISO,
      tglMasuk: formatDateID(tglMasukISO),
      tglMasukISO,
      umurHari: hitungLeadTimeHari(tglMasukISO, todayISO),
      pengirim: String(r.pengirim || ''),
      resi: String(r.no_resi || '').trim(),
      penerima: String(r.penerima || ''),
      tuj: String(r.tujuan_area || ''),
      coly: Number(r.coly || 0),
      kg: Number(r.kg || 0),
      m3: Number(r.m3 || 0),
      tunai: Number(r.tunai || 0),
      tujuan: Number(r.tujuan_nom || 0),
      va: Number(r.va || 0),
      ket: String(r.keterangan || ''),
    };
  });

  return NextResponse.json({ ok: true, rows, existingResis });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const cab = resolveAllowedCabang(session, body.cabang);
    const defaultCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const items = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.rows)
      ? body.rows
      : [];

    if (items.length === 0) {
      return NextResponse.json({ ok: false, error: 'Tidak ada data manifes.' }, { status: 400 });
    }

    const stmts = items.map((it: any) => {
      const itemCab = CABANG_LIST.includes(String(it.cab || '').toUpperCase() as any)
        ? String(it.cab).toUpperCase()
        : defaultCab;
      const targetCab = session.role === 'PUSAT' ? itemCab : session.cabang;

      // Bersihkan kode cabang pengirim seperti 002SPK / 002BSA jika terbawa di ket
      const rawKet = String(it.ket || '').trim();
      const cleanKet = /^\d{3}[A-Z]{2,5}$/i.test(rawKet) ? '' : rawKet;

      return {
        sql: `INSERT INTO manifes_terima
              (cabang, supir, tgl_resi, tgl_masuk, pengirim, no_resi, penerima, tujuan_area, coly, kg, m3, tunai, tujuan_nom, va, keterangan)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          targetCab,
          String(it.supir || '').trim().toUpperCase(),
          normalizeDateISO(it.tglResi || it.tglMasuk),
          normalizeDateISO(it.tglMasuk),
          String(it.pengirim || '').trim().toUpperCase(),
          String(it.resi || '').trim().toUpperCase(),
          String(it.penerima || '').trim().toUpperCase(),
          String(it.tuj || '').trim().toUpperCase(),
          parseNum(it.coly),
          parseNum(it.kg),
          parseNum(it.m3),
          parseNum(it.tunai),
          parseNum(it.tujuan),
          parseNum(it.va),
          cleanKet,
        ],
      };
    });

    const batchRes = await db.batch(stmts, 'write');
    const inserted = batchRes.reduce((acc, r) => acc + (r.rowsAffected || 0), 0);

    return NextResponse.json({
      ok: true,
      inserted,
      message: `${inserted} resi barang terima berhasil disimpan.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan manifes';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const id = Number(body.id);
    const resi = String(body.resi || '').trim().toUpperCase();
    const tglMasuk = normalizeDateISO(body.tglMasukISO || body.tglMasuk);
    const pengirim = String(body.pengirim || '').trim().toUpperCase();
    const penerima = String(body.penerima || '').trim().toUpperCase();
    const tuj = String(body.tuj || '').trim().toUpperCase();

    if (!id || !resi || !tglMasuk || !pengirim || !penerima) {
      return NextResponse.json(
        { ok: false, error: 'Tgl Masuk, No. Resi, Pengirim, dan Penerima wajib diisi.' },
        { status: 400 }
      );
    }

    await db.execute({
      sql: `UPDATE manifes_terima
            SET tgl_masuk = ?, no_resi = ?, pengirim = ?, penerima = ?, tujuan_area = ?,
                coly = ?, kg = ?, m3 = ?, tunai = ?, tujuan_nom = ?, va = ?, keterangan = ?
            WHERE id = ?`,
      args: [
        tglMasuk,
        resi,
        pengirim,
        penerima,
        tuj,
        parseNum(body.coly),
        parseNum(body.kg),
        parseNum(body.m3),
        parseNum(body.tunai),
        parseNum(body.tujuan),
        parseNum(body.va),
        String(body.ket || '').trim(),
        id,
      ],
    });

    return NextResponse.json({ ok: true, message: `Data resi ${resi} berhasil diperbarui.` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memperbarui resi';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
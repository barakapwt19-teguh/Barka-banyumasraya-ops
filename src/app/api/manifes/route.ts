import { NextResponse } from 'next/server';
import { db, CABANG_LIST } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, hitungLeadTimeHari, normalizeDateISO, parseNum } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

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

    const sampleResis = items
      .slice(0, 5)
      .map((it: any) => String(it.resi || '').trim().toUpperCase())
      .filter(Boolean);

    await logAudit({
      user: session,
      modul: 'TERIMA',
      aksi: 'TAMBAH',
      targetId: `${defaultCab}:${inserted}resi`,
      ringkasan: `Input ${inserted} resi barang terima (${defaultCab})${
        sampleResis.length ? ` — ${sampleResis.join(', ')}${items.length > 5 ? ', ...' : ''}` : ''
      }`,
      dataBaru: { cabang: defaultCab, jumlahResi: inserted, sampleResis },
      ipAddress: getClientIp(req),
    });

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
    const coly = parseNum(body.coly);
    const kg = parseNum(body.kg);
    const m3 = parseNum(body.m3);
    const tunai = parseNum(body.tunai);
    const tujuan = parseNum(body.tujuan);
    const va = parseNum(body.va);
    const ket = String(body.ket || '').trim();

    if (!id || !resi || !tglMasuk || !pengirim || !penerima) {
      return NextResponse.json(
        { ok: false, error: 'Tgl Masuk, No. Resi, Pengirim, dan Penerima wajib diisi.' },
        { status: 400 }
      );
    }

    const oldRes = await db.execute({
      sql: `SELECT cabang, tgl_masuk, no_resi, pengirim, penerima, tujuan_area, coly, kg, m3, tunai, tujuan_nom, va, keterangan
            FROM manifes_terima WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = oldRes.rows[0] || null;
    if (!oldRow) {
      return NextResponse.json({ ok: false, error: 'Data resi tidak ditemukan.' }, { status: 404 });
    }
    if (session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat mengedit resi milik cabang lain.' },
        { status: 403 }
      );
    }

    await db.execute({
      sql: `UPDATE manifes_terima
            SET tgl_masuk = ?, no_resi = ?, pengirim = ?, penerima = ?, tujuan_area = ?,
                coly = ?, kg = ?, m3 = ?, tunai = ?, tujuan_nom = ?, va = ?, keterangan = ?
            WHERE id = ?`,
      args: [tglMasuk, resi, pengirim, penerima, tuj, coly, kg, m3, tunai, tujuan, va, ket, id],
    });

    await logAudit({
      user: session,
      modul: 'TERIMA',
      aksi: 'EDIT',
      targetId: resi,
      ringkasan: `Edit resi ${resi} (${String(oldRow?.cabang || session.cabang)})`,
      dataLama: oldRow
        ? {
            tglMasuk: oldRow.tgl_masuk,
            resi: oldRow.no_resi,
            pengirim: oldRow.pengirim,
            penerima: oldRow.penerima,
            tuj: oldRow.tujuan_area,
            coly: Number(oldRow.coly || 0),
            kg: Number(oldRow.kg || 0),
            m3: Number(oldRow.m3 || 0),
            tunai: Number(oldRow.tunai || 0),
            tujuan: Number(oldRow.tujuan_nom || 0),
            va: Number(oldRow.va || 0),
            ket: oldRow.keterangan,
          }
        : null,
      dataBaru: { tglMasuk, resi, pengirim, penerima, tuj, coly, kg, m3, tunai, tujuan, va, ket },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, message: `Data resi ${resi} berhasil diperbarui.` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memperbarui resi';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
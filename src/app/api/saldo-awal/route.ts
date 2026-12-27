import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { normalizeDateISO, parseNum } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

async function ensureSaldoAwalSchema() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS saldo_awal_migrasi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kategori TEXT NOT NULL,
      cabang TEXT NOT NULL,
      tanggal TEXT NOT NULL,
      ref_kode TEXT,
      nama TEXT,
      nominal_cash REAL NOT NULL DEFAULT 0,
      nominal_rekening REAL NOT NULL DEFAULT 0,
      keterangan TEXT,
      admin TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    await ensureSaldoAwalSchema();
    const { searchParams } = new URL(req.url);
    const kategori = String(searchParams.get('kategori') || 'ALL').toUpperCase();

    const sql =
      kategori === 'ALL'
        ? `SELECT * FROM saldo_awal_migrasi ORDER BY tanggal DESC, id DESC`
        : `SELECT * FROM saldo_awal_migrasi WHERE UPPER(kategori) = ? ORDER BY tanggal DESC, id DESC`;
    const res = await db.execute({ sql, args: kategori === 'ALL' ? [] : [kategori] });

    return NextResponse.json({ ok: true, rows: res.rows });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat saldo awal';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    await ensureSaldoAwalSchema();
    const body = await req.json();

    // Dukungan Bulk Paste dari Excel (body.items) atau Input Satuan
    const rawItems: any[] = Array.isArray(body.items) ? body.items : [body];
    if (rawItems.length === 0) {
      return NextResponse.json({ ok: false, error: 'Tidak ada data yang dikirim.' }, { status: 400 });
    }

    let inserted = 0;
    const sampleSummary: string[] = [];

    for (const item of rawItems) {
      const kategori = String(item.kategori || body.kategori || '').trim().toUpperCase();
      const cabang =
        kategori === 'PENAMPUNG'
          ? 'PUSAT'
          : String(item.cabang || body.cabang || 'PUSAT').trim().toUpperCase();
      const tanggal = normalizeDateISO(item.tanggal || body.tanggal);
      const refKode = String(item.refKode || '').trim().toUpperCase();
      const nama = String(item.nama || '').trim().toUpperCase();
      const nominalCash = parseNum(item.nominalCash);
      const nominalRekening =
        kategori === 'KAS_GUDANG' && cabang === 'PURWOKERTO' ? 0 : parseNum(item.nominalRekening);
      const keterangan = String(item.keterangan || '').trim();

      if (!kategori || !tanggal) continue;
      if (nominalCash <= 0 && nominalRekening <= 0) continue;

      await db.execute({
        sql: `INSERT INTO saldo_awal_migrasi
              (kategori, cabang, tanggal, ref_kode, nama, nominal_cash, nominal_rekening, keterangan, admin)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          kategori,
          cabang,
          tanggal,
          refKode || null,
          nama || null,
          nominalCash,
          nominalRekening,
          keterangan || null,
          session.nama,
        ],
      });

      inserted++;
      if (sampleSummary.length < 3) {
        sampleSummary.push(`${cabang} ${nama || refKode || ''} (${tanggal})`);
      }
    }

    if (inserted === 0) {
      return NextResponse.json(
        { ok: false, error: 'Tidak ada baris valid yang bisa disimpan (cek format tanggal & nominal).' },
        { status: 400 }
      );
    }

    await logAudit({
      user: session,
      modul: 'SALDO_AWAL',
      aksi: 'TAMBAH',
      targetId: `${inserted}-BARIS`,
      ringkasan: `Simpan ${inserted} baris saldo awal [${body.kategori || rawItems[0]?.kategori}] • Contoh: ${sampleSummary.join(', ')}`,
      dataBaru: { total: inserted, kategori: body.kategori || rawItems[0]?.kategori },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      inserted,
      message: `${inserted} baris saldo awal berhasil disimpan & tercatat di Audit Log.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan saldo awal';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    await ensureSaldoAwalSchema();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id') || 0);
    if (!id) return NextResponse.json({ ok: false, error: 'ID tidak valid.' }, { status: 400 });

    const oldRes = await db.execute({
      sql: `SELECT * FROM saldo_awal_migrasi WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = oldRes.rows[0] || null;
    if (!oldRow) return NextResponse.json({ ok: false, error: 'Data tidak ditemukan.' }, { status: 404 });

    await db.execute({ sql: `DELETE FROM saldo_awal_migrasi WHERE id = ?`, args: [id] });

    await logAudit({
      user: session,
      modul: 'SALDO_AWAL',
      aksi: 'HAPUS',
      targetId: String(id),
      ringkasan: `Hapus saldo awal [${oldRow.kategori}] ${oldRow.cabang} (${oldRow.tanggal})`,
      dataLama: oldRow,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, message: 'Data saldo awal dihapus.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghapus saldo awal';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
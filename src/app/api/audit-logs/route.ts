import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { ensureAuditSchema } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    await ensureAuditSchema();

    const { searchParams } = new URL(req.url);
    const bulan = (searchParams.get('bulan') || '').trim(); // format YYYY-MM
    const tanggal = (searchParams.get('tanggal') || '').trim(); // format YYYY-MM-DD
    const cabang = (searchParams.get('cabang') || 'ALL').trim().toUpperCase();
    const modul = (searchParams.get('modul') || 'ALL').trim().toUpperCase();
    const aksi = (searchParams.get('aksi') || 'ALL').trim().toUpperCase();
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const limitParsed = Number(searchParams.get('limit') || 200);
    const limitRaw = Number.isFinite(limitParsed) ? limitParsed : 200;
    const limit = Math.min(Math.max(Math.trunc(limitRaw), 20), 500);

    const conditions: string[] = [];
    const args: (string | number)[] = [];

    if (tanggal) {
      conditions.push(`substr(created_at, 1, 10) = ?`);
      args.push(tanggal);
    } else if (bulan) {
      conditions.push(`substr(created_at, 1, 7) = ?`);
      args.push(bulan);
    }

    if (cabang && cabang !== 'ALL') {
      conditions.push(`UPPER(COALESCE(cabang, '')) = ?`);
      args.push(cabang);
    }

    if (modul && modul !== 'ALL') {
      conditions.push(`UPPER(modul) = ?`);
      args.push(modul);
    }

    if (aksi && aksi !== 'ALL') {
      conditions.push(`UPPER(aksi) = ?`);
      args.push(aksi);
    }

    if (q) {
      conditions.push(
        `(LOWER(username) LIKE ? OR LOWER(COALESCE(user_email, '')) LIKE ? OR LOWER(COALESCE(user_nama, '')) LIKE ? OR LOWER(ringkasan) LIKE ? OR LOWER(COALESCE(target_id, '')) LIKE ?)`
      );
      const like = `%${q}%`;
      args.push(like, like, like, like, like);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await db.execute({
      sql: `
        SELECT
          id, user_id, username, user_email, user_nama, role, cabang,
          modul, aksi, target_id, ringkasan, data_lama, data_baru, ip_address, created_at
        FROM audit_logs
        ${whereSql}
        ORDER BY id DESC
        LIMIT ?
      `,
      args: [...args, limit],
    });

    return NextResponse.json({
      ok: true,
      rows: result.rows || [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memuat audit log';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }

  try {
    await ensureAuditSchema();

    const { searchParams } = new URL(req.url);
    const rawDays = Number(searchParams.get('olderThanDays') || 180);
    const days = Math.max(30, Number.isFinite(rawDays) ? Math.trunc(rawDays) : 180);

    const result = await db.execute({
      sql: `DELETE FROM audit_logs WHERE created_at < datetime('now', '+7 hours', ?)`,
      args: [`-${days} days`],
    });

    return NextResponse.json({
      ok: true,
      deleted: Number(result.rowsAffected || 0),
      message: `Berhasil membersihkan log yang lebih lama dari ${days} hari.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal membersihkan log lama';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

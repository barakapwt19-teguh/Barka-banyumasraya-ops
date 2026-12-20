import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { getSession, isStrongPassword, PASSWORD_RULE_MSG, UserRole } from '@/lib/auth';

const VALID_ROLES: UserRole[] = ['PUSAT', 'ADMIN_CABANG', 'STAF_CABANG'];

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  // Pusat melihat semua user; Cabang hanya melihat user di cabangnya sendiri
  const sql =
    session.role === 'PUSAT'
      ? `SELECT id, username, nama, role, cabang, created_at FROM users ORDER BY role DESC, cabang ASC, username ASC`
      : `SELECT id, username, nama, role, cabang, created_at FROM users WHERE cabang = ? ORDER BY username ASC`;

  const res = await db.execute({
    sql,
    args: session.role === 'PUSAT' ? [] : [session.cabang],
  });

  const users = res.rows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    nama: String(r.nama),
    role: String(r.role),
    cabang: String(r.cabang),
    createdAt: String(r.created_at || ''),
  }));

  return NextResponse.json({ ok: true, users });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const action = String(body.action || '');

    // 1. Ganti Password User (sendiri atau oleh Pusat)
    if (action === 'CHANGE_PASSWORD') {
      const targetId = Number(body.userId || session.id);
      const newPassword = String(body.newPassword || '').trim();

      if (!isStrongPassword(newPassword)) {
        return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
      }

      if (session.role !== 'PUSAT' && targetId !== session.id) {
        return NextResponse.json(
          { ok: false, error: 'Anda hanya dapat mengubah password akun sendiri.' },
          { status: 403 }
        );
      }

      const hash = await bcrypt.hash(newPassword, 10);
      await db.execute({
        sql: `UPDATE users SET password_hash = ? WHERE id = ?`,
        args: [hash, targetId],
      });

      return NextResponse.json({ ok: true, message: 'Password berhasil diperbarui.' });
    }

    // 2. Tambah User Baru (Khusus Role PUSAT)
    if (action === 'ADD_USER') {
      if (session.role !== 'PUSAT') {
        return NextResponse.json(
          { ok: false, error: 'Hanya akun PUSAT yang dapat menambah user baru.' },
          { status: 403 }
        );
      }

      const username = String(body.username || '').trim().toLowerCase();
      const nama = String(body.nama || '').trim();
      const rawRole = String(body.role || 'ADMIN_CABANG').trim().toUpperCase() as UserRole;
      const role: UserRole = VALID_ROLES.includes(rawRole) ? rawRole : 'ADMIN_CABANG';
      const cabang = role === 'PUSAT' ? 'ALL' : String(body.cabang || 'PURWOKERTO').trim().toUpperCase();
      const password = String(body.password || 'Baraka2026').trim();

      if (!username || !nama) {
        return NextResponse.json(
          { ok: false, error: 'Username dan nama lengkap wajib diisi.' },
          { status: 400 }
        );
      }

      if (!isStrongPassword(password)) {
        return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
      }

      const hash = await bcrypt.hash(password, 10);
      await db.execute({
        sql: `INSERT INTO users (username, password_hash, nama, role, cabang) VALUES (?, ?, ?, ?, ?)`,
        args: [username, hash, nama, role, cabang],
      });

      return NextResponse.json({
        ok: true,
        message: `Akun ${username} (${role} - ${cabang}) berhasil dibuat.`,
      });
    }

    // 3. Hapus User (Khusus Role PUSAT, tidak bisa hapus akun sendiri)
    if (action === 'DELETE_USER') {
      if (session.role !== 'PUSAT') {
        return NextResponse.json({ ok: false, error: 'Akses ditolak.' }, { status: 403 });
      }
      const targetId = Number(body.userId);
      if (targetId === session.id) {
        return NextResponse.json(
          { ok: false, error: 'Tidak dapat menghapus akun yang sedang login.' },
          { status: 400 }
        );
      }
      await db.execute({ sql: `DELETE FROM users WHERE id = ?`, args: [targetId] });
      return NextResponse.json({ ok: true, message: 'Akun user berhasil dihapus.' });
    }

    return NextResponse.json({ ok: false, error: 'Aksi tidak valid.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses pengaturan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
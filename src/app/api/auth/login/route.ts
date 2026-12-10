import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { COOKIE_NAME, createSessionToken, UserSession } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const { username, password } = await req.json();
    const uname = String(username || '').trim().toLowerCase();
    const pass = String(password || '');

    if (!uname || !pass) {
      return NextResponse.json({ ok: false, error: 'Username dan password wajib diisi.' }, { status: 400 });
    }

    const res = await db.execute({
      sql: `SELECT id, username, password_hash, nama, role, cabang FROM users WHERE LOWER(username) = ? LIMIT 1`,
      args: [uname],
    });

    if (res.rows.length === 0) {
      return NextResponse.json({ ok: false, error: 'Akun tidak ditemukan.' }, { status: 401 });
    }

    const row = res.rows[0];
    const valid = await bcrypt.compare(pass, String(row.password_hash));
    if (!valid) {
      return NextResponse.json({ ok: false, error: 'Password salah.' }, { status: 401 });
    }

    const sessionPayload: UserSession = {
      id: Number(row.id),
      username: String(row.username),
      nama: String(row.nama),
      role: (String(row.role) === 'PUSAT' ? 'PUSAT' : 'ADMIN_CABANG'),
      cabang: String(row.cabang),
    };

    const token = await createSessionToken(sessionPayload);
    const response = NextResponse.json({ ok: true, user: sessionPayload });

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 14, // 14 hari
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal login';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
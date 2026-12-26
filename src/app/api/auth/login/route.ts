import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { COOKIE_NAME, createSessionToken, UserRole, UserSession } from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';

const CAPTCHA_COOKIE = 'baraka_captcha';
const VALID_ROLES: UserRole[] = ['PUSAT', 'ADMIN_CABANG', 'STAF_CABANG'];

export async function POST(req: Request) {
  try {
    const { username, password, captchaAnswer } = await req.json();
    const uname = String(username || '').trim().toLowerCase();
    const pass = String(password || '');
    const userCaptcha = String(captchaAnswer || '').trim();

    if (!uname || !pass) {
      return NextResponse.json(
        { ok: false, error: 'Username dan password wajib diisi.' },
        { status: 400 }
      );
    }

    // Validasi Math CAPTCHA dari cookie httpOnly
    const cookieStore = await cookies();
    const expectedCaptcha = cookieStore.get(CAPTCHA_COOKIE)?.value;
    if (!expectedCaptcha || userCaptcha !== expectedCaptcha) {
      return NextResponse.json(
        { ok: false, error: 'Jawaban keamanan (CAPTCHA) salah atau kedaluwarsa. Silakan coba lagi.' },
        { status: 400 }
      );
    }

    await ensureAuditSchema();

    const res = await db.execute({
      sql: `SELECT id, username, email, email_verified, password_hash, nama, role, cabang FROM users WHERE LOWER(username) = ? LIMIT 1`,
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

    const rawRole = String(row.role || 'ADMIN_CABANG').trim().toUpperCase() as UserRole;
    const role: UserRole = VALID_ROLES.includes(rawRole) ? rawRole : 'ADMIN_CABANG';
    const userEmail = row.email ? String(row.email).trim().toLowerCase() : null;

    // Blokir login jika akun non-PUSAT memiliki email tetapi belum verifikasi OTP
    if (role !== 'PUSAT' && userEmail && Number(row.email_verified || 0) !== 1) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Email akun ini belum diverifikasi. Silakan buka link aktivasi di email Anda untuk verifikasi dan membuat password.',
        },
        { status: 403 }
      );
    }

    const sessionPayload: UserSession = {
      id: Number(row.id),
      username: String(row.username),
      nama: String(row.nama),
      role,
      cabang: String(row.cabang),
    };

    const token = await createSessionToken(sessionPayload);

    await logAudit({
      user: { ...sessionPayload, email: userEmail },
      modul: 'USERS',
      aksi: 'LOGIN',
      targetId: String(sessionPayload.id),
      ringkasan: `Login berhasil: ${sessionPayload.username} (${role} - ${sessionPayload.cabang})`,
      ipAddress: getClientIp(req),
    });

    const response = NextResponse.json({ ok: true, user: sessionPayload });

    // Hapus cookie CAPTCHA setelah berhasil login
    response.cookies.delete(CAPTCHA_COOKIE);

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12, // 12 jam (atau 60 * 60 * 24 untuk 1 hari)
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal login';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
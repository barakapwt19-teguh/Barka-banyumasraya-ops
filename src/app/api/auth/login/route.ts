import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { COOKIE_NAME, createSessionToken, UserRole, UserSession } from '@/lib/auth';
import { CAPTCHA_COOKIE, verifyCaptchaToken } from '@/lib/captcha';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';

const VALID_ROLES: UserRole[] = ['PUSAT', 'ADMIN_CABANG', 'STAF_CABANG'];

function clearCaptchaCookie(res: NextResponse) {
  res.cookies.set(CAPTCHA_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export async function POST(req: Request) {
  try {
    const { username, password, captchaAnswer } = await req.json();
    const uname = String(username || '').trim().toLowerCase();
    const pass = String(password || '');
    const userCaptcha = String(captchaAnswer || '').trim();

    if (!uname || !pass) {
      const res = NextResponse.json(
        { ok: false, error: 'Username dan password wajib diisi.' },
        { status: 400 }
      );
      clearCaptchaCookie(res);
      return res;
    }

    // Validasi Math CAPTCHA bertanda tangan HMAC (sekali pakai)
    const cookieStore = await cookies();
    const captchaCookie = cookieStore.get(CAPTCHA_COOKIE)?.value;
    if (!verifyCaptchaToken(captchaCookie, userCaptcha)) {
      const res = NextResponse.json(
        { ok: false, error: 'Jawaban keamanan (CAPTCHA) salah atau kedaluwarsa. Silakan coba lagi.' },
        { status: 400 }
      );
      clearCaptchaCookie(res);
      return res;
    }

    await ensureAuditSchema();

    const dbRes = await db.execute({
      sql: `SELECT id, username, email, email_verified, password_hash, nama, role, cabang FROM users WHERE LOWER(username) = ? LIMIT 1`,
      args: [uname],
    });

    if (dbRes.rows.length === 0) {
      const res = NextResponse.json(
        { ok: false, error: 'Username atau password salah.' },
        { status: 401 }
      );
      clearCaptchaCookie(res);
      return res;
    }

    const row = dbRes.rows[0];
    const valid = await bcrypt.compare(pass, String(row.password_hash));
    if (!valid) {
      const res = NextResponse.json(
        { ok: false, error: 'Username atau password salah.' },
        { status: 401 }
      );
      clearCaptchaCookie(res);
      return res;
    }

    const rawRole = String(row.role || 'ADMIN_CABANG').trim().toUpperCase() as UserRole;
    const role: UserRole = VALID_ROLES.includes(rawRole) ? rawRole : 'ADMIN_CABANG';
    const userEmail = row.email ? String(row.email).trim().toLowerCase() : null;

    // Blokir login jika akun non-PUSAT memiliki email tetapi belum verifikasi OTP
    if (role !== 'PUSAT' && userEmail && Number(row.email_verified || 0) !== 1) {
      const res = NextResponse.json(
        {
          ok: false,
          error:
            'Email akun ini belum diverifikasi. Silakan buka link aktivasi di email Anda untuk verifikasi dan membuat password.',
        },
        { status: 403 }
      );
      clearCaptchaCookie(res);
      return res;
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
    clearCaptchaCookie(response);

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12, // 12 jam
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal login';
    const res = NextResponse.json({ ok: false, error: msg }, { status: 500 });
    clearCaptchaCookie(res);
    return res;
  }
}

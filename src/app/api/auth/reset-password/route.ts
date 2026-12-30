import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import {
  isStrongPassword,
  PASSWORD_RULE_MSG,
  RESET_CTX_COOKIE,
  verifyResetContextToken,
} from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { verifyAndConsumeOtp } from '@/lib/email-otp';

export async function POST(req: Request) {
  try {
    await ensureAuditSchema();
    const { email, otp, newPassword } = await req.json();

    const cookieStore = await cookies();
    const cookieEmail = await verifyResetContextToken(cookieStore.get(RESET_CTX_COOKIE)?.value);
    const cleanEmail = cookieEmail || String(email || '').trim().toLowerCase();
    const cleanOtp = String(otp || '').trim();
    const pass = String(newPassword || '');

    if (!cleanEmail || !cleanOtp || !pass) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Sesi reset password tidak ditemukan atau belum lengkap. Silakan minta ulang OTP.',
        },
        { status: 400 }
      );
    }

    if (!isStrongPassword(pass)) {
      return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
    }

    const check = await verifyAndConsumeOtp(cleanEmail, 'RESET_PASSWORD', cleanOtp);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
    }

    const hash = await bcrypt.hash(pass, 10);
    await db.execute({
      sql: `UPDATE users SET password_hash = ? WHERE id = ?`,
      args: [hash, check.userId],
    });

    const userRes = await db.execute({
      sql: `SELECT id, username, nama, email, role, cabang FROM users WHERE id = ? LIMIT 1`,
      args: [check.userId],
    });
    const u = userRes.rows[0];
    if (u) {
      await logAudit({
        user: {
          id: Number(u.id),
          username: String(u.username),
          nama: String(u.nama),
          role: String(u.role),
          cabang: String(u.cabang),
          email: u.email ? String(u.email) : null,
        },
        modul: 'USERS',
        aksi: 'RESET_PASSWORD',
        targetId: String(u.id),
        ringkasan: `Reset password berhasil via OTP email (${cleanEmail})`,
        ipAddress: getClientIp(req),
      });
    }

    const response = NextResponse.json({
      ok: true,
      message: 'Password berhasil direset. Silakan login dengan password baru.',
    });
    response.cookies.set(RESET_CTX_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mereset password';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

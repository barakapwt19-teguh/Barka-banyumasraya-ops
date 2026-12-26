import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { isStrongPassword, PASSWORD_RULE_MSG } from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { verifyAndConsumeOtp } from '@/lib/email-otp';

export async function POST(req: Request) {
  try {
    await ensureAuditSchema();
    const { email, otp, newPassword } = await req.json();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanOtp = String(otp || '').trim();
    const pass = String(newPassword || '').trim();

    if (!cleanEmail || !cleanOtp || !pass) {
      return NextResponse.json(
        { ok: false, error: 'Email, kode OTP, dan password baru wajib diisi.' },
        { status: 400 }
      );
    }

    if (!isStrongPassword(pass)) {
      return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
    }

    const check = await verifyAndConsumeOtp(cleanEmail, 'VERIFY_EMAIL', cleanOtp);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
    }

    const hash = await bcrypt.hash(pass, 10);
    await db.execute({
      sql: `UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?`,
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
        aksi: 'GANTI_PASSWORD',
        targetId: String(u.id),
        ringkasan: `Aktivasi akun & set password mandiri via OTP email (${cleanEmail})`,
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json({
      ok: true,
      message: 'Email terverifikasi & password berhasil dibuat. Silakan login.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan akun';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
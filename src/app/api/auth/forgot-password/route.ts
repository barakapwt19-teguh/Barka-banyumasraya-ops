import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createResetContextToken, RESET_CTX_COOKIE } from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { createAndSaveOtp, getOtpCooldownSeconds, sendOtpEmail } from '@/lib/email-otp';

export async function POST(req: Request) {
  try {
    await ensureAuditSchema();
    const { identifier } = await req.json(); // bisa username atau email
    const q = String(identifier || '').trim().toLowerCase();

    if (!q) {
      return NextResponse.json(
        { ok: false, error: 'Masukkan username atau email terdaftar.' },
        { status: 400 }
      );
    }

    const res = await db.execute({
      sql: `SELECT id, username, nama, email, role, cabang
            FROM users
            WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?
            LIMIT 1`,
      args: [q, q],
    });

    if (res.rows.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Akun dengan username/email tersebut tidak ditemukan.' },
        { status: 404 }
      );
    }

    const row = res.rows[0];
    const email = String(row.email || '').trim().toLowerCase();
    if (!email) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Akun ini belum memiliki email terdaftar. Hubungi Admin PUSAT untuk reset password.',
        },
        { status: 400 }
      );
    }

    const cooldown = await getOtpCooldownSeconds(email, 'RESET_PASSWORD');
    if (cooldown > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Mohon tunggu ${cooldown} detik sebelum meminta kode OTP baru.`,
        },
        { status: 429 }
      );
    }

    const code = await createAndSaveOtp(Number(row.id), email, 'RESET_PASSWORD');
    await sendOtpEmail({
      to: email,
      nama: String(row.nama || row.username),
      code,
      purpose: 'RESET_PASSWORD',
    });

    await logAudit({
      user: {
        id: Number(row.id),
        username: String(row.username),
        nama: String(row.nama),
        role: String(row.role),
        cabang: String(row.cabang),
        email,
      },
      modul: 'USERS',
      aksi: 'REQUEST_OTP_RESET',
      targetId: String(row.id),
      ringkasan: `Kirim OTP reset password ke ${email}`,
      ipAddress: getClientIp(req),
    });

    // Masking email untuk ditampilkan ke UI (misal: te***@gmail.com)
    const [local, domain] = email.split('@');
    const maskedEmail =
      local && domain
        ? `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`
        : '***';

    // Simpan email asli di cookie HttpOnly bertanda tangan agar tidak bocor ke response JSON
    const resetCtxToken = await createResetContextToken(email);
    const response = NextResponse.json({
      ok: true,
      maskedEmail,
      message: `Kode OTP 6 digit telah dikirim ke ${maskedEmail}.`,
    });
    response.cookies.set(RESET_CTX_COOKIE, resetCtxToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 10, // 10 menit
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim OTP reset password';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

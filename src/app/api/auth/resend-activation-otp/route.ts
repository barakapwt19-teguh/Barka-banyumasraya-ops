import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAppBaseUrl } from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { createAndSaveOtp, getOtpCooldownSeconds, sendOtpEmail } from '@/lib/email-otp';

export async function POST(req: Request) {
  try {
    await ensureAuditSchema();
    const { email } = await req.json();
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail) {
      return NextResponse.json(
        { ok: false, error: 'Masukkan alamat email yang terdaftar.' },
        { status: 400 }
      );
    }

    const res = await db.execute({
      sql: `SELECT id, username, nama, email, role, cabang, email_verified
            FROM users
            WHERE LOWER(COALESCE(email, '')) = ?
            LIMIT 1`,
      args: [cleanEmail],
    });

    if (res.rows.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Email tersebut tidak terdaftar di sistem.' },
        { status: 404 }
      );
    }

    const row = res.rows[0];
    if (Number(row.email_verified || 0) === 1) {
      return NextResponse.json(
        { ok: false, error: 'Email ini sudah terverifikasi. Silakan langsung login.' },
        { status: 400 }
      );
    }

    const cooldown = await getOtpCooldownSeconds(cleanEmail, 'VERIFY_EMAIL');
    if (cooldown > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Mohon tunggu ${cooldown} detik sebelum meminta kode OTP baru.`,
        },
        { status: 429 }
      );
    }

    const code = await createAndSaveOtp(Number(row.id), cleanEmail, 'VERIFY_EMAIL');
    const activateUrl = `${getAppBaseUrl()}/activate?email=${encodeURIComponent(cleanEmail)}`;

    await sendOtpEmail({
      to: cleanEmail,
      nama: String(row.nama || row.username),
      code,
      purpose: 'VERIFY_EMAIL',
      actionUrl: activateUrl,
    });

    await logAudit({
      user: {
        id: Number(row.id),
        username: String(row.username),
        nama: String(row.nama),
        role: String(row.role),
        cabang: String(row.cabang),
        email: cleanEmail,
      },
      modul: 'USERS',
      aksi: 'REQUEST_OTP_RESET',
      targetId: String(row.id),
      ringkasan: `Kirim ulang OTP aktivasi akun ke ${cleanEmail}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      message: `Kode OTP baru telah dikirim ulang ke ${cleanEmail}. Berlaku 10 menit.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim ulang OTP';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { createAndSaveOtp, sendOtpEmail } from '@/lib/email-otp';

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
        : email;

    return NextResponse.json({
      ok: true,
      email,
      maskedEmail,
      message: `Kode OTP 6 digit telah dikirim ke ${maskedEmail}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim OTP reset password';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
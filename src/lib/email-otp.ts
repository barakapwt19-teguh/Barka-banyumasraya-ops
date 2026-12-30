import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import nodemailer from 'nodemailer';

let otpSchemaReady = false;
const OTP_TTL_MS = 10 * 60 * 1000; // berlaku 10 menit
const OTP_COOLDOWN_MS = 60 * 1000; // jeda kirim ulang 60 detik
const MAX_OTP_ATTEMPTS = 5;

function escapeHtml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function ensureOtpSchema() {
  if (otpSchemaReady) return;
  await db.execute(`
    CREATE TABLE IF NOT EXISTS email_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email, purpose, used)`
  );
  try {
    await db.execute(`ALTER TABLE email_otps ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0`);
  } catch {
    // Abaikan jika kolom sudah ada
  }
  otpSchemaReady = true;
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function getOtpCooldownSeconds(
  email: string,
  purpose: 'RESET_PASSWORD' | 'VERIFY_EMAIL'
): Promise<number> {
  await ensureOtpSchema();
  const cleanEmail = email.trim().toLowerCase();
  const res = await db.execute({
    sql: `SELECT expires_at FROM email_otps
          WHERE LOWER(email) = ? AND purpose = ?
          ORDER BY id DESC LIMIT 1`,
    args: [cleanEmail, purpose],
  });
  if (res.rows.length === 0) return 0;
  const expiresAt = Number(res.rows[0].expires_at || 0);
  const createdAtApprox = expiresAt - OTP_TTL_MS;
  const remainingMs = createdAtApprox + OTP_COOLDOWN_MS - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export async function createAndSaveOtp(
  userId: number,
  email: string,
  purpose: 'RESET_PASSWORD' | 'VERIFY_EMAIL'
): Promise<string> {
  await ensureOtpSchema();
  const cleanEmail = email.trim().toLowerCase();
  const code = generateOtpCode();
  const otpHash = await bcrypt.hash(code, 8);
  const expiresAt = Date.now() + OTP_TTL_MS;

  // Hanguskan OTP lama yang belum dipakai untuk email & tujuan yang sama
  await db.execute({
    sql: `UPDATE email_otps SET used = 1 WHERE LOWER(email) = ? AND purpose = ? AND used = 0`,
    args: [cleanEmail, purpose],
  });

  await db.execute({
    sql: `INSERT INTO email_otps (user_id, email, purpose, otp_hash, expires_at, used, attempts)
          VALUES (?, ?, ?, ?, ?, 0, 0)`,
    args: [userId, cleanEmail, purpose, otpHash, expiresAt],
  });

  return code;
}

export async function verifyAndConsumeOtp(
  email: string,
  purpose: 'RESET_PASSWORD' | 'VERIFY_EMAIL',
  code: string
): Promise<{ ok: true; userId: number } | { ok: false; error: string }> {
  await ensureOtpSchema();
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.trim();

  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: 'Kode OTP harus 6 digit angka.' };
  }

  const res = await db.execute({
    sql: `SELECT id, user_id, otp_hash, expires_at, attempts
          FROM email_otps
          WHERE LOWER(email) = ? AND purpose = ? AND used = 0
          ORDER BY id DESC LIMIT 1`,
    args: [cleanEmail, purpose],
  });

  if (res.rows.length === 0) {
    return { ok: false, error: 'Kode OTP tidak ditemukan atau sudah digunakan.' };
  }

  const row = res.rows[0];
  const otpId = Number(row.id);
  const attempts = Number(row.attempts || 0);

  if (Date.now() > Number(row.expires_at)) {
    return { ok: false, error: 'Kode OTP sudah kedaluwarsa (lebih dari 10 menit). Silakan minta ulang.' };
  }

  if (attempts >= MAX_OTP_ATTEMPTS) {
    await db.execute({ sql: `UPDATE email_otps SET used = 1 WHERE id = ?`, args: [otpId] });
    return { ok: false, error: 'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.' };
  }

  const valid = await bcrypt.compare(cleanCode, String(row.otp_hash));
  if (!valid) {
    const nextAttempts = attempts + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      await db.execute({
        sql: `UPDATE email_otps SET attempts = ?, used = 1 WHERE id = ?`,
        args: [nextAttempts, otpId],
      });
      return {
        ok: false,
        error: 'Terlalu banyak percobaan OTP salah. Kode OTP telah dibatalkan, silakan minta ulang.',
      };
    }
    await db.execute({
      sql: `UPDATE email_otps SET attempts = ? WHERE id = ?`,
      args: [nextAttempts, otpId],
    });
    return {
      ok: false,
      error: `Kode OTP salah. Sisa percobaan: ${MAX_OTP_ATTEMPTS - nextAttempts}.`,
    };
  }

  await db.execute({
    sql: `UPDATE email_otps SET used = 1 WHERE id = ?`,
    args: [otpId],
  });

  return { ok: true, userId: Number(row.user_id) };
}

export async function sendOtpEmail(params: {
  to: string;
  nama: string;
  code: string;
  purpose: 'RESET_PASSWORD' | 'VERIFY_EMAIL';
  actionUrl?: string;
}) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    throw new Error('GMAIL_USER atau GMAIL_APP_PASSWORD belum diatur di environment variable.');
  }

  const isReset = params.purpose === 'RESET_PASSWORD';
  const subject = isReset
    ? `Kode OTP Reset Password — ${params.code}`
    : `Kode OTP Verifikasi Email Akun — ${params.code}`;

  const title = isReset ? 'Permintaan Reset Password' : 'Verifikasi Email Akun Baru';
  const desc = isReset
    ? 'Gunakan kode OTP berikut untuk mereset password akun Anda:'
    : 'Gunakan kode OTP berikut untuk memverifikasi alamat email akun Anda:';

  const safeNama = escapeHtml(params.nama);
  const safeCode = escapeHtml(params.code);
  const safeActionUrl = params.actionUrl ? escapeHtml(params.actionUrl) : '';

  const buttonHtml = safeActionUrl
    ? `<div style="text-align: center; margin: 18px 0;">
         <a href="${safeActionUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 13px; padding: 10px 20px; border-radius: 8px;">
           Buka Halaman Aktivasi Akun
         </a>
       </div>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 16px 20px;">
        <h2 style="margin: 0; font-size: 16px;">${title}</h2>
      </div>
      <div style="padding: 20px; color: #1e293b; font-size: 14px; line-height: 1.5;">
        <p style="margin-top: 0;">Halo <strong>${safeNama}</strong>,</p>
        <p>${desc}</p>
        <div style="text-align: center; margin: 20px 0;">
          <span style="display: inline-block; font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 12px 24px; background: #e0f2fe; color: #0c4a6e; border-radius: 8px;">
            ${safeCode}
          </span>
        </div>
        ${buttonHtml}
        <p style="font-size: 12px; color: #64748b;">
          Kode ini berlaku selama <strong>10 menit</strong>. Abaikan email ini jika Anda tidak merasa melakukan permintaan ini.
        </p>
      </div>
    </div>
  `;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"Baraka Ops" <${user}>`,
    to: params.to,
    subject,
    html,
  });
}

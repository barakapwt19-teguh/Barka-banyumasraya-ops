import crypto from 'crypto';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { getAppBaseUrl, getSession, isStrongPassword, PASSWORD_RULE_MSG, UserRole } from '@/lib/auth';
import { ensureAuditSchema, getClientIp, logAudit } from '@/lib/audit';
import { createAndSaveOtp, sendOtpEmail } from '@/lib/email-otp';

const VALID_ROLES: UserRole[] = ['PUSAT', 'ADMIN_CABANG', 'STAF_CABANG'];

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureAuditSchema();

  // Pusat melihat semua user; Cabang hanya melihat user di cabangnya sendiri
  const sql =
    session.role === 'PUSAT'
      ? `SELECT id, username, nama, email, role, cabang, created_at FROM users ORDER BY role DESC, cabang ASC, username ASC`
      : `SELECT id, username, nama, email, role, cabang, created_at FROM users WHERE cabang = ? ORDER BY username ASC`;

  const res = await db.execute({
    sql,
    args: session.role === 'PUSAT' ? [] : [session.cabang],
  });

  const users = res.rows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    nama: String(r.nama),
    email: r.email ? String(r.email) : '',
    role: String(r.role),
    cabang: String(r.cabang),
    createdAt: String(r.created_at || ''),
  }));

  return NextResponse.json({ ok: true, users });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureAuditSchema();

  try {
    const body = await req.json();
    const action = String(body.action || '');

    // 1. Ganti Password User (sendiri atau oleh Pusat)
    if (action === 'CHANGE_PASSWORD') {
      const targetId = Number(body.userId || session.id);
      const newPassword = String(body.newPassword || '');

      if (!isStrongPassword(newPassword)) {
        return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
      }

      if (session.role !== 'PUSAT' && targetId !== session.id) {
        return NextResponse.json(
          { ok: false, error: 'Anda hanya dapat mengubah password akun sendiri.' },
          { status: 403 }
        );
      }

      const targetRes = await db.execute({
        sql: `SELECT username, nama, cabang FROM users WHERE id = ? LIMIT 1`,
        args: [targetId],
      });
      const targetRow = targetRes.rows[0] || null;

      const hash = await bcrypt.hash(newPassword, 10);
      await db.execute({
        sql: `UPDATE users SET password_hash = ? WHERE id = ?`,
        args: [hash, targetId],
      });

      const isSelf = targetId === session.id;
      await logAudit({
        user: session,
        modul: 'USERS',
        aksi: isSelf ? 'GANTI_PASSWORD' : 'RESET_PASSWORD',
        targetId: String(targetId),
        ringkasan: isSelf
          ? `Ganti password akun sendiri (${session.username})`
          : `Reset password akun ${String(targetRow?.username || targetId)} (${String(targetRow?.cabang || '-')})`,
        ipAddress: getClientIp(req),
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
      const email = String(body.email || '').trim().toLowerCase() || null;
      const rawRole = String(body.role || 'ADMIN_CABANG').trim().toUpperCase() as UserRole;
      const role: UserRole = VALID_ROLES.includes(rawRole) ? rawRole : 'ADMIN_CABANG';
      const cabang = role === 'PUSAT' ? 'ALL' : String(body.cabang || 'PURWOKERTO').trim().toUpperCase();
      const rawPassword = String(body.password || '');
      const password = rawPassword || (email ? `${crypto.randomBytes(12).toString('base64url')}Aa1` : '');

      if (!username || !nama) {
        return NextResponse.json(
          { ok: false, error: 'Username dan nama lengkap wajib diisi.' },
          { status: 400 }
        );
      }

      if (!password) {
        return NextResponse.json(
          { ok: false, error: 'Password wajib diisi jika email aktivasi tidak dicantumkan.' },
          { status: 400 }
        );
      }

      if (!isStrongPassword(password)) {
        return NextResponse.json({ ok: false, error: PASSWORD_RULE_MSG }, { status: 400 });
      }

      const hash = await bcrypt.hash(password, 10);
      const insertRes = await db.execute({
        sql: `INSERT INTO users (username, password_hash, nama, email, role, cabang) VALUES (?, ?, ?, ?, ?, ?)`,
        args: [username, hash, nama, email, role, cabang],
      });

      const newUserId = Number(insertRes.lastInsertRowid);
      const cleanEmail = String(email || '').trim().toLowerCase();
      let emailInfo = '';

      if (cleanEmail && newUserId) {
        try {
          const code = await createAndSaveOtp(newUserId, cleanEmail, 'VERIFY_EMAIL');
          const activateUrl = `${getAppBaseUrl()}/activate?email=${encodeURIComponent(cleanEmail)}`;

          await sendOtpEmail({
            to: cleanEmail,
            nama: String(nama || username),
            code,
            purpose: 'VERIFY_EMAIL',
            actionUrl: activateUrl, 
          });

          emailInfo = ` Email aktivasi (OTP + link) telah dikirim ke ${cleanEmail}.`;
        } catch (mailErr) {
          console.error('Gagal kirim email aktivasi:', mailErr);
          emailInfo = ' (Akun dibuat, namun email aktivasi gagal terkirim — cek GMAIL_USER / GMAIL_APP_PASSWORD).';
        }
      }

      await logAudit({
        user: session,
        modul: 'USERS',
        aksi: 'TAMBAH',
        targetId: newUserId ? String(newUserId) : username,
        ringkasan: `Tambah akun baru ${username} (${role} - ${cabang})`,
        dataBaru: { username, nama, email, role, cabang },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({
        ok: true,
        message: `Akun ${username} (${role} - ${cabang}) berhasil dibuat.${emailInfo}`,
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

      const existingRes = await db.execute({
        sql: `SELECT id, username, nama, email, role, cabang FROM users WHERE id = ? LIMIT 1`,
        args: [targetId],
      });
      const oldRow = existingRes.rows[0] || null;

      await db.execute({ sql: `DELETE FROM users WHERE id = ?`, args: [targetId] });

      if (oldRow) {
        await logAudit({
          user: session,
          modul: 'USERS',
          aksi: 'HAPUS',
          targetId: String(targetId),
          ringkasan: `Hapus akun ${String(oldRow.username)} (${String(oldRow.role)} - ${String(oldRow.cabang)})`,
          dataLama: {
            username: oldRow.username,
            nama: oldRow.nama,
            email: oldRow.email,
            role: oldRow.role,
            cabang: oldRow.cabang,
          },
          ipAddress: getClientIp(req),
        });
      }

      return NextResponse.json({ ok: true, message: 'Akun user berhasil dihapus.' });
    }

    return NextResponse.json({ ok: false, error: 'Aksi tidak valid.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses pengaturan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
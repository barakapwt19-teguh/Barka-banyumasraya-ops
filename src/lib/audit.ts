import { db } from '@/lib/db';

export type AuditAksi =
  | 'TAMBAH'
  | 'EDIT'
  | 'HAPUS'
  | 'LOGIN'
  | 'LOGOUT'
  | 'RESET_PASSWORD'
  | 'GANTI_PASSWORD'
  | 'SYNC'
  | 'REQUEST_OTP_RESET';

export interface AuditInput {
  user?: {
    id?: number | string | null;
    username?: string | null;
    email?: string | null;
    nama?: string | null;
    role?: string | null;
    cabang?: string | null;
  } | null;
  modul: string; // 'TERIMA' | 'KIRIM' | 'KAS_GUDANG' | 'PENAMPUNG' | 'ARMADA' | 'LAPORAN' | 'HR' | 'USERS'
  aksi: AuditAksi;
  targetId?: string | number | null;
  ringkasan: string;
  dataLama?: unknown;
  dataBaru?: unknown;
  ipAddress?: string | null;
}

let auditTableReady = false;

/**
 * Memastikan tabel `audit_logs` dan kolom `email` di `users` tersedia.
 * Aman dipanggil berkali-kali (idempotent).
 */
export async function ensureAuditSchema() {
  if (auditTableReady) return;

  await db.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL,
      user_email TEXT,
      user_nama TEXT,
      role TEXT,
      cabang TEXT,
      modul TEXT NOT NULL,
      aksi TEXT NOT NULL,
      target_id TEXT,
      ringkasan TEXT NOT NULL,
      data_lama TEXT,
      data_baru TEXT,
      ip_address TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `);

  // Index agar filter cepat meski log sudah puluhan ribu baris
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs (created_at DESC)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_audit_modul ON audit_logs (modul)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_audit_cabang ON audit_logs (cabang)`
  );

  // Tambahkan kolom email & email_verified di tabel users jika belum ada
  try {
    await db.execute(`ALTER TABLE users ADD COLUMN email TEXT`);
  } catch {
    // Abaikan jika kolom sudah ada
  }
  try {
    await db.execute(`ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0`);
  } catch {
    // Abaikan jika kolom sudah ada
  }

  auditTableReady = true;
}

/**
 * Simpan 1 catatan audit log. Tidak melempar error ke proses utama
 * agar gagal catat log tidak pernah membatalkan transaksi kas/resi.
 */
export async function logAudit(input: AuditInput): Promise<void> {
  try {
    await ensureAuditSchema();

    const u = input.user || {};
    const username = String(u.username || 'system').trim();
    const userEmail = u.email ? String(u.email).trim().toLowerCase() : null;
    const userNama = u.nama ? String(u.nama).trim() : null;
    const role = u.role ? String(u.role).trim() : null;
    const cabang = u.cabang ? String(u.cabang).trim().toUpperCase() : null;
    const targetId =
      input.targetId !== undefined && input.targetId !== null
        ? String(input.targetId)
        : null;

    const toJson = (val: unknown) => {
      if (val === undefined || val === null) return null;
      try {
        return JSON.stringify(val);
      } catch {
        return null;
      }
    };

    await db.execute({
      sql: `
        INSERT INTO audit_logs (
          user_id, username, user_email, user_nama, role, cabang,
          modul, aksi, target_id, ringkasan, data_lama, data_baru, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        u.id !== undefined && u.id !== null ? Number(u.id) || null : null,
        username,
        userEmail,
        userNama,
        role,
        cabang,
        String(input.modul || 'UMUM').toUpperCase(),
        String(input.aksi || 'EDIT').toUpperCase(),
        targetId,
        String(input.ringkasan || '-').slice(0, 500),
        toJson(input.dataLama),
        toJson(input.dataBaru),
        input.ipAddress ? String(input.ipAddress).slice(0, 64) : null,
      ],
    });
  } catch (err) {
    console.error('[AUDIT_LOG_ERROR]', err);
  }
}

/** Helper opsional untuk ambil IP dari Request Next.js */
export function getClientIp(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || null;
}
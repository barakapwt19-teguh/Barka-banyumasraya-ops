import crypto from 'crypto';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, CABANG_LIST } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { initDatabaseSchema } from '@/lib/schema';

function isValidSetupSecret(incoming: string): boolean {
  const expected = process.env.SETUP_SECRET;
  if (!expected || !incoming) return false;
  const a = Buffer.from(incoming);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function authorizeSetup(req: Request): Promise<NextResponse | null> {
  const headerToken = req.headers.get('x-setup-token') || '';
  if (isValidSetupSecret(headerToken)) return null;

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'PUSAT') {
    return NextResponse.json({ ok: false, error: 'Akses khusus PUSAT.' }, { status: 403 });
  }
  return null;
}

export async function GET(req: Request) {
  const denied = await authorizeSetup(req);
  if (denied) return denied;

  try {
    await initDatabaseSchema();

    return NextResponse.json({
      ok: true,
      message: 'Skema database Turso berhasil diinisialisasi.',
      cabang: CABANG_LIST,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal inisialisasi database';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const denied = await authorizeSetup(req);
  if (denied) return denied;

  try {
    await initDatabaseSchema();

    const seedPassword = process.env.DEFAULT_SEED_PASSWORD;
    if (!seedPassword || seedPassword.length < 8) {
      return NextResponse.json(
        {
          ok: false,
          error: 'DEFAULT_SEED_PASSWORD (min. 8 karakter) belum diatur di environment variable.',
        },
        { status: 400 }
      );
    }

    const defaultHash = await bcrypt.hash(seedPassword, 10);
    const cabangUsers = [
      { username: 'admin', nama: 'Admin Pusat', role: 'PUSAT', cabang: 'ALL' },
      { username: 'pwt', nama: 'Admin Purwokerto', role: 'ADMIN_CABANG', cabang: 'PURWOKERTO' },
      { username: 'clp', nama: 'Admin Cilacap', role: 'ADMIN_CABANG', cabang: 'CILACAP' },
      { username: 'pbg', nama: 'Admin Purbalingga', role: 'ADMIN_CABANG', cabang: 'PURBALINGGA' },
      { username: 'bnr', nama: 'Admin Banjarnegara', role: 'ADMIN_CABANG', cabang: 'BANJARNEGARA' },
      { username: 'kbm', nama: 'Admin Kebumen', role: 'ADMIN_CABANG', cabang: 'KEBUMEN' },
      { username: 'bms', nama: 'Admin Banyumas Selatan', role: 'ADMIN_CABANG', cabang: 'BANYUMAS SELATAN' },
    ];

    for (const u of cabangUsers) {
      await db.execute({
        sql: `INSERT OR IGNORE INTO users (username, password_hash, nama, role, cabang) VALUES (?, ?, ?, ?, ?)`,
        args: [u.username, defaultHash, u.nama, u.role, u.cabang],
      });
    }

    return NextResponse.json({
      ok: true,
      message: 'Skema database Turso & seed akun awal selesai.',
      cabang: CABANG_LIST,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal inisialisasi database';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, CABANG_LIST } from '@/lib/db';
import { initDatabaseSchema } from '@/lib/schema';

export async function GET() {
  try {
    await initDatabaseSchema();

    const defaultHash = await bcrypt.hash('baraka123', 10);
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
      message: 'Skema database Turso & akun 6 cabang berhasil dibuat.',
      cabang: CABANG_LIST,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal inisialisasi database';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
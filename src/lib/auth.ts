import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

const SECRET_KEY = new TextEncoder().encode(
  process.env.JWT_SECRET || 'baraka-express-banyumas-raya-2026-secret'
);

export const COOKIE_NAME = 'baraka_session';

export type UserRole = 'PUSAT' | 'ADMIN_CABANG' | 'STAF_CABANG';

export interface UserSession {
  id: number;
  username: string;
  nama: string;
  role: UserRole;
  cabang: string; // 'ALL' untuk PUSAT, atau nama cabang spesifik
}

export const PASSWORD_RULE_MSG =
  'Password minimal 8 karakter, harus mengandung huruf besar, huruf kecil, dan angka.';

export function isStrongPassword(password: string): boolean {
  if (password.length < 8) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
}

// Helper: cek apakah role boleh akses modul terbatas (Payroll / HR & Laporan Bulanan)
export function canAccessRestricted(role?: string | null): boolean {
  return role === 'PUSAT' || role === 'ADMIN_CABANG';
}

export async function createSessionToken(payload: UserSession): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(SECRET_KEY);
}

export async function getSession(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, SECRET_KEY);
    return payload as unknown as UserSession;
  } catch {
    return null;
  }
}

// Memastikan admin/staf cabang tidak bisa memanipulasi parameter cabang lain lewat API
export function resolveAllowedCabang(session: UserSession, requestedCabang?: string | null): string {
  if (session.role === 'PUSAT') {
    const req = String(requestedCabang || 'ALL').trim().toUpperCase();
    return req || 'ALL';
  }
  return session.cabang;
}
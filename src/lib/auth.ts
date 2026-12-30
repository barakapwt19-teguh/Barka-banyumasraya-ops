import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

export const COOKIE_NAME = 'baraka_session';
export const RESET_CTX_COOKIE = 'baraka_reset_ctx';

export type UserRole = 'PUSAT' | 'ADMIN_CABANG' | 'STAF_CABANG';

export interface UserSession {
  id: number;
  username: string;
  nama: string;
  role: UserRole;
  cabang: string; // 'ALL' untuk PUSAT, atau nama cabang spesifik
}

export function getAuthSecretString(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET belum dikonfigurasi di environment variable.');
  }
  return secret;
}

function getJwtSecret(): Uint8Array {
  return new TextEncoder().encode(getAuthSecretString());
}

export function getAppBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return `https://${vercelProd.replace(/\/+$/, '')}`;
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/\/+$/, '')}`;
  return 'http://localhost:3000';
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
    .sign(getJwtSecret());
}

export async function getSession(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload as unknown as UserSession;
  } catch {
    return null;
  }
}

export async function createResetContextToken(email: string): Promise<string> {
  return await new SignJWT({ email: email.trim().toLowerCase(), purpose: 'RESET_PASSWORD' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(getJwtSecret());
}

export async function verifyResetContextToken(token?: string | null): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.purpose !== 'RESET_PASSWORD' || typeof payload.email !== 'string') {
      return null;
    }
    return payload.email.trim().toLowerCase();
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

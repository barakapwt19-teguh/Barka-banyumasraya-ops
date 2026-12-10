import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

const SECRET_KEY = new TextEncoder().encode(
  process.env.JWT_SECRET || 'baraka-express-banyumas-raya-2026-secret'
);

export const COOKIE_NAME = 'baraka_session';

export interface UserSession {
  id: number;
  username: string;
  nama: string;
  role: 'PUSAT' | 'ADMIN_CABANG';
  cabang: string; // 'ALL' untuk PUSAT, atau nama cabang spesifik
}

export async function createSessionToken(payload: UserSession): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('14d')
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

// Memastikan admin cabang tidak bisa memanipulasi parameter cabang lain lewat API
export function resolveAllowedCabang(session: UserSession, requestedCabang?: string | null): string {
  if (session.role === 'PUSAT') {
    const req = String(requestedCabang || 'ALL').trim().toUpperCase();
    return req || 'ALL';
  }
  return session.cabang;
}
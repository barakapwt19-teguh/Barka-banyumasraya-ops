import { NextResponse } from 'next/server';
import { COOKIE_NAME, getSession } from '@/lib/auth';
import { getClientIp, logAudit } from '@/lib/audit';

export async function POST(req: Request) {
  const session = await getSession();
  if (session) {
    await logAudit({
      user: session,
      modul: 'USERS',
      aksi: 'LOGOUT',
      targetId: String(session.id),
      ringkasan: `Logout: ${session.username} (${session.role} - ${session.cabang})`,
      ipAddress: getClientIp(req),
    });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}

import { NextResponse } from 'next/server';

export const CAPTCHA_COOKIE = 'baraka_captcha';

export async function GET() {
  const a = Math.floor(Math.random() * 9) + 1; // 1–9
  const b = Math.floor(Math.random() * 9) + 1; // 1–9
  const answer = String(a + b);

  const response = NextResponse.json({
    ok: true,
    question: `${a} + ${b} = ?`,
  });

  response.cookies.set(CAPTCHA_COOKIE, answer, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 5, // berlaku 5 menit
  });

  return response;
}
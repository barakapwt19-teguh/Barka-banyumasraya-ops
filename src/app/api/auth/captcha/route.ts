import { NextResponse } from 'next/server';
import { CAPTCHA_COOKIE, createCaptchaChallenge } from '@/lib/captcha';

export { CAPTCHA_COOKIE };

export async function GET() {
  try {
    const { question, cookieValue } = createCaptchaChallenge();

    const response = NextResponse.json(
      { ok: true, question },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );

    response.cookies.set(CAPTCHA_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 5, // berlaku 5 menit
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat verifikasi keamanan.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }
}

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  if (process.env.MAINTENANCE_READONLY !== 'true') {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();

  // Izinkan semua GET (baca data), login, dan logout
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return NextResponse.next();
  }
  if (
    pathname.startsWith('/api/auth/login') ||
    pathname.startsWith('/api/auth/logout')
  ) {
    return NextResponse.next();
  }

  return NextResponse.json(
    {
      ok: false,
      error:
        'Sistem sedang dalam mode perawatan dan pembersihan data uji coba (Read-Only). Sementara tidak bisa input/edit/hapus data.',
    },
    { status: 403 }
  );
}

export const config = {
  matcher: ['/api/:path*'],
};
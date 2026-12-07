import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySessionToken } from '@/lib/session';

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get('auth_token')?.value;
  let session = null;
  try {
    session = await verifySessionToken(token);
  } catch (err) {
    console.error('[Proxy] Session verification failed:', err);
    session = null;
  }
  const isAuthenticated = !!session;
  const verifiedRole = session?.role;

  // 1. If accessing Login page
  if (pathname === '/login') {
    if (request.nextUrl.searchParams.get('reason') === 'session_expired') {
      const response = NextResponse.next();
      if (token) response.cookies.delete('auth_token');
      return response;
    }
    if (isAuthenticated) {
      if (verifiedRole === 'DELIVERY_PARTNER') {
        return NextResponse.redirect(new URL('/', request.url));
      }
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    return NextResponse.next();
  }

  // 2. Admin routes protection (both UI and API endpoints)
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
    if (!isAuthenticated) {
      if (pathname.startsWith('/api/admin')) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'UNAUTHORIZED',
              message: 'Authentication required. Please sign in with an administrator account.',
            },
            timestamp: new Date().toISOString(),
          },
          { status: 401 }
        );
      }
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }

    // STRICT ENFORCEMENT: Only ADMIN or SUPER_ADMIN can access Admin UI and Admin APIs
    if (verifiedRole !== 'ADMIN' && verifiedRole !== 'SUPER_ADMIN') {
      if (pathname.startsWith('/api/admin')) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Access denied. Administrator privileges required.',
            },
            timestamp: new Date().toISOString(),
          },
          { status: 403 }
        );
      }
      const homeUrl = new URL('/', request.url);
      homeUrl.searchParams.set('access_denied', 'admin');
      return NextResponse.redirect(homeUrl);
    }
    return NextResponse.next();
  }

  // 3. Root '/' route handling:
  // - If unauthenticated: redirect to /login
  // - If Admin / Super Admin: redirect to /admin (Admin flow)
  // - If Delivery Partner: allow on '/' (Delivery flow)
  if (pathname === '/') {
    if (!isAuthenticated) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    if (verifiedRole === 'ADMIN' || verifiedRole === 'SUPER_ADMIN') {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    return NextResponse.next();
  }

  // 4. Delivery routes protection
  const isProtectedDeliveryRoute =
    pathname.startsWith('/delivery') ||
    pathname.startsWith('/expenses') ||
    pathname.startsWith('/my-expenses') ||
    pathname.startsWith('/settlements') ||
    pathname.startsWith('/stocks') ||
    pathname.startsWith('/history') ||
    pathname.startsWith('/more') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/documents') ||
    pathname.startsWith('/all-deliveries');

  if (isProtectedDeliveryRoute) {
    if (!isAuthenticated) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - non-admin api routes (EXCEPT /api/admin/* which IS strictly protected)
     * - _next/static, _next/image
     * - static files (.png, .jpg, .svg, .ico, etc.)
     * - uploads
     */
    '/((?!api/(?!admin)|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|uploads).*)',
  ],
};

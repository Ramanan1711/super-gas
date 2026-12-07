'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  getFirstAllowedAdminPath,
  getPageKeyForPath,
  hasPageAccess,
} from '@/lib/admin-permissions';

export default function AdminAuthGuard() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let ignore = false;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (ignore) return;
        if (!res.ok) {
          await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          router.replace(`/login?reason=session_expired&callbackUrl=${encodeURIComponent(pathname || '/admin')}`);
          return;
        }
        const json = await res.json().catch(() => null);
        const user = json?.data?.user;
        const role = user?.role;
        const allowedPages: string[] | null = user?.allowedPages ?? null;

        if (role === 'DELIVERY_PARTNER') {
          router.replace('/?access_denied=admin');
          return;
        }

        if (role === 'ADMIN') {
          const requiredKey = getPageKeyForPath(pathname || '/admin');
          if (!hasPageAccess(role, allowedPages, requiredKey)) {
            const fallback = getFirstAllowedAdminPath(role, allowedPages);
            if (fallback) {
              router.replace(fallback);
            } else {
              await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
              router.replace('/login?reason=session_expired&access_denied=admin');
            }
          }
        }
      })
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, [router, pathname]);

  return null;
}

'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';

export default function AdminAuthGuard() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let ignore = false;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (ignore) return;
        if (!res.ok) {
          router.replace(`/login?callbackUrl=${encodeURIComponent(pathname || '/admin')}`);
          return;
        }
        const json = await res.json().catch(() => null);
        const role = json?.data?.user?.role;
        if (role === 'DELIVERY_PARTNER') {
          router.replace('/?access_denied=admin');
        }
      })
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, [router, pathname]);

  return null;
}

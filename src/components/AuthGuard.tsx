'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AuthGuard() {
  const router = useRouter();

  useEffect(() => {
    let ignore = false;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (ignore) return;
        if (!res.ok) {
          await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          router.replace('/login?reason=session_expired');
          return;
        }
        const json = await res.json().catch(() => null);
        const role = json?.data?.user?.role;
        if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
          router.replace('/admin');
        }
      })
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, [router]);

  return null;
}

'use client';

import { useState, useEffect } from 'react';
import { hasPageAccess } from '@/lib/admin-permissions';

interface CachedAuth {
  userId: string | null;
  role: string | null;
  allowedPages: string[] | null;
}

let cachedAuth: CachedAuth | null = null;
let inflightPromise: Promise<CachedAuth | null> | null = null;

function getCookieUserId(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)user_id=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Clears the module-level permission cache (must be called on logout and login).
 */
export function clearAdminPermissionsCache(): void {
  cachedAuth = null;
  inflightPromise = null;
}

async function fetchAuthPermissions(): Promise<CachedAuth | null> {
  const cookieUserId = getCookieUserId();
  if (cachedAuth && (!cookieUserId || cachedAuth.userId === cookieUserId)) {
    return cachedAuth;
  }
  if (cachedAuth && cookieUserId && cachedAuth.userId !== cookieUserId) {
    cachedAuth = null;
    inflightPromise = null;
  }
  if (!inflightPromise) {
    inflightPromise = fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const user = json?.data?.user;
        if (user) {
          cachedAuth = {
            userId: user.id ?? null,
            role: user.role ?? null,
            allowedPages: user.allowedPages ?? null,
          };
          return cachedAuth;
        }
        cachedAuth = null;
        return null;
      })
      .catch(() => null)
      .finally(() => {
        inflightPromise = null;
      });
  }
  return inflightPromise;
}

export function useAdminPermissions() {
  const cookieUserId = getCookieUserId();
  const validCached =
    cachedAuth && (!cookieUserId || cachedAuth.userId === cookieUserId) ? cachedAuth : null;

  const [auth, setAuth] = useState<CachedAuth | null>(validCached);
  const [loading, setLoading] = useState(!validCached);

  useEffect(() => {
    let ignore = false;
    const currentCookieUserId = getCookieUserId();
    if (cachedAuth && (!currentCookieUserId || cachedAuth.userId === currentCookieUserId)) {
      return;
    }
    fetchAuthPermissions().then((res) => {
      if (!ignore) {
        setAuth(res);
        setLoading(false);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  const can = (permissionKey: string): boolean => {
    if (!auth?.role) return true; // Avoid hiding buttons before auth resolves; server enforces strictly
    return hasPageAccess(auth.role, auth.allowedPages, permissionKey);
  };

  return {
    role: auth?.role ?? null,
    allowedPages: auth?.allowedPages ?? null,
    loading,
    can,
  };
}

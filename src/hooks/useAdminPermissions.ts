'use client';

import { useState, useEffect } from 'react';
import { hasPageAccess } from '@/lib/admin-permissions';

interface CachedAuth {
  role: string | null;
  allowedPages: string[] | null;
}

let cachedAuth: CachedAuth | null = null;
let inflightPromise: Promise<CachedAuth | null> | null = null;

async function fetchAuthPermissions(): Promise<CachedAuth | null> {
  if (cachedAuth) return cachedAuth;
  if (!inflightPromise) {
    inflightPromise = fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const user = json?.data?.user;
        if (user) {
          cachedAuth = {
            role: user.role ?? null,
            allowedPages: user.allowedPages ?? null,
          };
          return cachedAuth;
        }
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
  const [auth, setAuth] = useState<CachedAuth | null>(cachedAuth);
  const [loading, setLoading] = useState(!cachedAuth);

  useEffect(() => {
    let ignore = false;
    if (cachedAuth) {
      return;
    }
    fetchAuthPermissions().then((res) => {
      if (!ignore) {
        if (res) setAuth(res);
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

'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, parentSession, ParentUser } from './api';

/** Redirige vers la connexion parent si aucune session n'est présente. */
export function useParent() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<ParentUser | null>(null);

  useEffect(() => {
    const u = parentSession.user;
    if (!parentSession.token || !u) {
      router.replace(`/parent/login?next=${encodeURIComponent(pathname)}`);
    } else {
      setUser(u);
    }
  }, [router, pathname]);

  const logout = useCallback(() => {
    parentSession.clear();
    setUser(null);
    router.replace('/');
  }, [router]);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        parentSession.clear();
        setUser(null);
        router.replace(`/parent/login?next=${encodeURIComponent(pathname)}`);
      }
    },
    [router, pathname],
  );

  return { user, logout, handleAuthError };
}

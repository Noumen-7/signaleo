'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { HelpButton } from '@/components/HelpButton';
import { parentSession, session } from '@/lib/api';

function HomeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4.5 10.5L12 4l7.5 6.5V20a1.5 1.5 0 01-1.5 1.5h-4.25v-5.25h-3.5V21.5H6A1.5 1.5 0 014.5 20V10.5z"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Header léger (pas de NotifyCenter ici — évite le crash Webpack à la navigation). */
export function SiteHeader() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [staff, setStaff] = useState<{
    email: string;
    name: string;
    role: 'RESPONSABLE' | 'ADMIN';
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      const u = session.user;
      setStaff(u ? { email: u.email, name: u.name, role: u.role } : null);
    };
    sync();
    setReady(true);
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, [pathname]);

  const onHome = pathname === '/';
  const onLogin = pathname.startsWith('/responsable/login');
  const onParentPath = pathname.startsWith('/parent') && !pathname.startsWith('/parent/login');
  const onFlow =
    pathname.startsWith('/deposer') ||
    pathname.startsWith('/suivi') ||
    pathname.startsWith('/parent') ||
    onLogin;
  const inStaffSpace = pathname.startsWith('/responsable') && !onLogin;
  const showStaff = ready && !!staff && inStaffSpace;
  const brandHref = showStaff ? '/responsable' : onParentPath ? '/parent' : '/';

  function logout() {
    session.clear();
    setStaff(null);
    router.push('/');
  }

  return (
    <header className={`topbar ${showStaff ? 'is-staff' : 'is-public'}`} suppressHydrationWarning>
      <div className="container topbar-inner">
        <Link href={brandHref} className="brand" prefetch={false}>
          <span className="brand-mark" aria-hidden>
            S
          </span>
          <span className="brand-text">
            Signal&apos;eo
            <span className="brand-v1" title="Version 1">
              V1
            </span>
          </span>
        </Link>

        <div className="topbar-actions" suppressHydrationWarning>
          {/* Slot rempli par NotifyCenter via portal (layouts parent / responsable) */}
          <div id="topbar-notify-slot" className="topbar-notify-slot" />

          {ready && !showStaff && onFlow && !onParentPath ? (
            <Link href="/" className="nav-home" prefetch={false} aria-label="Retour à l’accueil">
              <HomeIcon />
            </Link>
          ) : null}

          {ready && !showStaff && onHome ? <HelpButton variant="nav" /> : null}

          {ready && !showStaff && !onFlow && !onHome ? (
            <div className="trust-seal" aria-label="Espace anonyme et confidentiel">
              <span className="trust-seal-pulse" aria-hidden />
              <span className="trust-seal-label">Confidentiel</span>
              <span className="trust-seal-sub">aucun nom · aucun compte</span>
            </div>
          ) : null}

          {showStaff && staff ? (
            <div className="session-bar" aria-label="Session personnel">
              <div className="session-chip">
                <span className="session-avatar" aria-hidden>
                  {(staff.name || staff.email).charAt(0).toUpperCase()}
                </span>
                <span className="session-meta">
                  <strong>{staff.name}</strong>
                  <span>{staff.role === 'ADMIN' ? 'Admin' : 'Responsable'}</span>
                </span>
                <button type="button" className="session-logout" onClick={logout} aria-label="Déconnexion">
                  <span className="session-logout-full">Déconnexion</span>
                  <span className="session-logout-short" aria-hidden>
                    Quitter
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export default SiteHeader;

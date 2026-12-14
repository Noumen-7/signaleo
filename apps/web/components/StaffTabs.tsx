'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { MouseEvent, useEffect, useState } from 'react';
import { session, type StaffUser } from '@/lib/api';
import { setFolderSlide } from '@/lib/useFolderSlide';

const TABS = [
  { key: 'dossiers', href: '/responsable', label: 'Dossiers' },
  { key: 'comptes', href: '/responsable/comptes', label: 'Comptes' },
  { key: 'parents', href: '/responsable/parents', label: 'Parents' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export function StaffTabs() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StaffUser | null>(null);

  useEffect(() => {
    setUser(session.user);
  }, [pathname]);

  const isAdmin = user?.role === 'ADMIN';
  const onComptes = pathname.startsWith('/responsable/comptes');
  const onParents = pathname.startsWith('/responsable/parents');
  const onDetail = /^\/responsable\/[^/]+$/.test(pathname) && !onComptes && !onParents;
  const active: TabKey = onComptes ? 'comptes' : onParents ? 'parents' : 'dossiers';

  // Pas d’onglets classeur sur le détail : plein écran dossier
  if (!isAdmin || onDetail) return null;

  function go(e: MouseEvent<HTMLAnchorElement>, href: string, target: TabKey) {
    e.preventDefault();
    if (target === active) return;
    const from = TABS.findIndex((t) => t.key === active);
    const to = TABS.findIndex((t) => t.key === target);
    setFolderSlide(to > from ? 'from-right' : 'from-left');
    router.push(href);
  }

  return (
    <div className="staff-folder-tabs" role="tablist" aria-label="Espace responsable">
      {TABS.map((t, i) => (
        <Link
          key={t.key}
          href={t.href}
          role="tab"
          aria-selected={active === t.key}
          className={`staff-folder-tab ${active === t.key ? 'is-active' : ''}`}
          prefetch
          onClick={(e) => go(e, t.href, t.key)}
        >
          <span className="staff-folder-tab-num">{i + 1}</span>
          <span className="staff-folder-tab-label">{t.label}</span>
        </Link>
      ))}
    </div>
  );
}

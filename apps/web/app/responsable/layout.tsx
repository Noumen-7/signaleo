'use client';

import { usePathname } from 'next/navigation';
import { NotifyCenter } from '@/components/NotifyCenter';

export default function ResponsableLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const onLogin = pathname.startsWith('/responsable/login');

  return (
    <>
      {!onLogin && <NotifyCenter />}
      {children}
    </>
  );
}

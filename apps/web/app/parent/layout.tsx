'use client';

import { NotifyCenter } from '@/components/NotifyCenter';

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NotifyCenter />
      {children}
    </>
  );
}

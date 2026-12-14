'use client';

import { NativeShell } from '@/components/NativeShell';
import { SiteHeader } from '@/components/SiteHeader';
import { PwaRegister } from '@/components/PwaRegister';

/** Îlot client unique pour le chrome (évite le bug Next « promise → undefined » sur les imports lazy). */
export function AppChrome() {
  return (
    <>
      <NativeShell />
      <SiteHeader />
      <PwaRegister />
    </>
  );
}

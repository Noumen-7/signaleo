import { Suspense } from 'react';
import Loading from './loading';

export default function SuiviLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

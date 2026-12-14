import type { Metadata, Viewport } from 'next';
import { DM_Sans, Fraunces } from 'next/font/google';
import { AppChrome } from '@/components/AppChrome';
import './globals.css';

const sans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: "Signal'eo — Signaler le harcèlement en toute confidentialité",
  description: 'Plateforme anonyme de signalement du harcèlement scolaire.',
  applicationName: "Signal'eo",
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: "Signal'eo",
    statusBarStyle: 'black-translucent',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#184833',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AppChrome />
        <main className="main">
          <div className="container">{children}</div>
        </main>
        <footer className="footer">
          <div className="container footer-inner">
            <p>
              En cas de danger immédiat, parle à un adulte de confiance ou contacte les services
              d&apos;urgence.
            </p>
            <p className="muted small">
              Signal&apos;eo n&apos;enregistre ni ton nom, ni ton adresse IP, ni ton appareil.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}

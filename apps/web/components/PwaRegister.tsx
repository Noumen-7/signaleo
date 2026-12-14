'use client';

import { useEffect, useState } from 'react';

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    ('standalone' in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

/**
 * Enregistre le SW + bannière d’installation.
 * Sur Android, si l’icône ouvre encore Chrome (barre d’URL / onglets),
 * c’est un raccourci : on explique comment réinstaller correctement.
 */
export function PwaRegister() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<'hidden' | 'install' | 'fix-chrome'>('hidden');

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => undefined);

    if (isStandalone()) {
      setMode('hidden');
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setMode('install');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // Ouvert depuis une « appli » qui n’est en fait qu’un raccourci Chrome
    const fromPwaQuery = new URLSearchParams(window.location.search).get('source') === 'pwa';
    const navEntry = performance.getEntriesByType?.('navigation')?.[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (fromPwaQuery || navEntry?.type === 'back_forward') {
      setMode((m) => (m === 'install' ? m : 'fix-chrome'));
    }

    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  if (mode === 'hidden') return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => undefined);
    setDeferred(null);
    setMode(choice?.outcome === 'accepted' ? 'fix-chrome' : 'hidden');
  }

  return (
    <div className="pwa-banner" role="region" aria-label="Installer Signal'eo">
      {mode === 'install' ? (
        <>
          <p>
            Installe Signal&apos;eo : utilise le bouton ci-dessous (pas « Ajouter à l&apos;écran
            d&apos;accueil » dans le menu Chrome).
          </p>
          <div className="pwa-banner-actions">
            <button type="button" className="btn btn-sm" onClick={() => void install()}>
              Installer l&apos;application
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setMode('hidden')}>
              Plus tard
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            La barre d&apos;adresse veut dire que Chrome s&apos;est ouvert, pas l&apos;appli.
            Appuie longtemps sur l&apos;icône Signal&apos;eo → Supprimer, puis ici →{' '}
            <strong>Installer l&apos;application</strong>. Ensuite ouvre uniquement l&apos;icône
            (tu ne dois plus voir les onglets Chrome).
          </p>
          <div className="pwa-banner-actions">
            {deferred ? (
              <button type="button" className="btn btn-sm" onClick={() => void install()}>
                Réinstaller
              </button>
            ) : null}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setMode('hidden')}>
              Compris
            </button>
          </div>
        </>
      )}
    </div>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

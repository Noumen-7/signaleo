'use client';

import { useEffect } from 'react';

type CapacitorBridge = {
  isNativePlatform?: () => boolean;
  Plugins?: {
    StatusBar?: {
      setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void>;
      setBackgroundColor?: (opts: { color: string }) => Promise<void>;
      setStyle?: (opts: { style: string }) => Promise<void>;
    };
  };
};

/**
 * Dans l'APK Capacitor, empêche la WebView de passer sous la status bar
 * (heure / batterie / réseau) et aligne la couleur sur la topbar.
 */
export function NativeShell() {
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: CapacitorBridge }).Capacitor;
    if (!cap?.isNativePlatform?.()) return;

    document.documentElement.classList.add('is-native-shell');

    const bar = cap.Plugins?.StatusBar;
    if (!bar) return;

    void bar.setOverlaysWebView?.({ overlay: false }).catch(() => undefined);
    void bar.setBackgroundColor?.({ color: '#184833' }).catch(() => undefined);
    void bar.setStyle?.({ style: 'DARK' }).catch(() => undefined);
  }, []);

  return null;
}

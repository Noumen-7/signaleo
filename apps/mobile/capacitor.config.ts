import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Coque native : le site reste servi en HTTPS (tunnel / prod).
 * Les modifs web n'exigent PAS de réinstaller l'APK.
 * Rebuild seulement si tu changes appId, icônes, permissions, ou la whitelist ci-dessous.
 */
const config: CapacitorConfig = {
  appId: 'mg.signaleo.app',
  appName: "Signal'eo",
  webDir: 'www',
  server: {
    androidScheme: 'https',
    // Garde la navigation dans la WebView (pas Chrome externe)
    allowNavigation: [
      '*',
    ],
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#184833',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#184833',
      overlaysWebView: false,
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#184833',
  },
};

export default config;

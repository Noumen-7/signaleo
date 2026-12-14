import { api, parentSession } from './api';

export type ParentNotifyEvent = {
  type: 'message' | 'status' | 'new_report';
  reportId: string;
  reportType: string;
  title: string;
  body: string;
  status?: string;
  at: string;
  hrefParent?: string;
  hrefStaff?: string;
};

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

export async function enableParentPush(): Promise<{ ok: boolean; message?: string }> {
  if (!pushSupported()) {
    return {
      ok: false,
      message:
        'Notifications système indisponibles ici (il faut HTTPS ou localhost). Les alertes dans l’app restent actives.',
    };
  }
  if (!parentSession.token) return { ok: false, message: 'Session parent requise.' };
  try {
    const cfg = await api<{ enabled: boolean; publicKey: string | null }>('/parent/push/config', {
      auth: 'parent',
    });
    if (!cfg.enabled || !cfg.publicKey) {
      return { ok: false, message: 'Push non configuré côté serveur.' };
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return { ok: false, message: 'Permission refusée.' };

    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.publicKey),
      });
    }

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, message: 'Abonnement push invalide.' };
    }

    await api('/parent/push/subscribe', {
      method: 'POST',
      auth: 'parent',
      body: {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: (err as Error).message || 'Activation impossible.' };
  }
}

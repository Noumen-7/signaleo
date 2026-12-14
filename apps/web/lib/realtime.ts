import { getApiUrl, parentSession, session } from './api';
import { inboxStore } from './inbox';

export type RealtimeEvent =
  | {
      type: 'message' | 'status' | 'new_report';
      reportId: string;
      reportType: string;
      title: string;
      body: string;
      status?: string;
      at: string;
      hrefParent?: string;
      hrefStaff?: string;
    }
  | {
      type: 'typing';
      reportId: string;
      who: 'STAFF' | 'PARENT' | 'ELEVE';
      at: string;
    };

export const REALTIME_EVENT = 'signaleo:realtime';
export const TYPING_EVENT = 'signaleo:typing';

export type ParentNotifyEvent = Extract<RealtimeEvent, { type: 'message' | 'status' | 'new_report' }>;
export const PARENT_NOTIFY_EVENT = REALTIME_EVENT;

function connectSse(url: string, onEvent: (ev: RealtimeEvent) => void) {
  if (typeof EventSource === 'undefined') return () => undefined;
  const es = new EventSource(url);
  const onNotify = (e: MessageEvent) => {
    try {
      const data = JSON.parse(e.data) as RealtimeEvent;
      onEvent(data);
      if (data.type === 'typing') {
        window.dispatchEvent(new CustomEvent(TYPING_EVENT, { detail: data }));
      } else {
        window.dispatchEvent(new CustomEvent(REALTIME_EVENT, { detail: data }));
      }
    } catch {
      /* ignore */
    }
  };
  es.addEventListener('notify', onNotify as EventListener);
  return () => {
    es.removeEventListener('notify', onNotify as EventListener);
    es.close();
  };
}

export function connectParentRealtime(onEvent: (ev: RealtimeEvent) => void) {
  const token = parentSession.token;
  if (!token) return () => undefined;
  return connectSse(`${getApiUrl()}/parent/events?token=${encodeURIComponent(token)}`, onEvent);
}

export function connectStaffRealtime(onEvent: (ev: RealtimeEvent) => void) {
  const token = session.token;
  if (!token) return () => undefined;
  return connectSse(`${getApiUrl()}/staff/events?token=${encodeURIComponent(token)}`, onEvent);
}

/** Enregistre l’événement dans l’inbox locale + callback UI. */
export function ingestRealtime(
  scope: 'parent' | 'staff',
  userKey: string,
  ev: RealtimeEvent,
): { fly?: ReturnType<typeof inboxStore.push> } {
  if (ev.type === 'typing') return {};
  if (scope === 'parent' && ev.type === 'new_report') return {};

  const href =
    scope === 'parent'
      ? ev.hrefParent || `/parent/dossier/${ev.reportId}`
      : ev.hrefStaff || `/responsable/${ev.reportId}`;

  const item = inboxStore.push(scope, userKey, {
    type: ev.type,
    reportId: ev.reportId,
    reportType: ev.reportType,
    title: ev.title,
    body: ev.body,
    href,
    at: ev.at,
  });
  return { fly: item };
}

let lastTypingSent = 0;
export function pingTyping(path: string, auth: 'parent' | 'staff' | false) {
  const now = Date.now();
  if (now - lastTypingSent < 1400) return;
  lastTypingSent = now;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth === 'parent' && parentSession.token) headers.Authorization = `Bearer ${parentSession.token}`;
  if (auth === 'staff' && session.token) headers.Authorization = `Bearer ${session.token}`;
  void fetch(`${getApiUrl()}${path}`, { method: 'POST', headers, body: '{}', keepalive: true }).catch(
    () => undefined,
  );
}

export function useTypingListener(
  reportId: string | undefined,
  selfWho: 'STAFF' | 'PARENT' | 'ELEVE',
  setLabel: (label: string | null) => void,
) {
  // helper for pages — actual hook lives in component to avoid React import issues here
  return { reportId, selfWho, setLabel };
}

export const TYPING_LABELS: Record<string, string> = {
  STAFF: 'L’établissement est en train d’écrire…',
  PARENT: 'Un parent est en train d’écrire…',
  ELEVE: 'L’élève est en train d’écrire…',
};

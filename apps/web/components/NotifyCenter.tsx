'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parentSession, session } from '@/lib/api';
import { inboxStore, type InboxItem } from '@/lib/inbox';
import { TYPE_LABELS, fmtRelative } from '@/lib/labels';
import { enableParentPush, pushSupported } from '@/lib/parentNotify';
import {
  connectParentRealtime,
  connectStaffRealtime,
  ingestRealtime,
  type RealtimeEvent,
} from '@/lib/realtime';

type Scope = 'parent' | 'staff';
type Fly = InboxItem & { phase: 'in' | 'out' };

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6.5 9.5a5.5 5.5 0 0111 0c0 5 1.5 6.5 1.5 6.5H5s1.5-1.5 1.5-6.5z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M10 18.5a2 2 0 004 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function NotifyCenter() {
  const pathname = usePathname() || '/';
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [userKey, setUserKey] = useState('');
  const [items, setItems] = useState<InboxItem[]>([]);
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [fly, setFly] = useState<Fly | null>(null);
  const [pushHint, setPushHint] = useState<string | null>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSlot(document.getElementById('topbar-notify-slot'));
  }, [pathname]);

  const refresh = useCallback(() => {
    if (!scope || !userKey) return;
    setItems(inboxStore.list(scope, userKey));
  }, [scope, userKey]);

  useEffect(() => {
    const staff = session.user;
    const parent = parentSession.user;
    if (pathname.startsWith('/responsable') && !pathname.startsWith('/responsable/login') && staff) {
      setScope('staff');
      setUserKey(staff.email);
    } else if (pathname.startsWith('/parent') && !pathname.startsWith('/parent/login') && parent) {
      setScope('parent');
      setUserKey(parent.email);
    } else {
      setScope(null);
      setUserKey('');
      setLive(false);
    }
  }, [pathname]);

  // Arrivée sur un dossier → notifs de ce dossier immédiatement lues
  useEffect(() => {
    if (!scope || !userKey) return;
    const m = pathname.match(/\/(?:parent\/dossier|responsable)\/([0-9a-f-]{36})/i);
    if (!m?.[1]) return;
    inboxStore.markReportRead(scope, userKey, m[1]);
  }, [pathname, scope, userKey]);

  useEffect(() => {
    refresh();
    const onInbox = () => refresh();
    window.addEventListener('signaleo:inbox', onInbox);
    return () => window.removeEventListener('signaleo:inbox', onInbox);
  }, [refresh]);

  const onEvent = useCallback(
    (ev: RealtimeEvent) => {
      if (!scope || !userKey || ev.type === 'typing') return;
      // Déjà sur le dossier concerné → pas de notif « non lue »
      const onThis =
        pathname.includes(ev.reportId) ||
        pathname.endsWith(`/dossier/${ev.reportId}`) ||
        pathname.endsWith(`/responsable/${ev.reportId}`);
      const { fly: item } = ingestRealtime(scope, userKey, ev);
      if (onThis && item) {
        inboxStore.markRead(scope, userKey, item.id);
      }
      refresh();
      if (!item || onThis) return;
      setFly({ ...item, phase: 'in' });
      window.setTimeout(() => setFly((f) => (f && f.id === item.id ? { ...f, phase: 'out' } : f)), 2200);
      window.setTimeout(() => setFly((f) => (f && f.id === item.id ? null : f)), 3200);
    },
    [scope, userKey, refresh, pathname],
  );

  useEffect(() => {
    if (!scope || !userKey) return;
    setLive(true);
    const stop = scope === 'parent' ? connectParentRealtime(onEvent) : connectStaffRealtime(onEvent);
    return () => {
      stop();
      setLive(false);
    };
  }, [scope, userKey, onEvent]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || bellRef.current?.contains(t)) return;
      setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const unread = useMemo(() => items.filter((i) => !i.read).length, [items]);

  function openItem(it: InboxItem) {
    // Lecture immédiate (UI + stockage) avant navigation
    inboxStore.markRead(scope!, userKey, it.id);
    refresh();
    setOpen(false);
    setFly(null);
    window.location.assign(it.href);
  }

  async function activatePush() {
    const r = await enableParentPush();
    setPushHint(r.ok ? 'Notifications système activées.' : r.message ?? 'Impossible.');
  }

  if (!slot || !scope || !userKey) return null;

  return createPortal(
    <div className="notify-root">
      <button
        ref={bellRef}
        type="button"
        className={`notify-bell ${unread ? 'has-unread' : ''} ${live ? 'is-live' : ''}`}
        aria-label={unread ? `${unread} notification${unread > 1 ? 's' : ''} non lue${unread > 1 ? 's' : ''}` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <BellIcon />
        {unread > 0 && <span className="notify-badge">{unread > 9 ? '9+' : unread}</span>}
        <span className="notify-live-dot" title={live ? 'Temps réel actif' : 'Hors ligne'} aria-hidden />
      </button>

      {fly && (
        <button
          type="button"
          className={`notify-fly notify-fly-${fly.phase}`}
          onClick={() => openItem(fly)}
        >
          <strong>{fly.title}</strong>
          <span>{fly.body}</span>
          <em className="notify-fly-hint">Toucher pour ouvrir</em>
        </button>
      )}

      {open && (
        <div className="notify-panel" ref={panelRef} role="dialog" aria-label="Centre de notifications">
          <header className="notify-panel-head">
            <div>
              <strong>Notifications</strong>
              <p className="muted small">
                {live ? 'Temps réel actif' : 'Connexion…'}
                {unread > 0 ? ` · ${unread} non lue${unread > 1 ? 's' : ''}` : ''}
              </p>
            </div>
            {unread > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  inboxStore.markAllRead(scope, userKey);
                  refresh();
                }}
              >
                Tout lu
              </button>
            )}
          </header>

          {scope === 'parent' && pushSupported() && (
            <div className="notify-push-row">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void activatePush()}>
                Activer les notifs système
              </button>
              {pushHint && <span className="muted small">{pushHint}</span>}
            </div>
          )}

          <ul className="notify-list">
            {items.length === 0 && (
              <li className="notify-empty muted">Aucune notification pour le moment.</li>
            )}
            {items.map((it) => (
              <li key={it.id}>
                <button
                  type="button"
                  className={`notify-item ${it.read ? 'is-read' : 'is-unread'}`}
                  onClick={() => openItem(it)}
                >
                  {!it.read && <span className="notify-dot" aria-hidden />}
                  <span className="notify-item-title">{it.title}</span>
                  <span className="notify-item-body">{it.body}</span>
                  <span className="notify-item-meta">
                    {TYPE_LABELS[it.reportType] ?? it.reportType}
                    <span aria-hidden> · </span>
                    {fmtRelative(it.at)}
                    {!it.read ? ' · Non lu' : ' · Lu'}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {items[0] && (
            <div className="notify-panel-foot">
              <Link
                href={items[0].href}
                prefetch={false}
                onClick={() => {
                  inboxStore.markRead(scope, userKey, items[0].id);
                  refresh();
                  setOpen(false);
                }}
                className="muted small"
              >
                Ouvrir le dernier dossier →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>,
    slot,
  );
}

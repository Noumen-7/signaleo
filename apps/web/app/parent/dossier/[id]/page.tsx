'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { STATUS_HELP, STATUS_LABELS, TYPE_LABELS, fmtDateTime } from '@/lib/labels';
import {
  PARENT_NOTIFY_EVENT,
  pingTyping,
  TYPING_EVENT,
  TYPING_LABELS,
  type ParentNotifyEvent,
} from '@/lib/realtime';
import { requestSubmitOnEnter } from '@/lib/submitOnEnter';
import { useParent } from '@/lib/useParent';

type Msg = { id: string; author: string; mine: boolean; content: string; createdAt: string };
type Detail = {
  id: string;
  kind: 'AUTHOR' | 'LINKED';
  status: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  hasAttachment: boolean;
  messages: Msg[];
};

const STATUS_FLOW = ['NOUVEAU', 'EN_COURS', 'TRAITE', 'CLOS'] as const;

const AUTHOR_NAMES: Record<string, string> = {
  ELEVE: 'Élève',
  PARENT: 'Parent',
  STAFF: 'Établissement',
};

export default function ParentDossier() {
  const { id } = useParams<{ id: string }>();
  const { user, handleAuthError } = useParent();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [typingLabel, setTypingLabel] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const authErrRef = useRef(handleAuthError);
  authErrRef.current = handleAuthError;
  const typingClear = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Detail>(`/parent/reports/${id}`, { auth: 'parent' }));
      setError(null);
    } catch (err) {
      authErrRef.current(err);
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  useEffect(() => {
    function onNotify(e: Event) {
      const ev = (e as CustomEvent<ParentNotifyEvent>).detail;
      if (ev?.reportId === id) void load();
    }
    function onTyping(e: Event) {
      const ev = (e as CustomEvent<{ reportId: string; who: string }>).detail;
      if (!ev || ev.reportId !== id || ev.who === 'PARENT') return;
      setTypingLabel(TYPING_LABELS[ev.who] ?? 'Quelqu’un écrit…');
      if (typingClear.current) window.clearTimeout(typingClear.current);
      typingClear.current = window.setTimeout(() => setTypingLabel(null), 2800);
    }
    window.addEventListener(PARENT_NOTIFY_EVENT, onNotify);
    window.addEventListener(TYPING_EVENT, onTyping);
    return () => {
      window.removeEventListener(PARENT_NOTIFY_EVENT, onNotify);
      window.removeEventListener(TYPING_EVENT, onTyping);
      if (typingClear.current) window.clearTimeout(typingClear.current);
    };
  }, [id, load]);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [data, typingLabel]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!msg.trim() || !data || sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await api<{ ok: boolean; message?: string }>(`/parent/reports/${id}/messages`, {
        method: 'POST',
        auth: 'parent',
        body: { content: msg },
      });
      if (!r.ok) setError(r.message ?? 'Le message n’a pas pu être envoyé.');
      else {
        setMsg('');
        await load();
      }
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (!user) return null;

  const currentIdx = data ? Math.max(0, STATUS_FLOW.indexOf(data.status as (typeof STATUS_FLOW)[number])) : 0;

  return (
    <div className="parent-shell">
      <p className="parent-back">
        <Link href="/parent">← Mes dossiers</Link>
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      {!data ? (
        !error && <p className="muted">Chargement…</p>
      ) : (
        <>
          <header className="parent-head">
            <div>
              <p className="eyebrow">{data.kind === 'AUTHOR' ? 'Déposé par moi' : 'Dossier rattaché'}</p>
              <h1>{TYPE_LABELS[data.type] ?? data.type}</h1>
            </div>
          </header>

          <div className="card parent-status">
            <span className={`badge st-${data.status}`}>{STATUS_LABELS[data.status]}</span>
            <p className="track-status-help">{STATUS_HELP[data.status]}</p>
            <ol className="track-flow" aria-label="Avancement du dossier">
              {STATUS_FLOW.map((s, i) => (
                <li
                  key={s}
                  className={`track-flow-step ${i <= currentIdx ? 'is-done' : ''} ${i === currentIdx ? 'is-current' : ''}`}
                >
                  <span className="track-flow-dot" aria-hidden />
                  <span className="track-flow-label">{STATUS_LABELS[s]}</span>
                </li>
              ))}
            </ol>
            <p className="muted small">
              Envoyé le {fmtDateTime(data.createdAt)} · mis à jour le {fmtDateTime(data.updatedAt)}
            </p>
          </div>

          <section className="card track-chat">
            <div className="track-chat-head">
              <h2>Échanges</h2>
              <span className="muted small">
                {data.messages.length === 0
                  ? 'Aucun message'
                  : `${data.messages.length} message${data.messages.length > 1 ? 's' : ''}`}
              </span>
            </div>

            <div className="track-thread" ref={threadRef} role="log" aria-live="polite">
              {data.messages.length === 0 ? (
                <div className="track-empty">
                  <p>Pas encore de message.</p>
                  <p className="muted small">Écris ici pour compléter le dossier.</p>
                </div>
              ) : (
                data.messages.map((m) => {
                  const bubble = m.author === 'STAFF' ? 'is-staff' : m.mine ? 'is-mine' : 'is-other';
                  return (
                    <div key={m.id} className={`track-bubble ${bubble}`}>
                      <div className="track-bubble-meta">
                        {m.mine ? 'Moi (parent)' : AUTHOR_NAMES[m.author] ?? m.author}
                        <span aria-hidden> · </span>
                        {fmtDateTime(m.createdAt)}
                      </div>
                      <div className="track-bubble-body">{m.content}</div>
                    </div>
                  );
                })
              )}
              {typingLabel && (
                <div className="track-typing" aria-live="polite">
                  <span className="track-typing-dots" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  {typingLabel}
                </div>
              )}
            </div>

            {data.status !== 'CLOS' ? (
              <form ref={formRef} className="track-compose" onSubmit={send}>
                <label className="sr-only" htmlFor="parent-msg">
                  Nouveau message
                </label>
                <textarea
                  id="parent-msg"
                  maxLength={2000}
                  value={msg}
                  onChange={(e) => {
                    setMsg(e.target.value);
                    if (e.target.value.trim()) pingTyping(`/parent/reports/${id}/typing`, 'parent');
                  }}
                  onKeyDown={(e) => requestSubmitOnEnter(e, formRef.current, sending)}
                  placeholder="Message… Entrée pour envoyer · Maj+Entrée pour une ligne"
                  rows={3}
                />
                <div className="track-compose-bar">
                  <span className="muted small">{msg.length}/2000</span>
                  <button className="btn" type="submit" disabled={sending || !msg.trim()}>
                    {sending ? 'Envoi…' : 'Envoyer'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="track-closed muted small">Ce dossier est clos : la messagerie est fermée.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { AUTHOR_LABELS, STATUS_HELP, STATUS_LABELS, TYPE_LABELS, fmtDateTime } from '@/lib/labels';
import { pingTyping } from '@/lib/realtime';
import { requestSubmitOnEnter } from '@/lib/submitOnEnter';

type Msg = { id: string; author: string; content: string; createdAt: string };
type Track =
  | { ok: false; message: string }
  | {
      ok: true;
      status: string;
      type: string;
      createdAt: string;
      updatedAt: string;
      hasAttachment?: boolean;
      messages: Msg[];
    };

const STATUS_FLOW = ['NOUVEAU', 'EN_COURS', 'TRAITE', 'CLOS'] as const;

function normalizeCode(raw: string) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  return clean.replace(/(.{4})(?=.)/g, '$1-');
}

function statusIndex(status: string) {
  const i = STATUS_FLOW.indexOf(status as (typeof STATUS_FLOW)[number]);
  return i < 0 ? 0 : i;
}

export default function SuiviPage() {
  const params = useSearchParams();
  const codeId = useId();
  const msgId = useId();
  const threadRef = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  const [data, setData] = useState<Track | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mobileTab, setMobileTab] = useState<'status' | 'messages'>('status');
  const formRef = useRef<HTMLFormElement>(null);

  const currentIdx = useMemo(
    () => (data && data.ok ? statusIndex(data.status) : -1),
    [data],
  );

  async function load(c = code) {
    const normalized = normalizeCode(c);
    if (!normalized) {
      setError('Saisis ton code de suivi.');
      return;
    }
    setCode(normalized);
    setError(null);
    setLoading(true);
    try {
      setData(await api<Track>(`/reports/track/${encodeURIComponent(normalized)}`));
    } catch (err) {
      setData(null);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const q = params.get('code');
    if (!q) return;
    const normalized = normalizeCode(q);
    setCode(normalized);
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        setData(await api<Track>(`/reports/track/${encodeURIComponent(normalized)}`));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [params]);

  useEffect(() => {
    if (!data || !data.ok) return;
    const el = threadRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [data]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await load();
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!msg.trim() || !data || !data.ok || sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await api<{ ok: boolean; message?: string }>(
        `/reports/track/${encodeURIComponent(code.trim())}/messages`,
        { method: 'POST', body: { content: msg } },
      );
      if (!r.ok) setError(r.message ?? "Le message n'a pas pu être envoyé.");
      else {
        setMsg('');
        await load();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }

  function resetLookup() {
    setData(null);
    setError(null);
    setMsg('');
    setMobileTab('status');
  }

  const found = data?.ok === true;
  const notFound = data?.ok === false;

  return (
    <div className="track-shell">
      {!found ? (
        <div className="track-enter">
          <header className="track-enter-head">
            <p className="eyebrow">Espace sûr · suivi</p>
            <h1>Retrouver ton signalement</h1>
            <p className="muted">
              Entre le code secret reçu à l’envoi. Aucun compte.
            </p>
          </header>

          <form className="track-panel track-lookup" onSubmit={onSubmit}>
            <div className="field" style={{ marginBottom: '1rem' }}>
              <label htmlFor={codeId}>Code de suivi</label>
              <input
                id={codeId}
                className="track-code-input"
                required
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
                placeholder="XXXX-XXXX-XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(normalizeCode(e.target.value))}
                aria-describedby={`${codeId}-hint`}
              />
              <span id={`${codeId}-hint`} className="hint">
                16 caractères, avec tirets. Tu peux coller le code tel quel.
              </span>
            </div>
            <button className="btn" type="submit" disabled={loading || code.replace(/-/g, '').length < 16}>
              {loading ? 'Recherche…' : 'Ouvrir le dossier'}
            </button>
            {error && <div className="alert alert-error" style={{ marginTop: '1rem', marginBottom: 0 }}>{error}</div>}
            {notFound && (
              <div className="alert alert-info" style={{ marginTop: '1rem', marginBottom: 0 }}>
                {data.message}
              </div>
            )}
          </form>

          <p className="track-enter-foot muted small">
            Pas de code ?{' '}
            <Link href="/deposer">Déposer un signalement</Link>
            <span aria-hidden> · </span>
            Parent ? <Link href="/parent">Espace parent</Link>
          </p>
        </div>
      ) : (
        <div className="track-result" data-mobile-tab={mobileTab}>
          <header className="track-result-head">
            <div>
              <p className="eyebrow">Dossier ouvert</p>
              <h1>{TYPE_LABELS[data.type] ?? data.type}</h1>
            </div>
            <div className="track-result-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => load()} disabled={loading}>
                {loading ? '…' : 'Actualiser'}
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={resetLookup}>
                Autre code
              </button>
            </div>
          </header>

          <div className="track-mobile-tabs" role="tablist" aria-label="Sections du dossier">
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'status'}
              className={`track-mobile-tab ${mobileTab === 'status' ? 'is-active' : ''}`}
              onClick={() => setMobileTab('status')}
            >
              Statut
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'messages'}
              className={`track-mobile-tab ${mobileTab === 'messages' ? 'is-active' : ''}`}
              onClick={() => setMobileTab('messages')}
            >
              Messages
              {data.messages.length > 0 ? (
                <span className="track-mobile-tab-count">{data.messages.length}</span>
              ) : null}
            </button>
          </div>

          <div className="track-panel track-status-card">
            <div className="track-status-top">
              <span className={`badge st-${data.status}`}>{STATUS_LABELS[data.status]}</span>
              <button type="button" className="track-code-chip" onClick={copyCode} title="Copier le code">
                <span className="track-code-chip-label">{copied ? 'Copié' : 'Code'}</span>
                <span className="track-code-chip-value">{code}</span>
              </button>
            </div>

            <p className="track-status-help">{STATUS_HELP[data.status]}</p>

            <ol className="track-flow" aria-label="Avancement du dossier">
              {STATUS_FLOW.map((s, i) => {
                const done = i <= currentIdx;
                const current = i === currentIdx;
                return (
                  <li
                    key={s}
                    className={`track-flow-step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}
                  >
                    <span className="track-flow-dot" aria-hidden />
                    <span className="track-flow-label">{STATUS_LABELS[s]}</span>
                  </li>
                );
              })}
            </ol>

            <p className="muted small track-meta">
              Envoyé le {fmtDateTime(data.createdAt)}
              <span aria-hidden> · </span>
              Mis à jour le {fmtDateTime(data.updatedAt)}
              {data.hasAttachment ? (
                <>
                  <span aria-hidden> · </span>
                  Pièce jointe transmise à l’établissement
                </>
              ) : null}
            </p>
          </div>

          {error && <div className="alert alert-error track-error">{error}</div>}

          <section className="track-panel track-chat">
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
                  <p className="muted small">Tu peux écrire ici si tu as un complément à donner.</p>
                </div>
              ) : (
                data.messages.map((m) => {
                  const fromStaff = m.author === 'STAFF';
                  const mine = !fromStaff && m.author === 'ELEVE';
                  const bubbleClass = fromStaff ? 'is-staff' : mine ? 'is-mine' : 'is-other';
                  return (
                    <div
                      key={m.id}
                      className={`track-bubble ${bubbleClass}`}
                    >
                      <div className="track-bubble-meta">
                        {AUTHOR_LABELS[m.author] ?? m.author}
                        <span aria-hidden> · </span>
                        {fmtDateTime(m.createdAt)}
                      </div>
                      <div className="track-bubble-body">{m.content}</div>
                    </div>
                  );
                })
              )}
            </div>

            {data.status !== 'CLOS' ? (
              <form ref={formRef} className="track-compose" onSubmit={send}>
                <label className="sr-only" htmlFor={msgId}>
                  Nouveau message
                </label>
                <textarea
                  id={msgId}
                  maxLength={2000}
                  value={msg}
                  onChange={(e) => {
                    setMsg(e.target.value);
                    if (e.target.value.trim()) {
                      pingTyping(`/reports/track/${encodeURIComponent(code.trim())}/typing`, false);
                    }
                  }}
                  onKeyDown={(e) => requestSubmitOnEnter(e, formRef.current, sending)}
                  placeholder="Message… Entrée pour envoyer · Maj+Entrée = ligne"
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
              <p className="track-closed muted small">
                Ce dossier est clos : la messagerie est fermée. Tu peux{' '}
                <Link href="/deposer">déposer un nouveau signalement</Link> si besoin.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

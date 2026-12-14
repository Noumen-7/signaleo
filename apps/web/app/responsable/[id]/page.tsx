'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmModal } from '@/components/ConfirmModal';
import { api, fetchBlob } from '@/lib/api';
import { useStaff } from '@/lib/useStaff';
import {
  GRAVITY_LABELS,
  STATUS_LABELS,
  STATUS_SHORT_LABELS,
  TYPE_LABELS,
  authorLabel,
  fmtDate,
  fmtDateTime,
  originLabel,
} from '@/lib/labels';
import { PARENT_NOTIFY_EVENT, pingTyping, TYPING_EVENT, TYPING_LABELS } from '@/lib/realtime';
import { requestSubmitOnEnter } from '@/lib/submitOnEnter';

type ParentIdentity = {
  kind: 'AUTHOR' | 'LINKED';
  pseudonym: string;
  displayName: string;
  email: string;
  inviteLabel: string | null;
};

type Detail = {
  id: string;
  type: string;
  authorOrigin: string;
  originVerified: boolean;
  parentPseudonym: string | null;
  linkedParents: string[];
  gravity: string;
  status: string;
  incidentDate: string;
  createdAt: string;
  updatedAt: string;
  lieu: string;
  personnes: string;
  description: string;
  attachments: { id: string; mimeType: string; sizeBytes: number; name: string; createdAt: string }[];
  messages: {
    id: string;
    author: string;
    parentPseudonym: string | null;
    content: string;
    createdAt: string;
  }[];
  internalNotes: { id: string; content: string; author: string; createdAt: string }[];
};

type Tab = 'dossier' | 'traitement' | 'echanges' | 'notes';

const TAB_ORDER: Tab[] = ['dossier', 'traitement', 'echanges', 'notes'];

/** Réponses rassurantes en 1 tap — ton humain, sans jargon. */
const QUICK_REPLIES = [
  'On a bien reçu ton message. Tu n’es pas seul·e : on s’en occupe.',
  'Merci pour ta confiance. On regarde ton dossier avec attention.',
  'Si tu es en danger tout de suite, parle à un adulte de confiance ou contacte les secours.',
];

export default function ReportDetail() {
  const { id } = useParams<{ id: string }>();
  const { user, handleAuthError } = useStaff();
  const [report, setReport] = useState<Detail | null>(null);
  const [status, setStatus] = useState('');
  const [gravity, setGravity] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [revealBusy, setRevealBusy] = useState(false);
  const [identity, setIdentity] = useState<ParentIdentity[] | null>(null);
  const [tab, setTab] = useState<Tab>('dossier');
  const [tabSlide, setTabSlide] = useState<'from-left' | 'from-right' | null>(null);
  const [typingLabel, setTypingLabel] = useState<string | null>(null);
  const handleAuthErrorRef = useRef(handleAuthError);
  handleAuthErrorRef.current = handleAuthError;
  const threadEndRef = useRef<HTMLDivElement>(null);
  const replyFormRef = useRef<HTMLFormElement>(null);
  const noteFormRef = useRef<HTMLFormElement>(null);
  const typingClear = useRef<number | null>(null);

  function selectTab(next: Tab) {
    if (next === tab) return;
    const from = TAB_ORDER.indexOf(tab);
    const to = TAB_ORDER.indexOf(next);
    setTabSlide(to > from ? 'from-right' : 'from-left');
    setTab(next);
  }

  const load = useCallback(async () => {
    try {
      const r = await api<Detail>(`/staff/reports/${id}`, { auth: true });
      setReport(r);
      setStatus(r.status);
      setGravity(r.gravity);
    } catch (err) {
      handleAuthErrorRef.current(err);
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    if (!user) return;
    void load();
  }, [user, load]);

  useEffect(() => {
    function onNotify(e: Event) {
      const ev = (e as CustomEvent<{ reportId?: string }>).detail;
      if (ev?.reportId === id) void load();
    }
    function onTyping(e: Event) {
      const ev = (e as CustomEvent<{ reportId: string; who: string }>).detail;
      if (!ev || ev.reportId !== id || ev.who === 'STAFF') return;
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
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  useEffect(() => {
    if (tab !== 'echanges' && tab !== 'notes') return;
    threadEndRef.current?.scrollIntoView({ block: 'end' });
  }, [tab, report?.messages.length, report?.internalNotes?.length, typingLabel]);

  if (!user) return null;

  async function saveStatus(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api(`/staff/reports/${id}/status`, { method: 'PATCH', auth: true, body: { status, gravity } });
      setNotice('Mise à jour enregistrée.');
      await load();
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!reply.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/reports/${id}/messages`, { method: 'POST', auth: true, body: { content: reply } });
      setReply('');
      await load();
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openAttachment(attachmentId: string, name: string) {
    setError(null);
    setLoadingAtt(true);
    try {
      const reportId = Array.isArray(id) ? id[0] : id;
      const blob = await fetchBlob(`/staff/reports/${reportId}/attachments/${attachmentId}`);
      const url = URL.createObjectURL(blob);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, name };
      });
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setLoadingAtt(false);
    }
  }

  function closePreview() {
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }

  function downloadPreview() {
    if (!preview) return;
    const a = document.createElement('a');
    a.href = preview.url;
    a.download = preview.name || 'piece-jointe';
    a.rel = 'noopener';
    a.click();
  }

  async function sendNote(e: FormEvent) {
    e.preventDefault();
    if (!note.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/staff/reports/${id}/notes`, { method: 'POST', auth: true, body: { content: note } });
      setNote('');
      setNotice('Note interne enregistrée.');
      await load();
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revealIdentity(adminPassword?: string) {
    if (!adminPassword) return;
    setRevealBusy(true);
    setError(null);
    try {
      setIdentity(
        await api<ParentIdentity[]>(`/staff/reports/${id}/parent-identity`, {
          method: 'POST',
          auth: true,
          body: { adminPassword },
        }),
      );
      setRevealOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRevealBusy(false);
    }
  }

  const hasParent = !!report && (!!report.parentPseudonym || report.linkedParents.length > 0);
  const msgCount = report?.messages.length ?? 0;
  const noteCount = report?.internalNotes?.length ?? 0;

  return (
    <div
      className="staff-shell is-detail"
      data-detail-tab={tab}
      {...(tabSlide ? { 'data-tab-slide': tabSlide } : {})}
    >
      <div className="staff-folder-panel staff-detail-panel">
        <div className="staff-detail-chrome">
          <Link href="/responsable" className="staff-back" prefetch={false} aria-label="Retour aux dossiers">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path
                d="M10 3.5L5.5 8l4.5 4.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Dossiers</span>
          </Link>

          {error && <div className="alert alert-error">{error}</div>}
          {!report && !error && <p className="muted staff-detail-loading">Chargement du dossier…</p>}

          {report && (
            <>
              <header className="staff-detail-head">
                <div>
                  <p className="eyebrow">Dossier</p>
                  <h1>{TYPE_LABELS[report.type]}</h1>
                  <p className="muted small">Mis à jour {fmtDateTime(report.updatedAt)}</p>
                </div>
                <div className="staff-detail-badges">
                  <span className={`badge gr-${report.gravity}`}>{GRAVITY_LABELS[report.gravity]}</span>
                  <span className={`badge st-${report.status}`}>
                    {STATUS_SHORT_LABELS[report.status] ?? STATUS_LABELS[report.status]}
                  </span>
                </div>
              </header>

              <div className="staff-detail-tabs" role="tablist" aria-label="Sections du dossier">
                {(
                  [
                    ['dossier', 'Récit', null],
                    ['traitement', 'Statut', null],
                    ['echanges', 'Chat', msgCount],
                    ['notes', 'Notes', noteCount],
                  ] as const
                ).map(([k, label, count]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    className={`staff-detail-tab ${tab === k ? 'is-active' : ''}`}
                    onClick={() => selectTab(k)}
                  >
                    <span>{label}</span>
                    {count != null && count > 0 && (
                      <span className="staff-detail-tab-count">{count}</span>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {report && (
          <div className="staff-detail-grid" key={tab}>
            <section className="staff-panel staff-section staff-section-dossier">
              <h2 className="staff-section-title">Récit</h2>
              <dl className="staff-facts">
                <div>
                  <dt>Déposé par</dt>
                  <dd>
                    {originLabel(report.authorOrigin, report.originVerified, report.parentPseudonym)}
                    {report.authorOrigin === 'PARENT' && !report.originVerified && (
                      <span className="muted small"> — déclaré sans compte : à ne pas considérer comme fiable</span>
                    )}
                  </dd>
                </div>
                {report.linkedParents.length > 0 && (
                  <div>
                    <dt>Parents rattachés</dt>
                    <dd>{report.linkedParents.join(', ')}</dd>
                  </div>
                )}
                {hasParent && user.role === 'ADMIN' && (
                  <div className="is-wide">
                    <dt>Identité parent</dt>
                    <dd>
                      {identity ? (
                        <ul className="staff-identity">
                          {identity.map((p) => (
                            <li key={p.pseudonym}>
                              <strong>{p.pseudonym}</strong> — {p.displayName} · {p.email}
                              {p.inviteLabel ? <span className="muted small"> · invitation : {p.inviteLabel}</span> : null}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setRevealOpen(true)}
                        >
                          Lever le pseudonyme
                        </button>
                      )}
                    </dd>
                  </div>
                )}
                <div><dt>Date des faits</dt><dd>{fmtDate(report.incidentDate)}</dd></div>
                <div><dt>Reçu le</dt><dd>{fmtDateTime(report.createdAt)}</dd></div>
                <div><dt>Lieu</dt><dd>{report.lieu}</dd></div>
                <div><dt>Personnes</dt><dd>{report.personnes}</dd></div>
                <div className="is-wide"><dt>Description</dt><dd>{report.description}</dd></div>
              </dl>
              {(report.attachments?.length ?? 0) > 0 && (
                <div className="staff-attach">
                  <h3>Pièces jointes</h3>
                  <ul className="attach-list">
                    {report.attachments.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={loadingAtt}
                          onClick={() => openAttachment(a.id, a.name)}
                        >
                          {loadingAtt ? 'Chargement…' : `${a.name} (${Math.round(a.sizeBytes / 1024)} Ko)`}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="staff-panel staff-section staff-section-traitement">
              <h2 className="staff-section-title">Traitement</h2>
              {notice && <div className="alert alert-info">{notice}</div>}
              <form onSubmit={saveStatus} className="staff-status-form">
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="status">Statut</label>
                    <select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
                      {Object.entries(STATUS_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="gravity">Gravité</label>
                    <select id="gravity" value={gravity} onChange={(e) => setGravity(e.target.value)}>
                      {Object.entries(GRAVITY_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  className="btn"
                  disabled={busy || (status === report.status && gravity === report.gravity)}
                >
                  Enregistrer
                </button>
              </form>
            </section>

            <section className="staff-panel staff-section staff-section-echanges">
              <h2 className="staff-section-title">Échanges</h2>
              <p className="muted small staff-section-hint">Visibles aussi via le code de suivi.</p>
              <div className="staff-thread">
                {report.messages.length === 0 && <p className="muted">Aucun message.</p>}
                {report.messages.map((m) => {
                  const fromStaff = m.author === 'STAFF';
                  return (
                    <div key={m.id} className={`track-bubble ${fromStaff ? 'is-mine' : 'is-other'}`}>
                      <div className="track-bubble-meta">
                        {authorLabel(m.author, m.parentPseudonym)} · {fmtDateTime(m.createdAt)}
                      </div>
                      <div className="track-bubble-body">{m.content}</div>
                    </div>
                  );
                })}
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
                <div ref={threadEndRef} />
              </div>
              {report.status !== 'CLOS' && (
                <>
                  <div className="staff-quick-replies" role="group" aria-label="Réponses rapides">
                    {QUICK_REPLIES.map((text) => (
                      <button
                        key={text.slice(0, 24)}
                        type="button"
                        disabled={busy}
                        onClick={() => setReply(text)}
                        title="Insérer dans le message"
                      >
                        {text.length > 54 ? `${text.slice(0, 52)}…` : text}
                      </button>
                    ))}
                  </div>
                  <form ref={replyFormRef} className="staff-compose" onSubmit={sendReply}>
                    <label className="sr-only" htmlFor="reply">Répondre</label>
                    <textarea
                      id="reply"
                      maxLength={2000}
                      rows={2}
                      placeholder="Répondre… Entrée envoie · Maj+Entrée = ligne"
                      value={reply}
                      onChange={(e) => {
                        setReply(e.target.value);
                        if (e.target.value.trim()) pingTyping(`/staff/reports/${id}/typing`, 'staff');
                      }}
                      onKeyDown={(e) => requestSubmitOnEnter(e, replyFormRef.current, busy)}
                    />
                    <button className="btn" disabled={busy || !reply.trim()}>
                      Envoyer
                    </button>
                  </form>
                </>
              )}
            </section>

            <section className="staff-panel staff-section staff-section-notes">
              <h2 className="staff-section-title">Notes internes</h2>
              <p className="muted small staff-section-hint">Invisibles pour l’élève et le parent.</p>
              <div className="staff-thread">
                {(report.internalNotes?.length ?? 0) === 0 && <p className="muted">Aucune note.</p>}
                {(report.internalNotes ?? []).map((n) => (
                  <div key={n.id} className="track-bubble is-mine">
                    <div className="track-bubble-meta">
                      {n.author} · {fmtDateTime(n.createdAt)}
                    </div>
                    <div className="track-bubble-body">{n.content}</div>
                  </div>
                ))}
              </div>
              <form ref={noteFormRef} className="staff-compose" onSubmit={sendNote}>
                <label className="sr-only" htmlFor="note">Note interne</label>
                <textarea
                  id="note"
                  maxLength={4000}
                  rows={2}
                  placeholder="Note interne… Entrée envoie · Maj+Entrée = ligne"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => requestSubmitOnEnter(e, noteFormRef.current, busy)}
                />
                <button className="btn btn-outline" disabled={busy || !note.trim()}>
                  Enregistrer
                </button>
              </form>
            </section>
          </div>
        )}

        {preview && (
          <div className="confirm-overlay" role="presentation" onClick={closePreview}>
            <div
              className="attach-preview"
              role="dialog"
              aria-modal="true"
              aria-label={preview.name}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="attach-preview-head">
                <strong>{preview.name}</strong>
                <div className="row">
                  <button type="button" className="btn btn-outline btn-sm" onClick={downloadPreview}>
                    Télécharger
                  </button>
                  <button type="button" className="btn btn-sm" onClick={closePreview}>
                    Fermer
                  </button>
                </div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.url} alt={preview.name} className="attach-preview-img" />
            </div>
          </div>
        )}

        <ConfirmModal
          open={revealOpen}
          title="Lever le pseudonyme ?"
          message="L’identité réelle du parent (nom et e-mail) sera affichée. Cette action est enregistrée dans le journal d’audit."
          confirmLabel="Afficher l’identité"
          busy={revealBusy}
          requirePassword
          onConfirm={revealIdentity}
          onCancel={() => !revealBusy && setRevealOpen(false)}
        />
      </div>
    </div>
  );
}

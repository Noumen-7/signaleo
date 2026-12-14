'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { STATUS_LABELS, TYPE_LABELS, fmtDate, fmtRelative } from '@/lib/labels';
import { REALTIME_EVENT } from '@/lib/realtime';
import { useParent } from '@/lib/useParent';

type Row = {
  id: string;
  kind: 'AUTHOR' | 'LINKED';
  type: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  linkedAt: string;
  messageCount: number;
};

function normalizeCode(raw: string) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  return clean.replace(/(.{4})(?=.)/g, '$1-');
}

export default function ParentHome() {
  const { user, logout, handleAuthError } = useParent();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [linking, setLinking] = useState(false);
  const authErrRef = useRef(handleAuthError);
  authErrRef.current = handleAuthError;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api<Row[]>('/parent/reports', { auth: 'parent' }));
      setError(null);
    } catch (err) {
      authErrRef.current(err);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  useEffect(() => {
    function onNotify() {
      void load();
    }
    window.addEventListener(REALTIME_EVENT, onNotify);
    return () => window.removeEventListener(REALTIME_EVENT, onNotify);
  }, [load]);

  async function link(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLinking(true);
    try {
      const r = await api<{ ok: boolean; message?: string }>('/parent/reports/link', {
        method: 'POST',
        auth: 'parent',
        body: { code },
      });
      if (!r.ok) {
        setError(r.message ?? 'Rattachement impossible.');
      } else {
        setCode('');
        setNotice('Dossier rattaché. Tu peux maintenant échanger avec l’établissement.');
        await load();
      }
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setLinking(false);
    }
  }

  if (!user) return null;

  return (
    <div className="parent-shell">
      <header className="parent-head">
        <div>
          <p className="eyebrow">Espace parent</p>
          <h1>Mes dossiers</h1>
          <p className="muted">
            L’établissement te voit comme <strong>{user.pseudonym}</strong> : ton nom n’est jamais
            affiché au personnel.
          </p>
        </div>
        <div className="parent-head-actions">
          <Link className="btn" href="/deposer">
            Nouveau signalement
          </Link>
          <button type="button" className="btn btn-outline" onClick={logout}>
            Déconnexion
          </button>
        </div>
      </header>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-info">{notice}</div>}

      <form className="card parent-link" onSubmit={link}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="link-code">Rattacher le dossier de mon enfant</label>
          <div className="parent-link-row">
            <input
              id="link-code"
              className="track-code-input"
              autoComplete="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              value={code}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
            />
            <button className="btn" type="submit" disabled={linking || code.replace(/-/g, '').length < 16}>
              {linking ? '…' : 'Rattacher'}
            </button>
          </div>
          <span className="hint">
            Ton enfant te donne lui-même son code de suivi : il garde le contrôle de son dossier.
          </span>
        </div>
      </form>

      <section aria-busy={loading} aria-label="Dossiers">
        {rows.map((r) => (
          <Link key={r.id} href={`/parent/dossier/${r.id}`} className="card parent-card" prefetch={false}>
            <div className="parent-card-top">
              <span className={`badge st-${r.status}`}>{STATUS_LABELS[r.status] ?? r.status}</span>
              <span className="badge parent-kind">
                {r.kind === 'AUTHOR' ? 'Déposé par moi' : 'Rattaché'}
              </span>
            </div>
            <h2>{TYPE_LABELS[r.type] ?? r.type}</h2>
            <p className="muted small">
              Déposé le {fmtDate(r.createdAt)} · mis à jour {fmtRelative(r.updatedAt)}
              {r.messageCount > 0
                ? ` · ${r.messageCount} message${r.messageCount > 1 ? 's' : ''}`
                : ''}
            </p>
          </Link>
        ))}
        {!loading && rows.length === 0 && (
          <div className="card parent-empty">
            <p>Aucun dossier pour le moment.</p>
            <p className="muted small">
              Dépose un signalement ou rattache celui de ton enfant avec son code de suivi.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

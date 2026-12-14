'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from '@/components/ConfirmModal';
import { StaffTabs } from '@/components/StaffTabs';
import { api } from '@/lib/api';
import { useFolderSlide } from '@/lib/useFolderSlide';
import { useStaff } from '@/lib/useStaff';
import { fmtDate, fmtDateTime } from '@/lib/labels';

type InviteState = 'available' | 'used' | 'revoked' | 'expired';

type Invite = {
  id: string;
  label: string | null;
  expiresAt: string;
  createdAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  state: InviteState;
  parentPseudonym: string | null;
};

type Parent = {
  id: string;
  pseudonym: string;
  displayName: string;
  email: string;
  active: boolean;
  accessUntil: string;
  createdAt: string;
  lockedUntil: string | null;
  inviteLabel: string | null;
  reportCount: number;
  expired: boolean;
};

type Created = { id: string; code: string; label: string | null; expiresAt: string };

type Pending =
  | { type: 'revoke'; invite: Invite }
  | { type: 'deactivate' | 'reactivate'; parent: Parent };

const INVITE_STATE: Record<InviteState, { label: string; className: string }> = {
  available: { label: 'Disponible', className: 'st-TRAITE' },
  used: { label: 'Utilisé', className: 'st-EN_COURS' },
  revoked: { label: 'Révoqué', className: 'st-CLOS' },
  expired: { label: 'Expiré', className: 'st-CLOS' },
};

type View = 'invites' | 'accounts';

export default function ParentsAdminPage() {
  const router = useRouter();
  const { user, handleAuthError } = useStaff();
  const folderSlide = useFolderSlide();
  const [view, setView] = useState<View>('invites');
  const [invites, setInvites] = useState<Invite[]>([]);
  const [parents, setParents] = useState<Parent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  const [label, setLabel] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  const authErrRef = useRef(handleAuthError);
  authErrRef.current = handleAuthError;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [i, p] = await Promise.all([
        api<Invite[]>('/staff/parent-invites', { auth: true }),
        api<Parent[]>('/staff/parents', { auth: true }),
      ]);
      setInvites(i);
      setParents(p);
      setError(null);
    } catch (err) {
      authErrRef.current(err);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (user.role !== 'ADMIN') {
      router.replace('/responsable');
      return;
    }
    void load();
  }, [user, load, router]);

  const availableCount = useMemo(() => invites.filter((i) => i.state === 'available').length, [invites]);

  if (!user || user.role !== 'ADMIN') return null;

  async function createInvite(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setCreated(null);
    setCopied(false);
    try {
      const r = await api<Created>('/staff/parent-invites', {
        method: 'POST',
        auth: true,
        body: {
          adminPassword,
          ...(label.trim() ? { label: label.trim() } : {}),
          ...(expiresAt ? { expiresAt: `${expiresAt}T12:00:00.000Z` } : {}),
        },
      });
      setCreated(r);
      setLabel('');
      setExpiresAt('');
      setAdminPassword('');
      await load();
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function copyCode() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.code);
      setCopied(true);
    } catch {
      /* sélection manuelle */
    }
  }

  async function runPending(password?: string) {
    if (!pending || !password) return;
    setBusy(true);
    setError(null);
    try {
      if (pending.type === 'revoke') {
        await api(`/staff/parent-invites/${pending.invite.id}/revoke`, {
          method: 'PATCH',
          auth: true,
          body: { adminPassword: password },
        });
      } else {
        await api(`/staff/parents/${pending.parent.id}`, {
          method: 'PATCH',
          auth: true,
          body: { active: pending.type === 'reactivate', adminPassword: password },
        });
      }
      setPending(null);
      await load();
    } catch (err) {
      handleAuthError(err);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const modalCopy = !pending
    ? null
    : pending.type === 'revoke'
      ? {
          title: 'Révoquer cette invitation ?',
          message: 'Le code ne pourra plus servir à créer un compte. Confirmez avec votre mot de passe.',
          confirmLabel: 'Révoquer',
          danger: true,
        }
      : pending.type === 'deactivate'
        ? {
            title: 'Désactiver ce compte parent ?',
            message: `${pending.parent.pseudonym} ne pourra plus se connecter ni écrire. Ses dossiers restent visibles. Confirmez avec votre mot de passe.`,
            confirmLabel: 'Désactiver',
            danger: true,
          }
        : {
            title: 'Réactiver ce compte parent ?',
            message: `${pending.parent.pseudonym} pourra à nouveau se connecter. Confirmez avec votre mot de passe.`,
            confirmLabel: 'Réactiver',
            danger: false,
          };

  return (
    <div className="staff-shell" data-folder="parents">
      <StaffTabs />
      <div className={`staff-folder-panel${folderSlide ? ` is-slide-${folderSlide}` : ''}`}>
        <header className="staff-hero">
          <div>
            <p className="eyebrow">Administration</p>
            <h1>Parents</h1>
            <p className="muted">
              Un parent ne peut créer son compte qu’avec un code d’invitation remis par l’établissement,
              valable jusqu’à la fin de l’année scolaire.
            </p>
          </div>
        </header>

        {error && <div className="alert alert-error">{error}</div>}

        <form className="parents-create" onSubmit={createInvite}>
          <h2>Nouvelle invitation</h2>
          <div className="parents-create-grid">
            <div className="field">
              <label htmlFor="inv-label">Remis à (note interne)</label>
              <input
                id="inv-label"
                maxLength={120}
                placeholder="Ex. famille Dupont — 4e B"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="inv-exp">Valable jusqu’au</label>
              <input
                id="inv-exp"
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
              <span className="hint">Vide = fin d’année scolaire (31 août).</span>
            </div>
            <div className="field">
              <label htmlFor="inv-pwd">Votre mot de passe admin</label>
              <input
                id="inv-pwd"
                type="password"
                autoComplete="current-password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
            </div>
          </div>
          <button className="btn" type="submit" disabled={creating || !adminPassword.trim()}>
            {creating ? 'Création…' : 'Générer un code'}
          </button>
        </form>

        {created && (
          <div className="alert alert-warn parents-created" role="status">
            <strong>Copiez ce code maintenant : il ne sera plus jamais affiché.</strong>
            <div className="code-box" aria-label="Code d’invitation">
              {created.code}
            </div>
            <p className="small">
              Valable jusqu’au {fmtDate(created.expiresAt)}
              {created.label ? ` · ${created.label}` : ''}. À remettre en main propre au parent.
            </p>
            <button className="btn btn-sm" type="button" onClick={copyCode}>
              {copied ? 'Code copié ✓' : 'Copier le code'}
            </button>
          </div>
        )}

        <div className="staff-status-row" role="group" aria-label="Section">
          <button
            type="button"
            className={`staff-status-chip ${view === 'invites' ? 'is-active' : ''}`}
            onClick={() => setView('invites')}
          >
            Invitations <strong>{availableCount}</strong>
          </button>
          <button
            type="button"
            className={`staff-status-chip ${view === 'accounts' ? 'is-active' : ''}`}
            onClick={() => setView('accounts')}
          >
            Comptes <strong>{parents.length}</strong>
          </button>
        </div>

        <div className="staff-account-list" aria-busy={loading}>
          {view === 'invites' &&
            invites.map((i) => {
              const st = INVITE_STATE[i.state];
              return (
                <article key={i.id} className="staff-account-card">
                  <div className="staff-account-main">
                    <div className="staff-account-info">
                      <div className="staff-account-title-row">
                        <h2>{i.label || 'Invitation sans note'}</h2>
                        <span className={`badge ${st.className}`}>{st.label}</span>
                      </div>
                      <p className="muted small">
                        Créée {fmtDateTime(i.createdAt)}
                        <span aria-hidden> · </span>
                        Valable jusqu’au {fmtDate(i.expiresAt)}
                        {i.parentPseudonym ? ` · ${i.parentPseudonym}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="staff-account-actions">
                    {i.state === 'available' && (
                      <button
                        className="btn btn-outline btn-sm"
                        type="button"
                        onClick={() => setPending({ type: 'revoke', invite: i })}
                      >
                        Révoquer
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

          {view === 'accounts' &&
            parents.map((p) => {
              const state = !p.active
                ? { label: 'Désactivé', className: 'st-CLOS' }
                : p.expired
                  ? { label: 'Expiré', className: 'st-CLOS' }
                  : { label: 'Actif', className: 'st-TRAITE' };
              return (
                <article key={p.id} className="staff-account-card">
                  <div className="staff-account-main">
                    <span className="staff-account-avatar" aria-hidden>
                      {p.displayName.charAt(0).toUpperCase()}
                    </span>
                    <div className="staff-account-info">
                      <div className="staff-account-title-row">
                        <h2>{p.pseudonym}</h2>
                        <span className={`badge ${state.className}`}>{state.label}</span>
                      </div>
                      <p>
                        {p.displayName} · {p.email}
                      </p>
                      <p className="muted small">
                        {p.reportCount} dossier{p.reportCount > 1 ? 's' : ''}
                        <span aria-hidden> · </span>
                        Accès jusqu’au {fmtDate(p.accessUntil)}
                        {p.inviteLabel ? ` · invitation : ${p.inviteLabel}` : ''}
                        {p.lockedUntil && new Date(p.lockedUntil) > new Date() ? ' · Verrouillé' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="staff-account-actions">
                    <button
                      className="btn btn-outline btn-sm"
                      type="button"
                      onClick={() =>
                        setPending({ type: p.active ? 'deactivate' : 'reactivate', parent: p })
                      }
                    >
                      {p.active ? 'Désactiver' : 'Réactiver'}
                    </button>
                  </div>
                </article>
              );
            })}

          {!loading && view === 'invites' && invites.length === 0 && (
            <div className="staff-empty">
              <p>Aucune invitation. Générez un code pour inviter un parent.</p>
            </div>
          )}
          {!loading && view === 'accounts' && parents.length === 0 && (
            <div className="staff-empty">
              <p>Aucun compte parent pour le moment.</p>
            </div>
          )}
        </div>

        <ConfirmModal
          open={!!pending && !!modalCopy}
          title={modalCopy?.title ?? ''}
          message={modalCopy?.message ?? ''}
          confirmLabel={modalCopy?.confirmLabel}
          danger={modalCopy?.danger}
          busy={busy}
          requirePassword
          onConfirm={runPending}
          onCancel={() => !busy && setPending(null)}
        />
      </div>
    </div>
  );
}

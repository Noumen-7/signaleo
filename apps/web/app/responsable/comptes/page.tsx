'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from '@/components/ConfirmModal';
import { StaffTabs } from '@/components/StaffTabs';
import { api } from '@/lib/api';
import { useFolderSlide } from '@/lib/useFolderSlide';
import { useStaff } from '@/lib/useStaff';
import { fmtDateTime } from '@/lib/labels';

type Account = {
  id: string;
  email: string;
  displayName: string;
  role: 'RESPONSABLE' | 'ADMIN';
  active: boolean;
  approvedAt: string | null;
  createdAt: string;
  lockedUntil: string | null;
};

type PendingAction =
  | { type: 'approve'; account: Account }
  | { type: 'deactivate'; account: Account }
  | { type: 'reactivate'; account: Account }
  | { type: 'delete'; account: Account };

type Filter = 'all' | 'pending' | 'active' | 'disabled';

function isPending(a: Account) {
  return a.approvedAt == null || a.approvedAt === '';
}

function accountState(a: Account) {
  if (isPending(a)) return { key: 'pending' as const, label: 'En attente', className: 'st-NOUVEAU' };
  if (!a.active) return { key: 'disabled' as const, label: 'Désactivé', className: 'st-CLOS' };
  return { key: 'active' as const, label: 'Actif', className: 'st-TRAITE' };
}

const ROLE_LABELS = { RESPONSABLE: 'Responsable', ADMIN: 'Admin' } as const;

export default function ComptesPage() {
  const router = useRouter();
  const { user, handleAuthError } = useStaff();
  const folderSlide = useFolderSlide();
  const [rows, setRows] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const handleAuthErrorRef = useRef(handleAuthError);
  handleAuthErrorRef.current = handleAuthError;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api<Account[]>('/staff/accounts', { auth: true }));
      setError(null);
    } catch (err) {
      handleAuthErrorRef.current(err);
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

  const counts = useMemo(() => {
    const c = { all: rows.length, pending: 0, active: 0, disabled: 0 };
    for (const a of rows) {
      c[accountState(a).key] += 1;
    }
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    if (filter === 'all') return rows;
    return rows.filter((a) => accountState(a).key === filter);
  }, [rows, filter]);

  if (!user || user.role !== 'ADMIN') return null;

  async function runPending(adminPassword?: string) {
    if (!pending || !adminPassword) return;
    setBusy(true);
    setError(null);
    try {
      const { account, type } = pending;
      if (type === 'delete') {
        await api(`/staff/accounts/${account.id}`, {
          method: 'DELETE',
          auth: true,
          body: { adminPassword },
        });
      } else if (type === 'approve') {
        await api(`/staff/accounts/${account.id}`, {
          method: 'PATCH',
          auth: true,
          body: { approve: true, adminPassword },
        });
      } else {
        await api(`/staff/accounts/${account.id}`, {
          method: 'PATCH',
          auth: true,
          body: { active: type === 'reactivate', adminPassword },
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

  const modalCopy = pending
    ? pending.type === 'approve'
      ? {
          title: 'Valider ce compte ?',
          message: `${pending.account.displayName} (${pending.account.email}) pourra se connecter après validation. Confirmez avec votre mot de passe.`,
          confirmLabel: 'Valider',
          danger: false,
        }
      : pending.type === 'deactivate'
        ? {
            title: 'Désactiver ce compte ?',
            message: `${pending.account.displayName} (${pending.account.email}) ne pourra plus se connecter. Confirmez avec votre mot de passe.`,
            confirmLabel: 'Désactiver',
            danger: true,
          }
        : pending.type === 'reactivate'
          ? {
              title: 'Réactiver ce compte ?',
              message: `${pending.account.displayName} (${pending.account.email}) pourra à nouveau se connecter. Confirmez avec votre mot de passe.`,
              confirmLabel: 'Réactiver',
              danger: false,
            }
          : {
              title: 'Effacer ce compte ?',
              message: `${pending.account.displayName} (${pending.account.email}) sera définitivement supprimé. Cette action est irréversible.`,
              confirmLabel: 'Effacer',
              danger: true,
            }
    : null;

  return (
    <div className="staff-shell" data-folder="comptes">
      <StaffTabs />
      <div className={`staff-folder-panel${folderSlide ? ` is-slide-${folderSlide}` : ''}`}>
        <header className="staff-hero">
          <div>
            <p className="eyebrow">Administration</p>
            <h1>Comptes</h1>
            <p className="muted">
              Actions protégées par ton mot de passe. Les mots de passe des comptes restent invisibles.
            </p>
          </div>
        </header>

        <div className="staff-status-row" role="group" aria-label="Filtrer les comptes">
          {(
            [
              ['all', 'Tous'],
              ['pending', 'Attente'],
              ['active', 'Actifs'],
              ['disabled', 'Inactifs'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`staff-status-chip ${filter === k ? 'is-active' : ''}`}
              onClick={() => setFilter(k)}
              title={
                k === 'pending' ? 'En attente' : k === 'disabled' ? 'Désactivés' : undefined
              }
            >
              {label} <strong>{counts[k]}</strong>
            </button>
          ))}
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="staff-account-list" aria-busy={loading}>
          {visible.map((a) => {
            const st = accountState(a);
            const isSelf = a.email.toLowerCase() === user.email.toLowerCase();
            return (
              <article key={a.id} className={`staff-account-card ${st.key === 'pending' ? 'is-pending' : ''}`}>
                <div className="staff-account-main">
                  <span className="staff-account-avatar" aria-hidden>
                    {a.displayName.charAt(0).toUpperCase()}
                  </span>
                  <div className="staff-account-info">
                    <div className="staff-account-title-row">
                      <h2>{a.displayName}</h2>
                      <span className={`badge ${st.className}`}>{st.label}</span>
                    </div>
                    <p>{a.email}</p>
                    <p className="muted small">
                      {ROLE_LABELS[a.role]}
                      <span aria-hidden> · </span>
                      Créé {fmtDateTime(a.createdAt)}
                      {a.lockedUntil && new Date(a.lockedUntil) > new Date() ? ' · Verrouillé' : ''}
                    </p>
                  </div>
                </div>
                <div className="staff-account-actions">
                  {isPending(a) ? (
                    <button
                      className="btn btn-sm"
                      type="button"
                      onClick={() => setPending({ type: 'approve', account: a })}
                    >
                      Valider
                    </button>
                  ) : (
                    !isSelf && (
                      <button
                        className="btn btn-outline btn-sm"
                        type="button"
                        onClick={() =>
                          setPending({
                            type: a.active ? 'deactivate' : 'reactivate',
                            account: a,
                          })
                        }
                      >
                        {a.active ? 'Désactiver' : 'Réactiver'}
                      </button>
                    )
                  )}
                  {!isSelf && (
                    <button
                      className="btn btn-outline btn-sm staff-account-delete"
                      type="button"
                      onClick={() => setPending({ type: 'delete', account: a })}
                    >
                      Effacer
                    </button>
                  )}
                </div>
              </article>
            );
          })}

          {!loading && visible.length === 0 && (
            <div className="staff-empty">
              <p>
                {filter === 'pending'
                  ? 'Aucun compte en attente.'
                  : filter === 'active'
                    ? 'Aucun compte actif.'
                    : filter === 'disabled'
                      ? 'Aucun compte désactivé.'
                      : 'Aucun compte pour le moment.'}
              </p>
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

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StaffTabs } from '@/components/StaffTabs';
import { api } from '@/lib/api';
import { useFolderSlide } from '@/lib/useFolderSlide';
import { useStaff } from '@/lib/useStaff';
import {
  GRAVITY_LABELS,
  STATUS_LABELS,
  STATUS_SHORT_LABELS,
  TYPE_LABELS,
  fmtDate,
  fmtRelative,
  originLabel,
  originShort,
} from '@/lib/labels';

type Row = {
  id: string;
  type: string;
  authorOrigin: string;
  originVerified: boolean;
  parentPseudonym: string | null;
  gravity: string;
  status: string;
  incidentDate: string;
  createdAt: string;
  messageCount: number;
};

const EMPTY = { type: '', gravity: '', status: '', from: '', to: '', sort: 'gravity', order: 'desc' };

export default function Dashboard() {
  const { user, handleAuthError } = useStaff();
  const folderSlide = useFolderSlide();
  const [filters, setFilters] = useState(EMPTY);
  const [rows, setRows] = useState<Row[]>([]);
  const [statsRows, setStatsRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const handleAuthErrorRef = useRef(handleAuthError);
  handleAuthErrorRef.current = handleAuthError;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
    const statsQs = new URLSearchParams(
      Object.entries({ ...filters, status: '' }).filter(([, v]) => v) as [string, string][],
    );
    try {
      const [list, stats] = await Promise.all([
        api<Row[]>(`/staff/reports?${qs}`, { auth: true }),
        api<Row[]>(`/staff/reports?${statsQs}`, { auth: true }),
      ]);
      setRows(list);
      setStatsRows(stats);
    } catch (err) {
      handleAuthErrorRef.current(err);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    if (!user) return;
    void load();
  }, [user, load]);

  useEffect(() => {
    function onRealtime() {
      void load();
    }
    window.addEventListener('signaleo:realtime', onRealtime);
    return () => window.removeEventListener('signaleo:realtime', onRealtime);
  }, [load]);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setFilters((f) => ({ ...f, [k]: e.target.value }));

  const counts = useMemo(
    () => statsRows.reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {}),
    [statsRows],
  );

  const activeFilterCount = useMemo(
    () => ['type', 'gravity', 'from', 'to'].filter((k) => filters[k as keyof typeof EMPTY]).length,
    [filters],
  );

  if (!user) return null;

  function toggleStatus(status: string) {
    setFilters((f) => ({ ...f, status: f.status === status ? '' : status }));
  }

  return (
    <div className="staff-shell" data-folder="dossiers">
      <StaffTabs />
      <div className={`staff-folder-panel${folderSlide ? ` is-slide-${folderSlide}` : ''}`}>
        <header className="staff-hero">
          <div>
            <p className="eyebrow">Bonjour {user.name.split(' ')[0]}</p>
            <h1>Dossiers</h1>
            <p className="muted">
              {loading
                ? 'Chargement…'
                : `${rows.length} signalement${rows.length > 1 ? 's' : ''}`}
              {user.role === 'ADMIN' ? ' · Admin' : ''}
            </p>
          </div>
          <button
            type="button"
            className={`btn btn-outline btn-sm staff-filter-toggle ${filtersOpen ? 'is-open' : ''}`}
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
          >
            Filtres{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
          </button>
        </header>

        <div className="staff-status-row" role="group" aria-label="Filtrer par statut">
          <button
            type="button"
            className={`staff-status-chip ${filters.status === '' ? 'is-active' : ''}`}
            onClick={() => setFilters((f) => ({ ...f, status: '' }))}
          >
            Tous <strong>{statsRows.length}</strong>
          </button>
          {Object.entries(STATUS_SHORT_LABELS).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={`staff-status-chip st-${k} ${filters.status === k ? 'is-active' : ''}`}
              onClick={() => toggleStatus(k)}
              title={STATUS_LABELS[k]}
            >
              {l} <strong>{counts[k] ?? 0}</strong>
            </button>
          ))}
        </div>

        {filtersOpen && (
          <div className="staff-panel staff-filters">
            <div className="field">
              <label htmlFor="f-type">Type</label>
              <select id="f-type" value={filters.type} onChange={set('type')}>
                <option value="">Tous</option>
                {Object.entries(TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-gravity">Gravité</label>
              <select id="f-gravity" value={filters.gravity} onChange={set('gravity')}>
                <option value="">Toutes</option>
                {Object.entries(GRAVITY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-from">Reçu du</label>
              <input id="f-from" type="date" value={filters.from} onChange={set('from')} />
            </div>
            <div className="field">
              <label htmlFor="f-to">au</label>
              <input id="f-to" type="date" value={filters.to} onChange={set('to')} />
            </div>
            <div className="field">
              <label htmlFor="f-sort">Trier par</label>
              <select id="f-sort" value={filters.sort} onChange={set('sort')}>
                <option value="gravity">Gravité</option>
                <option value="createdAt">Réception</option>
                <option value="incidentDate">Date des faits</option>
                <option value="status">Statut</option>
                <option value="type">Type</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-order">Ordre</label>
              <select id="f-order" value={filters.order} onChange={set('order')}>
                <option value="desc">Décroissant</option>
                <option value="asc">Croissant</option>
              </select>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFilters(EMPTY)}>
              Réinitialiser
            </button>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        <div className="staff-dossier-list" aria-busy={loading}>
          {rows.map((r) => (
            <Link
              key={r.id}
              href={`/responsable/${r.id}`}
              className={`staff-dossier-card ${r.gravity === 'URGENTE' ? 'is-urgent' : ''}`}
              prefetch={false}
            >
              <div className="staff-dossier-body">
                <div className="staff-dossier-top">
                  <span className={`badge gr-${r.gravity}`}>{GRAVITY_LABELS[r.gravity]}</span>
                  <span className={`badge st-${r.status}`}>{STATUS_SHORT_LABELS[r.status] ?? STATUS_LABELS[r.status]}</span>
                </div>
                <h2>{TYPE_LABELS[r.type]}</h2>
                <p className="staff-dossier-meta">
                  <span className="staff-dossier-meta-full">
                    {originLabel(r.authorOrigin, r.originVerified)}
                    <span aria-hidden> · </span>
                    Faits le {fmtDate(r.incidentDate)}
                    <span aria-hidden> · </span>
                    Reçu {fmtRelative(r.createdAt)}
                  </span>
                  <span className="staff-dossier-meta-short">
                    {originShort(r.authorOrigin, r.originVerified)}
                    {' · '}
                    {fmtRelative(r.createdAt)}
                  </span>
                </p>
                {r.messageCount > 0 && (
                  <span className="staff-dossier-msg">
                    {r.messageCount} message{r.messageCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <span className="staff-dossier-chevron" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M6 3.5L10.5 8 6 12.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </Link>
          ))}

          {!loading && rows.length === 0 && (
            <div className="staff-empty">
              <p>Aucun dossier pour ces filtres.</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setFilters(EMPTY)}>
                Tout afficher
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

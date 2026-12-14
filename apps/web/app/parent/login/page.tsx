'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { api, parentSession, ParentUser } from '@/lib/api';

type Mode = 'login' | 'register';

/** Redirection post-connexion : uniquement vers l'espace parent ou le dépôt (jamais de lien externe). */
function safeNext(): string {
  try {
    const n = new URLSearchParams(window.location.search).get('next');
    if (n && /^\/(parent|deposer)(\/|$|\?)/.test(n)) return n;
  } catch {
    /* ignore */
  }
  return '/parent';
}

function normalizeInvite(raw: string) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return clean.replace(/(.{4})(?=.)/g, '$1-');
}

export default function ParentLoginPage() {
  const router = useRouter();
  const tabsId = useId();
  const [mode, setMode] = useState<Mode>('login');
  const [dir, setDir] = useState<'left' | 'right'>('right');
  const [inviteCode, setInviteCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Déjà connecté : direction l'espace parent
    if (parentSession.token && parentSession.user) router.replace(safeNext());
  }, [router]);

  function switchMode(next: Mode) {
    if (next === mode) return;
    setDir(next === 'register' ? 'left' : 'right');
    setMode(next);
    setAnimKey((k) => k + 1);
    setError(null);
  }

  useEffect(() => {
    const el = panelRef.current?.querySelector<HTMLElement>(
      mode === 'register' ? '#invite' : '#email',
    );
    el?.focus({ preventScroll: true });
  }, [mode]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const r =
        mode === 'register'
          ? await api<{ accessToken: string; user: ParentUser }>('/parent/register', {
              method: 'POST',
              body: { inviteCode, email, password, displayName },
            })
          : await api<{ accessToken: string; user: ParentUser }>('/parent/login', {
              method: 'POST',
              body: { email, password },
            });
      parentSession.save(r.accessToken, r.user);
      router.push(safeNext());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`auth-page ${mode === 'register' ? 'is-register' : 'is-login'}`}>
      <div className="auth-hero">
        <p className="auth-eyebrow">Parents</p>
        <h1>Espace parent</h1>
        <p className="muted auth-lead" aria-live="polite">
          {mode === 'login'
            ? 'Connecte-toi pour déposer un signalement vérifié ou suivre tes dossiers.'
            : 'Il te faut le code d’invitation remis par l’établissement pour créer ton compte.'}
        </p>
      </div>

      <div className={`auth-card card ${mode === 'register' ? 'is-grown' : ''}`}>
        <div className="auth-tabs" role="tablist" aria-label="Connexion ou création de compte">
          <span
            className={`auth-tabs-pill ${mode === 'register' ? 'is-register' : 'is-login'}`}
            aria-hidden
          />
          <button
            type="button"
            role="tab"
            id={`${tabsId}-login`}
            aria-selected={mode === 'login'}
            aria-controls={`${tabsId}-panel`}
            className={mode === 'login' ? 'is-active' : undefined}
            onClick={() => switchMode('login')}
          >
            Connexion
          </button>
          <button
            type="button"
            role="tab"
            id={`${tabsId}-register`}
            aria-selected={mode === 'register'}
            aria-controls={`${tabsId}-panel`}
            className={mode === 'register' ? 'is-active' : undefined}
            onClick={() => switchMode('register')}
          >
            J’ai un code
          </button>
        </div>

        <div
          ref={panelRef}
          id={`${tabsId}-panel`}
          role="tabpanel"
          aria-labelledby={`${tabsId}-${mode}`}
          className="auth-panel-frame"
        >
          <form
            key={animKey}
            className={`auth-panel auth-slide-${dir} ${mode === 'register' ? 'auth-grow' : 'auth-shrink'}`}
            onSubmit={submit}
          >
            {error && <div className="alert alert-error">{error}</div>}

            {mode === 'register' && (
              <>
                <div className="field">
                  <label htmlFor="invite">Code d’invitation</label>
                  <input
                    id="invite"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="XXXX-XXXX-XXXX"
                    className="track-code-input"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(normalizeInvite(e.target.value))}
                  />
                  <span className="hint">Valable pour un seul compte, jusqu’à la fin de l’année scolaire.</span>
                </div>
                <div className="field">
                  <label htmlFor="name">Nom du parent</label>
                  <input
                    id="name"
                    required
                    minLength={2}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                  <span className="hint">Visible de l’administration seulement, jamais du reste du personnel.</span>
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="password">
                {mode === 'register' ? 'Mot de passe (≥ 12 caractères)' : 'Mot de passe'}
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={mode === 'register' ? 12 : 1}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              className="btn auth-submit"
              disabled={loading || (mode === 'register' && inviteCode.replace(/-/g, '').length < 12)}
            >
              {loading
                ? mode === 'register'
                  ? 'Création…'
                  : 'Connexion…'
                : mode === 'register'
                  ? 'Créer mon compte'
                  : 'Se connecter'}
            </button>

            <p className="auth-switch muted small">
              {mode === 'login' ? (
                <>
                  Première visite ?{' '}
                  <button type="button" className="auth-link" onClick={() => switchMode('register')}>
                    Utiliser mon code d’invitation
                  </button>
                </>
              ) : (
                <>
                  Déjà un compte ?{' '}
                  <button type="button" className="auth-link" onClick={() => switchMode('login')}>
                    Se connecter
                  </button>
                </>
              )}
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

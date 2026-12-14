'use client';

import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Props = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  /** Si défini, demande le mot de passe admin avant confirmation */
  requirePassword?: boolean;
  passwordLabel?: string;
  onConfirm: (password?: string) => void;
  onCancel: () => void;
};

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  danger = false,
  busy = false,
  requirePassword = false,
  passwordLabel = 'Votre mot de passe administrateur',
  onConfirm,
  onCancel,
}: Props) {
  const titleId = useId();
  const passwordId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      setPassword('');
      document.documentElement.classList.remove('modal-open');
      return;
    }
    document.documentElement.classList.add('modal-open');
    const t = window.setTimeout(() => {
      if (requirePassword) passwordRef.current?.focus();
      else confirmRef.current?.focus();
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('modal-open');
    };
  }, [open, busy, onCancel, requirePassword]);

  if (!open || !mounted) return null;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (requirePassword && !password.trim()) {
      passwordRef.current?.focus();
      return;
    }
    onConfirm(requirePassword ? password : undefined);
  }

  return createPortal(
    <div className="confirm-overlay" role="presentation" onClick={() => !busy && onCancel()}>
      <form
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id={titleId}>{title}</h2>
        <p className="muted">{message}</p>
        {requirePassword && (
          <div className="field confirm-password-field">
            <label htmlFor={passwordId}>{passwordLabel}</label>
            <input
              ref={passwordRef}
              id={passwordId}
              type="password"
              autoComplete="current-password"
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        )}
        <div className="confirm-actions">
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="submit"
            className={`btn${danger ? ' btn-danger' : ''}`}
            disabled={busy || (requirePassword && !password.trim())}
          >
            {busy ? 'Patiente…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

'use client';

import Link from 'next/link';
import { DragEvent, FormEvent, MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { api, ApiError, parentSession, ParentUser } from '@/lib/api';
import { GRAVITY_LABELS, TYPE_LABELS } from '@/lib/labels';

const today = () => new Date().toISOString().slice(0, 10);
const MAX_FILE = 10 * 1024 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

type FormState = {
  type: string;
  authorOrigin: string;
  date: string;
  lieu: string;
  personnes: string;
  description: string;
  gravity: string;
};

const STEPS = [
  { id: 'origin', tab: 'Toi', title: 'Qui es-tu dans cette situation ?', hint: 'Élève : 100 % anonyme. Parent : connexion à ton espace parent.' },
  { id: 'type', tab: 'Type', title: 'Quel type de situation ?', hint: 'Une seule catégorie, la plus proche.' },
  { id: 'when', tab: 'Quand', title: 'Quand et où ?', hint: 'La date des faits et le lieu.' },
  { id: 'story', tab: 'Récit', title: 'Raconte ce qui s’est passé', hint: 'Les faits, les personnes, et à quel point c’est grave pour toi.' },
  { id: 'photo', tab: 'Photo', title: 'Ajouter une image ?', hint: 'Optionnel — capture, photo… JPEG, PNG ou WebP, 10 Mo max.' },
] as const;

// Formulaire de signalement anonyme
export default function DeposerPage() {
  const fileInputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [form, setForm] = useState<FormState>({
    type: '',
    authorOrigin: 'VICTIME',
    date: today(),
    lieu: '',
    personnes: '',
    description: '',
    gravity: 'MOYENNE',
  });
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [parent, setParent] = useState<ParentUser | null>(null);

  useEffect(() => {
    setParent(parentSession.token ? parentSession.user : null);
  }, []);

  const set = (k: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const current = STEPS[step];
  const asParent = form.authorOrigin === 'PARENT';

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /* À chaque étape : remonter en haut (évite le scroll “collé” après Suivant/Retour) */
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    const body = document.querySelector('.wizard-body');
    if (body instanceof HTMLElement) body.scrollTop = 0;
  }, [step]);

  function pickFile(f: File | null) {
    if (!f) {
      setFile(null);
      return;
    }
    if (!ACCEPT.includes(f.type)) {
      setError('Image JPEG, PNG ou WebP uniquement.');
      setFile(null);
      return;
    }
    if (f.size > MAX_FILE) {
      setError('Fichier trop volumineux (max. 10 Mo).');
      setFile(null);
      return;
    }
    setError(null);
    setFile(f);
  }

  function clearFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function validateStep(i: number): string | null {
    if (i === 0 && !form.authorOrigin) return 'Choisis qui tu es dans cette situation.';
    if (i === 0 && asParent && !parent) {
      return 'Connecte-toi à ton espace parent pour déposer en tant que parent vérifié.';
    }
    if (i === 1 && !form.type) return 'Choisis un type de situation.';
    if (i === 2) {
      if (!form.date) return 'Indique la date des faits.';
      if (form.lieu.trim().length < 2) return 'Indique un lieu.';
    }
    if (i === 3) {
      if (form.personnes.trim().length < 2) return 'Indique qui est concerné.';
      if (form.description.trim().length < 10) return 'Décris un peu plus ce qui s’est passé (10 caractères min.).';
      if (!form.gravity) return 'Indique la gravité ressentie.';
    }
    return null;
  }

  function goTo(target: number) {
    if (target < 0 || target >= STEPS.length) return;
    // On peut toujours revenir en arrière ; pour avancer via onglet, les étapes déjà atteintes seulement
    if (target > maxReached) {
      const msg = validateStep(step);
      if (msg) {
        setError(msg);
        return;
      }
      return;
    }
    setError(null);
    setStep(target);
  }

  function goNext() {
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    const next = Math.min(step + 1, STEPS.length - 1);
    setStep(next);
    setMaxReached((m) => Math.max(m, next));
  }

  function goBack() {
    setError(null);
    setStep((s) => Math.max(s - 1, 0));
  }

  async function submit(e?: FormEvent | MouseEvent) {
    e?.preventDefault();
    // Empêche l’envoi anticipé (Entrée / submit natif) avant la dernière étape
    if (step < STEPS.length - 1) {
      goNext();
      return;
    }
    for (let i = 0; i < STEPS.length; i++) {
      const msg = validateStep(i);
      if (msg) {
        setStep(i);
        setError(msg);
        return;
      }
    }
    setError(null);
    setLoading(true);
    try {
      const fd = new FormData();
      // L'origine n'est jamais envoyée : le serveur la déduit de la session parent
      Object.entries(form).forEach(([k, v]) => {
        if (k !== 'authorOrigin') fd.append(k, v);
      });
      if (file) fd.append('file', file);
      const res = await api<{ trackingCode: string }>('/reports', {
        method: 'POST',
        formData: fd,
        auth: asParent ? 'parent' : false,
      });
      setCode(res.trackingCode);
      setFile(null);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (asParent && err instanceof ApiError && err.status === 401) {
        parentSession.clear();
        setParent(null);
        setStep(0);
        setError('Ta session parent a expiré. Reconnecte-toi pour déposer en tant que parent.');
      } else {
        setError((err as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      /* sélection manuelle */
    }
  }

  if (code) {
    return (
      <div className="report-shell success-shell">
        <div className="report-success">
          <p className="eyebrow">Envoyé</p>
          <h1>Merci. C’est transmis, en toute discrétion.</h1>
          <div className="alert alert-warn">
            <strong>Important : copie ce code maintenant.</strong> Il ne sera plus jamais affiché.
            C’est le seul moyen de suivre ton dossier.
          </div>
          <div className="code-box" aria-label="Code de suivi">
            {code}
          </div>
          <div className="actions">
            <button className="btn" type="button" onClick={copy}>
              {copied ? 'Code copié ✓' : 'Copier le code'}
            </button>
            <Link className="btn btn-outline" href={`/suivi?code=${encodeURIComponent(code)}`}>
              Aller au suivi
            </Link>
          </div>
          <p className="muted small" style={{ marginTop: '1rem' }}>
            Conseil : note-le sur papier. Aucune trace n’est gardée sur cet appareil après fermeture
            de l’onglet.
          </p>
          {asParent && (
            <p className="muted small">
              Ce dossier est aussi dans <Link href="/parent">Mes dossiers</Link> sur ton espace parent.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="wizard-shell">
      <p className="eyebrow wizard-eyebrow">Espace sûr · anonyme</p>
      <form className="wizard-folder" onSubmit={submit}>
        <div className="wizard-tabs" role="tablist" aria-label="Étapes du signalement">
          {STEPS.map((s, i) => {
            const reachable = i <= maxReached;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === step}
                aria-disabled={!reachable}
                disabled={!reachable}
                className={`wizard-tab ${i === step ? 'is-active' : ''} ${reachable ? 'is-reachable' : ''}`}
                onClick={() => goTo(i)}
              >
                <span className="wizard-tab-num">{i + 1}</span>
                <span className="wizard-tab-label">{s.tab}</span>
              </button>
            );
          })}
        </div>

        <div className="wizard-dots" role="tablist" aria-label="Progression">
          {STEPS.map((s, i) => {
            const reachable = i <= maxReached;
            return (
              <button
                key={`dot-${s.id}`}
                type="button"
                role="tab"
                aria-label={`${s.tab}, étape ${i + 1}`}
                aria-selected={i === step}
                disabled={!reachable}
                className={`wizard-dot ${i === step ? 'is-active' : ''} ${i < step ? 'is-done' : ''} ${reachable ? 'is-reachable' : ''}`}
                onClick={() => goTo(i)}
              />
            );
          })}
          <span className="wizard-dots-label">{current.tab}</span>
        </div>

        <div className={`wizard-panel ${current.id === 'story' ? 'is-story' : ''}`}>
          <div key={current.id} className="wizard-body">
            {error && <div className="alert alert-error wizard-error">{error}</div>}

            <div className="wizard-split">
              <div className="wizard-question">
                <p className="wizard-step-label">Étape {step + 1} sur {STEPS.length}</p>
                <h1>{current.title}</h1>
                <p className="muted">{current.hint}</p>
              </div>

              <div className="wizard-answer">
                {current.id === 'origin' && (
                  <div className="wizard-fields">
                    <div className="wizard-options wizard-options-row" role="radiogroup" aria-label="Origine du signalement">
                      {(
                        [
                          ['VICTIME', 'Élève ou témoin'],
                          ['PARENT', 'Parent'],
                        ] as const
                      ).map(([v, l]) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={form.authorOrigin === v}
                          className={`wizard-option ${form.authorOrigin === v ? 'is-active' : ''}`}
                          onClick={() => {
                            setError(null);
                            setForm((f) => ({ ...f, authorOrigin: v }));
                          }}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    {asParent ? (
                      parent ? (
                        <p className="wizard-origin-note is-ok">
                          ✓ Connecté à ton espace parent. L’établissement te verra comme{' '}
                          <strong>{parent.pseudonym}</strong>, jamais par ton nom.
                        </p>
                      ) : (
                        <div className="wizard-origin-note">
                          <p>
                            Pour éviter les faux signalements, un parent doit se connecter avec le
                            compte créé grâce au code de l’établissement.
                          </p>
                          <Link className="btn btn-sm" href="/parent/login?next=/deposer">
                            Me connecter
                          </Link>
                        </div>
                      )
                    ) : (
                      <p className="wizard-origin-note">
                        Aucun compte, aucun nom : ton signalement reste anonyme.
                      </p>
                    )}
                  </div>
                )}

                {current.id === 'type' && (
                  <div className="wizard-options wizard-options-2" role="radiogroup" aria-label="Type de situation">
                    {Object.entries(TYPE_LABELS).map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={form.type === v}
                        className={`wizard-option ${form.type === v ? 'is-active' : ''}`}
                        onClick={() => setForm((f) => ({ ...f, type: v }))}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                )}

                {current.id === 'when' && (
                  <div className="wizard-fields">
                    <div className="field field-date">
                      <label htmlFor="date">Date des faits</label>
                      <input id="date" type="date" required max={today()} value={form.date} onChange={set('date')} />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor="lieu">Où ça s’est passé</label>
                      <input
                        id="lieu"
                        required
                        minLength={2}
                        maxLength={300}
                        placeholder="Cour, cantine, réseaux sociaux…"
                        value={form.lieu}
                        onChange={set('lieu')}
                      />
                    </div>
                  </div>
                )}

                {current.id === 'story' && (
                  <div className="wizard-fields">
                    <div className="field">
                      <label htmlFor="personnes">Qui est concerné</label>
                      <textarea
                        id="personnes"
                        required
                        minLength={2}
                        maxLength={1000}
                        placeholder="Classe, prénom, rôle…"
                        value={form.personnes}
                        onChange={set('personnes')}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="description">Que s’est-il passé ?</label>
                      <textarea
                        id="description"
                        required
                        minLength={10}
                        maxLength={5000}
                        placeholder="Décris les faits avec tes mots"
                        value={form.description}
                        onChange={set('description')}
                      />
                      <span className="hint hint-right">{form.description.length}/5000</span>
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <span className="label-like">Gravité ressentie</span>
                      <div className="wizard-options wizard-options-2" role="radiogroup" aria-label="Gravité">
                        {Object.entries(GRAVITY_LABELS).map(([v, l]) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={form.gravity === v}
                            className={`wizard-option ${form.gravity === v ? 'is-active' : ''} ${v === 'URGENTE' ? 'is-urgent' : ''}`}
                            onClick={() => setForm((f) => ({ ...f, gravity: v }))}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {current.id === 'photo' && (
                  <div className="wizard-fields">
                    <input
                      ref={fileRef}
                      id={fileInputId}
                      className="sr-only"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                    />
                    {!file ? (
                      <label
                        htmlFor={fileInputId}
                        className={`upload-zone ${dragging ? 'is-dragging' : ''}`}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          setDragging(false);
                        }}
                        onDrop={(e: DragEvent<HTMLLabelElement>) => {
                          e.preventDefault();
                          setDragging(false);
                          pickFile(e.dataTransfer.files?.[0] ?? null);
                        }}
                      >
                        <span className="upload-icon" aria-hidden>
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M12 16V4m0 0l-4 4m4-4l4 4"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M4 16.5V18a2 2 0 002 2h12a2 2 0 002-2v-1.5"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                            />
                          </svg>
                        </span>
                        <span className="upload-title">
                          <span className="upload-title-desk">Glisse une image ici</span>
                          <span className="upload-title-touch">Choisis une image</span>
                        </span>
                        <span className="upload-sub">
                          <span className="upload-sub-desk">ou appuie pour parcourir · tu peux aussi passer</span>
                          <span className="upload-sub-touch">Appuie pour parcourir · tu peux aussi passer</span>
                        </span>
                      </label>
                    ) : (
                      <div className="upload-preview">
                        {previewUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={previewUrl} alt="Aperçu de la pièce jointe" className="upload-preview-img" />
                        )}
                        <div className="upload-preview-meta">
                          <strong>{file.name}</strong>
                          <span className="muted small">{Math.round(file.size / 1024)} Ko</span>
                          <div className="row" style={{ marginTop: '.65rem' }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => fileRef.current?.click()}
                            >
                              Remplacer
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={clearFile}>
                              Retirer
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="wizard-nav">
            <button type="button" className="btn btn-outline" onClick={goBack} disabled={step === 0 || loading}>
              Retour
            </button>
            {step < STEPS.length - 1 ? (
              <button key="wizard-next" type="button" className="btn" onClick={goNext} disabled={loading}>
                Suivant
              </button>
            ) : (
              <button
                key="wizard-send"
                type="button"
                className="btn wizard-nav-send"
                onClick={submit}
                disabled={loading}
                aria-label="Envoyer le signalement anonymement"
              >
                {loading ? (
                  'Envoi…'
                ) : (
                  <>
                    <span className="wizard-send-full">Envoyer le signalement</span>
                    <span className="wizard-send-short">Envoyer</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

import { KeyboardEvent } from 'react';

/**
 * Entrée envoie toujours (sans ajouter de ligne).
 * Maj+Entrée = nouvelle ligne.
 */
export function requestSubmitOnEnter(
  e: KeyboardEvent<HTMLTextAreaElement>,
  form: HTMLFormElement | null,
  disabled?: boolean,
) {
  const ne = e.nativeEvent as KeyboardEvent['nativeEvent'] & { isComposing?: boolean };
  if (ne.isComposing || (e as unknown as { keyCode?: number }).keyCode === 229) return;
  if (e.key !== 'Enter' && e.code !== 'Enter') return;
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;

  // Bloque la nouvelle ligne dans tous les cas (sauf Maj+Entrée ci-dessus)
  e.preventDefault();
  e.stopPropagation();

  if (disabled) return;
  if (!e.currentTarget.value.trim()) return;

  try {
    form?.requestSubmit();
  } catch {
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
}

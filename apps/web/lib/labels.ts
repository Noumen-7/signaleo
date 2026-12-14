export const TYPE_LABELS: Record<string, string> = {
  HARCELEMENT_PHYSIQUE: 'Harcèlement physique',
  HARCELEMENT_VERBAL: 'Harcèlement verbal',
  CYBERHARCELEMENT: 'Cyberharcèlement',
  INTIMIDATION: 'Intimidation',
  AUTRE: 'Autre',
};

export const GRAVITY_LABELS: Record<string, string> = {
  FAIBLE: 'Faible',
  MOYENNE: 'Moyenne',
  ELEVEE: 'Élevée',
  URGENTE: 'Urgente',
};

export const STATUS_LABELS: Record<string, string> = {
  NOUVEAU: 'Nouveau',
  EN_COURS: 'En cours de traitement',
  TRAITE: 'Traité',
  CLOS: 'Clos',
};

/** Libellés courts (chips / mobile) */
export const STATUS_SHORT_LABELS: Record<string, string> = {
  NOUVEAU: 'Nouveau',
  EN_COURS: 'En cours',
  TRAITE: 'Traité',
  CLOS: 'Clos',
};

export const STATUS_HELP: Record<string, string> = {
  NOUVEAU: "Ton signalement a bien été reçu. Un adulte de l'établissement va le lire.",
  EN_COURS: "Un adulte de l'établissement s'occupe de ta situation.",
  TRAITE: 'Des actions ont été mises en place.',
  CLOS: 'Le dossier est clos. Tu peux faire un nouveau signalement si besoin.',
};

export const AUTHOR_LABELS: Record<string, string> = {
  ELEVE: 'Élève',
  PARENT: 'Parent',
  STAFF: 'Établissement',
};

/** Origine déclarée au dépôt (victime, parent ou témoin) */
export const ORIGIN_LABELS: Record<string, string> = {
  VICTIME: 'Élève (anonyme)',
  PARENT: 'Parent',
  TEMOIN: 'Témoin',
};

/** Origine côté staff : « Parent » n'a de valeur que si le dépôt vient d'un compte vérifié. */
export function originLabel(origin: string, verified?: boolean, pseudonym?: string | null) {
  if (origin === 'PARENT') {
    return verified ? `Parent vérifié${pseudonym ? ` · ${pseudonym}` : ''}` : 'Parent non vérifié';
  }
  return ORIGIN_LABELS[origin] ?? origin;
}

/** Court (listes mobiles) */
export function originShort(origin: string, verified?: boolean) {
  if (origin === 'PARENT') return verified ? 'Parent ✓' : 'Parent ?';
  return 'Élève';
}

/** Auteur d'un message : un parent sans pseudonyme = ancien message non vérifié. */
export function authorLabel(author: string, parentPseudonym?: string | null) {
  if (author === 'PARENT') {
    return parentPseudonym ? `Parent vérifié · ${parentPseudonym}` : 'Parent non vérifié';
  }
  return AUTHOR_LABELS[author] ?? author;
}

export const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Date relative courte pour listes mobiles */
export const fmtRelative = (d: string) => {
  const t = new Date(d).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'hier';
  if (days < 7) return `il y a ${days} j`;
  return fmtDate(d);
};

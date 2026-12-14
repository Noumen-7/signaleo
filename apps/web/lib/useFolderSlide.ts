'use client';

import { useEffect, useState } from 'react';

const KEY = 'signaleo_folder_slide';

export type FolderSlide = 'from-left' | 'from-right';

/** Pose la direction avant navigation Dossiers ↔ Comptes */
export function setFolderSlide(dir: FolderSlide) {
  try {
    sessionStorage.setItem(KEY, dir);
  } catch {
    /* ignore */
  }
}

/** Lit et consomme la direction pour animer le panneau à l’arrivée */
export function useFolderSlide() {
  const [slide, setSlide] = useState<FolderSlide | null>(null);

  useEffect(() => {
    let dir: string | null = null;
    try {
      dir = sessionStorage.getItem(KEY);
      if (dir) sessionStorage.removeItem(KEY);
    } catch {
      dir = null;
    }
    if (dir === 'from-left' || dir === 'from-right') {
      setSlide(dir);
      const t = window.setTimeout(() => setSlide(null), 420);
      return () => window.clearTimeout(t);
    }
  }, []);

  return slide;
}

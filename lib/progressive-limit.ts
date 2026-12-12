import { useState } from "react";

/**
 * Pagination progressive des archives (/units, /researches — 12/12/2026).
 * Même principe que /maps (components/collected-maps.tsx : `limit` + bouton
 * « en afficher N de plus ») avec un pas de 20 ; la limite revient au pas
 * initial dès que la clé de filtre (recherche + filtres) change.
 */
export const PROGRESSIVE_STEP = 20;

export interface ProgressiveState {
  /** Clé des filtres pour laquelle `limit` est valide. */
  key: string;
  limit: number;
}

/** État effectif pour une clé : une clé différente repart du pas initial. */
export function progressiveFor(
  state: ProgressiveState,
  key: string,
  step = PROGRESSIVE_STEP,
): ProgressiveState {
  return state.key === key ? state : { key, limit: step };
}

/** Lot suivant (+step), jamais au-delà du total. */
export function showMore(
  state: ProgressiveState,
  total: number,
  step = PROGRESSIVE_STEP,
): ProgressiveState {
  return { ...state, limit: Math.min(state.limit + step, Math.max(total, state.limit)) };
}

/** Nombre d'éléments du prochain lot (0 = tout est affiché, bouton masqué). */
export function nextBatchSize(limit: number, total: number, step = PROGRESSIVE_STEP): number {
  return Math.max(0, Math.min(step, total - limit));
}

/**
 * Hook : `limit` courant + `more(total)`. La réinitialisation sur changement
 * de `resetKey` se fait pendant le rendu (pattern recommandé, déjà utilisé par
 * HeaderMenu/AtlasNav), sans effet ni rendu intermédiaire à la mauvaise taille.
 */
export function useProgressiveLimit(resetKey: string, step = PROGRESSIVE_STEP) {
  const [state, setState] = useState<ProgressiveState>({ key: resetKey, limit: step });
  const current = progressiveFor(state, resetKey, step);
  if (current !== state) setState(current);
  return {
    limit: current.limit,
    more: (total: number) =>
      setState((s) => showMore(progressiveFor(s, resetKey, step), total, step)),
  };
}

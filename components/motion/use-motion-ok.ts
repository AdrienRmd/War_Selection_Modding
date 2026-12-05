"use client";
/** SOURCE DE VÉRITÉ UNIQUE du mouvement côté composants (refonte M0).
 *  true ⇔ l'utilisateur n'a PAS demandé `prefers-reduced-motion: reduce`
 *  ET la page n'a pas forcé `html[data-motion="off"]`.
 *  Côté CSS, la même règle est portée par @media (prefers-reduced-motion)
 *  dans app/ds/ds.css — ne jamais réimplémenter ce test ailleurs.
 *  SSR : false (rendu statique), puis hydratation → valeur réelle. */
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function motionAllowed(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  if (document.documentElement.dataset.motion === "off") return false;
  return !window.matchMedia(QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

export function useMotionOK(): boolean {
  return useSyncExternalStore(subscribe, motionAllowed, () => false);
}

/** Variante non-hook (gestionnaires d'événements, code impératif). */
export const isMotionOK = motionAllowed;

/** Pointeur fin (souris/trackpad) : inclinaison et projecteur réservés. */
export function hasFinePointer(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(hover: hover) and (pointer: fine)").matches
    : false;
}

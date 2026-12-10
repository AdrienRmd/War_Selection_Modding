/** Version du site, injectée à la build par Vite (define `__SITE_VERSION__`
 *  = « v » + `git rev-list --count HEAD` — voir vite.config.ts). Chaque
 *  commit déployé incrémente naturellement le numéro : zéro maintenance
 *  manuelle. scripts/write-version.mjs publie la même valeur dans
 *  /version.json (observabilité + bandeau de mise à jour).
 *
 *  `typeof` garde : si la substitution n'a pas eu lieu (tests Vitest hors
 *  Vite, outil externe), on rend « v? » plutôt qu'une ReferenceError. */
declare const __SITE_VERSION__: string | undefined;

export const SITE_VERSION: string =
  typeof __SITE_VERSION__ === "undefined" ? "v?" : __SITE_VERSION__;

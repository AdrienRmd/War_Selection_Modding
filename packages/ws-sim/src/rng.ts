/** PRNG seedé du moteur — CHOIX : **mulberry32**.
 *
 *  Pourquoi mulberry32 plutôt que sfc32 :
 *  - état interne = 1 seul uint32 (vs 4 pour sfc32) → moins de place pour
 *    une divergence d'initialisation entre runtimes ; le seed d'entrée est
 *    lui-même un uint32 (2^32 duels possibles par seed de défi, suffisant
 *    pour v1 : un duel consomme quelques milliers de tirages) ;
 *  - qualité largement suffisante pour un bruit de bataille borné
 *    (dispersion ±15 % et départage d'égalités) : mulberry32 passe
 *    SmallCrush (TestU01) d'après sa littérature d'origine ; nous n'en
 *    faisons PAS un générateur cryptographique — l'anti-triche ne repose
 *    pas sur l'imprévisibilité du PRNG mais sur la re-simulation serveur
 *    (A2) : le client peut connaître le flux complet, ça ne change rien ;
 *  - implémentation 8 lignes, auditable en revue ligne par ligne (le
 *    déterminisme est le cœur du contrat T2 — la simplicité prime).
 *
 *  CONTRAT DE CONSOMMATION (ordre déterministe, cf. combat.ts) :
 *  1. `mulberry32(seed >>> 0)` — normalisation uint32 à la frontière
 *     d'entrée (seule conversion non-arithmétique, hors calcul de combat) ;
 *  2. un tirage `next()` par stack attaquante et par round (dispersion),
 *     stacks parcourues camp A puis camp B, triées par id d'unité ;
 *  3. un tirage `next()` supplémentaire uniquement en cas d'égalité exacte
 *     de score de ciblage (départage) — le nombre total de tirages par
 *     round dépend donc de l'état, mais reste reproductible bit à bit.
 *  Aucun autre appel : PAS de Math.random ni Date.now dans le moteur
 *  (vérifié par test de pureté tests/ws-sim/purity.test.ts). */

/** Générateur pseudo-aléatoire déterministe (uint32). */
export interface Rng {
  /** Entier pseudo-aléatoire dans [0, 2^32). */
  next(): number;
}

/** mulberry32 — PRNG 32 bits, 1 mot d'état, déterministe bit à bit
 *  (opérations entières uniquement : imul, xor, shifts). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next(): number {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    },
  };
}

/** Hash FNV-1a 32 bits d'une chaîne (entièrement entier) — dérivation du
 *  seed du défi quotidien à partir de (date UTC, rulesVersion, sel). */
export function fnv1a32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Règles de simulation — versionnées (T3) et bornes d'entrées (A3).
 *
 *  TOUTES les valeurs sont des ENTIERS. Les grandeurs continues vivent en
 *  virgule fixe ×SCALE (milli-unités) : hp 80 → 80000, dps 12.7/s → 12727.
 *  Les conversions flottant→fixe ont lieu UNE fois, à la génération du
 *  roster (tools/gen-roster.mjs) — jamais dans le chemin de simulation.
 *
 *  Bump de règles : incrémenter RULES_VERSION, régénérer golden.json
 *  (tools/regen-golden.mjs) et le rapport d'équilibrage (tools/balance.mjs)
 *  — jamais silencieusement (T4/T6). */

/** Version active des règles. Portée par chaque log et chaque soumission. */
export const RULES_VERSION_V1 = "1";

/** Échelle de virgule fixe (×1000). */
export const SCALE = 1000;

/** Durée abstraite d'un round de combat, en secondes entières. */
export const ROUND_SECONDS = 2;

/** Limite de rounds avant nul (les duels v0 se concluent en < 60 rounds). */
export const MAX_ROUNDS = 150;

/** Distance d'ouverture entre les deux armées (fixe ×SCALE). */
export const INITIAL_GAP = 120_000;

/** Portée (fixe) à partir de laquelle une unité tire sans fermer (≥ 25). */
export const RANGED_THRESHOLD = 25_000;

/** Dispersion des dégâts par round, en pour-mille : [850, 1150] (±15 %).
 *  Bruit de bataille borné, tiré du PRNG du seed — jamais Math.random. */
export const DISPERSION_MIN = 850;
export const DISPERSION_MAX = 1150;

/** Plancher de dégâts après armure, en pour cent (10 %) — une armure
 *  écrasante ne rend jamais une unité invulnérable. */
export const ARMOR_FLOOR_PCT = 10;

/** Bornes de validation des entrées (A3 : re-simulation serveur bornée). */
export const MAX_STACKS_PER_ARMY = 12;
export const MAX_COUNT_PER_STACK = 10_000;
export const MAX_TOTAL_UNITS = 20_000;
export const MAX_BUDGET = 100_000;

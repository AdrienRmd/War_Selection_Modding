/** Règles v4 « précision & tirailleurs » (demande utilisateur 16/12) —
 *  entiers uniquement (fixe ×1000, probabilités en pour-mille).
 *
 *  Ce qui change par rapport à v3 :
 *  1. POSITIONS 1D PAR STACK : chaque stack a sa propre abscisse x (A part
 *     de 0 et regarde vers +x, B part de l'ouverture et regarde vers −x).
 *     La distance d'un duel de stacks = |xa − xb|. Les stacks ne marchent
 *     plus au pas d'une « tête » de camp : la mêlée avance pendant que les
 *     tireurs tiennent leur position (le front se dissocie).
 *  2. PRÉCISION PAR TIR : chaque tireur d'une stack lance un jet PRNG par
 *     round → touché ou à-côté. pHit (‰) DÉRIVÉE des stats :
 *       pHit = courbe(distance, portée, classe)
 *            × esquive(vitesse de la cible, vitesse médiane de l'âge du tireur)
 *            × gabarit(supply de la cible, supply médian de l'âge)
 *            × (KITE_ACC_PCT % si le tireur recule en tirant)
 *     bornée à [P_FLOOR, P_CAP]. Dégâts sur les TOUCHES seulement ; une
 *     touche vaut dps × 1000 / P_MAX(classe) (ESPÉRANCE à mi-portée contre
 *     la cible médiane de l'âge = dps du dataset, comme v3) ; armure par
 *     touche inchangée.
 *  3. STANDOFF DES TIREURS : un tireur ne ferme JAMAIS la distance sous sa
 *     DISTANCE DE FIABILITÉ (hold = borne haute de la zone où pHit ≥
 *     REL_PCT % du plateau). Si une mêlée/cavalerie de choc ennemie va
 *     entrer dans cette bande ce round, il RECULE en tirant (pas de repli =
 *     pas de marche × KITE_STEP_PCT %, i.e. sa vitesse du moment), borné
 *     par le bord du champ
 *     (FIELD_DEPTH derrière sa ligne de départ). Le siège ne recule pas.
 *  Le reste (choc asymétrique, front en supply, armure plancher, ciblage
 *  par rôle et contres réels) est repris de v3.
 *
 *  v4.1 (rework mêlée, 16/12) : FRONT_LIMIT 8 → 12 et BOUCLIER DE MARCHE
 *  (MARCH_SHIELD_PCT) — cf. tools/output/balance-rules-v4.1.md. Les logs
 *  « 4 » ne sont plus rejouables (version retirée, jamais promue active).
 *
 *  Bump : incrémenter RULES_VERSION_V4 → régénérer golden v4 + rapports
 *  d'équilibrage (jamais silencieusement — T4/T6). */
import { UNITS } from "../data/units.ts";

export const RULES_VERSION_V4 = "4.1";

/** Échelle de virgule fixe (×1000) — identique v1..v3. */
export const SCALE = 1000;

/** Durée abstraite d'un round (s). */
export const ROUND_SECONDS = 2;

/** Limite de rounds avant nul. */
export const MAX_ROUNDS = 200;

/** BANDE DE CONTACT (fixe) — dérivée : plus longue allonge de mêlée du
 *  roster (identique v3). Portée au-delà = tireur. */
export const CONTACT_BAND: number = UNITS.reduce(
  (max, u) => (u.cls === "melee" && u.range > max ? u.range : max),
  0,
);

/** Ouverture = plus longue portée + pas des deux plus rapides + marge. */
export const OPENING_MARGIN = 10_000;

/** Pas de marche : vitesse × ROUND_SECONDS × MARCH_PCT % (identique v3). */
export const MARCH_PCT = 15;

/** Profondeur de champ derrière chaque ligne de départ (fixe) : un
 *  tirailleur qui recule finit par buter sur le bord (« acculé »).
 *  RÉGLÉE sur le panel synthétique (400 → 100) : c'est le levier qui
 *  borne le kiting « gratuit » (archer monté d'âge 2 : 100 % → ≤ 60 %
 *  contre le panel) SANS toucher à la règle « rapide fuit, lent
 *  rattrapé » ni au malus de précision en repli (sans effet mesurable
 *  sur les gates : cf. tools/output/balance-rules-v4.md). */
export const FIELD_DEPTH = 100_000;

/** Pas de repli en % du pas de marche : 100 = « repli à la vitesse du
 *  moment » (demande utilisateur) — le coût du repli est porté par la
 *  PRÉCISION (KITE_ACC_PCT), pas par la vitesse. RÉGLÉ sur le panel
 *  synthétique (v3 : 75 ; 100 → gate 1 PASS à l'âge 4, mêmes cycles). La
 *  vitesse du dataset décide seule : tirailleur plus rapide que son
 *  poursuivant = insubmersible jusqu'au bord ; plus lent = rattrapé. */
export const KITE_STEP_PCT = 100;

/** Malus de PRÉCISION d'un tireur qui recule en tirant (pHit × %). */
export const KITE_ACC_PCT = 60;

/** COURBE DE DISTANCE (constantes de forme, ‰) — plateau de P_MAX de la
 *  portée min jusqu'à OPT_PCT % de la bande [min, max] (mi-portée), puis
 *  décroissance linéaire jusqu'à P_EDGE à la portée max.
 *  - tireurs : courbe NETTE (900 → 300) ;
 *  - siège  : courbe PLATE (650 → 450) — engin lent, tir de zone. */
export const OPT_PCT = 50;
export const P_MAX_RANGED = 900;
export const P_EDGE_RANGED = 300;
export const P_MAX_SIEGE = 650;
export const P_EDGE_SIEGE = 450;

/** Zone de FIABILITÉ : distances où la courbe vaut ≥ REL_PCT % du plateau
 *  (de la mi-portée à `relHi`). Distance de maintien d'un tireur = relHi. */
export const REL_PCT = 85;

/** ESQUIVE : facteur‰ = 1000 × (EVADE_K + 1) × réf / (EVADE_K × réf + v),
 *  réf = vitesse MÉDIANE de l'âge du tireur (dérivée du dataset). v = réf →
 *  ×1 ; cavalerie 125 contre réf 55 → ×0,68 ; siège 25 → ×1,2. */
export const EVADE_K = 2;

/** GABARIT : facteur‰ = 1000 × (SIZE_K + supply) / (SIZE_K + réf), réf =
 *  supply MÉDIAN de l'âge du tireur. Fantassin ×1, cavalier ×1,14,
 *  éléphant (4) ×1,43, char lourd (14) ×2,9 (borné par P_CAP). */
export const SIZE_K = 6;

/** Bornes de pHit (‰) : jamais certain, jamais impossible. */
export const P_FLOOR = 50;
export const P_CAP = 950;

/** Zone morte du siège (identique v3). */
export const SIEGE_MIN_RANGE_PCT = 20;
/** Tireur / engin pris au contact : dps de mêlée en % (identique v3). */
export const SHOOTER_MELEE_PCT = 40;
export const SIEGE_MELEE_PCT = 10;

/** Choc (identique v3). */
export const SHOCK_SPEED_REF = 50_000;
export const SHOCK_VS_MELEE_PCT = 50;

/** Largeur de front en emplacements de supply. v4.1 : 8 → 12 (rework
 *  mêlée 16/12 — à 8, 21 janissaires n'alignaient que 8 frappeurs alors
 *  que les tireurs tirent à effectif plein : mêlées 2k–26k/unité contre
 *  60k–970k pour tireurs et siège sur la bataille témoin). */
export const FRONT_LIMIT = 12;

/** BOUCLIER DE MARCHE (v4.1) : dégâts des VOLÉES (tir et siège) reçus par
 *  une stack de mêlée/choc qui n'a encore AUCUN ennemi dans son allonge
 *  (positions d'après mouvement) × MARCH_SHIELD_PCT %. Compense l'approche
 *  sous le feu (MARCH_PCT inchangé : 20 → explosion âge 4). 100 = neutre. */
export const MARCH_SHIELD_PCT = 65;

/** Dispersion des dégâts par round (‰, ±15 %) — identique v3. */
export const DISPERSION_MIN = 850;
export const DISPERSION_MAX = 1150;

/** Plancher de dégâts après armure (%). */
export const ARMOR_FLOOR_PCT = 10;

/** Tag porté par toute la cavalerie (lanciers arc-boutés reconnaissables). */
export const CAVALRY_TAG = 25;

/** Seuil d'un contre réel fort (dps ciblé / dps de base). */
export const STRONG_COUNTER_RATIO = 2;

/** Ciblage par rôle (identique v2/v3). */
export const ROLE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  cavalry: ["ranged", "siege", "melee", "cavalry"],
  melee: ["melee", "cavalry", "ranged", "siege"],
  ranged: ["melee", "cavalry", "ranged", "siege"],
  siege: ["melee", "ranged", "cavalry", "siege"],
};

/** Médiane entière (élément bas) d'une liste. */
function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

/** RÉFÉRENCES PAR ÂGE (dérivées du dataset) : vitesse et supply médians
 *  des unités de l'âge — la cible « médiane » d'une époque, contre
 *  laquelle l'espérance de dps à mi-portée vaut le dps du dataset. */
export const AGE_REFS: Readonly<Record<string, { speed: number; supply: number }>> = (() => {
  const out: Record<string, { speed: number; supply: number }> = {};
  const ages = [...new Set(UNITS.map((u) => u.age))];
  for (const age of ages) {
    const us = UNITS.filter((u) => u.age === age);
    out[String(age)] = {
      speed: median(us.map((u) => u.speed)),
      supply: Math.max(1, median(us.map((u) => u.supply))),
    };
  }
  return out;
})();

/** Constantes v4 regroupées (export public unique). */
export const RULES_V4 = {
  version: RULES_VERSION_V4,
  ROUND_SECONDS,
  MAX_ROUNDS,
  CONTACT_BAND,
  OPENING_MARGIN,
  MARCH_PCT,
  FIELD_DEPTH,
  KITE_STEP_PCT,
  KITE_ACC_PCT,
  OPT_PCT,
  P_MAX_RANGED,
  P_EDGE_RANGED,
  P_MAX_SIEGE,
  P_EDGE_SIEGE,
  REL_PCT,
  EVADE_K,
  SIZE_K,
  P_FLOOR,
  P_CAP,
  SIEGE_MIN_RANGE_PCT,
  SHOOTER_MELEE_PCT,
  SIEGE_MELEE_PCT,
  SHOCK_SPEED_REF,
  SHOCK_VS_MELEE_PCT,
  FRONT_LIMIT,
  MARCH_SHIELD_PCT,
  DISPERSION_MIN,
  DISPERSION_MAX,
  ARMOR_FLOOR_PCT,
  CAVALRY_TAG,
  STRONG_COUNTER_RATIO,
} as const;

/** Forme des paramètres v4 (outillage d'équilibrage : simulateV4With). */
export type ParamsV4 = { readonly [K in Exclude<keyof typeof RULES_V4, "version">]: number };

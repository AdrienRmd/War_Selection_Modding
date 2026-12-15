/** Règles v3 « bandes de portée & choc » (demande utilisateur 16/12) —
 *  entiers uniquement.
 *
 *  Trois ajouts par rapport à v2 :
 *  1. BANDES DE PORTÉE PAR RÔLE (dérivées du dataset) :
 *     - BANDE DE CONTACT = la plus longue allonge de mêlée du roster
 *       (max `range` des unités `melee`, 17 au snapshot actuel). Toute
 *       unité dont la portée dépasse cette bande est un TIREUR (archers,
 *       siège, cavalerie de tir) ; les autres sont des unités de mêlée.
 *     - TIREUR : tire si PORTÉE MIN < distance ≤ portée max (dataset).
 *       Portée min d'un tireur = la bande de contact ; pour le siège,
 *       max(bande de contact, portée × SIEGE_MIN_RANGE_PCT %) — zone
 *       morte où l'engin ne peut plus tirer.
 *     - AU CONTACT (distance ≤ bande de contact), un tireur ne tire plus :
 *       il se bat en mêlée à SHOOTER_MELEE_PCT % de son dps (siège :
 *       SIEGE_MELEE_PCT %), au front limité comme toute mêlée.
 *  2. PREMIÈRE FRAPPE EXPLICITE : l'ouverture est HORS de toute portée
 *     (plus longue portée + pas des têtes + OPENING_MARGIN) ; l'approche se fait
 *     au pas de marche (vitesse dataset × MARCH_PCT %) ; pendant la
 *     fermeture seuls les tireurs dont la portée couvre la distance
 *     agissent (« tir de harcèlement »), les mêlées n'attaquent qu'à leur
 *     propre allonge.
 *  3. CHOC DE CAVALERIE ASYMÉTRIQUE : seule la cavalerie de choc (classe
 *     cavalry, portée ≤ bande de contact) charge — l'infanterie ne charge
 *     plus (v2 donnait la charge à toute mêlée : « le bonus de charge
 *     partout casserait la matrice »). Bonus au PREMIER round de contact,
 *     dérivé de la vitesse :  bonus‰ = floor(speed × 1000 / SHOCK_SPEED_REF)
 *       - plein contre tireurs / siège / cavalerie de tir,
 *       - SHOCK_VS_MELEE_PCT % du bonus contre une mêlée ordinaire,
 *       - AUCUN bonus contre une mêlée ARC-BOUTÉE (porteuse d'un contre
 *         fort ≥ STRONG_COUNTER_RATIO × dps contre le tag cavalerie) :
 *         les lanciers tiennent le choc, et leur contre du dataset frappe.
 *
 *  Bump : incrémenter RULES_VERSION_V3 → régénérer golden v3 + rapports
 *  d'équilibrage (jamais silencieusement — T4/T6). */
import { UNITS } from "../data/units.ts";

export const RULES_VERSION_V3 = "3";

/** Échelle de virgule fixe (×1000) — identique v1/v2. */
export const SCALE = 1000;

/** Durée abstraite d'un round, en secondes entières (identique v2). */
export const ROUND_SECONDS = 2;

/** Limite de rounds avant nul (l'approche est plus longue qu'en v2). */
export const MAX_ROUNDS = 200;

/** BANDE DE CONTACT (fixe ×1000) — DÉRIVÉE du dataset : la plus longue
 *  allonge de mêlée du roster. Une portée au-delà = un tireur. */
export const CONTACT_BAND: number = UNITS.reduce(
  (max, u) => (u.cls === "melee" && u.range > max ? u.range : max),
  0,
);

/** Ouverture = plus longue portée engagée + pas de marche des deux têtes
 *  + OPENING_MARGIN : le round 1 est TOUJOURS une approche hors de portée
 *  (première frappe lisible), le premier tir tombe au round 2. */
export const OPENING_MARGIN = 10_000;

/** Pas de marche : une formation avance de vitesse × ROUND_SECONDS ×
 *  MARCH_PCT % par round (marche en ordre, pas de course) — constante de
 *  règle explicite, RÉGLÉE sur le panel synthétique (15 % : 3–5 rounds de
 *  tir de harcèlement pour une infanterie face à des archers de portée
 *  100–160). Le camp marche au pas de sa stack de TÊTE (celle qui
 *  veut aller le plus près ; la plus lente en cas d'égalité). */
export const MARCH_PCT = 15;

/** Zone morte du siège : portée min = portée × SIEGE_MIN_RANGE_PCT %
 *  (jamais sous la bande de contact). */
export const SIEGE_MIN_RANGE_PCT = 20;

/** Tireur pris au contact : dps de mêlée en % de son dps de tir. */
export const SHOOTER_MELEE_PCT = 40;

/** Engin de siège pris au contact : dps de mêlée en %. */
export const SIEGE_MELEE_PCT = 10;

/** Choc : bonus‰ = floor(speed × 1000 / SHOCK_SPEED_REF) — la vitesse du
 *  dataset fait tout (chevaliers 80 → ×2,6 ; cavalerie légère 125 → ×3,5). */
export const SHOCK_SPEED_REF = 50_000;

/** Part du bonus de choc contre une mêlée ordinaire (non arc-boutée). */
export const SHOCK_VS_MELEE_PCT = 50;

/** FRONT_LIMIT : LARGEUR DE FRONT d'une stack, en emplacements de supply
 *  (v2 : 24 unités quelle que soit leur taille). v3 : une unité occupe
 *  `supply` emplacements (dataset) — un cavalier (supply 2) prend deux
 *  places de fantassin. Unités engagées au contact = min(count,
 *  max(1, floor(FRONT_LIMIT / supply))). Les tirs à distance ne sont pas
 *  plafonnés (seule la mêlée — y compris un tireur pris au contact).
 *  RÉGLÉ sur le panel (8 emplacements : 8 fantassins, 4 cavaliers, 2
 *  engins de supply 3) — la loi carrée de Lanchester ne vaut qu'au tir. */
export const FRONT_LIMIT = 8;

/** REPLI DES TIRAILLEURS : une armée SANS mêlée ni siège (tireurs purs)
 *  recule au pas de marche quand l'ennemi entre dans sa portée — tant que
 *  la profondeur de champ le permet (RETREAT_DEPTH, fixe, cumulée sur la
 *  bataille). Un round de repli tire à KITE_FIRE_PCT % (tir en retraite).
 *  Une cavalerie plus rapide les rattrape quand même (la distance décroît
 *  de la différence des pas) — le choc garde son sens. Réglés sur le
 *  panel : profondeur 400 (champ fini — le repli finit par buter),
 *  tir en retraite à 35 %, pas de repli à 75 % du pas de marche. */
export const RETREAT_DEPTH = 400_000;
export const KITE_FIRE_PCT = 35;
/** Pas de repli en % du pas de marche (reculer en tirant est plus lent
 *  que marcher) : une cavalerie même à peine plus rapide rattrape. */
export const KITE_STEP_PCT = 75;

/** Dispersion des dégâts par round (pour-mille, ±15 %) — PRNG du seed. */
export const DISPERSION_MIN = 850;
export const DISPERSION_MAX = 1150;

/** Plancher de dégâts après armure, en pour cent (identique v2 — le
 *  réglage 10/25/40 testé sans gain net sur les gates : valeur v2). */
export const ARMOR_FLOOR_PCT = 10;

/** Tag porté par TOUTE la cavalerie du dataset (testé) — sert à
 *  reconnaître une mêlée arc-boutée (contre fort anti-cavalerie). */
export const CAVALRY_TAG = 25;

/** Ciblage par rôle (identique v2) : la cavalerie contourne le front
 *  (tireurs puis siège), la mêlée tient le front, les tireurs concentrent
 *  la mêlée qui approche. Un contre réel fort PRIME. */
export const ROLE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  cavalry: ["ranged", "siege", "melee", "cavalry"],
  melee: ["melee", "cavalry", "ranged", "siege"],
  ranged: ["melee", "cavalry", "ranged", "siege"],
  siege: ["melee", "ranged", "cavalry", "siege"],
};

/** Seuil d'un « contre réel fort » (rapport dps ciblé / dps de base). */
export const STRONG_COUNTER_RATIO = 2;

/** Constantes v3 regroupées (export public unique — doc, scène, outils). */
export const RULES_V3 = {
  version: RULES_VERSION_V3,
  ROUND_SECONDS,
  MAX_ROUNDS,
  CONTACT_BAND,
  OPENING_MARGIN,
  MARCH_PCT,
  SIEGE_MIN_RANGE_PCT,
  SHOOTER_MELEE_PCT,
  SIEGE_MELEE_PCT,
  SHOCK_SPEED_REF,
  SHOCK_VS_MELEE_PCT,
  FRONT_LIMIT,
  RETREAT_DEPTH,
  KITE_FIRE_PCT,
  KITE_STEP_PCT,
  DISPERSION_MIN,
  DISPERSION_MAX,
  ARMOR_FLOOR_PCT,
  CAVALRY_TAG,
  STRONG_COUNTER_RATIO,
} as const;

/** Forme des paramètres v3 (outillage d'équilibrage : simulateV3With). */
export type ParamsV3 = { readonly [K in Exclude<keyof typeof RULES_V3, "version">]: number };

/** Règles v2 (structurelles, revue Claude 15/12) — entiers uniquement.
 *
 *  Trois ajouts structurels par rapport à v1 (« Lanchester différenciée ») :
 *  1. FRONT DE MÊLÉE LIMITÉ : une stack de mêlée n'engage que FRONT_LIMIT
 *     unités par round (les tireurs ne sont pas plafonnés) — casse la loi
 *     carrée de Lanchester pour la masse frontale.
 *  2. DISTANCE 1D : un entier partagé entre les armées, qui décroît chaque
 *     round de l'avance des deux camps (vitesse du dataset). Un tireur ne
 *     tire que si la distance est sous sa portée ; une mêlée n'attaque
 *     qu'au contact. CHARGE : bonus au premier round de contact, DÉRIVÉ de
 *     la vitesse du dataset (pas un nombre magique).
 *  3. CIBLAGE PAR RÔLE : la cavalerie vise d'abord les tireurs et le
 *     siège, la mêlée vise le front ; un contre réel fort (bonus du
 *     dataset ≥ 2× dps de base contre une cible vivante) PRIME sur le rôle.
 *
 *  Bump : incrémenter RULES_VERSION_V2 → régénérer golden v2 + rapports
 *  d'équilibrage/calibrage (jamais silencieusement — T4/T6). */
export const RULES_VERSION_V2 = "2";

/** Échelle de virgule fixe (×1000) — identique v1. */
export const SCALE = 1000;

/** Durée abstraite d'un round, en secondes entières. */
export const ROUND_SECONDS = 2;

/** Limite de rounds avant nul. */
export const MAX_ROUNDS = 150;

/** Distance d'ouverture entre les deux armées (fixe ×SCALE). */
export const INITIAL_GAP = 120_000;

/** FRONT_LIMIT : unités de mêlée engagées par stack et par round.
 *  Une largeur de front de 24 : les stacks ≤ 24 ne sont pas plafonnées,
 *  les masses frontales au-delà n'apportent plus de dégâts — seulement
 *  de la réserve. Documenté : le front est PAR STACK (une armée de 12
 *  stacks aligne 12 fronts). */
export const FRONT_LIMIT = 24;

/** CHARGE_K : conversion de l'élan en dégâts au premier round de contact.
 *  facteur (pour-mille) = 1000 + floor(speed / CHARGE_K) — dérivé de la
 *  vitesse du dataset : cavalerie (speed 75) ×1,5 ; infanterie (50) ×1,33 ;
 *  siège (25) ×1,17. Aucun nombre magique : la vitesse du dataset fait tout. */
export const CHARGE_K = 150_000;

/** Dispersion des dégâts par round (pour-mille, ±15 %) — PRNG du seed. */
export const DISPERSION_MIN = 850;
export const DISPERSION_MAX = 1150;

/** Plancher de dégâts après armure, en pour cent. */
export const ARMOR_FLOOR_PCT = 10;

/** Bornes de validation des entrées (A3) — identiques v1. */
export const MAX_STACKS_PER_ARMY = 12;
export const MAX_COUNT_PER_STACK = 10_000;
export const MAX_TOTAL_UNITS = 20_000;
export const MAX_BUDGET = 100_000;

/** Ciblage par rôle : ordre des classes cibles par classe d'attaquant.
 *  La cavalerie contourne le front (tireurs puis siège), la mêlée tient
 *  le front, les tireurs concentrent la mêlée qui approche. Un contre
 *  réel fort (dpsByTag ≥ 2× base contre une cible vivante) PRIME. */
export const ROLE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  cavalry: ["ranged", "siege", "melee", "cavalry"],
  melee: ["melee", "cavalry", "ranged", "siege"],
  ranged: ["melee", "cavalry", "ranged", "siege"],
  siege: ["melee", "ranged", "cavalry", "siege"],
};

/** Seuil d'un « contre réel fort » (rapport dps ciblé / dps de base). */
export const STRONG_COUNTER_RATIO = 2;

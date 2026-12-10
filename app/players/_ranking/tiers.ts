/** Grades de carrière (10/12/2026, XP v1) + classement de saison — module PUR.
 *
 *  GRADE = XP de carrière ABSOLUE (lib/replay/xp.ts) : 22 grades de l'armée
 *  française, monotone (ne baisse jamais), jamais remis à zéro. Seuils FIGÉS :
 *  grade 1 à 0 XP, puis la promotion au grade n+1 coûte ceil(1000 × 2,5ⁿ⁻¹)
 *  XP cumulées (×2,5 à chaque grade, entiers exacts vérifiés en BigInt par
 *  les tests ; max 9,1·10¹⁰ < 2⁵³, sûr en SQLite INTEGER et en Number JS).
 *
 *  SAISON = percentile des points de la saison dans un mode (big/solo),
 *  conservé en INDICATEUR SECONDAIRE (« Top 1 % · 12e / 8 996 ») : il ne
 *  produit plus d'insigne (l'ancienne échelle percentile à 11 paliers et sa
 *  garde de population MARSHAL_MIN_N sont retirées). */

export const RANK_TIERS = [
  "private2",
  "private1",
  "corporal",
  "corporalChief",
  "corporalChief1",
  "sergeant",
  "staffSergeant",
  "warrantOfficer",
  "chiefWarrantOfficer",
  "major",
  "aspirant",
  "secondLieutenant",
  "lieutenant",
  "captain",
  "commandant",
  "ltColonel",
  "colonel",
  "brigadierGeneral",
  "divisionGeneral",
  "corpsGeneral",
  "armyGeneral",
  "marshal",
] as const;
export type RankTier = (typeof RANK_TIERS)[number];

/** XP cumulée minimale de chaque grade (même ordre que RANK_TIERS).
 *  XP_THRESHOLDS[g] = ceil(1000 × 2,5^(g−1)) pour g ≥ 1. */
export const XP_THRESHOLDS: ReadonlyArray<number> = [
  0, 1_000, 2_500, 6_250, 15_625, 39_063, 97_657, 244_141, 610_352, 1_525_879, 3_814_698,
  9_536_744, 23_841_858, 59_604_645, 149_011_612, 372_529_030, 931_322_575, 2_328_306_437,
  5_820_766_092, 14_551_915_229, 36_379_788_071, 90_949_470_178,
];
export const XP_GROWTH = 2.5;
export const XP_FIRST_STEP = 1000;

export const RANK_GROUPS = [
  "ranks",
  "nco",
  "juniorOfficers",
  "seniorOfficers",
  "generals",
] as const;
export type RankGroup = (typeof RANK_GROUPS)[number];

/** Dernier niveau (1-based, inclus) de chaque groupe. */
const GROUP_LAST_LEVEL: Readonly<Record<RankGroup, number>> = {
  ranks: 5,
  nco: 10,
  juniorOfficers: 14,
  seniorOfficers: 17,
  generals: 22,
};

/** Métal de l'insigne par groupe (bronze → argent → or → légende). */
export type RankMetal = "bronze" | "silver" | "gold" | "legend";
const GROUP_METAL: Readonly<Record<RankGroup, RankMetal>> = {
  ranks: "bronze",
  nco: "silver",
  juniorOfficers: "gold",
  seniorOfficers: "gold",
  generals: "legend",
};

export const tierLevel = (tier: RankTier): number => RANK_TIERS.indexOf(tier) + 1;

export function groupOf(tier: RankTier): RankGroup {
  const level = tierLevel(tier);
  return RANK_GROUPS.find((g) => level <= GROUP_LAST_LEVEL[g]) ?? "generals";
}

export const metalOf = (tier: RankTier): RankMetal => GROUP_METAL[groupOf(tier)];

/** Niveaux (1-based) d'un groupe, pour la page d'explication. */
export function groupLevels(group: RankGroup): [number, number] {
  const i = RANK_GROUPS.indexOf(group);
  const first = i === 0 ? 1 : GROUP_LAST_LEVEL[RANK_GROUPS[i - 1]] + 1;
  return [first, GROUP_LAST_LEVEL[group]];
}

/** Grade d'une XP cumulée (négative / non finie ⇒ grade 1). */
export function tierForXp(xp: number): RankTier {
  const v = Number.isFinite(xp) ? xp : 0;
  let i = 0;
  while (i + 1 < XP_THRESHOLDS.length && v >= XP_THRESHOLDS[i + 1]) i += 1;
  return RANK_TIERS[i];
}

export function nextTier(tier: RankTier): RankTier | null {
  const i = RANK_TIERS.indexOf(tier);
  return i < 0 || i + 1 >= RANK_TIERS.length ? null : RANK_TIERS[i + 1];
}

/** Grade de carrière complet d'un joueur (lecture player_career). */
export interface CareerStanding {
  tier: RankTier;
  level: number;
  group: RankGroup;
  metal: RankMetal;
  xp: number;
  /** Parties comptées (récoltées). */
  games: number;
  next: RankTier | null;
  /** XP manquantes pour le grade suivant (null au sommet). */
  xpToNext: number | null;
  /** Progression 0–1 dans le grade courant (sommet ⇒ 1). */
  progress: number;
  /** Pseudo partagé : grade affiché sur XP cumulée ; marqueur d'information
   *  (tooltip, aria, data-shared), sans effet sur le calcul. */
  shared: boolean;
}

/** Progression d'une XP vers le grade suivant. */
export function xpProgress(xp: number): { progress: number; xpToNext: number | null } {
  const v = Math.max(0, Number.isFinite(xp) ? Math.floor(xp) : 0);
  const i = RANK_TIERS.indexOf(tierForXp(v));
  if (i + 1 >= XP_THRESHOLDS.length) return { progress: 1, xpToNext: null };
  const lo = XP_THRESHOLDS[i];
  const hi = XP_THRESHOLDS[i + 1];
  return { progress: Math.max(0, Math.min(1, (v - lo) / (hi - lo))), xpToNext: hi - v };
}

export function careerStandingOf(xp: number, games = 0, shared = false): CareerStanding {
  const v = Math.max(0, Number.isFinite(xp) ? Math.floor(xp) : 0);
  const tier = tierForXp(v);
  const { progress, xpToNext } = xpProgress(v);
  return {
    tier,
    level: tierLevel(tier),
    group: groupOf(tier),
    metal: metalOf(tier),
    xp: v,
    games,
    next: nextTier(tier),
    xpToNext,
    progress,
    shared,
  };
}

/* ------------------------------------------------------------------ */
/* Percentile de points sur la liste complète du mode                  */
/* ------------------------------------------------------------------ */

/** Index rapide des points d'un mode/saison (tableau trié croissant). */
export interface PointsIndex {
  asc: number[];
}

export function buildPointsIndex(points: ReadonlyArray<number>): PointsIndex {
  return { asc: [...points].filter((p) => Number.isFinite(p)).sort((a, b) => a - b) };
}

/** Premier index i tel que asc[i] >= v. */
function lowerBound(asc: ReadonlyArray<number>, v: number): number {
  let lo = 0;
  let hi = asc.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (asc[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Premier index i tel que asc[i] > v. */
function upperBound(asc: ReadonlyArray<number>, v: number): number {
  let lo = 0;
  let hi = asc.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (asc[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Percentile (0–100) d'un joueur CLASSÉ ayant `points` (il fait partie de
 *  l'index). Convention percentileWithin : (inférieurs + (égaux−1)/2)/(N−1).
 *  null si moins de 2 joueurs. */
export function pointsPercentile(index: PointsIndex, points: number): number | null {
  const n = index.asc.length;
  if (n < 2 || !Number.isFinite(points)) return null;
  const below = lowerBound(index.asc, points);
  const equal = Math.max(1, upperBound(index.asc, points) - below);
  return (100 * (below + (equal - 1) / 2)) / (n - 1);
}

/** « Top X % » affiché = VRAI rang relatif arrondi au supérieur (rang 1 sur
 *  200 ⇒ top 1 % ; rang 2 sur 40 ⇒ top 5 %, jamais « top 1 % »), ≥ 1. */
export function topPercentOf(rank: number, total: number): number | null {
  if (!(total > 0) || !(rank > 0)) return null;
  return Math.max(1, Math.ceil((100 * rank) / total));
}

/** Classement de SAISON d'un joueur (indicateur secondaire, sans grade). */
export interface RankStanding {
  percentile: number | null;
  rank: number | null;
  total: number;
  topPercent: number | null;
}

export function standingOf(index: PointsIndex, points: number, rank: number | null): RankStanding {
  const percentile = pointsPercentile(index, points);
  const total = index.asc.length;
  return {
    percentile: percentile === null ? null : Math.round(percentile * 10) / 10,
    rank,
    total,
    topPercent: rank === null ? null : topPercentOf(rank, total),
  };
}

/** Standing à partir de comptages SQL (historique des saisons du profil :
 *  pas besoin de charger la liste complète). */
export function standingFromCounts(total: number, below: number, equal: number): RankStanding {
  const percentile =
    total >= 2 ? (100 * (below + (Math.max(1, equal) - 1) / 2)) / (total - 1) : null;
  const rank = total - below - Math.max(1, equal) + 1;
  return {
    percentile: percentile === null ? null : Math.round(percentile * 10) / 10,
    rank: total > 0 ? rank : null,
    total,
    topPercent: total > 0 ? topPercentOf(rank, total) : null,
  };
}

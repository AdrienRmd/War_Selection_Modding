/** Insigne de rang de carrière (refonte M5a, 05/12/2026) — module PUR.
 *
 *  8 paliers Recrue → Maréchal indexés sur le PERCENTILE DES POINTS DE LA
 *  SAISON dans un mode (big/solo). Le percentile suit la même convention que
 *  `percentileWithin` (lib/replay/rating.ts, M1) : 0 = dernier, 100 =
 *  premier, égalités au rang moyen — calculé ici par comptage sur la liste
 *  complète du mode (pas d'échantillon), donc exact.
 *
 *  Aucune donnée inventée : moins de 2 joueurs classés ⇒ pas de percentile
 *  (`null`), l'insigne s'affiche « non classé » (palier Recrue, sans barre). */

export const RANK_TIERS = [
  "recruit",
  "private",
  "corporal",
  "sergeant",
  "lieutenant",
  "captain",
  "colonel",
  "marshal",
] as const;
export type RankTier = (typeof RANK_TIERS)[number];

/** Borne basse (percentile inclus) de chaque palier, même ordre que RANK_TIERS. */
export const TIER_THRESHOLDS: Readonly<Record<RankTier, number>> = {
  recruit: 0,
  private: 15,
  corporal: 35,
  sergeant: 55,
  lieutenant: 70,
  captain: 82,
  colonel: 92,
  marshal: 98,
};

/** Palier (1–8) d'un percentile 0–100 ; null ⇒ recrue. */
export function tierOf(percentile: number | null): RankTier {
  if (percentile === null || !Number.isFinite(percentile)) return "recruit";
  let tier: RankTier = "recruit";
  for (const t of RANK_TIERS) if (percentile >= TIER_THRESHOLDS[t]) tier = t;
  return tier;
}

export const tierLevel = (tier: RankTier): number => RANK_TIERS.indexOf(tier) + 1;

export function nextTier(tier: RankTier): RankTier | null {
  const i = RANK_TIERS.indexOf(tier);
  return i >= 0 && i < RANK_TIERS.length - 1 ? RANK_TIERS[i + 1] : null;
}

/** Progression 0–1 dans le palier courant vers le suivant (Maréchal ⇒ 1). */
export function tierProgress(percentile: number | null): number {
  if (percentile === null || !Number.isFinite(percentile)) return 0;
  const tier = tierOf(percentile);
  const next = nextTier(tier);
  if (!next) return 1;
  const lo = TIER_THRESHOLDS[tier];
  const hi = TIER_THRESHOLDS[next];
  return Math.max(0, Math.min(1, (percentile - lo) / (hi - lo)));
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

/** Percentile qu'aurait le joueur s'il avait `candidate` points (les autres
 *  joueurs inchangés ; `current` = ses points actuels, retirés de l'index). */
function percentileIf(index: PointsIndex, current: number, candidate: number): number {
  const n = index.asc.length;
  const selfBelow = current < candidate ? 1 : 0;
  const selfEqual = current === candidate ? 1 : 0;
  const below = lowerBound(index.asc, candidate) - selfBelow;
  const equalOthers =
    upperBound(index.asc, candidate) - lowerBound(index.asc, candidate) - selfEqual;
  return (100 * (below + equalOthers / 2)) / (n - 1);
}

/** Points supplémentaires nécessaires pour atteindre le palier suivant
 *  (les autres joueurs figés). null si Maréchal, non classé ou < 2 joueurs. */
export function pointsToNextTier(index: PointsIndex, points: number): number | null {
  const n = index.asc.length;
  if (n < 2) return null;
  const pct = pointsPercentile(index, points);
  const next = nextTier(tierOf(pct));
  if (pct === null || !next) return null;
  const target = TIER_THRESHOLDS[next];
  const max = index.asc[n - 1];
  let lo = points + 1;
  let hi = Math.max(max + 1, lo);
  if (percentileIf(index, points, hi) < target) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (percentileIf(index, points, mid) >= target) hi = mid;
    else lo = mid + 1;
  }
  return lo - points;
}

/** « Top X % » affiché (rang 1 sur 200 ⇒ top 1 %), toujours ≥ 1. */
export function topPercentOf(rank: number, total: number): number | null {
  if (!(total > 0) || !(rank > 0)) return null;
  return Math.max(1, Math.ceil((100 * rank) / total));
}

/** Insigne complet d'un joueur classé. */
export interface RankStanding {
  tier: RankTier;
  level: number;
  percentile: number | null;
  progress: number;
  next: RankTier | null;
  pointsToNext: number | null;
  rank: number | null;
  total: number;
  topPercent: number | null;
}

export function standingOf(index: PointsIndex, points: number, rank: number | null): RankStanding {
  const percentile = pointsPercentile(index, points);
  const tier = tierOf(percentile);
  const total = index.asc.length;
  return {
    tier,
    level: tierLevel(tier),
    percentile: percentile === null ? null : Math.round(percentile * 10) / 10,
    progress: tierProgress(percentile),
    next: percentile === null ? null : nextTier(tier),
    pointsToNext: pointsToNextTier(index, points),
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
  const tier = tierOf(percentile);
  const rank = total - below - Math.max(1, equal) + 1;
  return {
    tier,
    level: tierLevel(tier),
    percentile: percentile === null ? null : Math.round(percentile * 10) / 10,
    progress: tierProgress(percentile),
    next: percentile === null ? null : nextTier(tier),
    pointsToNext: null,
    rank: total > 0 ? rank : null,
    total,
    topPercent: total > 0 ? topPercentOf(rank, total) : null,
  };
}

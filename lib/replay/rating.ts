/** Fiche de combat — note de match 0–10, lettre S/A/B/C/D, ADN 5 axes en
 *  percentile (refonte M0, 05/12/2026 : SIGNATURES FIGÉES).
 *
 *  Propriété : M0 fige les types et les helpers purs ci-dessous (testés,
 *  tests/replay-rating.test.ts). La mission M1 implémente l'extraction des
 *  métriques depuis le digest v4 / l'analyse (`playerMetrics`), le calcul des
 *  axes (`ratePlayer`) et les exploits (`buildExploits`) — sans changer les
 *  signatures exportées ici (ajouts permis, ruptures interdites).
 *
 *  Règles : rien d'inventé (une métrique absente ⇒ axe `null`, jamais 0) ;
 *  percentile global seulement si n ≥ BENCHMARK_MIN_N, sinon comparaison
 *  intra-partie. Module pur, sans binding serveur (importable par le
 *  récolteur via tsx et par le navigateur). */
import type { DigestPlayer, ReplayDigest } from "./digest";

/* ------------------------------------------------------------------ */
/* Axes et métriques                                                   */
/* ------------------------------------------------------------------ */

/** Les 5 axes de l'ADN de jeu (ordre FIXE d'affichage du radar). */
export const RATING_AXES = ["economy", "production", "combat", "construction", "technology"] as const;
export type RatingAxis = (typeof RATING_AXES)[number];

/** Métriques benchmarkées (clé `metric` de la table replay_benchmarks). */
export const BENCHMARK_METRICS = [
  "res_total", // rf + rw + ri
  "res_per_min", // res_total / durée (min)
  "units_created", // c
  "kills", // k
  "kd", // k / max(1, l)
  "army_max", // am
  "buildings", // b
  "researches", // rs
  "bronze_ms", // premier passage d'âge (ageReach) — plus bas = meilleur
  "rating", // rt (note ×10)
] as const;
export type BenchmarkMetric = (typeof BENCHMARK_METRICS)[number];

/** Métriques où une valeur PLUS BASSE est meilleure (percentile inversé). */
export const LOWER_IS_BETTER: ReadonlySet<BenchmarkMetric> = new Set(["bronze_ms"]);

/** Composition des axes : métriques et poids (somme = 1 par axe). */
export const AXIS_METRICS: Record<RatingAxis, ReadonlyArray<readonly [BenchmarkMetric, number]>> = {
  economy: [
    ["res_total", 0.5],
    ["res_per_min", 0.5],
  ],
  production: [["units_created", 1]],
  combat: [
    ["kills", 0.4],
    ["kd", 0.35],
    ["army_max", 0.25],
  ],
  construction: [["buildings", 1]],
  technology: [
    ["researches", 0.6],
    ["bronze_ms", 0.4],
  ],
};

/** Valeurs brutes d'un joueur pour une partie (null = non mesuré). */
export type PlayerMetrics = Record<BenchmarkMetric, number | null>;

/* ------------------------------------------------------------------ */
/* Benchmarks                                                          */
/* ------------------------------------------------------------------ */

/** Seuil de démarrage à froid : en dessous, pas de percentile global. */
export const BENCHMARK_MIN_N = 30;

/** Ligne de replay_benchmarks telle qu'exposée par GET /api/replay/benchmarks. */
export interface BenchmarkQuantiles {
  mode: "big" | "solo";
  season: string; // AAAA-MM | "all"
  metric: BenchmarkMetric;
  n: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
}

/** Réponse de GET /api/replay/benchmarks?mode=&season= (contrat M1 ↔ M3). */
export interface BenchmarksResponse {
  mode: "big" | "solo";
  season: string;
  /** Une entrée par métrique disponible (absente ⇒ jamais mesurée). */
  metrics: Partial<Record<BenchmarkMetric, BenchmarkQuantiles>>;
  updatedAt: string | null;
}

const QUANTILE_POINTS: ReadonlyArray<readonly [keyof BenchmarkQuantiles, number]> = [
  ["p10", 10],
  ["p25", 25],
  ["p50", 50],
  ["p75", 75],
  ["p90", 90],
  ["p95", 95],
  ["p99", 99],
];

/** Percentile (0–100) d'une valeur par interpolation linéaire entre les
 *  quantiles stockés. Sous p10 : interpolation 0→10 depuis 0 (métriques
 *  positives) ; au-delà de p99 : 99→100 plafonné. `null` si n < seuil ou
 *  valeur absente. Inversé pour LOWER_IS_BETTER. */
export function percentileFromQuantiles(
  value: number | null | undefined,
  q: BenchmarkQuantiles | undefined,
  minN: number = BENCHMARK_MIN_N,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || !q || q.n < minN) return null;
  const pts = QUANTILE_POINTS.map(([k, p]) => [q[k] as number, p] as const);
  let pct: number;
  const p10 = pts[0][0];
  if (value <= p10) {
    pct = p10 > 0 ? (10 * Math.max(0, value)) / p10 : value >= p10 ? 10 : 0;
  } else if (value >= pts[pts.length - 1][0]) {
    pct = 99 + (value > pts[pts.length - 1][0] ? 1 : 0);
  } else {
    pct = 50;
    for (let i = 0; i < pts.length - 1; i++) {
      const [v0, p0] = pts[i];
      const [v1, p1] = pts[i + 1];
      if (value >= v0 && value <= v1) {
        pct = v1 === v0 ? p1 : p0 + ((value - v0) / (v1 - v0)) * (p1 - p0);
        break;
      }
    }
  }
  pct = Math.max(0, Math.min(100, pct));
  return LOWER_IS_BETTER.has(q.metric) ? 100 - pct : pct;
}

/** Percentile intra-partie (repli à froid) : rang de `value` parmi `values`
 *  (0 = pire, 100 = meilleur ; égalités au rang moyen). */
export function percentileWithin(
  value: number | null | undefined,
  values: ReadonlyArray<number | null | undefined>,
  lowerIsBetter = false,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const xs = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (xs.length <= 1) return null;
  let below = 0;
  let equal = 0;
  for (const x of xs) {
    if (lowerIsBetter ? x > value : x < value) below++;
    else if (x === value) equal++;
  }
  return (100 * (below + (equal - 1) / 2)) / (xs.length - 1);
}

/* ------------------------------------------------------------------ */
/* Note et lettre                                                      */
/* ------------------------------------------------------------------ */

export type RatingGrade = "S" | "A" | "B" | "C" | "D";

/** Seuils de lettre sur la note 0–10 (bornes basses incluses). */
export const GRADE_THRESHOLDS: ReadonlyArray<readonly [RatingGrade, number]> = [
  ["S", 8.5],
  ["A", 7],
  ["B", 5.5],
  ["C", 4],
  ["D", 0],
];

export function gradeOf(score: number): RatingGrade {
  for (const [grade, min] of GRADE_THRESHOLDS) if (score >= min) return grade;
  return "D";
}

/** Note 0–10 (1 décimale) à partir des percentiles d'axes et de la part
 *  d'impact `s` (0–100). Axes null ignorés ; aucun axe ⇒ null.
 *  Formule figée : moyenne des axes (0–100) pondérée 80 %, impact 20 %. */
export function combineScore(axes: Partial<Record<RatingAxis, number | null>>, share?: number): number | null {
  const known = RATING_AXES.map((a) => axes[a]).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (known.length === 0) return null;
  const mean = known.reduce((sum, v) => sum + v, 0) / known.length;
  const impact = typeof share === "number" && Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : mean;
  const raw = (0.8 * mean + 0.2 * impact) / 10;
  return Math.round(Math.max(0, Math.min(10, raw)) * 10) / 10;
}

/** Note ×10 entière pour le champ digest `rt` (7,4 → 74). */
export const toDigestRating = (score: number): number => Math.max(0, Math.min(100, Math.round(score * 10)));
export const fromDigestRating = (rt: number): number => Math.max(0, Math.min(10, rt / 10));

/* ------------------------------------------------------------------ */
/* Résultat (contrat M1 → M3/M5a)                                      */
/* ------------------------------------------------------------------ */

/** Origine de la comparaison affichée : globale (n ≥ seuil) ou intra-partie. */
export type ComparisonScope = "global" | "match";

export interface PlayerRating {
  name: string;
  /** Note 0,0–10,0 ; null si aucune métrique exploitable. */
  score: number | null;
  grade: RatingGrade | null;
  /** Percentile 0–100 par axe (null = non mesuré). */
  axes: Record<RatingAxis, number | null>;
  scope: ComparisonScope;
  /** Taille d'échantillon du benchmark utilisé (0 en intra-partie). */
  sampleSize: number;
  /** Meilleure note de la partie (liseré « Player of the Match »). */
  playerOfTheMatch: boolean;
}

/** Exploit factuel : toujours « valeur + contexte + rang ». */
export interface Exploit {
  /** Clé de catalogue i18n (lib/i18n/catalog) du gabarit de phrase. */
  key: string;
  metric: BenchmarkMetric;
  value: number;
  /** Rang/percentile : « top 4 % » (global) ou « 1er de la partie ». */
  rank: { scope: ComparisonScope; topPercent?: number; position?: number; of?: number };
  /** Record personnel du joueur (profil) — optionnel. */
  personalBest?: boolean;
}

/* --- Implémentations M1 (signatures figées, corps à écrire par M1) --- */

/** Extrait les métriques brutes d'un joueur du digest (v4 ; v3 ⇒ partiel). */
export function playerMetrics(p: DigestPlayer, digest: Pick<ReplayDigest, "durationS" | "ageReach">): PlayerMetrics {
  const res = p.rf !== undefined || p.rw !== undefined || p.ri !== undefined ? (p.rf ?? 0) + (p.rw ?? 0) + (p.ri ?? 0) : null;
  const minutes = digest.durationS > 0 ? digest.durationS / 60 : 0;
  const reach = digest.ageReach?.find(([name]) => name === p.n)?.[1];
  const bronze = reach && reach.length > 0 ? Math.min(...reach.map(([, t]) => t)) : null;
  return {
    res_total: res,
    res_per_min: res !== null && minutes > 0 ? res / minutes : null,
    units_created: p.c ?? null,
    kills: p.k,
    kd: p.k / Math.max(1, p.l),
    army_max: p.am ?? null,
    buildings: p.b ?? null,
    researches: p.rs ?? null,
    bronze_ms: bronze,
    rating: p.rt ?? null,
  };
}

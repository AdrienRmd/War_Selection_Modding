/** Notes de match côté classement / profil (refonte M5a) — module PUR.
 *
 *  Source de la note d'un joueur dans une partie :
 *   - digest v4 : champ `rt` (note ×10 calculée à la récolte, intra-partie) ;
 *   - digest v3 (repli) : `rateMatch` de M1 recalculé en intra-partie sur
 *     les métriques disponibles (combat, technologie, part d'impact) — la
 *     note est alors marquée `estimated`.
 *  Rien d'inventé : aucune métrique exploitable ⇒ pas de note. */
import type { ReplayDigest } from "@/lib/replay/digest";
import {
  BENCHMARK_METRICS,
  fromDigestRating,
  gradeOf,
  matchPlayerMetrics,
  rateMatch,
  type BenchmarkMetric,
  type PlayerMetrics,
  type RatingGrade,
} from "@/lib/replay/rating";

export interface GameRating {
  score: number;
  grade: RatingGrade;
  /** true = repli v3 (note recalculée, axes partiels). */
  estimated: boolean;
}

export interface GamePlayerFacts {
  rating: GameRating | null;
  metrics: PlayerMetrics;
  /** Le digest porte des champs v4 pour ce joueur. */
  v4: boolean;
}

const V4_KEYS = ["rf", "rw", "ri", "c", "b", "rs", "am", "rt"] as const;

/** Parse défensif d'un digest stocké (jamais de throw). */
export function parseDigest(raw: string | null | undefined): ReplayDigest | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as ReplayDigest;
    return d && Array.isArray(d.players) ? d : null;
  } catch {
    return null;
  }
}

/** Faits (note + métriques brutes) de chaque joueur d'un digest. */
export function factsFromDigest(digest: ReplayDigest): Map<string, GamePlayerFacts> {
  const out = new Map<string, GamePlayerFacts>();
  const players = digest.players ?? [];
  if (players.length === 0) return out;
  const metrics = matchPlayerMetrics({
    players,
    durationS: Number(digest.durationS) || 0,
    ageReach: digest.ageReach,
  });
  const needsFallback = players.some((p) => typeof p.rt !== "number");
  const computed = needsFallback
    ? rateMatch({ players, durationS: Number(digest.durationS) || 0, ageReach: digest.ageReach })
    : null;
  players.forEach((p, i) => {
    const v4 = V4_KEYS.some((k) => typeof p[k] === "number");
    let rating: GameRating | null = null;
    if (typeof p.rt === "number" && Number.isFinite(p.rt)) {
      const score = Math.round(fromDigestRating(p.rt) * 10) / 10;
      rating = { score, grade: gradeOf(score), estimated: false };
    } else {
      const r = computed?.[i];
      if (r && r.score !== null && r.grade !== null)
        rating = { score: r.score, grade: r.grade, estimated: true };
    }
    if (typeof p.n === "string") out.set(p.n, { rating, metrics: metrics[i], v4 });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Agrégat de forme (classement)                                       */
/* ------------------------------------------------------------------ */

export type Trend = "up" | "down" | "flat";

export interface RatingForm {
  /** Moyenne des notes connues (1 décimale) ; null si aucune. */
  average: number | null;
  grade: RatingGrade | null;
  /** Nombre de parties notées dans la fenêtre. */
  rated: number;
  /** Notes chronologiques (plus ancienne → plus récente). */
  spark: number[];
  /** Évolution : moyenne de la moitié récente − moitié ancienne. */
  delta: number | null;
  trend: Trend | null;
  /** Au moins une note recalculée (repli v3). */
  estimated: boolean;
}

/** Seuil de tendance (en points de note) : en dessous ⇒ stable. */
export const TREND_EPSILON = 0.3;
/** Fenêtre de forme : dernières parties de la saison dans le mode. */
export const FORM_WINDOW = 8;

const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Forme à partir des notes chronologiques (nulls = parties non notées). */
export function ratingForm(chronological: ReadonlyArray<GameRating | null>): RatingForm {
  const known = chronological.filter((r): r is GameRating => r !== null);
  if (known.length === 0)
    return {
      average: null,
      grade: null,
      rated: 0,
      spark: [],
      delta: null,
      trend: null,
      estimated: false,
    };
  const spark = known.map((r) => r.score);
  const average = Math.round(mean(spark) * 10) / 10;
  let delta: number | null = null;
  let trend: Trend | null = null;
  if (spark.length >= 4) {
    const half = Math.floor(spark.length / 2);
    delta =
      Math.round(
        (mean(spark.slice(spark.length - half)) - mean(spark.slice(0, spark.length - half))) * 10,
      ) / 10;
    trend = delta > TREND_EPSILON ? "up" : delta < -TREND_EPSILON ? "down" : "flat";
  }
  return {
    average,
    grade: gradeOf(average),
    rated: known.length,
    spark,
    delta,
    trend,
    estimated: known.some((r) => r.estimated),
  };
}

/* ------------------------------------------------------------------ */
/* Records personnels et stats de carrière v4 (profil)                 */
/* ------------------------------------------------------------------ */

/** Métriques de record (« plus haut = mieux » sauf bronze_ms). */
export const RECORD_METRICS = [
  "res_total",
  "units_created",
  "kills",
  "army_max",
  "buildings",
  "researches",
  "bronze_ms",
] as const satisfies ReadonlyArray<BenchmarkMetric>;
export type RecordMetric = (typeof RECORD_METRICS)[number];

export interface PersonalRecord {
  metric: RecordMetric | "rating";
  value: number;
  code: string;
  at: string;
}

export interface FactsGame {
  code: string;
  at: string;
  facts: GamePlayerFacts;
}

/** Records personnels sur un ensemble de parties (valeur > 0 exigée, sauf
 *  temps : > 0 aussi — un temps nul n'est pas mesuré). */
export function personalRecords(games: ReadonlyArray<FactsGame>): PersonalRecord[] {
  const out: PersonalRecord[] = [];
  let bestRating: PersonalRecord | null = null;
  for (const g of games) {
    const r = g.facts.rating;
    if (r && (!bestRating || r.score > bestRating.value))
      bestRating = { metric: "rating", value: r.score, code: g.code, at: g.at };
  }
  if (bestRating) out.push(bestRating);
  for (const metric of RECORD_METRICS) {
    let best: PersonalRecord | null = null;
    for (const g of games) {
      const v = g.facts.metrics[metric];
      if (v === null || !Number.isFinite(v) || v <= 0) continue;
      const better = !best || (metric === "bronze_ms" ? v < best.value : v > best.value);
      if (better) best = { metric, value: v, code: g.code, at: g.at };
    }
    if (best) out.push(best);
  }
  return out;
}

export type CareerMetric =
  "res_total" | "res_per_min" | "units_created" | "buildings" | "researches" | "army_max";
export const CAREER_METRICS: ReadonlyArray<CareerMetric> = [
  "res_total",
  "res_per_min",
  "units_created",
  "buildings",
  "researches",
  "army_max",
];

/** Moyennes de carrière sur les parties v4 (métrique mesurée seulement). */
export function careerAverages(games: ReadonlyArray<FactsGame>): {
  v4Games: number;
  averages: Partial<Record<CareerMetric, number>>;
} {
  const v4 = games.filter((g) => g.facts.v4);
  const averages: Partial<Record<CareerMetric, number>> = {};
  for (const metric of CAREER_METRICS) {
    const xs = v4
      .map((g) => g.facts.metrics[metric])
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (xs.length > 0) averages[metric] = mean(xs);
  }
  return { v4Games: v4.length, averages };
}

/** Garde de type pour les clés de métrique (tests / sérialisation). */
export const isBenchmarkMetric = (m: string): m is BenchmarkMetric =>
  (BENCHMARK_METRICS as ReadonlyArray<string>).includes(m);

/** Fiche de combat — notation côté UI (refonte M3, 05/12/2026).
 *
 *  Assemble les helpers PURS figés par M0 (lib/replay/rating.ts :
 *  percentileFromQuantiles, percentileWithin, combineScore, gradeOf) pour
 *  produire, par joueur, le contrat `PlayerRating` + `Exploit[]`.
 *  Quand M1 livre `ratePlayer` / `buildExploits`, l'intégrateur peut les
 *  substituer ici sans toucher à l'UI (mêmes types de sortie).
 *
 *  Portée de comparaison (plan §3, démarrage à froid) :
 *  - « global » si les benchmarks du mode ont n ≥ BENCHMARK_MIN_N pour la
 *    métrique ; sinon « match » (rang intra-partie) — jamais de mélange
 *    silencieux : le scope d'un joueur est global seulement si TOUTES ses
 *    métriques utilisées le sont. */
import {
  AXIS_METRICS,
  BENCHMARK_METRICS,
  BENCHMARK_MIN_N,
  LOWER_IS_BETTER,
  RATING_AXES,
  benchmarkUsable,
  blendPercentile,
  combineScore,
  gradeOf,
  isUsableBenchmark,
  metricGrade,
  percentileFromQuantiles,
  percentileWithin,
  withMatchRank,
  type BenchmarkMetric,
  type BenchmarksResponse,
  type ComparisonScope,
  type Exploit,
  type MetricGradeResult,
  type PlayerRating,
  type RatingAxis,
} from "@/lib/replay/rating";
import type { MatchSheet, PlayerSheet } from "./model";

export interface MetricView {
  metric: BenchmarkMetric;
  value: number | null;
  /** Percentile 0–100 (global si scope=global, sinon intra-partie). */
  percentile: number | null;
  scope: ComparisonScope;
  /** Meilleure valeur de la partie (sens « meilleur » respecté). */
  matchBest: number | null;
  matchBestName: string | null;
  matchMedian: number | null;
  /** Médiane globale (p50) si n ≥ seuil, sinon null. */
  globalMedian: number | null;
  /** Seuil du top 10 % global (p90, ou p10 si plus bas = meilleur). */
  globalTop10: number | null;
  sampleSize: number;
  /** Rang dans la partie (1 = meilleur) parmi `of` valeurs connues. */
  position: number | null;
  of: number;
  /** Meilleure valeur des AUTRES joueurs (écart franc du 1er). */
  runnerUp: number | null;
  /** Note S+ → E de la métrique (seuils lib/replay/rating.ts). */
  grade: MetricGradeResult | null;
}

export interface RatedPlayer {
  rating: PlayerRating;
  metrics: Record<BenchmarkMetric, MetricView>;
  exploits: Exploit[];
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const known = (v: number | null | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** Métriques utilisées par la note (la note elle-même est exclue). */
const SCORED_METRICS = BENCHMARK_METRICS.filter((m) => m !== "rating");

function metricView(
  metric: BenchmarkMetric,
  me: PlayerSheet,
  players: PlayerSheet[],
  bench: BenchmarksResponse | null,
  forceMatch = false,
): MetricView {
  const lower = LOWER_IS_BETTER.has(metric);
  const value = me.metrics[metric];
  const all = players
    .map((p) => ({ name: p.name, v: p.metrics[metric] }))
    .filter((x): x is { name: string; v: number } => known(x.v));
  const values = all.map((x) => x.v);
  const q = bench?.metrics[metric];
  // Global seulement si le benchmark est significatif : n ≥ seuil, non
  // dégénéré (m10 : comptage à p50 ≤ 0) ET non plat (m11/m14 : p99 > p10) ;
  // sinon repli intra-partie — jamais de P100 global mensonger.
  const globalOk =
    !forceMatch && isUsableBenchmark(q, metric, BENCHMARK_MIN_N) && benchmarkUsable(q, BENCHMARK_MIN_N);
  const global = globalOk ? percentileFromQuantiles(value, q) : null;
  const within = percentileWithin(value, values, lower);
  const best = all.length
    ? all.reduce((b, x) => (lower ? (x.v < b.v ? x : b) : x.v > b.v ? x : b))
    : null;
  let position: number | null = null;
  if (known(value) && values.length > 0) {
    position = 1 + values.filter((v) => (lower ? v < value : v > value)).length;
  }
  const others = players
    .filter((p) => p !== me)
    .map((p) => p.metrics[metric])
    .filter(known);
  const runnerUp = others.length
    ? others.reduce((b, v) => (lower ? Math.min(b, v) : Math.max(b, v)))
    : null;
  const scope: ComparisonScope = global !== null ? "global" : "match";
  // M14 : max(global, intra) — la domination intra-partie compte (S/A atteignables).
  const percentile = blendPercentile(global, within);
  const grade = metricGrade({
    metric,
    value: known(value) ? value : null,
    percentile,
    scope,
    position,
    of: values.length,
    runnerUp,
  });
  return {
    metric,
    value: known(value) ? value : null,
    percentile,
    scope,
    matchBest: best?.v ?? null,
    matchBestName: best?.name ?? null,
    matchMedian: median(values),
    globalMedian: globalOk ? q!.p50 : null,
    globalTop10: globalOk ? (lower ? q!.p10 : q!.p90) : null,
    sampleSize: globalOk ? q!.n : 0,
    position,
    of: values.length,
    runnerUp,
    grade,
  };
}

/** Métriques dont le percentile GLOBAL est saturé (≥ 99) pour TOUS les
 *  joueurs mesurés de la partie (≥ 3) : non discriminantes (benchmark
 *  obsolète ou biaisé) ⇒ dépréciées au profit du rang intra-partie. */
export function saturatedMetrics(
  players: PlayerSheet[],
  bench: BenchmarksResponse | null,
): Set<BenchmarkMetric> {
  const out = new Set<BenchmarkMetric>();
  if (!bench) return out;
  for (const m of BENCHMARK_METRICS) {
    const views = players
      .map((p) => metricView(m, p, players, bench))
      .filter((v) => v.value !== null);
    const q = bench.metrics[m];
    if (
      views.length >= 3 &&
      views.every((v) => v.scope === "global" && (percentileFromQuantiles(v.value, q) ?? 0) >= 99)
    )
      out.add(m);
  }
  return out;
}

/** Note la partie entière : un RatedPlayer par joueur, PotM marqué. */
export function rateMatch(
  sheet: MatchSheet,
  bench: BenchmarksResponse | null = null,
): Map<string, RatedPlayer> {
  const out = new Map<string, RatedPlayer>();
  const saturated = saturatedMetrics(sheet.players, bench);
  for (const p of sheet.players) {
    const metrics = {} as Record<BenchmarkMetric, MetricView>;
    for (const m of BENCHMARK_METRICS)
      metrics[m] = metricView(m, p, sheet.players, bench, saturated.has(m));
    const axes = {} as Record<RatingAxis, number | null>;
    for (const axis of RATING_AXES) {
      let acc = 0;
      let w = 0;
      for (const [m, weight] of AXIS_METRICS[axis]) {
        const pct = metrics[m].percentile;
        if (known(pct)) {
          acc += pct * weight;
          w += weight;
        }
      }
      axes[axis] = w > 0 ? Math.round((acc / w) * 10) / 10 : null;
    }
    const score = combineScore(axes, p.share);
    const used = SCORED_METRICS.map((m) => metrics[m]).filter((v) => v.value !== null);
    const scope: ComparisonScope =
      used.length > 0 && used.every((v) => v.scope === "global") ? "global" : "match";
    const sampleSize = scope === "global" ? Math.min(...used.map((v) => v.sampleSize)) : 0;
    out.set(p.name, {
      rating: {
        name: p.name,
        score,
        grade: score === null ? null : gradeOf(score),
        axes,
        scope,
        sampleSize,
        playerOfTheMatch: false,
      },
      metrics,
      exploits: [],
    });
  }
  // M14 : domination intra-partie (rang de la note de base) puis lettre.
  const names = sheet.players.map((p) => p.name);
  const finals = withMatchRank(names.map((n) => out.get(n)!.rating.score));
  names.forEach((n, i) => {
    const r = out.get(n)!.rating;
    r.score = finals[i];
    r.grade = finals[i] === null ? null : gradeOf(finals[i]!);
  });
  // Player of the Match : meilleure note (égalité → part d'impact).
  let potm: string | null = null;
  let bestScore = -1;
  let bestShare = -1;
  for (const p of sheet.players) {
    const s = out.get(p.name)!.rating.score;
    if (s === null) continue;
    if (s > bestScore || (s === bestScore && p.share > bestShare)) {
      potm = p.name;
      bestScore = s;
      bestShare = p.share;
    }
  }
  if (potm) out.get(potm)!.rating.playerOfTheMatch = true;
  for (const p of sheet.players) {
    const r = out.get(p.name)!;
    r.exploits = buildExploitsLocal(r, sheet.mode);
  }
  return out;
}

/** Métriques candidates aux exploits (ordre de préférence à égalité). */
const EXPLOIT_METRICS: BenchmarkMetric[] = [
  "res_total",
  "kills",
  "kd",
  "bronze_ms",
  "units_created",
  "buildings",
  "army_max",
  "researches",
  "res_per_min",
];

/** Clé de catalogue du gabarit de rang (la valeur et le libellé de la
 *  métrique sont rendus à côté : « valeur + contexte + rang »). */
export type ExploitKey =
  | "replay.ui.exploit.global"
  | "replay.ui.exploit.best"
  | "replay.ui.exploit.fastest"
  | "replay.ui.exploit.rank";

export function exploitKey(
  metric: BenchmarkMetric,
  scope: ComparisonScope,
  position?: number,
): ExploitKey {
  if (scope === "global") return "replay.ui.exploit.global";
  if (position === 1)
    return LOWER_IS_BETTER.has(metric) ? "replay.ui.exploit.fastest" : "replay.ui.exploit.best";
  return "replay.ui.exploit.rank";
}

/** 3 exploits phares : valeur + contexte + rang. Choix = meilleurs
 *  percentiles (global d'abord, sinon rang intra-partie), sans doublon
 *  sémantique (kills/kd, res_total/res_per_min). */
export function buildExploitsLocal(r: RatedPlayer, _mode: string, limit = 3): Exploit[] {
  const candidates = EXPLOIT_METRICS.map((m) => r.metrics[m])
    .filter(
      (v) =>
        v.value !== null &&
        v.percentile !== null &&
        (v.value !== 0 || LOWER_IS_BETTER.has(v.metric)),
    )
    .filter((v) => v.of >= 2)
    .sort(
      (a, b) =>
        (b.percentile ?? 0) - (a.percentile ?? 0) || (a.position ?? 99) - (b.position ?? 99),
    );
  const out: Exploit[] = [];
  const blocked = new Set<BenchmarkMetric>();
  const twins: Partial<Record<BenchmarkMetric, BenchmarkMetric>> = {
    kills: "kd",
    kd: "kills",
    res_total: "res_per_min",
    res_per_min: "res_total",
  };
  for (const v of candidates) {
    if (out.length >= limit) break;
    if (blocked.has(v.metric)) continue;
    const twin = twins[v.metric];
    if (twin) blocked.add(twin);
    const topPercent =
      v.scope === "global" && v.percentile !== null
        ? Math.max(1, Math.round(100 - v.percentile))
        : undefined;
    out.push({
      key: exploitKey(v.metric, v.scope, v.position ?? undefined),
      metric: v.metric,
      value: v.value as number,
      rank: { scope: v.scope, topPercent, position: v.position ?? undefined, of: v.of },
    });
  }
  return out;
}

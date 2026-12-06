/** Benchmarks replay — partie PURE (quantiles, échantillon joueur-partie,
 *  tranches). Séparée de lib/replay-benchmarks.ts (mission m10) pour être
 *  importable hors runtime worker (scripts Node/tsx). Ré-exportée par
 *  lib/replay-benchmarks.ts : les imports existants restent valides. */
import type { DigestAgeReach, DigestPlayer } from "@/lib/replay/digest";
import { DIGEST_V4_FIELDS } from "@/lib/replay/digest";
import {
  BENCHMARK_METRICS,
  BENCHMARK_MIN_N,
  isUsableBenchmark,
  matchPlayerMetrics,
  type BenchmarkMetric,
  type BenchmarkQuantiles,
  type BenchmarksResponse,
} from "@/lib/replay/rating";

export const BENCHMARK_MODES = ["big", "solo"] as const;
export type BenchmarkMode = (typeof BENCHMARK_MODES)[number];
/** Saison « toutes saisons confondues ». */
export const ALL_SEASONS = "all";
/** Fraîcheur minimale d'une tranche avant recalcul automatique (publication). */
export const BENCHMARK_REFRESH_MS = 10 * 60 * 1000;

/** Lecture source (replays publiés, digest allégé) — partagée par le worker
 *  et scripts/rebuild-replay-benchmarks.mjs. */
export const BENCHMARK_SOURCE_SELECT = `SELECT r.season AS season, r.category AS category, r.duration_s AS duration_s,
  json_extract(r.data, '$.players') AS players, json_extract(r.data, '$.ageReach') AS age_reach
  FROM replay_results r JOIN replays p ON p.code = r.code
  WHERE p.status = 'published'`;

const SEASON_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const QUANTILES = [
  ["p10", 0.1],
  ["p25", 0.25],
  ["p50", 0.5],
  ["p75", 0.75],
  ["p90", 0.9],
  ["p95", 0.95],
  ["p99", 0.99],
] as const;
type QuantileKey = (typeof QUANTILES)[number][0];

/* ------------------------------------------------------------------ */
/* Pur (testé)                                                         */
/* ------------------------------------------------------------------ */

export const isBenchmarkMode = (v: unknown): v is BenchmarkMode =>
  typeof v === "string" && (BENCHMARK_MODES as readonly string[]).includes(v);

export const isBenchmarkSeason = (v: unknown): v is string =>
  typeof v === "string" && (v === ALL_SEASONS || SEASON_RE.test(v));

/** Quantile p ∈ [0,1] d'un tableau TRIÉ croissant (interpolation linéaire,
 *  type 7). Tableau vide ⇒ NaN. */
export function quantile(sorted: ReadonlyArray<number>, p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const h = (sorted.length - 1) * Math.max(0, Math.min(1, p));
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

/** n et quantiles d'un échantillon ; null si n < minN (pas d'entrée). */
export function quantilesOf(
  values: ReadonlyArray<number>,
  minN: number = BENCHMARK_MIN_N,
): ({ n: number } & Record<QuantileKey, number>) | null {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length < Math.max(1, minN)) return null;
  const out = { n: xs.length } as { n: number } & Record<QuantileKey, number>;
  for (const [key, p] of QUANTILES) out[key] = Math.round(quantile(xs, p) * 1000) / 1000;
  return out;
}

/** Ligne source : digest allégé d'un replay publié. */
export interface BenchmarkSourceRow {
  season: string;
  category: string;
  duration_s: number;
  /** JSON du tableau `players` du digest stocké. */
  players: string | null;
  /** JSON du tableau `ageReach` du digest stocké (absent en v1/v2). */
  age_reach: string | null;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Joueurs exploitables d'une ligne (digest stocké déjà validé par
 *  cleanDigest ; défense en profondeur : forme minimale re-vérifiée). */
function sourcePlayers(row: BenchmarkSourceRow): {
  players: DigestPlayer[];
  ageReach: Array<[string, DigestAgeReach[]]>;
} {
  let players: DigestPlayer[] = [];
  let ageReach: Array<[string, DigestAgeReach[]]> = [];
  try {
    const raw = row.players ? (JSON.parse(row.players) as unknown) : [];
    if (Array.isArray(raw)) {
      players = raw.flatMap((p): DigestPlayer[] => {
        if (typeof p !== "object" || p === null) return [];
        const o = p as Record<string, unknown>;
        if (typeof o.n !== "string" || !finite(o.k) || !finite(o.l)) return [];
        const clean: DigestPlayer = { n: o.n, w: o.w ? 1 : 0, m: o.m ? 1 : 0, k: o.k, l: o.l };
        for (const f of DIGEST_V4_FIELDS) if (finite(o[f])) clean[f] = o[f] as number;
        return [clean];
      });
    }
  } catch {
    players = [];
  }
  try {
    const raw = row.age_reach ? (JSON.parse(row.age_reach) as unknown) : [];
    if (Array.isArray(raw))
      ageReach = raw.filter(
        (e): e is [string, DigestAgeReach[]] =>
          Array.isArray(e) &&
          typeof e[0] === "string" &&
          Array.isArray(e[1]) &&
          (e[1] as unknown[]).every((x) => Array.isArray(x) && finite(x[0]) && finite(x[1])),
      );
  } catch {
    ageReach = [];
  }
  return { players, ageReach };
}

/** Valeurs par métrique (joueurs-parties) d'un ensemble de lignes. */
export function collectMetricValues(
  rows: ReadonlyArray<BenchmarkSourceRow>,
): Record<BenchmarkMetric, number[]> {
  const out = Object.fromEntries(BENCHMARK_METRICS.map((m) => [m, [] as number[]])) as Record<
    BenchmarkMetric,
    number[]
  >;
  for (const row of rows) {
    const { players, ageReach } = sourcePlayers(row);
    const durationS = finite(row.duration_s) ? row.duration_s : 0;
    for (const metrics of matchPlayerMetrics({ players, durationS, ageReach })) {
      for (const m of BENCHMARK_METRICS) {
        const v = metrics[m];
        if (v !== null && Number.isFinite(v)) out[m].push(v);
      }
    }
  }
  return out;
}

/** Quantiles d'une tranche (lignes déjà filtrées sur mode et saison) :
 *  une entrée par métrique avec n ≥ minN, aucune sinon. */
export function computeBenchmarks(
  rows: ReadonlyArray<BenchmarkSourceRow>,
  slice: { mode: BenchmarkMode; season: string },
  minN: number = BENCHMARK_MIN_N,
): BenchmarkQuantiles[] {
  const values = collectMetricValues(rows);
  const out: BenchmarkQuantiles[] = [];
  for (const metric of BENCHMARK_METRICS) {
    const q = quantilesOf(values[metric], minN);
    if (!q) continue;
    const row: BenchmarkQuantiles = { mode: slice.mode, season: slice.season, metric, ...q };
    // Distribution dégénérée (médiane 0 d'un comptage) :
    // pas de ligne — le client retombe sur l'intra-partie (mission m10).
    if (isUsableBenchmark(row, metric, minN)) out.push(row);
  }
  return out;
}

/** Regroupe des lignes de toutes saisons en tranches (mode, saison) et
 *  (mode, "all") — rebuild complet. */
export function computeAllBenchmarks(
  rows: ReadonlyArray<BenchmarkSourceRow>,
  minN: number = BENCHMARK_MIN_N,
): BenchmarkQuantiles[] {
  const slices = new Map<
    string,
    { mode: BenchmarkMode; season: string; rows: BenchmarkSourceRow[] }
  >();
  const push = (mode: BenchmarkMode, season: string, row: BenchmarkSourceRow) => {
    const key = `${mode}\u0000${season}`;
    const slice = slices.get(key) ?? { mode, season, rows: [] };
    slice.rows.push(row);
    slices.set(key, slice);
  };
  for (const row of rows) {
    if (!isBenchmarkMode(row.category)) continue;
    if (isBenchmarkSeason(row.season) && row.season !== ALL_SEASONS)
      push(row.category, row.season, row);
    push(row.category, ALL_SEASONS, row);
  }
  return [...slices.values()].flatMap((s) => computeBenchmarks(s.rows, s, minN));
}

/** Réponse d'API depuis les lignes stockées (métriques inconnues ou n sous
 *  le seuil filtrées : le contrat garantit n ≥ BENCHMARK_MIN_N). */
export function toBenchmarksResponse(
  mode: BenchmarkMode,
  season: string,
  rows: ReadonlyArray<BenchmarkQuantiles & { updated_at?: string }>,
): BenchmarksResponse {
  const metrics: BenchmarksResponse["metrics"] = {};
  let updatedAt: string | null = null;
  for (const row of rows) {
    if (
      !(BENCHMARK_METRICS as readonly string[]).includes(row.metric) ||
      !(row.n >= BENCHMARK_MIN_N)
    )
      continue;
    // Lignes dégénérées déjà stockées (avant recalcul m10) : masquées.
    if (!isUsableBenchmark(row, row.metric)) continue;
    metrics[row.metric] = {
      mode,
      season,
      metric: row.metric,
      n: row.n,
      p10: row.p10,
      p25: row.p25,
      p50: row.p50,
      p75: row.p75,
      p90: row.p90,
      p95: row.p95,
      p99: row.p99,
    };
    if (row.updated_at && (!updatedAt || row.updated_at > updatedAt)) updatedAt = row.updated_at;
  }
  return { mode, season, metrics, updatedAt };
}

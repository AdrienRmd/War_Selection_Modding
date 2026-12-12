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
/** Fraîcheur minimale d'une tranche (mode, saison) avant recalcul
 *  automatique (publication d'un replay de cette saison). */
export const BENCHMARK_REFRESH_MS = 10 * 60 * 1000;
/** Fraîcheur minimale de la tranche (mode, "all") — recalcul espacé HORS du
 *  chemin d'ingest (crashfix 12/12/2026) : route interne
 *  POST /api/replay/benchmarks-refresh, appelée en fin de run du crawler. */
export const BENCHMARK_ALL_REFRESH_MS = 60 * 60 * 1000;
/** Taille de page (replays) de la lecture source paginée : borne la mémoire
 *  de l'isolate (≈ 4 Ko de JSON par replay ⇒ ≈ 4 Mo par page) et rend la
 *  main entre deux pages (les requêtes concurrentes ne sont plus bloquées
 *  pendant tout le recalcul). */
export const BENCHMARK_PAGE_ROWS = 1000;

/** Lecture source (replays publiés, digest allégé) — partagée par le worker
 *  et scripts/rebuild-replay-benchmarks.mjs. */
export const BENCHMARK_SOURCE_SELECT = `SELECT r.season AS season, r.category AS category, r.duration_s AS duration_s,
  json_extract(r.data, '$.players') AS players, json_extract(r.data, '$.ageReach') AS age_reach
  FROM replay_results r JOIN replays p ON p.code = r.code
  WHERE p.status = 'published'`;

/** Lecture source PAGINÉE (keyset sur replay_results.rowid). CROSS JOIN :
 *  force replay_results en boucle externe ⇒ parcours par rowid (ou par
 *  idx_replay_results_season si la saison est filtrée), sans B-tree
 *  temporaire de tri. Paramètres : rowid exclu, [category, [season]], limite
 *  — voir benchmarkPageQuery. Mêmes colonnes que BENCHMARK_SOURCE_SELECT
 *  (+ rid). */
export function benchmarkPageQuery(filter: { mode?: string; season?: string }): string {
  return `SELECT r.rowid AS rid, r.season AS season, r.category AS category, r.duration_s AS duration_s,
  json_extract(r.data, '$.players') AS players, json_extract(r.data, '$.ageReach') AS age_reach
  FROM replay_results r CROSS JOIN replays p ON p.code = r.code
  WHERE r.rowid > ?${filter.mode ? " AND r.category = ?" : ""}${filter.season ? " AND r.season = ?" : ""} AND p.status = 'published'
  ORDER BY r.rowid LIMIT ?`;
}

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

export type MetricValues = Record<BenchmarkMetric, number[]>;

export const emptyMetricValues = (): MetricValues =>
  Object.fromEntries(BENCHMARK_METRICS.map((m) => [m, [] as number[]])) as MetricValues;

/** Valeurs par métrique (joueurs-parties) d'un ensemble de lignes.
 *  `out` fourni : accumulation (lecture paginée — seules les valeurs
 *  numériques survivent à la page, jamais le JSON). */
export function collectMetricValues(
  rows: ReadonlyArray<BenchmarkSourceRow>,
  out: MetricValues = emptyMetricValues(),
): MetricValues {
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
  return benchmarksFromValues(collectMetricValues(rows), slice, minN);
}

/** Quantiles d'une tranche depuis ses valeurs accumulées (l'ordre
 *  d'accumulation est indifférent : quantilesOf trie). */
export function benchmarksFromValues(
  values: MetricValues,
  slice: { mode: BenchmarkMode; season: string },
  minN: number = BENCHMARK_MIN_N,
): BenchmarkQuantiles[] {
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
  return new BenchmarkAccumulator().add(rows).results(minN);
}

/** Accumulateur multi-tranches (rebuild complet paginé) : ne retient que les
 *  valeurs numériques par tranche, page après page. Même résultat que
 *  computeAllBenchmarks sur l'ensemble des lignes (ordre des tranches = ordre
 *  de première apparition). */
export class BenchmarkAccumulator {
  private readonly slices = new Map<
    string,
    { mode: BenchmarkMode; season: string; values: MetricValues }
  >();

  private slice(mode: BenchmarkMode, season: string): MetricValues {
    const key = `${mode}\u0000${season}`;
    let s = this.slices.get(key);
    if (!s) {
      s = { mode, season, values: emptyMetricValues() };
      this.slices.set(key, s);
    }
    return s.values;
  }

  add(rows: ReadonlyArray<BenchmarkSourceRow>): this {
    for (const row of rows) {
      if (!isBenchmarkMode(row.category)) continue;
      // Valeurs calculées UNE fois puis versées dans les deux tranches.
      const v = collectMetricValues([row]);
      const targets: MetricValues[] = [];
      if (isBenchmarkSeason(row.season) && row.season !== ALL_SEASONS)
        targets.push(this.slice(row.category, row.season));
      targets.push(this.slice(row.category, ALL_SEASONS));
      for (const t of targets)
        for (const m of BENCHMARK_METRICS) for (const x of v[m]) t[m].push(x);
    }
    return this;
  }

  results(minN: number = BENCHMARK_MIN_N): BenchmarkQuantiles[] {
    return [...this.slices.values()].flatMap((s) => benchmarksFromValues(s.values, s, minN));
  }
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

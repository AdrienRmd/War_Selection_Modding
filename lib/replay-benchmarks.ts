/** Benchmarks replay — quantiles globaux par mode × saison × métrique
 *  (refonte M1, 05/12/2026). Table dérivée `replay_benchmarks` (migration
 *  0019) : TOUJOURS recalculable depuis replay_results (replays publiés).
 *
 *  Modèle :
 *  - échantillon = joueur-partie (une valeur par joueur et par replay
 *    publié), métriques de lib/replay/rating.ts (`matchPlayerMetrics`, mêmes
 *    dérivations que le client) ; une métrique absente du digest (v3) n'entre
 *    pas dans l'échantillon (jamais de 0 inventé) ; parties sans aucun kill
 *    ni perte mesurés : kills/K-D exclus (non mesurés, pas des zéros) ;
 *  - quantiles p10…p99 par interpolation linéaire (type 7, R/NumPy) ;
 *  - démarrage à froid : n < BENCHMARK_MIN_N ⇒ AUCUNE ligne pour la métrique
 *    (le client retombe sur la comparaison intra-partie) ;
 *  - tranches recalculées : (mode, saison du replay) et (mode, "all").
 *    Recalcul complet de la tranche (DELETE + INSERT dans un batch) ⇒
 *    idempotent ; garde de fraîcheur BENCHMARK_REFRESH_MS pour ne pas relire
 *    toute la tranche « all » à chaque replay d'une rafale de récolte.
 *  - lecture SQL allégée : seuls `players` et `ageReach` du digest sont
 *    extraits (json_extract), jamais le digest complet. */
import { bindings } from "@/lib/atlas-server";
import type { DigestAgeReach, DigestPlayer } from "@/lib/replay/digest";
import { DIGEST_V4_FIELDS } from "@/lib/replay/digest";
import {
  BENCHMARK_METRICS,
  BENCHMARK_MIN_N,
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
export function collectMetricValues(rows: ReadonlyArray<BenchmarkSourceRow>): Record<BenchmarkMetric, number[]> {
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
    if (q) out.push({ mode: slice.mode, season: slice.season, metric, ...q });
  }
  return out;
}

/** Regroupe des lignes de toutes saisons en tranches (mode, saison) et
 *  (mode, "all") — rebuild complet. */
export function computeAllBenchmarks(
  rows: ReadonlyArray<BenchmarkSourceRow>,
  minN: number = BENCHMARK_MIN_N,
): BenchmarkQuantiles[] {
  const slices = new Map<string, { mode: BenchmarkMode; season: string; rows: BenchmarkSourceRow[] }>();
  const push = (mode: BenchmarkMode, season: string, row: BenchmarkSourceRow) => {
    const key = `${mode}\u0000${season}`;
    const slice = slices.get(key) ?? { mode, season, rows: [] };
    slice.rows.push(row);
    slices.set(key, slice);
  };
  for (const row of rows) {
    if (!isBenchmarkMode(row.category)) continue;
    if (isBenchmarkSeason(row.season) && row.season !== ALL_SEASONS) push(row.category, row.season, row);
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
    if (!(BENCHMARK_METRICS as readonly string[]).includes(row.metric) || !(row.n >= BENCHMARK_MIN_N)) continue;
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

/* ------------------------------------------------------------------ */
/* D1                                                                  */
/* ------------------------------------------------------------------ */

interface D1Statement {
  bind: (...values: unknown[]) => D1Statement;
  run: () => Promise<unknown>;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
}

interface D1Like {
  prepare: (sql: string) => D1Statement;
  batch: (statements: D1Statement[]) => Promise<unknown>;
}

const db = (): D1Like => bindings().DB as unknown as D1Like;

const SOURCE_SELECT = `SELECT r.season AS season, r.category AS category, r.duration_s AS duration_s,
  json_extract(r.data, '$.players') AS players, json_extract(r.data, '$.ageReach') AS age_reach
  FROM replay_results r JOIN replays p ON p.code = r.code
  WHERE p.status = 'published'`;

const insertStatement = (d: D1Like, q: BenchmarkQuantiles, now: string) =>
  d
    .prepare(
      `INSERT INTO replay_benchmarks (mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(q.mode, q.season, q.metric, q.n, q.p10, q.p25, q.p50, q.p75, q.p90, q.p95, q.p99, now);

/** Recalcule UNE tranche (mode, saison|"all"). Sans `force`, ne fait rien
 *  si la tranche a été recalculée il y a moins de BENCHMARK_REFRESH_MS. */
export async function refreshBenchmarks(
  mode: BenchmarkMode,
  season: string,
  options: { force?: boolean; now?: Date } = {},
): Promise<{ refreshed: boolean; metrics: number }> {
  if (!isBenchmarkMode(mode) || !isBenchmarkSeason(season)) return { refreshed: false, metrics: 0 };
  const d = db();
  const now = options.now ?? new Date();
  if (!options.force) {
    const last = await d
      .prepare("SELECT MAX(updated_at) AS updated_at FROM replay_benchmarks WHERE mode = ? AND season = ?")
      .bind(mode, season)
      .first<{ updated_at: string | null }>();
    const lastMs = last?.updated_at ? Date.parse(last.updated_at) : Number.NaN;
    if (Number.isFinite(lastMs) && now.getTime() - lastMs < BENCHMARK_REFRESH_MS && lastMs <= now.getTime())
      return { refreshed: false, metrics: 0 };
  }
  const rows =
    season === ALL_SEASONS
      ? await d.prepare(`${SOURCE_SELECT} AND r.category = ?`).bind(mode).all<BenchmarkSourceRow>()
      : await d
          .prepare(`${SOURCE_SELECT} AND r.category = ? AND r.season = ?`)
          .bind(mode, season)
          .all<BenchmarkSourceRow>();
  const computed = computeBenchmarks(rows.results ?? [], { mode, season });
  const iso = now.toISOString();
  await d.batch([
    d.prepare("DELETE FROM replay_benchmarks WHERE mode = ? AND season = ?").bind(mode, season),
    ...computed.map((q) => insertStatement(d, q, iso)),
  ]);
  return { refreshed: true, metrics: computed.length };
}

/** Après publication d'un replay : tranches (mode, saison) et (mode, all),
 *  sous garde de fraîcheur. N'échoue JAMAIS (table dérivée : un échec ne
 *  doit pas bloquer l'ingestion ni la modération). */
export async function refreshBenchmarksForReplay(row: { category: string; season: string }): Promise<void> {
  if (!isBenchmarkMode(row.category)) return;
  for (const season of [row.season, ALL_SEASONS]) {
    try {
      await refreshBenchmarks(row.category, season);
    } catch {
      // dérivé, recalculé au prochain replay / rebuild
    }
  }
}

/** Rebuild complet (admin, POST /api/replay/stats-rebuild) : toutes les
 *  tranches recalculées depuis les replays publiés. */
export async function rebuildAllBenchmarks(now: Date = new Date()): Promise<{ slices: number; metrics: number }> {
  const d = db();
  const rows = await d.prepare(SOURCE_SELECT).all<BenchmarkSourceRow>();
  const computed = computeAllBenchmarks(rows.results ?? []);
  const iso = now.toISOString();
  await d.batch([
    d.prepare("DELETE FROM replay_benchmarks").bind(),
    ...computed.map((q) => insertStatement(d, q, iso)),
  ]);
  return { slices: new Set(computed.map((q) => `${q.mode}/${q.season}`)).size, metrics: computed.length };
}

/** Lecture publique d'une tranche (GET /api/replay/benchmarks). */
export async function getBenchmarks(mode: BenchmarkMode, season: string): Promise<BenchmarksResponse> {
  const rows = await db()
    .prepare(
      "SELECT mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99, updated_at FROM replay_benchmarks WHERE mode = ? AND season = ? ORDER BY metric",
    )
    .bind(mode, season)
    .all<BenchmarkQuantiles & { updated_at: string }>();
  return toBenchmarksResponse(mode, season, rows.results ?? []);
}

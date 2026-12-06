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
 *    idem unités/bâtiments/armée/recherches à 0 chez tous les joueurs ;
 *  - distribution dégénérée (médiane 0 d'un comptage) : aucune
 *    ligne écrite ni servie (`isUsableBenchmark`, mission m10) ;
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
import type { BenchmarkQuantiles, BenchmarksResponse } from "@/lib/replay/rating";
import {
  ALL_SEASONS,
  BENCHMARK_REFRESH_MS,
  BENCHMARK_SOURCE_SELECT,
  computeAllBenchmarks,
  computeBenchmarks,
  isBenchmarkMode,
  isBenchmarkSeason,
  toBenchmarksResponse,
  type BenchmarkMode,
  type BenchmarkSourceRow,
} from "@/lib/replay-benchmarks-pure";

// Partie pure (quantiles, agrégation) dans lib/replay-benchmarks-pure.ts :
// importable sous Node/tsx (scripts/rebuild-replay-benchmarks.mjs) sans le
// runtime worker (cloudflare:workers). Ré-exportée ici (API inchangée).
export * from "@/lib/replay-benchmarks-pure";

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
      ? await d.prepare(`${BENCHMARK_SOURCE_SELECT} AND r.category = ?`).bind(mode).all<BenchmarkSourceRow>()
      : await d
          .prepare(`${BENCHMARK_SOURCE_SELECT} AND r.category = ? AND r.season = ?`)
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
  const rows = await d.prepare(BENCHMARK_SOURCE_SELECT).all<BenchmarkSourceRow>();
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

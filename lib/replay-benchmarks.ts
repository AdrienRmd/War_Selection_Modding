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
 *  - tranches : (mode, saison) et (mode, "all"). Recalcul complet de la
 *    tranche (DELETE + INSERT dans un batch) ⇒ idempotent.
 *  - crashfix 12/12/2026 (rapport dev-debug 20261212-1540) : la publication
 *    d'un replay (ingest, modération) ne recalcule PLUS que la tranche
 *    (mode, saison) — ≤ ~3 000 replays —, sous garde BENCHMARK_REFRESH_MS.
 *    La tranche « all » (≈ 31 000 replays, ≈ 120 Mo de JSON) est sortie du
 *    chemin d'ingest : refreshAllSeasonsBenchmarks(), garde
 *    BENCHMARK_ALL_REFRESH_MS (60 min), via la route interne
 *    POST /api/replay/benchmarks-refresh (secret d'ingest ; manuelle depuis
 *    le 16/12/2026 — cron Node scripts/rebuild-replay-benchmarks.mjs
 *    --all-only, fuite workerd v317). Elle relisait tout à chaque 10 min d'ingest et
 *    gonflait l'isolate de +1,4 Go (crash wrangler dev du 12/12 15:26).
 *  - lecture source PAGINÉE (BENCHMARK_PAGE_ROWS replays par page, keyset
 *    rowid) : seules les valeurs numériques sont conservées entre pages ⇒
 *    pic mémoire borné, chiffres identiques (quantiles sur le même
 *    échantillon, ordre indifférent).
 *  - lecture SQL allégée : seuls `players` et `ageReach` du digest sont
 *    extraits (json_extract), jamais le digest complet. */
import { bindings } from "@/lib/atlas-server";
import type { BenchmarkQuantiles, BenchmarksResponse } from "@/lib/replay/rating";
import {
  ALL_SEASONS,
  BENCHMARK_ALL_REFRESH_MS,
  BENCHMARK_MODES,
  BENCHMARK_PAGE_ROWS,
  BENCHMARK_REFRESH_MS,
  BenchmarkAccumulator,
  benchmarkPageQuery,
  benchmarksFromValues,
  collectMetricValues,
  emptyMetricValues,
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

/** Parcourt les replays publiés (filtre optionnel mode / saison) page par
 *  page (keyset rowid) ; `onPage` ne doit retenir que des valeurs
 *  dérivées, jamais les lignes (le JSON d'une page est libéré à la suivante). */
async function forEachSourcePage(
  d: D1Like,
  filter: { mode?: BenchmarkMode; season?: string },
  onPage: (rows: BenchmarkSourceRow[]) => void,
  pageRows: number = BENCHMARK_PAGE_ROWS,
): Promise<number> {
  const sql = benchmarkPageQuery(filter);
  const limit = Math.max(1, Math.floor(pageRows));
  const binds: unknown[] = [];
  if (filter.mode) binds.push(filter.mode);
  if (filter.season) binds.push(filter.season);
  let after = 0;
  let total = 0;
  for (;;) {
    const page = await d
      .prepare(sql)
      .bind(after, ...binds, limit)
      .all<BenchmarkSourceRow & { rid: number }>();
    const rows = page.results ?? [];
    if (rows.length === 0) break;
    onPage(rows);
    total += rows.length;
    after = rows[rows.length - 1].rid;
    if (rows.length < limit) break;
  }
  return total;
}

/** Recalcule UNE tranche (mode, saison|"all"). Sans `force`, ne fait rien
 *  si la tranche a été recalculée il y a moins de `minIntervalMs` (défaut :
 *  BENCHMARK_REFRESH_MS pour une saison, BENCHMARK_ALL_REFRESH_MS pour
 *  « all »). Lecture paginée (`pageRows`). */
export async function refreshBenchmarks(
  mode: BenchmarkMode,
  season: string,
  options: { force?: boolean; now?: Date; minIntervalMs?: number; pageRows?: number } = {},
): Promise<{ refreshed: boolean; metrics: number }> {
  if (!isBenchmarkMode(mode) || !isBenchmarkSeason(season)) return { refreshed: false, metrics: 0 };
  const d = db();
  const now = options.now ?? new Date();
  const minIntervalMs =
    options.minIntervalMs ?? (season === ALL_SEASONS ? BENCHMARK_ALL_REFRESH_MS : BENCHMARK_REFRESH_MS);
  if (!options.force) {
    const last = await d
      .prepare("SELECT MAX(updated_at) AS updated_at FROM replay_benchmarks WHERE mode = ? AND season = ?")
      .bind(mode, season)
      .first<{ updated_at: string | null }>();
    const lastMs = last?.updated_at ? Date.parse(last.updated_at) : Number.NaN;
    if (Number.isFinite(lastMs) && now.getTime() - lastMs < minIntervalMs && lastMs <= now.getTime())
      return { refreshed: false, metrics: 0 };
  }
  const values = emptyMetricValues();
  await forEachSourcePage(
    d,
    season === ALL_SEASONS ? { mode } : { mode, season },
    (rows) => void collectMetricValues(rows, values),
    options.pageRows,
  );
  const computed = benchmarksFromValues(values, { mode, season });
  const iso = now.toISOString();
  await d.batch([
    d.prepare("DELETE FROM replay_benchmarks WHERE mode = ? AND season = ?").bind(mode, season),
    ...computed.map((q) => insertStatement(d, q, iso)),
  ]);
  return { refreshed: true, metrics: computed.length };
}

/** Après publication / retrait d'un replay (chemin d'ingest et de
 *  modération) : tranche (mode, saison) SEULEMENT, sous garde de fraîcheur.
 *  La tranche « all » n'est JAMAIS recalculée ici (crashfix 12/12/2026) :
 *  voir refreshAllSeasonsBenchmarks. N'échoue JAMAIS (table dérivée : un
 *  échec ne doit pas bloquer l'ingestion ni la modération). */
export async function refreshBenchmarksForReplay(row: { category: string; season: string }): Promise<void> {
  if (!isBenchmarkMode(row.category) || row.season === ALL_SEASONS) return;
  try {
    await refreshBenchmarks(row.category, row.season);
  } catch {
    // dérivé, recalculé au prochain replay / rebuild
  }
}

/** Tranches (mode, "all") de tous les modes, sous garde
 *  BENCHMARK_ALL_REFRESH_MS (60 min) sauf `force`. Hors chemin d'ingest :
 *  POST /api/replay/benchmarks-refresh, usage MANUEL depuis le 16/12/2026
 *  (le recalcul horaire est fait sous Node par
 *  scripts/rebuild-replay-benchmarks.mjs --all-only : dans l'isolate, il
 *  laissait ≈ 230 Mo de déchets V8 jamais collectés par refresh). Un mode
 *  en échec n'empêche pas l'autre. */
export async function refreshAllSeasonsBenchmarks(
  options: { force?: boolean; now?: Date; pageRows?: number } = {},
): Promise<Array<{ mode: BenchmarkMode; refreshed: boolean; metrics: number; error?: true }>> {
  const out: Array<{ mode: BenchmarkMode; refreshed: boolean; metrics: number; error?: true }> = [];
  for (const mode of BENCHMARK_MODES) {
    try {
      out.push({ mode, ...(await refreshBenchmarks(mode, ALL_SEASONS, options)) });
    } catch {
      out.push({ mode, refreshed: false, metrics: 0, error: true });
    }
  }
  return out;
}

/** Rebuild complet (admin, POST /api/replay/stats-rebuild) : toutes les
 *  tranches recalculées depuis les replays publiés (lecture paginée). */
export async function rebuildAllBenchmarks(
  now: Date = new Date(),
  options: { pageRows?: number } = {},
): Promise<{ slices: number; metrics: number }> {
  const d = db();
  const acc = new BenchmarkAccumulator();
  await forEachSourcePage(d, {}, (rows) => void acc.add(rows), options.pageRows);
  const computed = acc.results();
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

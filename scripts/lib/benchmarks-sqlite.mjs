// benchmarks-sqlite.mjs — recalcul de replay_benchmarks HORS worker, sous
// Node (node:sqlite), sur le fichier SQLite de la D1 locale.
//
// 16/12/2026 (correctif P1 fuite workerd v317, rapports dev-debug
// 20261216-0701 / -0817) : le recalcul horaire des tranches (mode, "all")
// dans l'isolate laissait ≈ 230 Mo de déchets jamais collectés par refresh.
// Ici, même lecture paginée et même partie pure que le worker
// (benchmarkPageQuery → collectMetricValues → benchmarksFromValues, cf.
// lib/replay-benchmarks.ts refreshBenchmarks) : mêmes chiffres, mais la
// mémoire meurt avec le process.
//
// Le module pur est INJECTÉ (`pure`) : importable par vitest comme par le
// script (node --import tsx), sans chemin .ts en dur ici.

/** Délais de nouvel essai sur SQLITE_BUSY/locked (ms), après busy_timeout. */
export const DEFAULT_BUSY_BACKOFF_MS = [5_000, 15_000, 60_000];

/** Erreur SQLite passagère (verrou tenu par le worker ou un autre écrivain).
 *  @param {unknown} e */
export function isBusyError(e) {
  const x = /** @type {{ code?: unknown, errstr?: unknown }} */ (e);
  const msg = e instanceof Error ? `${e.message} ${x.code ?? ""} ${x.errstr ?? ""}` : String(e);
  return /SQLITE_BUSY|SQLITE_LOCKED|database is locked|database table is locked/i.test(msg);
}

/**
 * Exécute `fn` ; sur erreur BUSY, attend delays[i] puis réessaie (au plus
 * delays.length fois). Toute autre erreur est propagée immédiatement.
 * @template T
 * @param {() => T} fn
 * @param {{ delays?: number[], sleep?: (ms: number) => Promise<void>, onRetry?: (attempt: number, delayMs: number, error: unknown) => void }} [options]
 * @returns {Promise<{ value: T, attempts: number }>}
 */
export async function withBusyRetry(fn, { delays = DEFAULT_BUSY_BACKOFF_MS, sleep, onRetry } = {}) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let attempt = 1; ; attempt += 1) {
    try {
      return { value: fn(), attempts: attempt };
    } catch (e) {
      if (!isBusyError(e) || attempt > delays.length) throw e;
      const delay = delays[attempt - 1];
      onRetry?.(attempt, delay, e);
      await wait(delay);
    }
  }
}

/** Parcours paginé (keyset rowid) — copie conforme de forEachSourcePage
 *  (lib/replay-benchmarks.ts) sur un DatabaseSync.
 *  @param {import("node:sqlite").DatabaseSync} db
 *  @param {any} pure
 *  @param {{ mode?: string, season?: string }} filter
 *  @param {(rows: any[]) => void} onPage
 *  @param {number} [pageRows] */
export function forEachSourcePageSqlite(
  db,
  pure,
  filter,
  onPage,
  pageRows = pure.BENCHMARK_PAGE_ROWS,
) {
  const stmt = db.prepare(pure.benchmarkPageQuery(filter));
  const limit = Math.max(1, Math.floor(pageRows));
  /** @type {unknown[]} */
  const binds = [];
  if (filter.mode) binds.push(filter.mode);
  if (filter.season) binds.push(filter.season);
  let after = 0;
  let total = 0;
  for (;;) {
    const rows = stmt.all(after, ...binds, limit);
    if (rows.length === 0) break;
    onPage(rows);
    total += rows.length;
    after = rows[rows.length - 1].rid;
    if (rows.length < limit) break;
  }
  return total;
}

/** Tranches (mode, "all") de tous les modes — même calcul que
 *  refreshBenchmarks(mode, "all", { force: true }) du worker.
 *  @param {import("node:sqlite").DatabaseSync} db
 *  @param {any} pure module lib/replay-benchmarks-pure
 *  @param {{ pageRows?: number }} [options]
 *  @returns {Array<{ mode: string, replays: number, rows: any[] }>} */
export function computeAllSeasonsSlices(db, pure, { pageRows } = {}) {
  const out = [];
  for (const mode of /** @type {string[]} */ (pure.BENCHMARK_MODES)) {
    const values = pure.emptyMetricValues();
    const replays = forEachSourcePageSqlite(
      db,
      pure,
      { mode },
      (rows) => void pure.collectMetricValues(rows, values),
      pageRows,
    );
    out.push({
      mode,
      replays,
      rows: pure.benchmarksFromValues(values, { mode, season: pure.ALL_SEASONS }),
    });
  }
  return out;
}

/** Toutes les tranches (rebuild complet), lecture paginée.
 *  @param {import("node:sqlite").DatabaseSync} db
 *  @param {any} pure
 *  @param {{ pageRows?: number }} [options]
 *  @returns {{ replays: number, rows: any[] }} */
export function computeAllSlices(db, pure, { pageRows } = {}) {
  const acc = new pure.BenchmarkAccumulator();
  const replays = forEachSourcePageSqlite(db, pure, {}, (rows) => void acc.add(rows), pageRows);
  return { replays, rows: acc.results() };
}

const INSERT_SQL = `INSERT INTO replay_benchmarks (mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

/**
 * Écrit en UNE transaction courte (BEGIN IMMEDIATE) : pour chaque mode de
 * `slices`, DELETE de la tranche (mode, "all") puis INSERT — ou, si
 * `slices` est null, DELETE de toute la table puis INSERT de `rows`.
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {any} pure
 * @param {{ slices?: Array<{ mode: string, rows: any[] }> | null, rows?: any[], now?: Date }} input
 * @returns {{ written: number, updatedAt: string }}
 */
export function writeBenchmarks(db, pure, { slices = null, rows = [], now }) {
  const insert = db.prepare(INSERT_SQL);
  let iso = "";
  const put = (q) =>
    insert.run(
      q.mode,
      q.season,
      q.metric,
      q.n,
      q.p10,
      q.p25,
      q.p50,
      q.p75,
      q.p90,
      q.p95,
      q.p99,
      iso,
    );
  db.exec("BEGIN IMMEDIATE");
  // Horodatage APRÈS obtention du verrou (attente busy_timeout exclue).
  iso = (now ?? new Date()).toISOString();
  try {
    let written = 0;
    if (slices) {
      const del = db.prepare("DELETE FROM replay_benchmarks WHERE mode = ? AND season = ?");
      for (const s of slices) {
        del.run(s.mode, pure.ALL_SEASONS);
        for (const q of s.rows) put(q);
        written += s.rows.length;
      }
    } else {
      db.exec("DELETE FROM replay_benchmarks");
      for (const q of rows) put(q);
      written = rows.length;
    }
    db.exec("COMMIT");
    return { written, updatedAt: iso };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // transaction déjà annulée par SQLite
    }
    throw e;
  }
}

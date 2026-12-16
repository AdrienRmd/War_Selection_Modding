import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Refonte M1 — benchmarks replay (lib/replay-benchmarks.ts) : quantiles,
// seuil n ≥ 30, tranches (mode, saison) + (mode, all), recalcul idempotent
// dans applyReplayStats, route GET /api/replay/benchmarks. Les tests D1
// tournent sur un VRAI SQLite en mémoire (node:sqlite) avec toutes les
// migrations drizzle : le SQL (json_extract, jointure published) est exécuté.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn(async () => null) }));

import { GET as benchmarksGet } from "@/app/api/replay/benchmarks/route";
import { POST as replayPost } from "@/app/api/replay/[[...path]]/route";
import golden from "./fixtures/replay-benchmarks-golden.json";
import { benchmarkFixture } from "./fixtures/replay-benchmarks-fixture";
import {
  ALL_SEASONS,
  BENCHMARK_ALL_REFRESH_MS,
  BENCHMARK_REFRESH_MS,
  collectMetricValues,
  computeAllBenchmarks,
  computeBenchmarks,
  getBenchmarks,
  isBenchmarkMode,
  isBenchmarkSeason,
  quantile,
  quantilesOf,
  rebuildAllBenchmarks,
  refreshBenchmarks,
  refreshAllSeasonsBenchmarks,
  refreshBenchmarksForReplay,
  toBenchmarksResponse,
  type BenchmarkSourceRow,
} from "@/lib/replay-benchmarks";
import { applyReplayStats, rebuildPlayerStats, removeReplayStats } from "@/lib/replay-stats";
import type { DigestPlayer, ReplayDigest } from "@/lib/replay/digest";
import {
  BENCHMARK_MIN_N,
  percentileFromQuantiles,
  type BenchmarkQuantiles,
  type BenchmarksResponse,
} from "@/lib/replay/rating";

/* ------------------------------------------------------------------ */
/* Fabriques                                                           */
/* ------------------------------------------------------------------ */

const player = (n: string, i: number, v4 = true): DigestPlayer => ({
  n,
  w: (i % 2) as 0 | 1,
  m: 0,
  k: 10 * (i + 1),
  l: 5 * (i + 1),
  s: 10,
  ...(v4 ? { rf: 1000 * (i + 1), rw: 500, ri: 500, c: 20 + i, b: 5 + i, rs: 3 + i, am: 100 * (i + 1), rt: 10 * (i % 10) } : {}),
});

/** Digest de `size` joueurs (v4 par défaut), bronze pour chacun. */
function digestOf(tag: string, size: number, v4 = true): ReplayDigest {
  const players = Array.from({ length: size }, (_, i) => player(`${tag}-${i}`, i, v4));
  return {
    startedAt: 1_796_000_000,
    durationS: 1200,
    region: "europe",
    mapCode: null,
    players,
    units: [],
    unitsByAge: [],
    ageReach: players.map((p, i) => [p.n, [[1, 300_000 + 1000 * i]]] as [string, Array<[number, number]>]),
    ...(v4 ? { v: 4 } : {}),
  };
}

const row = (d: ReplayDigest, season = "2026-12", category = "big"): BenchmarkSourceRow => ({
  season,
  category,
  duration_s: d.durationS,
  players: JSON.stringify(d.players),
  age_reach: d.ageReach ? JSON.stringify(d.ageReach) : null,
});

/* ------------------------------------------------------------------ */
/* Pur                                                                 */
/* ------------------------------------------------------------------ */

describe("quantile / quantilesOf", () => {
  it("interpolation linéaire type 7", () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4);
    expect(quantile([1, 2, 3, 4, 5], 0.99)).toBeCloseTo(4.96);
    expect(quantile([7], 0.9)).toBe(7);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });

  it("n < seuil ⇒ null (aucune entrée) ; n = seuil ⇒ quantiles", () => {
    const xs = Array.from({ length: BENCHMARK_MIN_N }, (_, i) => i + 1);
    expect(quantilesOf(xs.slice(1))).toBeNull();
    const q = quantilesOf(xs)!;
    expect(q.n).toBe(30);
    expect(q.p50).toBe(15.5);
    expect(q.p10).toBeLessThan(q.p25);
    expect(q.p95).toBeLessThan(q.p99);
  });

  it("non finis ignorés, ordre d'entrée indifférent", () => {
    const xs = Array.from({ length: 40 }, (_, i) => 40 - i);
    expect(quantilesOf([...xs, Number.NaN, Number.POSITIVE_INFINITY])).toEqual(quantilesOf(xs));
  });
});

describe("validateurs mode / saison", () => {
  it("mode big|solo, saison AAAA-MM|all", () => {
    expect(isBenchmarkMode("big")).toBe(true);
    expect(isBenchmarkMode("solo")).toBe(true);
    expect(isBenchmarkMode("ffa")).toBe(false);
    expect(isBenchmarkMode(null)).toBe(false);
    expect(isBenchmarkSeason("2026-12")).toBe(true);
    expect(isBenchmarkSeason(ALL_SEASONS)).toBe(true);
    expect(isBenchmarkSeason("2026-13")).toBe(false);
    expect(isBenchmarkSeason("2026-1")).toBe(false);
    expect(isBenchmarkSeason("'; DROP TABLE x;--")).toBe(false);
  });
});

describe("computeBenchmarks — échantillon joueur-partie", () => {
  it("v3 seuls : kills/kd/bronze mesurés, aucune métrique v4 (rien d'inventé)", () => {
    const rows = Array.from({ length: 4 }, (_, i) => row(digestOf(`v3${i}`, 8, false)));
    const out = computeBenchmarks(rows, { mode: "big", season: "2026-12" });
    expect(out.map((q) => q.metric).sort()).toEqual(["bronze_ms", "kd", "kills"]);
    expect(out.every((q) => q.n === 32 && q.mode === "big" && q.season === "2026-12")).toBe(true);
  });

  it("seuil n ≥ 30 par métrique : 24 joueurs-parties v4 ⇒ aucune entrée v4", () => {
    const rows = [
      ...Array.from({ length: 3 }, (_, i) => row(digestOf(`a${i}`, 8))),
      ...Array.from({ length: 2 }, (_, i) => row(digestOf(`b${i}`, 8, false))),
    ];
    const metrics = computeBenchmarks(rows, { mode: "big", season: "all" }).map((q) => q.metric);
    expect(metrics).toContain("kills"); // 40 joueurs-parties
    expect(metrics).not.toContain("res_total"); // 24 seulement
    expect(metrics).not.toContain("rating");
  });

  it("valeurs exactes : res_total, res_per_min, bronze", () => {
    const rows = Array.from({ length: 4 }, (_, i) => row(digestOf(`c${i}`, 10)));
    const values = collectMetricValues(rows);
    expect(values.res_total).toHaveLength(40);
    expect(Math.min(...values.res_total)).toBe(2000); // 1000 + 500 + 500
    expect(Math.min(...values.res_per_min)).toBe(100); // 2000 / 20 min
    expect(Math.min(...values.bronze_ms)).toBe(300_000);
    const out = computeBenchmarks(rows, { mode: "big", season: "2026-12" });
    const res = out.find((q) => q.metric === "res_total")!;
    expect(res.n).toBe(40);
    expect(res.p50).toBe(6500); // médiane de 2000..11000
  });

  it("parties sans kill ni perte (non mesurées) exclues de kills/kd seulement", () => {
    const measured = Array.from({ length: 4 }, (_, i) => row(digestOf(`m${i}`, 8)));
    const unmeasured = Array.from({ length: 4 }, (_, i) => {
      const d = digestOf(`u${i}`, 8);
      return row({ ...d, players: d.players.map((p) => ({ ...p, k: 0, l: 0 })) });
    });
    const values = collectMetricValues([...measured, ...unmeasured]);
    expect(values.kills).toHaveLength(32);
    expect(values.kd).toHaveLength(32);
    expect(Math.min(...values.kills)).toBe(10);
    expect(values.res_total).toHaveLength(64);
  });

  it("lignes corrompues ignorées sans planter", () => {
    const good = Array.from({ length: 4 }, (_, i) => row(digestOf(`g${i}`, 8)));
    const bad: BenchmarkSourceRow[] = [
      { season: "2026-12", category: "big", duration_s: 60, players: "{not json", age_reach: "[" },
      { season: "2026-12", category: "big", duration_s: 60, players: JSON.stringify([{ n: 1 }, null, { n: "x", k: "a", l: 1 }]), age_reach: null },
      { season: "2026-12", category: "big", duration_s: 60, players: null, age_reach: JSON.stringify([["x", "y"]]) },
    ];
    expect(computeBenchmarks([...good, ...bad], { mode: "big", season: "2026-12" })).toEqual(
      computeBenchmarks(good, { mode: "big", season: "2026-12" }),
    );
  });

  it("computeAllBenchmarks : tranches par saison + all, catégorie inconnue ignorée", () => {
    const rows = [
      ...Array.from({ length: 4 }, (_, i) => row(digestOf(`n${i}`, 8), "2026-11")),
      ...Array.from({ length: 4 }, (_, i) => row(digestOf(`d${i}`, 8), "2026-12")),
      ...Array.from({ length: 4 }, (_, i) => row(digestOf(`x${i}`, 8), "2026-12", "weird")),
    ];
    const out = computeAllBenchmarks(rows);
    const slices = new Set(out.map((q) => `${q.mode}/${q.season}`));
    expect([...slices].sort()).toEqual(["big/2026-11", "big/2026-12", "big/all"]);
    expect(out.find((q) => q.season === "all" && q.metric === "kills")!.n).toBe(64);
  });

  it("toBenchmarksResponse : n < seuil et métriques inconnues filtrées, updatedAt max", () => {
    const base = { mode: "big" as const, season: "all", p10: 1, p25: 2, p50: 3, p75: 4, p90: 5, p95: 6, p99: 7 };
    const res = toBenchmarksResponse("big", "all", [
      { ...base, metric: "kills", n: 40, updated_at: "2026-12-05T10:00:00.000Z" },
      { ...base, metric: "kd", n: 12, updated_at: "2026-12-05T11:00:00.000Z" },
      { ...base, metric: "bogus" as never, n: 99, updated_at: "2026-12-05T12:00:00.000Z" },
      { ...base, metric: "res_total", n: 30, updated_at: "2026-12-05T09:00:00.000Z" },
    ]);
    expect(Object.keys(res.metrics).sort()).toEqual(["kills", "res_total"]);
    expect(res.updatedAt).toBe("2026-12-05T10:00:00.000Z");
    expect(percentileFromQuantiles(3, res.metrics.kills)).toBe(50);
  });
});

/* ------------------------------------------------------------------ */
/* D1 réel (SQLite en mémoire + migrations drizzle)                    */
/* ------------------------------------------------------------------ */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

/** Adaptateur D1 minimal (prepare/bind/first/all/run/batch transactionnel). */
function d1(db: DatabaseSync) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        args = values.map((v) => (v === undefined ? null : v));
        return stmt;
      },
      async first<T>() {
        return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
      },
      async all<T>() {
        return { results: db.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        const r = db.prepare(sql).run(...(args as never[]));
        return { meta: { changes: Number(r.changes) } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      db.exec("BEGIN");
      try {
        for (const s of statements) await s.run();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return [];
    },
  };
}

let sqlite: DatabaseSync;

function insertReplay(code: string, d: ReplayDigest, opts: { season?: string; category?: string; status?: string } = {}) {
  const season = opts.season ?? "2026-12";
  sqlite
    .prepare(
      "INSERT INTO replays (code, team_size, mode_key, owner_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(code, 8, "replayMatchTypeTeamMatch", "owner", opts.status ?? "published", "2026-12-05T00:00:00Z");
  sqlite
    .prepare(
      `INSERT INTO replay_results (code, season, category, started_at, duration_s, mode_key, team_size, region, map_code, data, updated_at, aggregated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    )
    .run(code, season, opts.category ?? "big", `${season}-03T00:00:00.000Z`, d.durationS, "replayMatchTypeTeamMatch", 8, "europe", null, JSON.stringify(d), "2026-12-05T00:00:00Z");
}

const benchRows = (mode = "big", season = "2026-12") =>
  sqlite
    .prepare("SELECT metric, n, p50, updated_at FROM replay_benchmarks WHERE mode = ? AND season = ? ORDER BY metric")
    .all(mode, season) as Array<{ metric: string; n: number; p50: number; updated_at: string }>;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  envStub.DB = d1(sqlite);
  envStub.BUCKET = {};
});

describe("refreshBenchmarks — D1 (SQLite réel)", () => {
  it("SQL réel : publiés seulement, tranche saison, entrées n ≥ 30", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Pub${i}aaaaaaa`.slice(0, 11), digestOf(`p${i}`, 8));
    insertReplay("Withdrawn01", digestOf("w", 8), { status: "withdrawn" });
    insertReplay("OtherMonth1", digestOf("o", 8), { season: "2026-11" });
    const res = await refreshBenchmarks("big", "2026-12", { force: true });
    expect(res.refreshed).toBe(true);
    const rows = benchRows();
    expect(rows.length).toBe(10); // toutes les métriques (32 joueurs-parties v4)
    expect(rows.every((r) => r.n === 32)).toBe(true); // ni retiré, ni autre mois
  });

  it("tranche « all » : toutes saisons du mode, pas l'autre mode", async () => {
    for (let i = 0; i < 2; i++) insertReplay(`Dec${i}aaaaaaa`.slice(0, 11), digestOf(`d${i}`, 8));
    for (let i = 0; i < 2; i++) insertReplay(`Nov${i}aaaaaaa`.slice(0, 11), digestOf(`n${i}`, 8), { season: "2026-11" });
    insertReplay("Solo0aaaaaa", digestOf("s", 2), { category: "solo" });
    await refreshBenchmarks("big", ALL_SEASONS, { force: true });
    expect(benchRows("big", "all").find((r) => r.metric === "kills")!.n).toBe(32);
    expect(benchRows("solo", "all")).toEqual([]);
  });

  it("idempotent : deux recalculs forcés ⇒ mêmes lignes", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Idem${i}aaaaaa`.slice(0, 11), digestOf(`i${i}`, 8));
    await refreshBenchmarks("big", "2026-12", { force: true, now: new Date("2026-12-05T20:00:00Z") });
    const first = benchRows();
    await refreshBenchmarks("big", "2026-12", { force: true, now: new Date("2026-12-05T20:00:00Z") });
    expect(benchRows()).toEqual(first);
  });

  it("garde de fraîcheur : < 10 min ⇒ ignoré ; au-delà ⇒ recalcul", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Fre${i}aaaaaaa`.slice(0, 11), digestOf(`f${i}`, 8));
    const t0 = new Date("2026-12-05T20:00:00Z");
    await refreshBenchmarks("big", "2026-12", { force: true, now: t0 });
    insertReplay("Fresh9aaaaa", digestOf("f9", 8));
    const soon = await refreshBenchmarks("big", "2026-12", { now: new Date(t0.getTime() + 60_000) });
    expect(soon.refreshed).toBe(false);
    expect(benchRows()[0].n).toBe(32);
    const later = await refreshBenchmarks("big", "2026-12", { now: new Date(t0.getTime() + BENCHMARK_REFRESH_MS + 1) });
    expect(later.refreshed).toBe(true);
    expect(benchRows()[0].n).toBe(40);
  });

  it("repassage sous le seuil ⇒ l'entrée périmée disparaît", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Thr${i}aaaaaaa`.slice(0, 11), digestOf(`t${i}`, 8));
    await refreshBenchmarks("big", "2026-12", { force: true });
    expect(benchRows().length).toBe(10);
    sqlite.prepare("UPDATE replays SET status = 'withdrawn' WHERE code IN ('Thr0aaaaaaa', 'Thr1aaaaaaa')").run();
    await refreshBenchmarks("big", "2026-12", { force: true });
    expect(benchRows()).toEqual([]);
  });

  it("mode / saison invalides ⇒ aucune requête, aucune écriture", async () => {
    expect(await refreshBenchmarks("ffa" as never, "2026-12", { force: true })).toEqual({ refreshed: false, metrics: 0 });
    expect(await refreshBenchmarks("big", "nope", { force: true })).toEqual({ refreshed: false, metrics: 0 });
  });

  it("refreshBenchmarksForReplay n'échoue jamais (table absente)", async () => {
    sqlite.exec("DROP TABLE replay_benchmarks");
    await expect(refreshBenchmarksForReplay({ category: "big", season: "2026-12" })).resolves.toBeUndefined();
  });
});

describe("applyReplayStats → benchmarks (intégration)", () => {
  it("publication : stats joueurs + tranche (big, saison) SEULE — « all » hors ingest (crashfix)", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`App${i}aaaaaaa`.slice(0, 11), digestOf(`a${i}`, 8));
    for (let i = 0; i < 4; i++) await applyReplayStats(`App${i}aaaaaaa`.slice(0, 11));
    const players = sqlite.prepare("SELECT COUNT(*) AS c FROM player_stats").get() as { c: number };
    expect(players.c).toBe(32);
    // Garde de fraîcheur : recalculé au 1er replay (n = 8 < 30 ⇒ aucune
    // entrée), puis encore à chaque appel tant que la tranche est vide.
    expect(benchRows("big", "2026-12").find((r) => r.metric === "kills")!.n).toBe(32);
    expect(benchRows("big", "all")).toEqual([]);
    // Recalcul espacé (route interne / crawler) : la tranche « all » arrive.
    await refreshAllSeasonsBenchmarks();
    expect(benchRows("big", "all").find((r) => r.metric === "kills")!.n).toBe(32);
  });

  it("idempotent : ré-appliquer le même replay ne change rien", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Rep${i}aaaaaaa`.slice(0, 11), digestOf(`r${i}`, 8));
    for (let i = 0; i < 4; i++) await applyReplayStats(`Rep${i}aaaaaaa`.slice(0, 11));
    const stats = sqlite.prepare("SELECT * FROM player_stats ORDER BY player_name").all();
    const bench = benchRows();
    await applyReplayStats("Rep0aaaaaaa");
    await applyReplayStats("Rep3aaaaaaa");
    expect(sqlite.prepare("SELECT * FROM player_stats ORDER BY player_name").all()).toEqual(stats);
    expect(benchRows()).toEqual(bench);
  });

  it("table benchmarks absente : la publication réussit quand même", async () => {
    sqlite.exec("DROP TABLE replay_benchmarks");
    insertReplay("NoBench0aaa", digestOf("nb", 8));
    await expect(applyReplayStats("NoBench0aaa")).resolves.toBeUndefined();
    const row = sqlite.prepare("SELECT aggregated_at FROM replay_results WHERE code = 'NoBench0aaa'").get() as {
      aggregated_at: string | null;
    };
    expect(row.aggregated_at).not.toBeNull();
  });

  it("retrait puis rebuild : benchmarks reconstruits depuis les publiés", async () => {
    for (let i = 0; i < 5; i++) insertReplay(`Reb${i}aaaaaaa`.slice(0, 11), digestOf(`b${i}`, 8));
    for (let i = 0; i < 5; i++) await applyReplayStats(`Reb${i}aaaaaaa`.slice(0, 11));
    sqlite.prepare("UPDATE replays SET status = 'withdrawn' WHERE code = 'Reb4aaaaaaa'").run();
    await removeReplayStats("Reb4aaaaaaa");
    await rebuildPlayerStats();
    expect(benchRows("big", "2026-12").find((r) => r.metric === "kills")!.n).toBe(32);
    expect(benchRows("big", "all").find((r) => r.metric === "kills")!.n).toBe(32);
    const r = await rebuildAllBenchmarks();
    expect(r.slices).toBe(2);
  });

  it("digest v3 publié : n'alimente que les métriques qu'il mesure", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Old${i}aaaaaaa`.slice(0, 11), digestOf(`o${i}`, 8, false));
    for (let i = 0; i < 4; i++) await applyReplayStats(`Old${i}aaaaaaa`.slice(0, 11));
    expect(benchRows().map((r) => r.metric)).toEqual(["bronze_ms", "kd", "kills"]);
  });
});

describe("GET /api/replay/benchmarks", () => {
  const get = (qs: string) => benchmarksGet(new Request(`http://localhost:8787/api/replay/benchmarks${qs}`));

  it("400 sur mode ou saison invalides", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("?mode=ffa")).status).toBe(400);
    expect((await get("?mode=big&season=2026-13")).status).toBe(400);
    const body = (await (await get("?mode=x")).json()) as { error: string };
    expect(body.error).toMatch(/Invalid mode/);
  });

  it("200 contrat BenchmarksResponse, saison par défaut « all », cache public court", async () => {
    for (let i = 0; i < 4; i++) insertReplay(`Api${i}aaaaaaa`.slice(0, 11), digestOf(`api${i}`, 8));
    await rebuildAllBenchmarks(new Date("2026-12-05T20:00:00Z"));
    const res = await get("?mode=big");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=300");
    const body = (await res.json()) as BenchmarksResponse;
    expect(body.mode).toBe("big");
    expect(body.season).toBe("all");
    expect(body.updatedAt).toBe("2026-12-05T20:00:00.000Z");
    expect(Object.keys(body.metrics).length).toBe(10);
    const kills = body.metrics.kills!;
    expect(kills).toMatchObject({ mode: "big", season: "all", metric: "kills", n: 32 });
    expect(percentileFromQuantiles(kills.p50, kills)).toBe(50);
    expect(await getBenchmarks("big", "2026-12")).toEqual({ ...body, season: "2026-12", metrics: Object.fromEntries(Object.entries(body.metrics).map(([k, v]) => [k, { ...v, season: "2026-12" }])) });
  });

  it("tranche vide ⇒ 200 metrics {} (démarrage à froid)", async () => {
    const body = (await (await get("?mode=solo&season=2026-12")).json()) as BenchmarksResponse;
    expect(body).toEqual({ mode: "solo", season: "2026-12", metrics: {}, updatedAt: null });
  });

  it("D1 indisponible ⇒ 503 propre", async () => {
    sqlite.exec("DROP TABLE replay_benchmarks");
    expect((await get("?mode=big")).status).toBe(503);
  });
});

/* ------------------------------------------------------------------ */
/* Crashfix 12/12/2026 : non-régression + « all » hors chemin d'ingest   */
/* ------------------------------------------------------------------ */

type Golden = BenchmarkQuantiles;
const QCOLS = "mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99";
const stored = (where = "1 = 1", ...args: string[]) =>
  (sqlite.prepare(`SELECT ${QCOLS} FROM replay_benchmarks WHERE ${where} ORDER BY mode, season, metric`).all(...args) as unknown as Golden[]).map(
    (r) => ({ ...r }),
  );
const sortQ = (xs: ReadonlyArray<Golden>) =>
  [...xs].sort((a, b) => `${a.mode}/${a.season}/${a.metric}`.localeCompare(`${b.mode}/${b.season}/${b.metric}`));
const goldenOf = (mode: string, season: string) =>
  sortQ((golden as Golden[]).filter((q) => q.mode === mode && q.season === season));

function insertFixture() {
  for (const r of benchmarkFixture())
    insertReplay(r.code, r.digest, { season: r.season, category: r.category, status: r.status });
}

describe("crashfix — non-régression des chiffres (fixture figé, valeurs du code d'avant)", () => {
  it("le fixture couvre plusieurs tranches, les deux modes, des métriques complètes", () => {
    const slices = new Set((golden as Golden[]).map((q) => `${q.mode}/${q.season}`));
    expect(slices.has("big/all") && slices.has("solo/all")).toBe(true);
    expect(slices.size).toBeGreaterThanOrEqual(5);
    expect((golden as Golden[]).length).toBe(60);
  });

  it("computeAllBenchmarks (pur, accumulateur) = valeurs de référence, ordre compris", () => {
    const rows = benchmarkFixture()
      .filter((r) => r.status === "published")
      .map((r) => row(r.digest, r.season, r.category));
    expect(computeAllBenchmarks(rows)).toEqual(golden);
  });

  it.each([1, 7, 1000])("rebuildAllBenchmarks paginé (page = %i) = valeurs de référence", async (pageRows) => {
    insertFixture();
    await rebuildAllBenchmarks(new Date("2026-12-12T16:00:00Z"), { pageRows });
    expect(stored()).toEqual(sortQ(golden as Golden[]));
  });

  it("refreshBenchmarks paginé, tranche par tranche (saisons et « all ») = valeurs de référence", async () => {
    insertFixture();
    const slices = [...new Set((golden as Golden[]).map((q) => `${q.mode}/${q.season}`))];
    for (const key of slices) {
      const [mode, season] = key.split("/");
      await refreshBenchmarks(mode as "big" | "solo", season, { force: true, pageRows: 5 });
      expect(stored("mode = ? AND season = ?", mode, season)).toEqual(goldenOf(mode, season));
    }
  });
});

describe("crashfix — tranche « all » hors du chemin d'ingest", () => {
  /** Journal des SQL exécutés (espion sur l'adaptateur D1). */
  function spySql(): string[] {
    const seen: string[] = [];
    const inner = envStub.DB as ReturnType<typeof d1>;
    envStub.DB = {
      ...inner,
      prepare(sql: string) {
        seen.push(sql.replace(/\s+/g, " "));
        return inner.prepare(sql);
      },
    };
    return seen;
  }

  it("applyReplayStats : aucune lecture source sans filtre de saison, aucune écriture « all »", async () => {
    insertFixture();
    await rebuildAllBenchmarks(new Date("2026-12-12T10:00:00Z"));
    const allBefore = stored("season = 'all'");
    insertReplay("IngestNew01", digestOf("in", 8));
    const seen = spySql();
    await applyReplayStats("IngestNew01");
    const sourceReads = seen.filter((q) => q.includes("json_extract(r.data"));
    expect(sourceReads.length).toBeGreaterThan(0); // tranche saison recalculée
    expect(sourceReads.every((q) => q.includes("r.season = ?"))).toBe(true);
    expect(seen.some((q) => /season = 'all'|"all"/.test(q))).toBe(false);
    expect(stored("season = 'all'")).toEqual(allBefore); // « all » inchangée
  });

  it("removeReplayStats (modération) : même règle", async () => {
    insertReplay("Remove0aaaa", digestOf("rm", 8));
    await applyReplayStats("Remove0aaaa");
    sqlite.prepare("UPDATE replays SET status = 'withdrawn' WHERE code = 'Remove0aaaa'").run();
    const seen = spySql();
    await removeReplayStats("Remove0aaaa");
    expect(seen.filter((q) => q.includes("json_extract(r.data")).every((q) => q.includes("r.season = ?"))).toBe(true);
  });

  it("refreshAllSeasonsBenchmarks : garde 60 min, force, les deux modes", async () => {
    insertFixture();
    const t0 = new Date("2026-12-12T16:00:00Z");
    const first = await refreshAllSeasonsBenchmarks({ now: t0 });
    expect(first.map((s) => [s.mode, s.refreshed])).toEqual([
      ["big", true],
      ["solo", true],
    ]);
    expect(stored("season = 'all'")).toEqual(sortQ((golden as Golden[]).filter((q) => q.season === "all")));
    const soon = await refreshAllSeasonsBenchmarks({ now: new Date(t0.getTime() + BENCHMARK_ALL_REFRESH_MS - 1) });
    expect(soon.every((s) => !s.refreshed)).toBe(true);
    const later = await refreshAllSeasonsBenchmarks({ now: new Date(t0.getTime() + BENCHMARK_ALL_REFRESH_MS + 1) });
    expect(later.every((s) => s.refreshed)).toBe(true);
    const forced = await refreshAllSeasonsBenchmarks({ force: true, now: new Date(t0.getTime() + BENCHMARK_ALL_REFRESH_MS + 2) });
    expect(forced.every((s) => s.refreshed)).toBe(true);
  });

  it("refreshAllSeasonsBenchmarks n'échoue jamais (table absente) : erreur par mode", async () => {
    sqlite.exec("DROP TABLE replay_benchmarks");
    const res = await refreshAllSeasonsBenchmarks({ force: true });
    expect(res.every((s) => s.error === true && !s.refreshed)).toBe(true);
  });
});

describe("POST /api/replay/benchmarks-refresh (route interne)", () => {
  const SECRET = "test-ingest-secret-crashfix-1212";
  const post = (headers: Record<string, string> = {}, qs = "") =>
    replayPost(new Request(`http://localhost:8787/api/replay/benchmarks-refresh${qs}`, { method: "POST", headers }), {
      params: Promise.resolve({ path: ["benchmarks-refresh"] }),
    });

  it("INGEST_SECRET absent → 503 ; secret invalide → 403 ; aucune écriture", async () => {
    insertFixture();
    delete envStub.INGEST_SECRET;
    expect((await post({ "X-Ingest-Secret": SECRET })).status).toBe(503);
    envStub.INGEST_SECRET = SECRET;
    expect((await post({ "X-Ingest-Secret": "wrong-secret-wrong-secret" })).status).toBe(403);
    expect((await post()).status).toBe(403);
    expect(stored()).toEqual([]);
  });

  it("secret valide → 200, tranches « all » recalculées puis garde ; ?force=1 recalcule", async () => {
    insertFixture();
    envStub.INGEST_SECRET = SECRET;
    const res = await post({ "X-Ingest-Secret": SECRET });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; slices: Array<{ mode: string; refreshed: boolean }> };
    expect(body.ok).toBe(true);
    expect(body.slices.map((s) => s.refreshed)).toEqual([true, true]);
    expect(stored("season = 'all'")).toEqual(sortQ((golden as Golden[]).filter((q) => q.season === "all")));
    const again = (await (await post({ "X-Ingest-Secret": SECRET })).json()) as typeof body;
    expect(again.slices.every((s) => !s.refreshed)).toBe(true);
    const forced = (await (await post({ "X-Ingest-Secret": SECRET }, "?force=1")).json()) as typeof body;
    expect(forced.slices.every((s) => s.refreshed)).toBe(true);
  });
});

describe("16/12 — recalcul « all » hors worker (scripts/lib/benchmarks-sqlite.mjs)", () => {
  // Même SQLite réel que la route worker : le script Node doit écrire
  // EXACTEMENT les mêmes lignes que refreshAllSeasonsBenchmarks({ force }).
  const loadLib = () => import("../scripts/lib/benchmarks-sqlite.mjs");
  const loadPure = () => import("@/lib/replay-benchmarks-pure");
  const allRows = () =>
    sqlite
      .prepare(
        "SELECT mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99 FROM replay_benchmarks WHERE season = 'all' ORDER BY mode, metric",
      )
      .all();

  it.each([1, 7, 1000])("--all-only (page = %i) = route worker ?force=1 = valeurs de référence", async (pageRows) => {
    const { computeAllSeasonsSlices, writeBenchmarks } = await loadLib();
    const pure = await loadPure();
    insertFixture();
    await refreshAllSeasonsBenchmarks({ force: true });
    const viaWorker = allRows();
    expect(viaWorker.length).toBeGreaterThan(0);
    sqlite.exec("DELETE FROM replay_benchmarks");
    const slices = computeAllSeasonsSlices(sqlite, pure, { pageRows });
    expect(slices.map((s: { mode: string }) => s.mode)).toEqual(["big", "solo"]);
    writeBenchmarks(sqlite, pure, { slices, now: new Date("2026-12-16T09:00:00Z") });
    expect(allRows()).toEqual(viaWorker);
    expect(stored("season = 'all'")).toEqual(sortQ((golden as Golden[]).filter((q) => q.season === "all")));
  });

  it("--all-only ne touche PAS les tranches saisonnières", async () => {
    const { computeAllSeasonsSlices, writeBenchmarks } = await loadLib();
    const pure = await loadPure();
    insertFixture();
    await rebuildAllBenchmarks(new Date("2026-12-12T10:00:00Z"));
    const seasonal = sqlite.prepare("SELECT * FROM replay_benchmarks WHERE season <> 'all' ORDER BY mode, season, metric").all();
    sqlite.exec("DELETE FROM replay_benchmarks WHERE season = 'all'");
    writeBenchmarks(sqlite, pure, { slices: computeAllSeasonsSlices(sqlite, pure), now: new Date("2026-12-16T09:00:00Z") });
    expect(sqlite.prepare("SELECT * FROM replay_benchmarks WHERE season <> 'all' ORDER BY mode, season, metric").all()).toEqual(seasonal);
    expect(stored()).toEqual(sortQ(golden as Golden[]));
    const stamps = sqlite.prepare("SELECT DISTINCT updated_at FROM replay_benchmarks WHERE season = 'all'").all();
    expect(stamps).toEqual([{ updated_at: "2026-12-16T09:00:00.000Z" }]);
  });

  it("rebuild complet paginé (sans --all-only) = valeurs de référence", async () => {
    const { computeAllSlices, writeBenchmarks } = await loadLib();
    const pure = await loadPure();
    insertFixture();
    const { rows } = computeAllSlices(sqlite, pure, { pageRows: 3 });
    writeBenchmarks(sqlite, pure, { rows });
    expect(stored()).toEqual(sortQ(golden as Golden[]));
  });

  it("écriture en échec ⇒ ROLLBACK, table intacte", async () => {
    const { computeAllSeasonsSlices, writeBenchmarks } = await loadLib();
    const pure = await loadPure();
    insertFixture();
    await refreshAllSeasonsBenchmarks({ force: true });
    const before = allRows();
    const slices = computeAllSeasonsSlices(sqlite, pure);
    slices[1].rows = [{ ...slices[1].rows[0], metric: null }]; // NOT NULL violé au 2e mode
    expect(() => writeBenchmarks(sqlite, pure, { slices })).toThrow();
    expect(allRows()).toEqual(before);
  });

  it("withBusyRetry : réessaie sur SQLITE_BUSY seulement, puis abandonne", async () => {
    const { withBusyRetry, isBusyError } = await loadLib();
    const sleep = vi.fn(async () => {});
    let calls = 0;
    const ok = await withBusyRetry(
      () => {
        calls += 1;
        if (calls < 3) throw new Error("database is locked");
        return "écrit";
      },
      { delays: [5, 15, 60], sleep },
    );
    expect(ok).toEqual({ value: "écrit", attempts: 3 });
    expect(sleep.mock.calls.map((c) => (c as unknown[])[0])).toEqual([5, 15]);
    await expect(withBusyRetry(() => { throw new Error("SQLITE_BUSY"); }, { delays: [1], sleep })).rejects.toThrow("SQLITE_BUSY");
    let other = 0;
    await expect(withBusyRetry(() => { other += 1; throw new Error("no such table"); }, { delays: [1, 1], sleep })).rejects.toThrow("no such table");
    expect(other).toBe(1);
    expect(isBusyError(Object.assign(new Error("x"), { errstr: "database is locked" }))).toBe(true);
  });

  it("vrai verrou concurrent (fichier WAL, 2 connexions) : BUSY détecté puis écriture après libération", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { withBusyRetry, writeBenchmarks, computeAllSeasonsSlices } = await loadLib();
    const pure = await loadPure();
    const dir = mkdtempSync(join(tmpdir(), "bench-busy-"));
    try {
      const file = join(dir, "d1.sqlite");
      sqlite = new DatabaseSync(file);
      sqlite.exec("PRAGMA journal_mode = WAL");
      migrate(sqlite);
      envStub.DB = d1(sqlite);
      insertFixture();
      const writer = new DatabaseSync(file);
      writer.exec("PRAGMA busy_timeout = 0");
      sqlite.exec("BEGIN IMMEDIATE"); // le « worker » tient le verrou d'écriture
      const slices = computeAllSeasonsSlices(writer, pure); // lecture WAL non bloquée
      const retries: number[] = [];
      const res = await withBusyRetry(() => writeBenchmarks(writer, pure, { slices }), {
        delays: [1, 1],
        sleep: async () => {
          if (retries.push(1) === 1) sqlite.exec("COMMIT"); // libéré au 1er nouvel essai
        },
      });
      expect(res.attempts).toBe(2);
      expect(stored("season = 'all'")).toEqual(sortQ((golden as Golden[]).filter((q) => q.season === "all")));
      writer.close();
      sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

// Lectures D1 du classement (refonte M5a) : requêtes bornées, liaisons
// découpées (limite D1 de 100 paramètres), cache par code de replay,
// insigne de saison par comptage SQL.
const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import {
  categoryCounts,
  formsFor,
  playerStandings,
  resetRankingCachesForTests,
  seasonLadder,
} from "@/app/players/_ranking/data";

type Row = Record<string, unknown>;
let stats: Row[] = [];
let ledger: Row[] = [];
let results: Row[] = [];
const calls: Array<{ sql: string; bound: unknown[] }> = [];

function installDb() {
  envStub.BUCKET = {};
  envStub.DB = {
    prepare(sql: string) {
      const stmt = {
        bound: [] as unknown[],
        bind(...values: unknown[]) {
          stmt.bound = values;
          return stmt;
        },
        async first<T>() {
          calls.push({ sql, bound: stmt.bound });
          const [pts, , season, cat] = stmt.bound as [number, number, string, string];
          const pool = stats.filter((r) => r.season === season && r.category === cat);
          return {
            n: pool.length,
            below: pool.filter((r) => (r.points as number) < pts).length,
            eq: pool.filter((r) => r.points === pts).length,
          } as T;
        },
        async all<T>() {
          calls.push({ sql, bound: stmt.bound });
          if (stmt.bound.length > 100) throw new Error("too many SQL variables");
          if (sql.includes("GROUP BY category")) {
            const season = stmt.bound[0];
            const m = new Map<string, number>();
            for (const r of stats.filter((x) => x.season === season))
              m.set(r.category as string, (m.get(r.category as string) ?? 0) + 1);
            return { results: [...m].map(([category, n]) => ({ category, n })) as T[] };
          }
          if (sql.includes("FROM player_stats WHERE season")) {
            const [season, cat] = stmt.bound;
            return {
              results: stats.filter((r) => r.season === season && r.category === cat) as T[],
            };
          }
          if (sql.includes("FROM player_stats WHERE player_name")) {
            return { results: stats.filter((r) => r.player_name === stmt.bound[0]) as T[] };
          }
          if (sql.includes("FROM replay_player_games WHERE player_name IN")) {
            const names = stmt.bound.slice(0, -2);
            const [season, cat] = stmt.bound.slice(-2);
            return {
              results: ledger
                .filter(
                  (r) => names.includes(r.player_name) && r.season === season && r.category === cat,
                )
                .sort((a, b) =>
                  (a.started_at as string) < (b.started_at as string) ? 1 : -1,
                ) as T[],
            };
          }
          if (sql.includes("FROM replay_results WHERE code IN")) {
            return { results: results.filter((r) => stmt.bound.includes(r.code)) as T[] };
          }
          return { results: [] as T[] };
        },
      };
      return stmt;
    },
  };
}

const digest = (players: Array<{ n: string; k: number; l: number; rt?: number }>) =>
  JSON.stringify({
    startedAt: 1,
    durationS: 900,
    region: null,
    mapCode: null,
    units: [],
    players: players.map((p) => ({ w: 0, m: 0, s: 50, ...p })),
  });

beforeEach(() => {
  resetRankingCachesForTests();
  calls.length = 0;
  installDb();
  stats = Array.from({ length: 120 }, (_, i) => ({
    season: "2026-11",
    category: "big",
    player_name: `p${i}`,
    games: 5,
    wins: 2,
    mvps: 0,
    kills: 0,
    losses: 0,
    points: i,
    last_played: "2026-11-20T00:00:00.000Z",
  }));
  stats.push({ ...stats[5], category: "solo", points: 3 });
  ledger = [];
  results = [];
});

describe("seasonLadder", () => {
  it("classe et mémoïse (une seule requête par fenêtre)", async () => {
    const a = await seasonLadder("2026-11", "big");
    const b = await seasonLadder("2026-11", "big");
    expect(a.rows[0].name).toBe("p119");
    expect(a.rows[0].standing.tier).toBe("marshal");
    expect(b.rows).toBe(a.rows);
    expect(calls.filter((c) => c.sql.includes("FROM player_stats WHERE season")).length).toBe(1);
  });
  it("comptes par mode", async () => {
    expect(await categoryCounts("2026-11")).toEqual({ big: 120, solo: 1 });
  });
});

describe("formsFor", () => {
  it("v4 rt prioritaire, repli v3, fenêtre de 8 parties, liaisons < 100", async () => {
    for (let g = 0; g < 10; g++) {
      ledger.push({
        player_name: "p1",
        code: `C${g}`,
        season: "2026-11",
        category: "big",
        started_at: `2026-11-${10 + g}`,
      });
      results.push({
        code: `C${g}`,
        data: digest([
          { n: "p1", k: 5, l: 1, rt: 60 + g },
          { n: "x", k: 1, l: 5 },
        ]),
      });
    }
    const names = Array.from({ length: 45 }, (_, i) => `n${i}`).concat("p1");
    const forms = await formsFor("2026-11", "big", names);
    expect(forms.p1.rated).toBe(8);
    expect(forms.p1.spark[0]).toBe(6.2); // les 8 plus récentes, chronologiques
    expect(forms.p1.spark.at(-1)).toBe(6.9);
    expect(forms.p1.estimated).toBe(false);
    expect(forms.n0.average).toBeNull();
    expect(calls.every((c) => c.bound.length <= 100)).toBe(true);
  });
  it("borne : 50 joueurs au plus par appel (page 25 + podium)", async () => {
    const forms = await formsFor(
      "2026-11",
      "big",
      Array.from({ length: 120 }, (_, i) => `q${i}`),
    );
    expect(Object.keys(forms)).toHaveLength(50);
  });
  it("cache par code : second appel sans relire replay_results", async () => {
    ledger.push({
      player_name: "p2",
      code: "Z1",
      season: "2026-11",
      category: "big",
      started_at: "2026-11-01",
    });
    results.push({
      code: "Z1",
      data: digest([
        { n: "p2", k: 3, l: 1 },
        { n: "y", k: 1, l: 3 },
      ]),
    });
    const first = await formsFor("2026-11", "big", ["p2"]);
    expect(first.p2.estimated).toBe(true);
    const before = calls.filter((c) => c.sql.includes("replay_results")).length;
    await formsFor("2026-11", "big", ["p2"]);
    expect(calls.filter((c) => c.sql.includes("replay_results")).length).toBe(before);
  });
});

describe("playerStandings", () => {
  it("insigne par saison × mode via comptages", async () => {
    const s = await playerStandings("p5");
    expect(s).toHaveLength(2);
    const big = s.find((x) => x.category === "big")!;
    expect(big.standing.rank).toBe(115);
    expect(big.standing.total).toBe(120);
    const solo = s.find((x) => x.category === "solo")!;
    expect(solo.standing.percentile).toBeNull();
  });
});

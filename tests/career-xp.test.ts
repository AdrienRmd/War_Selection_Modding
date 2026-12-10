import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// XP de carrière — intégration D1 (SQLite RÉEL, toutes les migrations dont
// 0025) : écriture de replay_player_games.xp/xp_v à l'ingestion, player_career
// recalculée DEPUIS LE REGISTRE (republication idempotente, retrait, orphelins,
// flag `shared` préservé), rebuild complet, équivalence avec le backfill
// (xpForLedgerGame sur les colonnes du registre) et lecture du grade.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn(async () => null) }));

import { applyReplayStats, rebuildPlayerStats, removeReplayStats } from "@/lib/replay-stats";
import { careerStanding, careerStandings } from "@/app/players/_ranking/data";
import { XP_VERSION, xpForLedgerGame, xpForMatch, xpPlayersFromDigest, type XpLedgerRow } from "@/lib/replay/xp";
import type { DigestPlayer, ReplayDigest } from "@/lib/replay/digest";

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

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
    async batch(statements: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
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

const MODE = "replayMatchTypeTeamMatch";

function insertReplay(code: string, d: ReplayDigest, opts: { modeKey?: string } = {}) {
  sqlite
    .prepare("INSERT INTO replays (code, team_size, mode_key, owner_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(code, 4, opts.modeKey ?? MODE, "owner", "published", "2026-12-05T00:00:00Z");
  sqlite
    .prepare(
      `INSERT INTO replay_results (code, season, category, started_at, duration_s, mode_key, team_size, region, map_code, data, updated_at, aggregated_at)
       VALUES (?, '2026-12', 'big', ?, ?, ?, 4, NULL, NULL, ?, ?, NULL)`,
    )
    .run(code, "2026-12-03T00:00:00.000Z", d.durationS, opts.modeKey ?? MODE, JSON.stringify(d), "2026-12-05T00:00:00Z");
}

const p = (n: string, w: 0 | 1, m: 0 | 1, k: number, l: number, s: number): DigestPlayer => ({ n, w, m, k, l, s });
const digest = (players: DigestPlayer[], durationS = 1800): ReplayDigest => ({
  startedAt: null,
  durationS,
  region: null,
  mapCode: null,
  players,
  units: [],
  v: 5,
});

const G1 = digest([
  p("Alice", 1, 1, 400, 0, 60),
  p("Bob", 1, 0, 100, 100, 40),
  p("Carol", 0, 0, 200, 300, 70),
  p("Dave", 0, 0, 0, 200, 30),
]);
const G2 = digest([p("Alice", 0, 0, 0, 0, 50), p("Eve", 1, 1, 0, 0, 100), p("Bob", 0, 0, 0, 0, 50)], 600);

const career = () =>
  Object.fromEntries(
    (sqlite.prepare("SELECT player_name, xp, games, shared, xp_v FROM player_career ORDER BY player_name").all() as Array<{
      player_name: string;
      xp: number;
      games: number;
      shared: number;
      xp_v: number;
    }>).map((r) => [r.player_name, { xp: r.xp, games: r.games, shared: r.shared, xp_v: r.xp_v }]),
  );

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, { DB: d1(sqlite), BUCKET: {} });
});

describe("migration 0025", () => {
  it("colonnes xp/xp_v nullables + table player_career + index xp", () => {
    const cols = sqlite.prepare("SELECT name, \"notnull\" AS nn FROM pragma_table_info('replay_player_games') WHERE name IN ('xp','xp_v')").all();
    expect(cols).toEqual([
      { name: "xp", nn: 0 },
      { name: "xp_v", nn: 0 },
    ]);
    const pc = (sqlite.prepare("SELECT name FROM pragma_table_info('player_career')").all() as Array<{ name: string }>).map((r) => r.name);
    expect(pc).toEqual(["player_name", "xp", "games", "shared", "xp_v", "updated_at"]);
    expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'idx_player_career_xp'").get()).toBeTruthy();
    // Idempotence du CREATE (rejoué par apply-0025 si besoin).
    const sql = readFileSync(join(process.cwd(), "drizzle", "0025_career_xp.sql"), "utf8").split("--> statement-breakpoint");
    for (const s of sql.slice(2)) sqlite.exec(s);
  });
});

describe("ingestion → registre → carrière", () => {
  it("applyReplayStats écrit xp (= xpForMatch du digest) et xp_v ; carrière = somme", async () => {
    insertReplay("GAME1aaaaaa", G1);
    await applyReplayStats("GAME1aaaaaa");
    const expected = xpForMatch(xpPlayersFromDigest(G1.players), { durationS: 1800, modeKey: MODE });
    const rows = sqlite.prepare("SELECT player_name, xp, xp_v FROM replay_player_games ORDER BY player_name").all() as Array<{
      player_name: string;
      xp: number;
      xp_v: number;
    }>;
    for (const r of rows) {
      expect(r.xp).toBe(expected.get(r.player_name)!.xp);
      expect(r.xp_v).toBe(XP_VERSION);
    }
    expect(rows.find((r) => r.player_name === "Alice")!.xp).toBe(100);
    expect(rows.find((r) => r.player_name === "Dave")!.xp).toBe(10);
    const c = career();
    expect(c.Alice).toEqual({ xp: 100, games: 1, shared: 0, xp_v: 1 });
    expect(Object.keys(c)).toEqual(["Alice", "Bob", "Carol", "Dave"]);
  });

  it("cumul sur deux parties ; ré-application idempotente ; retrait puis republication sans double compte", async () => {
    insertReplay("GAME1aaaaaa", G1);
    insertReplay("GAME2aaaaaa", G2);
    await applyReplayStats("GAME1aaaaaa");
    await applyReplayStats("GAME2aaaaaa");
    const once = career();
    const xp2 = xpForMatch(xpPlayersFromDigest(G2.players), { durationS: 600, modeKey: MODE });
    expect(once.Alice.xp).toBe(100 + xp2.get("Alice")!.xp);
    expect(once.Alice.games).toBe(2);
    await applyReplayStats("GAME2aaaaaa"); // déjà agrégée : no-op
    expect(career()).toEqual(once);
    await removeReplayStats("GAME2aaaaaa");
    const after = career();
    expect(after.Alice).toMatchObject({ xp: 100, games: 1 });
    expect(after.Eve).toBeUndefined(); // orphelin supprimé
    await applyReplayStats("GAME2aaaaaa");
    expect(career()).toEqual(
      Object.fromEntries(Object.entries(once).map(([k, v]) => [k, v])),
    );
  });

  it("le flag shared posé par le cron survit à l'ingestion", async () => {
    insertReplay("GAME1aaaaaa", G1);
    insertReplay("GAME2aaaaaa", G2);
    await applyReplayStats("GAME1aaaaaa");
    sqlite.prepare("UPDATE player_career SET shared = 1 WHERE player_name = 'Bob'").run();
    await applyReplayStats("GAME2aaaaaa");
    expect(career().Bob.shared).toBe(1);
    expect((await careerStanding("Bob"))!.shared).toBe(true);
  });

  it("partie personnalisée ×0,5 et partie < 5 min à 0 XP (comptée en parties)", async () => {
    insertReplay("CUSTOMaaaaa", G1, { modeKey: "replayMatchTypeUndef" });
    insertReplay("SHORTaaaaaa", digest(G1.players, 240));
    await applyReplayStats("CUSTOMaaaaa");
    await applyReplayStats("SHORTaaaaaa");
    const c = career();
    expect(c.Alice).toMatchObject({ xp: 50, games: 2 });
    expect(c.Dave).toMatchObject({ xp: 5, games: 2 });
  });

  it("rebuildPlayerStats reconstruit player_career à l'identique (shared conservé)", async () => {
    insertReplay("GAME1aaaaaa", G1);
    insertReplay("GAME2aaaaaa", G2);
    await applyReplayStats("GAME1aaaaaa");
    await applyReplayStats("GAME2aaaaaa");
    sqlite.prepare("UPDATE player_career SET shared = 1 WHERE player_name = 'Carol'").run();
    const before = career();
    sqlite.prepare("UPDATE player_career SET xp = 999999 WHERE player_name = 'Alice'").run();
    sqlite.prepare("INSERT INTO player_career (player_name, xp, games, shared, xp_v, updated_at) VALUES ('Ghost', 5, 1, 0, 1, 'x')").run();
    await rebuildPlayerStats();
    expect(career()).toEqual(before);
  });

  it("backfill : xpForLedgerGame sur les colonnes du registre ≡ valeur écrite à l'ingestion", async () => {
    insertReplay("GAME1aaaaaa", G1);
    insertReplay("GAME2aaaaaa", G2);
    await applyReplayStats("GAME1aaaaaa");
    await applyReplayStats("GAME2aaaaaa");
    const rows = sqlite
      .prepare("SELECT code, player_name, won, mvp, kills, units_lost, impact_pct, duration_s, mode_key, xp FROM replay_player_games")
      .all() as unknown as Array<XpLedgerRow & { code: string; xp: number }>;
    for (const code of ["GAME1aaaaaa", "GAME2aaaaaa"]) {
      const game = rows.filter((r) => r.code === code);
      const recomputed = xpForLedgerGame(game);
      for (const r of game) expect(recomputed.get(r.player_name)!.xp).toBe(r.xp);
    }
  });

  it("lecture du grade : careerStanding / careerStandings (absent ⇒ null)", async () => {
    insertReplay("GAME1aaaaaa", G1);
    await applyReplayStats("GAME1aaaaaa");
    sqlite.prepare("UPDATE player_career SET xp = 11245 WHERE player_name = 'Alice'").run();
    const a = await careerStanding("Alice");
    expect(a).toMatchObject({ tier: "corporalChief", level: 4, xpToNext: 4380, shared: false });
    expect(await careerStanding("Nobody")).toBeNull();
    const many = await careerStandings(["Alice", "Bob", "Nobody"]);
    expect(Object.keys(many).sort()).toEqual(["Alice", "Bob"]);
  });

  it("table player_career absente (avant 0025) : lecture du grade sans erreur", async () => {
    sqlite.exec("DROP TABLE player_career");
    expect(await careerStanding("Alice")).toBeNull();
    expect(await careerStandings(["Alice"])).toEqual({});
  });
});

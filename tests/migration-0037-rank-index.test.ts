import { describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
vi.mock("cloudflare:workers", () => ({ env: {} }));
import { LEADERBOARD_SQL } from "@/lib/player-profile";

// m35-latence (18/12/2026) : migration 0037 = index COUVRANT du classement
// toutes périodes + ANALYZE ciblé. Preuve par EXPLAIN QUERY PLAN sur une
// base SQLite réelle (schéma 0013) : SCAN de la table avant, SCAN USING
// COVERING INDEX après ; strictement additive et idempotente.

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const statements = (sql: string) =>
  sql
    .split("--> statement-breakpoint")
    .map((s) =>
      s
        .split("\n")
        .filter((l) => !l.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);

function baseWithLedger(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const s of statements(read("drizzle/0013_unique_odin.sql"))) db.exec(s);
  const ins = db.prepare(
    "INSERT INTO replay_player_games (code, season, category, player_name, points, started_at, units_by_age) VALUES (?, ?, 'big', ?, ?, ?, ?)",
  );
  for (let i = 0; i < 3000; i += 1) {
    ins.run(`C${i}`, "2026-12", `p${i % 300}`, (i * 37) % 101, "2026-12-01T00:00:00.000Z", "[]");
  }
  return db;
}
const plan = (db: DatabaseSync) =>
  (db.prepare(`EXPLAIN QUERY PLAN ${LEADERBOARD_SQL}`).all() as Array<{ detail: string }>)
    .map((r) => r.detail)
    .join(" | ");
const apply0037 = (db: DatabaseSync) => {
  for (const s of statements(read("drizzle/0037_rank_covering_index.sql"))) db.exec(s);
};

describe("migration 0037 — index couvrant du classement", () => {
  it("strictement additive : CREATE INDEX IF NOT EXISTS + ANALYZE ciblé, rien d'autre", () => {
    const stmts = statements(read("drizzle/0037_rank_covering_index.sql"));
    expect(stmts).toHaveLength(2);
    expect(stmts[0]).toMatch(
      /^CREATE INDEX IF NOT EXISTS `idx_replay_player_games_name_points` ON `replay_player_games` \(`player_name`,`points`\);$/,
    );
    expect(stmts[1]).toMatch(/^ANALYZE `replay_player_games`;$/);
    for (const s of stmts) expect(s).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE|INSERT)\b/i);
  });

  it("EXPLAIN : SCAN table avant → SCAN USING COVERING INDEX après ; résultats identiques", () => {
    const db = baseWithLedger();
    const before = plan(db);
    expect(before).not.toMatch(/COVERING INDEX idx_replay_player_games_name_points/);
    const rowsBefore = db.prepare(LEADERBOARD_SQL).all();
    apply0037(db);
    expect(plan(db)).toMatch(
      /SCAN replay_player_games USING COVERING INDEX idx_replay_player_games_name_points/,
    );
    expect(db.prepare(LEADERBOARD_SQL).all()).toEqual(rowsBefore);
  });

  it("idempotente : rejouable, nombre de lignes inchangé, stats limitées à la table", () => {
    const db = baseWithLedger();
    apply0037(db);
    apply0037(db);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM replay_player_games").get() as { n: number }).n,
    ).toBe(3000);
    const tbls = (
      db.prepare("SELECT DISTINCT tbl FROM sqlite_stat1").all() as Array<{ tbl: string }>
    ).map((r) => r.tbl);
    expect(tbls).toEqual(["replay_player_games"]);
  });

  it("schéma drizzle et script d'application alignés", () => {
    expect(read("db/schema.ts")).toMatch(
      /index\("idx_replay_player_games_name_points"\)\.on\(t\.playerName, t\.points\)/,
    );
    const sh = read("deploy/vps/apply-0037.sh");
    expect(sh).toContain('SQL_FILE="drizzle/0037_rank_covering_index.sql"');
    expect(sh).toContain("ret_backup"); // backup AVANT écriture (lib-backup-retention)
    expect(sh).toContain("instruction inattendue"); // toute autre instruction ⇒ arrêt
    expect(sh).toContain("ws-d1-ecriture.lock");
  });
});

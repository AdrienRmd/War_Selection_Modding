import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 0033 — favoris joueurs + liaison compte ↔ joueur. Routes exercées sur une
// VRAIE base SQLite (node:sqlite, adaptateur D1 minimal) avec la migration
// réelle drizzle/0033 appliquée DEUX fois (idempotence). Pseudo CJK
// « 甜酱、咸酱 » (U+3001 inclus) vérifié de bout en bout : URL, recherche
// LIKE, égalité, stockage, relecture.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
// Le throttle est compilé hors des builds DEV : activé ici (comportement prod).
vi.mock("@/lib/auth-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-server")>()),
  RATE_LIMITS_ENABLED: true,
}));

// node:sqlite (Node ≥ 22.5) — chargé dynamiquement (expérimental).
const { DatabaseSync } = await import("node:sqlite");

import {
  escapeLike,
  namesToImport,
  normalizeSearchQuery,
  parseLocalFavorites,
  playerHref,
  sanitizeNames,
  validPlayerName,
  FAVORITES_MAX,
} from "@/lib/player-favorites";
import * as linkRoute from "@/app/api/me/link/route";
import * as favRoute from "@/app/api/favorites/route";
import * as importRoute from "@/app/api/favorites/import/route";
import * as searchRoute from "@/app/api/players/search/route";

const CJK = "甜酱、咸酱";
const ORIGIN = "http://localhost:8787";
const MIGRATION = readFileSync(
  new URL("../drizzle/0033_player_links_favorites.sql", import.meta.url),
  "utf8",
);

type Sqlite = InstanceType<typeof DatabaseSync>;

/** Adaptateur D1 minimal (prepare/bind/first/all/run + batch transactionnel). */
function d1(db: Sqlite) {
  const stmt = (sql: string, params: unknown[] = []) => ({
    bind: (...args: unknown[]) => stmt(sql, args),
    first: async () => (db.prepare(sql).get(...(params as never[])) as unknown) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(params as never[])) as unknown[] }),
    run: async () => {
      const r = db.prepare(sql).run(...(params as never[]));
      return { meta: { changes: Number(r.changes) } };
    },
    _exec: () => db.prepare(sql).run(...(params as never[])),
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (stmts: ReturnType<typeof stmt>[]) => {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => ({ meta: { changes: Number(s._exec().changes) } }));
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

function applyMigration(db: Sqlite) {
  for (const part of MIGRATION.split("--> statement-breakpoint")) {
    const sql = part
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim();
    if (sql) db.exec(sql);
  }
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

let db: Sqlite;
function setup({ migrate = true } = {}) {
  db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (id text PRIMARY KEY NOT NULL, email text NOT NULL, display_name text NOT NULL,
      password_hash text NOT NULL, created_at integer NOT NULL, avatar_key text, avatar_type text,
      locale text, role text DEFAULT 'member' NOT NULL);
    CREATE TABLE sessions (token_hash text PRIMARY KEY NOT NULL, user_id text NOT NULL,
      expires_at integer NOT NULL, created_at integer NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE cascade);
    CREATE TABLE auth_attempts (attempt_key text PRIMARY KEY NOT NULL, window_start integer NOT NULL, count integer NOT NULL);
    CREATE TABLE player_career (player_name text PRIMARY KEY NOT NULL, xp integer DEFAULT 0 NOT NULL,
      games integer DEFAULT 0 NOT NULL, shared integer DEFAULT 0 NOT NULL, xp_v integer DEFAULT 0 NOT NULL,
      updated_at text NOT NULL);
  `);
  const players: [string, number][] = [
    [CJK, 126],
    ["甜酱", 3],
    ["咸酱大王", 9],
    ["a_b", 5],
    ["axb", 50],
    ["100%Man", 7],
    ["Alpha", 40],
  ];
  for (const [n, g] of players)
    db.prepare(
      "INSERT INTO player_career (player_name, xp, games, updated_at) VALUES (?, ?, ?, 'x')",
    ).run(n, g * 10, g);
  for (const [id, token] of [
    ["user-a", "token-a"],
    ["user-b", "token-b"],
  ]) {
    db.prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, '', 0)",
    ).run(id, `${id}@t.test`, id);
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?, 0)").run(sha256(token), id, Date.now() + 1e9);
  }
  if (migrate) {
    applyMigration(db);
    applyMigration(db); // idempotence : second passage sans erreur
  }
  envStub.DB = d1(db);
  envStub.BUCKET = {};
}

function req(
  method: string,
  path: string,
  { token, body, origin = ORIGIN }: { token?: string; body?: unknown; origin?: string | null } = {},
) {
  const headers: Record<string, string> = {};
  if (token) headers.cookie = `atlas_session=${token}`;
  if (origin) headers.origin = origin;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const read = async (res: Response) => ({
  status: res.status,
  body: (await res.json()) as Record<string, unknown>,
});

/* ------------------------------------------------------------------ */

describe("player-favorites — pur", () => {
  it("garde le nom CJK INTACT (aucune normalisation)", () => {
    expect(validPlayerName(CJK)).toBe(CJK);
    expect(Buffer.from(validPlayerName(CJK)!, "utf8").toString("hex")).toBe(
      "e7949ce985b1e38081e592b8e985b1",
    );
    expect(validPlayerName(" a ")).toBe(" a "); // pas de trim de l'identité
    expect(validPlayerName("")).toBeNull();
    expect(validPlayerName("   ")).toBeNull();
    expect(validPlayerName("a\u0000b")).toBeNull();
    expect(validPlayerName("x".repeat(41))).toBeNull();
    expect(validPlayerName("酱".repeat(40))).toBe("酱".repeat(40));
    expect(validPlayerName(42)).toBeNull();
  });
  it("URL de fiche : un seul encodage, décodage → même nom", () => {
    const href = playerHref(CJK);
    expect(href).toBe("/player/%E7%94%9C%E9%85%B1%E3%80%81%E5%92%B8%E9%85%B1");
    expect(decodeURIComponent(href.slice("/player/".length))).toBe(CJK);
    expect(playerHref("100%Man")).toBe("/player/100%25Man");
  });
  it("requête de recherche rognée, bornée, contrôles retirés", () => {
    expect(normalizeSearchQuery(`  ${CJK} `)).toBe(CJK);
    expect(normalizeSearchQuery("a\u0001b\u0002")).toBe("ab");
    expect([...normalizeSearchQuery("酱".repeat(60))].length).toBe(40);
    expect(normalizeSearchQuery(null)).toBe("");
  });
  it("échappe %, _ et \\ pour LIKE", () => {
    expect(escapeLike("a_b%c\\d")).toBe("a\\_b\\%c\\\\d");
  });
  it("liste locale : JSON corrompu → [], doublons/invalides retirés, plafond", () => {
    expect(parseLocalFavorites("{oops")).toEqual([]);
    expect(parseLocalFavorites(JSON.stringify([CJK, CJK, "", 3, "Alpha"]))).toEqual([CJK, "Alpha"]);
    expect(sanitizeNames(Array.from({ length: 300 }, (_, i) => `p${i}`)).length).toBe(
      FAVORITES_MAX,
    );
  });
  it("fusion : le serveur prime, pas de doublon, place restante respectée", () => {
    expect(namesToImport(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
    expect(namesToImport(["a", "b"], ["x", "y"], 3)).toEqual(["a"]);
  });
});

describe("GET /api/players/search", () => {
  beforeEach(() => setup());
  it("trouve le pseudo CJK (égalité d'abord, puis préfixe)", async () => {
    const q = encodeURIComponent(CJK);
    const { status, body } = await read(
      await searchRoute.GET(req("GET", `/api/players/search?q=${q}`)),
    );
    expect(status).toBe(200);
    expect((body.items as { name: string }[])[0]).toEqual({ name: CJK, games: 126, xp: 1260 });
    const partial = await read(
      await searchRoute.GET(req("GET", `/api/players/search?q=${encodeURIComponent("甜酱")}`)),
    );
    // « 甜酱 » exact d'abord, puis le préfixe « 甜酱、咸酱 ».
    expect((partial.body.items as { name: string }[]).map((p) => p.name)).toEqual(["甜酱", CJK]);
    const mid = await read(
      await searchRoute.GET(req("GET", `/api/players/search?q=${encodeURIComponent("、咸")}`)),
    );
    expect((mid.body.items as { name: string }[]).map((p) => p.name)).toEqual([CJK]);
  });
  it("_ et % sont littéraux (pas de joker)", async () => {
    const r = await read(await searchRoute.GET(req("GET", "/api/players/search?q=a_b")));
    expect((r.body.items as { name: string }[]).map((p) => p.name)).toEqual(["a_b"]);
    const p = await read(await searchRoute.GET(req("GET", "/api/players/search?q=0%25M")));
    expect((p.body.items as { name: string }[]).map((x) => x.name)).toEqual(["100%Man"]);
  });
  it("requête vide → liste vide", async () => {
    const r = await read(await searchRoute.GET(req("GET", "/api/players/search?q=%20")));
    expect(r.body.items).toEqual([]);
  });
});

describe("/api/me/link", () => {
  beforeEach(() => setup());
  it("anonyme → 401 (lecture comme écriture)", async () => {
    expect((await linkRoute.GET(req("GET", "/api/me/link"))).status).toBe(401);
    expect(
      (await linkRoute.PUT(req("PUT", "/api/me/link", { body: { player: CJK } }))).status,
    ).toBe(401);
  });
  it("lie le pseudo CJK, le relit octet pour octet, remplace puis délie", async () => {
    const put = await read(
      await linkRoute.PUT(req("PUT", "/api/me/link", { token: "token-a", body: { player: CJK } })),
    );
    expect(put.status).toBe(200);
    const stored = db
      .prepare("SELECT hex(player_name) AS h FROM user_player_links WHERE user_id = 'user-a'")
      .get() as { h: string };
    expect(stored.h).toBe("E7949CE985B1E38081E592B8E985B1");
    const get = await read(await linkRoute.GET(req("GET", "/api/me/link", { token: "token-a" })));
    expect(get.body.player).toEqual({ name: CJK, games: 126, xp: 1260 });
    // Remplacement : toujours UNE ligne pour le compte.
    await linkRoute.PUT(
      req("PUT", "/api/me/link", { token: "token-a", body: { player: "Alpha" } }),
    );
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM user_player_links").get() as { n: number }).n,
    ).toBe(1);
    const del = await linkRoute.DELETE(req("DELETE", "/api/me/link", { token: "token-a" }));
    expect(del.status).toBe(200);
    expect(
      (await read(await linkRoute.GET(req("GET", "/api/me/link", { token: "token-a" })))).body
        .player,
    ).toBeNull();
  });
  it("joueur inconnu → 404, nom invalide → 400, origine étrangère → 403", async () => {
    const unknown = await read(
      await linkRoute.PUT(
        req("PUT", "/api/me/link", { token: "token-a", body: { player: "甜酱、咸" } }),
      ),
    );
    expect(unknown).toMatchObject({ status: 404, body: { code: "unknown_player" } });
    expect(
      (await linkRoute.PUT(req("PUT", "/api/me/link", { token: "token-a", body: { player: "" } })))
        .status,
    ).toBe(400);
    expect(
      (await linkRoute.PUT(req("PUT", "/api/me/link", { token: "token-a", body: "x" }))).status,
    ).toBe(400);
    const csrf = await linkRoute.PUT(
      req("PUT", "/api/me/link", {
        token: "token-a",
        body: { player: CJK },
        origin: "https://evil.test",
      }),
    );
    expect(csrf.status).toBe(403);
    expect(db.prepare("SELECT COUNT(*) AS n FROM user_player_links").get()).toEqual({ n: 0 });
  });
  it("isolation : la liaison de A n'est jamais visible par B", async () => {
    await linkRoute.PUT(req("PUT", "/api/me/link", { token: "token-a", body: { player: CJK } }));
    const b = await read(await linkRoute.GET(req("GET", "/api/me/link", { token: "token-b" })));
    expect(b.body.player).toBeNull();
    // Un userId fourni dans le corps est ignoré (la session fait foi).
    await linkRoute.PUT(
      req("PUT", "/api/me/link", { token: "token-b", body: { player: "Alpha", userId: "user-a" } }),
    );
    const a = await read(await linkRoute.GET(req("GET", "/api/me/link", { token: "token-a" })));
    expect((a.body.player as { name: string }).name).toBe(CJK);
  });
});

describe("/api/favorites", () => {
  beforeEach(() => setup());
  it("ajoute (sans doublon), liste, retire — CJK intact", async () => {
    const add = await read(
      await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }),
      ),
    );
    expect(add).toMatchObject({ status: 200, body: { result: "added" } });
    const again = await read(
      await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }),
      ),
    );
    expect(again.body.result).toBe("exists");
    await favRoute.POST(
      req("POST", "/api/favorites", { token: "token-a", body: { player: "Alpha" } }),
    );
    const list = await read(await favRoute.GET(req("GET", "/api/favorites", { token: "token-a" })));
    expect((list.body.items as { name: string }[]).map((i) => i.name).sort()).toEqual(
      ["Alpha", CJK].sort(),
    );
    const del = await read(
      await favRoute.DELETE(
        req("DELETE", "/api/favorites", { token: "token-a", body: { player: CJK } }),
      ),
    );
    expect(del.body.removed).toBe(true);
    const after = await read(
      await favRoute.GET(req("GET", "/api/favorites", { token: "token-a" })),
    );
    expect((after.body.items as { name: string }[]).map((i) => i.name)).toEqual(["Alpha"]);
  });
  it("favoris privés : B ne voit ni ne retire ceux de A ; anonyme → 401", async () => {
    await favRoute.POST(req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }));
    const b = await read(await favRoute.GET(req("GET", "/api/favorites", { token: "token-b" })));
    expect(b.body.items).toEqual([]);
    const bDel = await read(
      await favRoute.DELETE(
        req("DELETE", "/api/favorites", { token: "token-b", body: { player: CJK } }),
      ),
    );
    expect(bDel.body.removed).toBe(false);
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM user_player_favorites WHERE user_id = 'user-a'").get(),
    ).toEqual({ n: 1 });
    expect((await favRoute.GET(req("GET", "/api/favorites"))).status).toBe(401);
    expect((await favRoute.GET(req("GET", "/api/favorites", { token: "forged" }))).status).toBe(
      401,
    );
  });
  it("joueur inconnu → 404 ; plafond 200 → 409", async () => {
    const r = await read(
      await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: "nobody" } }),
      ),
    );
    expect(r).toMatchObject({ status: 404, body: { code: "unknown_player" } });
    const ins = db.prepare("INSERT INTO user_player_favorites VALUES ('user-a', ?, 0)");
    for (let i = 0; i < FAVORITES_MAX; i++) ins.run(`filler-${i}`);
    const full = await read(
      await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }),
      ),
    );
    expect(full).toMatchObject({ status: 409, body: { code: "favorites_full" } });
  });
  it("budget : 60 mutations/min/compte puis 429 + Retry-After", async () => {
    for (let i = 0; i < 60; i++) {
      const res = await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: "Alpha" } }),
      );
      expect(res.status).toBe(200);
    }
    const limited = await favRoute.POST(
      req("POST", "/api/favorites", { token: "token-a", body: { player: "Alpha" } }),
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    // Le budget est par compte : B n'est pas affecté.
    expect(
      (
        await favRoute.POST(
          req("POST", "/api/favorites", { token: "token-b", body: { player: "Alpha" } }),
        )
      ).status,
    ).toBe(200);
  });
  it("suppression du compte : cascade FK sur liaison et favoris", async () => {
    await favRoute.POST(req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }));
    await linkRoute.PUT(req("PUT", "/api/me/link", { token: "token-a", body: { player: CJK } }));
    db.prepare("DELETE FROM sessions WHERE user_id = 'user-a'").run();
    db.prepare("DELETE FROM users WHERE id = 'user-a'").run();
    expect(db.prepare("SELECT COUNT(*) AS n FROM user_player_favorites").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM user_player_links").get()).toEqual({ n: 0 });
  });
});

describe("POST /api/favorites/import (localStorage → compte)", () => {
  beforeEach(() => setup());
  it("fusionne sans doublon, ignore inconnus/invalides, le serveur prime", async () => {
    await favRoute.POST(
      req("POST", "/api/favorites", { token: "token-a", body: { player: "Alpha" } }),
    );
    const r = await read(
      await importRoute.POST(
        req("POST", "/api/favorites/import", {
          token: "token-a",
          body: { players: [CJK, "Alpha", "nobody", "", CJK, 12, "a_b"] },
        }),
      ),
    );
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(2);
    const names = (r.body.items as { name: string }[]).map((i) => i.name);
    expect(names.sort()).toEqual(["Alpha", CJK, "a_b"].sort());
    // Rejouer l'import ne crée aucun doublon.
    const again = await read(
      await importRoute.POST(
        req("POST", "/api/favorites/import", { token: "token-a", body: { players: [CJK] } }),
      ),
    );
    expect(again.body.imported).toBe(0);
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM user_player_favorites WHERE user_id = 'user-a'").get(),
    ).toEqual({ n: 3 });
  });
  it("corps invalide → 400 ; > 200 noms → 400", async () => {
    expect(
      (
        await importRoute.POST(
          req("POST", "/api/favorites/import", { token: "token-a", body: { players: "x" } }),
        )
      ).status,
    ).toBe(400);
    const many = Array.from({ length: 201 }, (_, i) => `p${i}`);
    expect(
      (
        await importRoute.POST(
          req("POST", "/api/favorites/import", { token: "token-a", body: { players: many } }),
        )
      ).status,
    ).toBe(400);
  });
});

describe("migration 0033 non appliquée (code déployé avant apply-0033)", () => {
  beforeEach(() => setup({ migrate: false }));
  it("lectures vides, écritures 503 migration_pending", async () => {
    expect(
      (await read(await favRoute.GET(req("GET", "/api/favorites", { token: "token-a" })))).body
        .items,
    ).toEqual([]);
    expect(
      (await read(await linkRoute.GET(req("GET", "/api/me/link", { token: "token-a" })))).body
        .player,
    ).toBeNull();
    const w = await read(
      await favRoute.POST(
        req("POST", "/api/favorites", { token: "token-a", body: { player: CJK } }),
      ),
    );
    expect(w).toMatchObject({ status: 503, body: { code: "migration_pending" } });
  });
});

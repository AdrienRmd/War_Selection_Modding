import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Votes communautaires + « À la une » (mission 09/12/2026, migration 0022).
// D1 = VRAI SQLite en mémoire avec TOUTES les migrations drizzle (0022
// comprise : table votes + UNIQUE + creators.featured_rank). RATE_LIMITS
// forcé (comportement production). Couvre aussi la non-régression du bug de
// vocabulaire published/approved de lib/creators-server.ts, sur le vrai SQL.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
// Catalogue éditorial retiré du site le 16/12/2026 (lib/catalog-exposure.ts) :
// cette suite couvre le chemin « seeds exposés », conservé dormant et
// réactivable — interrupteurs forcés à true. L'état réel (tout à false)
// est couvert par tests/catalog-exposure.test.ts.
vi.mock("@/lib/catalog-exposure", () => ({
  COLLECTED_MAPS_PUBLIC: true,
  SEED_MODS_PUBLIC: true,
  STALINGRAD_FEATURE_PUBLIC: true,
}));
vi.mock("@/lib/auth-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-server")>()),
  RATE_LIMITS_ENABLED: true,
}));

import { PUT, DELETE } from "@/app/api/votes/[type]/[id]/route";
import { PATCH as featuredPatch } from "@/app/api/creators/featured/route";
import { DELETE as creatorDelete } from "@/app/api/creators/[id]/route";
import { DELETE as accountDelete } from "@/app/api/account/route";
import { PATCH as applicationsPatch } from "@/app/api/creators/applications/route";
import { createSession } from "@/lib/auth-server";
import {
  claimableItems,
  creatorProfile,
  listPublishedCreators,
  orderCreatorCards,
} from "@/lib/creators-server";
import { listMods } from "@/lib/mod-server";
import { seedMods } from "@/lib/mod-seeds";
import { collectionSeed } from "@/lib/collection";
import { approvedMaps } from "@/lib/atlas-server";
import { voteSummary, VOTE_BUDGET } from "@/lib/votes";

/* ------------------------------------------------------------------ */
/* D1 réel                                                             */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

/** Journal des requêtes : sert à prouver « 2 requêtes max » par agrégat. */
const queries: string[] = [];

function d1(db: DatabaseSync) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        args = values.map((v) => (v === undefined ? null : v));
        return stmt;
      },
      async first<T>() {
        queries.push(sql);
        return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
      },
      async all<T>() {
        queries.push(sql);
        return { results: db.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        queries.push(sql);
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
      const out: Array<{ meta: { changes: number } }> = [];
      try {
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return out;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Données                                                             */

const ORIGIN = "http://localhost:8787";
const ALICE = "11111111-1111-4111-8111-111111111111"; // créatrice (profil publié)
const BOB = "22222222-2222-4222-8222-222222222222"; // votant
const CAROL = "33333333-3333-4333-8333-333333333333"; // votante
const C_ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // profil candidature (user_id = ALICE)
const C_BANNER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // ligne bannière (user_id NULL)
const C_PENDING = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // candidature en attente
const C_OLD = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // publié, plus ancien
const SEED = seedMods[0].id;

let sqlite: DatabaseSync;

function insertUser(id: string, name: string, email = `${name.toLowerCase()}@sites.test`) {
  sqlite
    .prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at, discord_id) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(id, email, name, "x", 1, `d-${id.slice(0, 4)}`);
}

function insertCreator(id: string, name: string, userId: string | null, status: string, created: string, position = 0) {
  sqlite
    .prepare(
      "INSERT INTO creators (id, name, role, position, created_at, user_id, bio, status) VALUES (?, ?, '', ?, ?, ?, '', ?)",
    )
    .run(id, name, position, created, userId, status);
}

function insertMap(id: string, owner: string, status: string) {
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, reviewed_at) VALUES (?, ?, 'A', ?, 's', 'd', 'r1', 8, 'pvp', '', ?, '', '', 0, '', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(id, owner, `Carte ${id}`, status);
}

function insertMod(id: string, owner: string | null, status: string) {
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, created_at, updated_at) VALUES (?, ?, 'community', ?, ?, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(id, owner, JSON.stringify({ title: `Mod ${id}` }), status);
}

const voteRows = () =>
  sqlite.prepare("SELECT target_type, target_id, user_id FROM votes ORDER BY target_type, target_id, user_id").all() as Array<
    Record<string, string>
  >;

function as(user: { userId: string; email: string } | null) {
  getChatGPTUser.mockResolvedValue(user as never);
}
const bob = { userId: BOB, email: "bob@sites.test" };
const carol = { userId: CAROL, email: "carol@sites.test" };
const alice = { userId: ALICE, email: "alice@sites.test" };
const admin = { userId: "admin", email: "admin@sites.test" };

function voteReq(method: "PUT" | "DELETE", type: string, id: string, origin = ORIGIN) {
  const req = new Request(`${ORIGIN}/api/votes/${type}/${id}`, { method, headers: { Origin: origin } });
  const ctx = { params: Promise.resolve({ type, id }) };
  return method === "PUT" ? PUT(req, ctx) : DELETE(req, ctx);
}

beforeEach(() => {
  queries.length = 0;
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    ADMIN_EMAILS: "admin@sites.test",
  });
  insertUser(ALICE, "Alice");
  insertUser(BOB, "Bob");
  insertUser(CAROL, "Carol");
  insertCreator(C_OLD, "Old", null, "published", "2026-11-01T00:00:00Z", 1);
  insertCreator(C_BANNER, "Banner", null, "published", "2026-11-02T00:00:00Z", 2);
  insertCreator(C_ALICE, "AliceCreator", ALICE, "published", "2026-11-03T00:00:00Z");
  insertCreator(C_PENDING, "Pending", CAROL, "pending", "2026-11-04T00:00:00Z");
  insertMap("map-alice", ALICE, "approved");
  insertMap("map-pending", ALICE, "pending");
  insertMap("map-bob", BOB, "approved");
  insertMod("mod-alice", ALICE, "approved");
  insertMod("mod-pending", ALICE, "pending");
  as(null);
});

/* ------------------------------------------------------------------ */

describe("migration 0022", () => {
  it("crée votes (UNIQUE + index user) et creators.featured_rank NULL par défaut", () => {
    const idx = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'votes' ORDER BY name")
      .all() as Array<{ name: string }>;
    expect(idx.map((i) => i.name)).toEqual(
      expect.arrayContaining(["idx_votes_unique", "idx_votes_user"]),
    );
    // Pas d'index (target_type, target_id) séparé : le UNIQUE le couvre.
    expect(idx.filter((i) => !i.name.startsWith("sqlite_autoindex"))).toHaveLength(2);
    expect(sqlite.prepare("SELECT featured_rank FROM creators WHERE id = ?").get(C_OLD)).toEqual({
      featured_rank: null,
    });
  });
});

describe("PUT/DELETE /api/votes/[type]/[id]", () => {
  it("401 sans session, 403 sans Origin (CSRF), 404 type ou id invalide", async () => {
    expect((await voteReq("PUT", "creator", C_ALICE)).status).toBe(401);
    as(bob);
    expect((await voteReq("PUT", "creator", C_ALICE, "https://evil.test")).status).toBe(403);
    expect((await voteReq("PUT", "user", C_ALICE)).status).toBe(404);
    expect((await voteReq("PUT", "creator", "../etc")).status).toBe(404);
    expect(voteRows()).toEqual([]);
  });

  it("PUT idempotent : double-clic → 200 deux fois, un seul vote, jamais 409", async () => {
    as(bob);
    const a = await voteReq("PUT", "creator", C_ALICE);
    const b = await voteReq("PUT", "creator", C_ALICE);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.json()).toEqual({ voted: true, count: 1 });
    expect(await b.json()).toEqual({ voted: true, count: 1 });
    as(carol);
    expect(await (await voteReq("PUT", "creator", C_ALICE)).json()).toEqual({ voted: true, count: 2 });
    expect(voteRows()).toHaveLength(2);
  });

  it("DELETE idempotent : retrait puis re-retrait → 200 { voted:false }", async () => {
    as(bob);
    await voteReq("PUT", "map", "map-alice");
    const a = await voteReq("DELETE", "map", "map-alice");
    const b = await voteReq("DELETE", "map", "map-alice");
    expect(await a.json()).toEqual({ voted: false, count: 0 });
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ voted: false, count: 0 });
  });

  it("refuse le vote pour soi-même (403) : profil, carte, mod", async () => {
    as(alice);
    expect((await voteReq("PUT", "creator", C_ALICE)).status).toBe(403);
    expect((await voteReq("PUT", "map", "map-alice")).status).toBe(403);
    expect((await voteReq("PUT", "mod", "mod-alice")).status).toBe(403);
    expect(voteRows()).toEqual([]);
    // … mais pas pour le contenu des autres.
    expect((await voteReq("PUT", "map", "map-bob")).status).toBe(200);
  });

  it("valide la cible : créateur publié, carte approved, mod seed ou approuvé", async () => {
    as(bob);
    expect((await voteReq("PUT", "creator", C_PENDING)).status).toBe(404);
    expect((await voteReq("PUT", "creator", C_BANNER)).status).toBe(200);
    expect((await voteReq("PUT", "map", "map-pending")).status).toBe(404);
    expect((await voteReq("PUT", "map", "map-alice")).status).toBe(200);
    expect((await voteReq("PUT", "mod", "mod-pending")).status).toBe(404);
    expect((await voteReq("PUT", "mod", "mod-alice")).status).toBe(200);
    // Les 23 mods de base vivent dans le code (seedMods), pas en base.
    expect((await voteReq("PUT", "mod", SEED)).status).toBe(200);
    expect((await voteReq("PUT", "mod", "mod-inconnu")).status).toBe(404);
    // Une ligne community_mods non approuvée MASQUE son seed (règle rawMod).
    insertMod(seedMods[1].id, null, "withdrawn");
    expect((await voteReq("PUT", "mod", seedMods[1].id)).status).toBe(404);
  });

  it(`rate-limit : ${VOTE_BUDGET.limit} actions/min puis 429 + Retry-After`, async () => {
    as(bob);
    for (let i = 0; i < VOTE_BUDGET.limit; i++) {
      const r = await voteReq(i % 2 ? "DELETE" : "PUT", "map", "map-alice");
      expect(r.status).toBe(200);
    }
    const blocked = await voteReq("PUT", "map", "map-alice");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    // Budget par compte : un autre votant n'est pas affecté.
    as(carol);
    expect((await voteReq("PUT", "map", "map-alice")).status).toBe(200);
  });
});

describe("agrégats — 2 requêtes max, jamais la liste des votants", () => {
  it("voteSummary : compteurs GROUP BY + état du lecteur en 2 requêtes", async () => {
    as(bob);
    await voteReq("PUT", "creator", C_ALICE);
    await voteReq("PUT", "creator", C_OLD);
    as(carol);
    await voteReq("PUT", "creator", C_ALICE);
    queries.length = 0;
    const s = await voteSummary("creator", BOB);
    expect(queries.filter((q) => q.includes("FROM votes"))).toHaveLength(2);
    expect(Object.fromEntries(s.counts)).toEqual({ [C_ALICE]: 2, [C_OLD]: 1 });
    expect([...s.voted].sort()).toEqual([C_ALICE, C_OLD].sort());
    // Anonyme : une seule requête (pas d'état lecteur).
    queries.length = 0;
    const anon = await voteSummary("creator", null);
    expect(queries.filter((q) => q.includes("FROM votes"))).toHaveLength(1);
    expect(anon.voted.size).toBe(0);
  });

  it("/createurs : 2 requêtes votes pour toute la page ; ordre à la une puis votes", async () => {
    as(bob);
    await voteReq("PUT", "creator", C_ALICE);
    as(carol);
    await voteReq("PUT", "creator", C_ALICE);
    await voteReq("PUT", "creator", C_BANNER);
    queries.length = 0;
    const cards = await listPublishedCreators(CAROL);
    expect(queries.filter((q) => q.includes("FROM votes"))).toHaveLength(2);
    const alice = cards.find((c) => c.id === C_ALICE)!;
    expect(alice).toMatchObject({ votes: 2, voted: true, featuredRank: null });
    expect(cards.find((c) => c.id === C_OLD)).toMatchObject({ votes: 0, voted: false });
    // Aucune trace des votants dans la carte publique.
    expect(JSON.stringify(cards)).not.toContain(BOB);

    let { featured, others } = orderCreatorCards(cards);
    expect(featured).toEqual([]);
    // votes DESC ; égalité (Old 0) → ordre historique (position, created_at).
    expect(others.map((c) => c.id)).toEqual([C_ALICE, C_BANNER, C_OLD]);

    sqlite.prepare("UPDATE creators SET featured_rank = 2 WHERE id = ?").run(C_ALICE);
    sqlite.prepare("UPDATE creators SET featured_rank = 1 WHERE id = ?").run(C_OLD);
    ({ featured, others } = orderCreatorCards(await listPublishedCreators(null)));
    expect(featured.map((c) => c.id)).toEqual([C_OLD, C_ALICE]);
    expect(others.map((c) => c.id)).toEqual([C_BANNER]);
  });

  it("votes orphelins tolérés : une cible invisible n'apparaît jamais", async () => {
    sqlite
      .prepare("INSERT INTO votes (id, target_type, target_id, user_id, created_at) VALUES ('v1', 'creator', ?, ?, 'x')")
      .run(C_PENDING, BOB);
    const cards = await listPublishedCreators(BOB);
    expect(cards.map((c) => c.id)).not.toContain(C_PENDING);
  });

  it("/mods : votes + voted + mine, ordre par défaut inchangé", async () => {
    const before = (await listMods(BOB, false)).map((m) => m.id);
    as(bob);
    await voteReq("PUT", "mod", SEED);
    await voteReq("PUT", "mod", "mod-alice");
    as(carol);
    await voteReq("PUT", "mod", SEED);
    const list = await listMods(BOB, false);
    expect(list.map((m) => m.id)).toEqual(before);
    expect(list.find((m) => m.id === SEED)).toMatchObject({ votes: 2, voted: true, mine: false });
    expect(list.find((m) => m.id === "mod-alice")).toMatchObject({ votes: 1, voted: true });
    expect((await listMods(ALICE, false)).find((m) => m.id === "mod-alice")?.mine).toBe(true);
    // Listing de gestion : pas d'agrégat.
    expect((await listMods(ALICE, false, true))[0]).not.toHaveProperty("votes");
  });

  it("/maps : compteurs restreints à la page, mine calculé sans exposer owner_id", async () => {
    as(bob);
    await voteReq("PUT", "map", "map-alice");
    const page = await approvedMaps(0, ALICE);
    const m = page.items.find((x) => x.id === "map-alice")!;
    expect(m).toMatchObject({ votes: 1, voted: false, mine: true });
    expect(m).not.toHaveProperty("owner_id");
  });
});

describe("purges RGPD", () => {
  it("suppression de compte : tous les votes du compte sont effacés", async () => {
    as(bob);
    await voteReq("PUT", "creator", C_ALICE);
    await voteReq("PUT", "map", "map-alice");
    as(carol);
    await voteReq("PUT", "creator", C_ALICE);
    const token = await createSession(BOB);
    const r = await accountDelete(
      new Request(`${ORIGIN}/api/account`, {
        method: "DELETE",
        headers: { Origin: ORIGIN, "content-type": "application/json", cookie: `atlas_session=${token}` },
        body: JSON.stringify({ confirm: "Bob" }),
      }),
    );
    expect(r.status).toBe(200);
    expect(voteRows().map((v) => v.user_id)).toEqual([CAROL]);
  });

  it("suppression admin d'un créateur : votes ciblant ce créateur purgés", async () => {
    as(bob);
    await voteReq("PUT", "creator", C_BANNER);
    await voteReq("PUT", "creator", C_ALICE);
    as(admin);
    const r = await creatorDelete(
      new Request(`${ORIGIN}/api/creators/${C_BANNER}`, { method: "DELETE", headers: { Origin: ORIGIN } }),
      { params: Promise.resolve({ id: C_BANNER }) },
    );
    expect(r.status).toBe(200);
    expect(voteRows().map((v) => v.target_id)).toEqual([C_ALICE]);
  });

  it("retrait admin (withdraw) : votes purgés et mise en avant effacée", async () => {
    sqlite.prepare("UPDATE creators SET featured_rank = 1 WHERE id = ?").run(C_ALICE);
    as(bob);
    await voteReq("PUT", "creator", C_ALICE);
    as(admin);
    const r = await applicationsPatch(
      new Request(`${ORIGIN}/api/creators/applications`, {
        method: "PATCH",
        headers: { Origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ id: C_ALICE, action: "withdraw" }),
      }),
    );
    expect(r.status).toBe(200);
    expect(voteRows()).toEqual([]);
    expect(sqlite.prepare("SELECT featured_rank FROM creators WHERE id = ?").get(C_ALICE)).toEqual({
      featured_rank: null,
    });
  });
});

describe("PATCH /api/creators/featured — admin", () => {
  const patch = (body: unknown) =>
    featuredPatch(
      new Request(`${ORIGIN}/api/creators/featured`, {
        method: "PATCH",
        headers: { Origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it("401 anonyme, 403 non-admin, 400 action inconnue, 404 non publié", async () => {
    expect((await patch({ id: C_ALICE, action: "feature" })).status).toBe(401);
    as(bob);
    expect((await patch({ id: C_ALICE, action: "feature" })).status).toBe(403);
    as(admin);
    expect((await patch({ id: C_ALICE, action: "pin" })).status).toBe(400);
    expect((await patch({ id: C_PENDING, action: "feature" })).status).toBe(404);
  });

  it("feature → rang suivant ; up/down permutent ; unfeature → NULL", async () => {
    as(admin);
    await patch({ id: C_BANNER, action: "feature" });
    let d = (await (await patch({ id: C_ALICE, action: "feature" })).json()) as {
      featured: Array<{ id: string; rank: number }>;
    };
    expect(d.featured).toEqual([
      { id: C_BANNER, rank: 1 },
      { id: C_ALICE, rank: 2 },
    ]);
    // Re-feature : idempotent (rang conservé).
    d = await (await patch({ id: C_ALICE, action: "feature" })).json();
    expect(d.featured.map((f) => f.id)).toEqual([C_BANNER, C_ALICE]);
    d = await (await patch({ id: C_ALICE, action: "up" })).json();
    expect(d.featured).toEqual([
      { id: C_ALICE, rank: 1 },
      { id: C_BANNER, rank: 2 },
    ]);
    // Bord : monter le premier ne change rien.
    d = await (await patch({ id: C_ALICE, action: "up" })).json();
    expect(d.featured.map((f) => f.id)).toEqual([C_ALICE, C_BANNER]);
    d = await (await patch({ id: C_ALICE, action: "unfeature" })).json();
    expect(d.featured).toEqual([{ id: C_BANNER, rank: 2 }]);
    // La bannière d'accueil (position) n'est pas touchée.
    expect(sqlite.prepare("SELECT position FROM creators WHERE id = ?").get(C_BANNER)).toEqual({ position: 2 });
  });
});

describe("non-régression — vocabulaire 'approved' des cartes/mods (bug « 0 cartes · 0 mods »)", () => {
  it("l'annuaire compte les cartes/mods APPROUVÉS du compte créateur (SQL réel)", async () => {
    const card = (await listPublishedCreators(null)).find((c) => c.id === C_ALICE)!;
    // map-alice + mod-alice approuvés ; map-pending / mod-pending ignorés.
    expect(card.mapsCount).toBe(1);
    expect(card.modsCount).toBe(1);
  });

  it("le profil liste les associations automatiques et manuelles (seed inclus)", async () => {
    sqlite
      .prepare("INSERT INTO creator_items (id, creator_id, kind, item_id, position, created_at) VALUES ('i1', ?, 'map', 'map-bob', 0, 'x'), ('i2', ?, 'mod', ?, 1, 'x')")
      .run(C_ALICE, C_ALICE, SEED);
    const p = (await creatorProfile(C_ALICE, { id: null, admin: false }))!;
    expect(p.autoMaps.map((m) => m.id)).toEqual(["map-alice"]);
    expect(p.autoMods.map((m) => m.id)).toEqual(["mod-alice"]);
    expect(p.manualMaps.map((m) => m.id)).toEqual(["map-bob"]);
    expect(p.manualMods.map((m) => m.id)).toEqual([SEED]);
    // Grille vitrine du profil (createurs-ui) : date de dépôt + couverture.
    for (const m of [...p.autoMaps, ...p.manualMaps]) {
      expect(typeof m.createdAt).toBe("string");
      expect(typeof m.hasCover).toBe("boolean");
    }
    expect(p.mapsCount).toBe(2);
    expect(p.modsCount).toBe(2);
  });

  it("claimableItems : cartes et mods approuvés uniquement", async () => {
    const c = await claimableItems(null);
    expect(c.maps.map((m) => m.id).sort()).toEqual(["map-alice", "map-bob"]);
    expect(c.mods.map((m) => m.id)).toEqual(["mod-alice"]);
  });

  it("aucune requête maps/community_mods de lib/creators-server n'utilise 'published'", () => {
    const src = readFileSync(join(process.cwd(), "lib/creators-server.ts"), "utf8");
    const offending = src
      .split("\n")
      .filter((line) => /FROM (maps|community_mods)\b/.test(line) && line.includes("'published'"));
    expect(offending).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Mission likes (12/12/2026) — cartes de la collection publiques       */
/* votables (seeds + override featured_maps, cf. lib/votes.ts).        */

describe("PUT/DELETE — cartes de la collection du curateur", () => {
  const SEED_MAP = "map-1c54042c"; // seed réelle, visibility « listed »

  it("seed publique votable : PUT idempotent (jamais 403 — pas de propriétaire), DELETE retraite", async () => {
    as(bob);
    const r1 = await voteReq("PUT", "map", SEED_MAP);
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ voted: true, count: 1 });
    const r2 = await voteReq("PUT", "map", SEED_MAP);
    expect(((await r2.json()) as { count: number }).count).toBe(1); // idempotent, un seul vote
    as(carol);
    expect(((await (await voteReq("PUT", "map", SEED_MAP)).json()) as { count: number }).count).toBe(2);
    as(bob);
    expect(((await (await voteReq("DELETE", "map", SEED_MAP)).json()) as { count: number }).count).toBe(1);
    // voteSummary restreint aux ids de la page agrège la collection comme
    // les cartes soumises (compteurs + état du lecteur).
    const summary = await voteSummary("map", CAROL, [SEED_MAP, "map-bob"]);
    expect(summary.counts.get(SEED_MAP)).toBe(1);
    expect(summary.voted.has(SEED_MAP)).toBe(true);
    expect(summary.voted.has("map-bob")).toBe(false);
  });

  it("override « hidden » (featured_maps) : la fiche n'est plus votable (404)", async () => {
    const seed = collectionSeed(SEED_MAP)!;
    sqlite
      .prepare(
        "INSERT INTO featured_maps (id, body, revision, updated_at, updated_by) VALUES (?, ?, 1, '2026-12-10T00:00:00Z', 'test')",
      )
      .run(SEED_MAP, JSON.stringify({ ...seed, visibility: "hidden" }));
    as(bob);
    const r = await voteReq("PUT", "map", SEED_MAP);
    expect(r.status).toBe(404);
  });

  it("id de collection inconnu : 404 (jamais de vote fantôme)", async () => {
    as(bob);
    expect((await voteReq("PUT", "map", "map-00000000")).status).toBe(404);
  });

  it("les cartes soumises restent prioritaires sur tout id homonyme (maps d'abord)", async () => {
    // La table maps prime : « map-bob » est une carte soumise publique, pas
    // une seed — même grammaire d'id, espaces de noms disjoints.
    as(carol);
    const r = await voteReq("PUT", "map", "map-bob");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { count: number }).count).toBe(1);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Visibilité privé/public des créations (migration 0024, 10/12/2026).
// D1 = VRAI SQLite en mémoire avec TOUTES les migrations drizzle (0024
// comprise). Couvre : règles pures (lib/visibility.ts), bascule cartes +
// mods (ownership serveur, 409 hors approved, même-origine, journalisation),
// masquage public (listes, détail, fichiers, votes, créateurs), visibilité
// propriétaire/admin, édition → re-pending, scope « Mes créations » strict.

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

import * as atlas from "@/app/api/atlas/[[...path]]/route";
import * as mods from "@/app/api/mods/[[...path]]/route";
import { PATCH as editorPatch } from "@/app/api/editor/[id]/route";
import { approvedMaps } from "@/lib/atlas-server";
import { listMods } from "@/lib/mod-server";
import { seedMods } from "@/lib/mod-seeds";
import { voteTarget } from "@/lib/votes";
import { claimableItems } from "@/lib/creators-server";
import { creationCounts } from "@/lib/account-server";
import {
  authorActions,
  canViewCreation,
  decideVisibilityChange,
  isPublicCreation,
  visibilityOf,
} from "@/lib/visibility";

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
const ALICE = "11111111-1111-4111-8111-111111111111"; // autrice
const BOB = "22222222-2222-4222-8222-222222222222"; // tiers
const MAP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MAP_PENDING = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MAP_BOB = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MOD = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const MOD_BOB = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const alice = { userId: ALICE, email: "alice@sites.test", displayName: "Alice", fullName: null };
const bob = { userId: BOB, email: "bob@sites.test", displayName: "Bob", fullName: null };
const admin = { userId: "admin", email: "admin@sites.test", displayName: "Admin", fullName: null };

let sqlite: DatabaseSync;
const as = (user: unknown) => getChatGPTUser.mockResolvedValue(user as never);

function insertMap(id: string, owner: string, status: string, extra = "") {
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, cover_key, cover_type, created_at, reviewed_at, revision) VALUES (?, ?, 'Alice', ?, 'résumé de test', 'description de test suffisamment longue pour la validation.', 'v1', 8, '历史战役', '', ?, 'm.zip', ?, 4, '', ?, 'image/png', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', 2)",
    )
    .run(id, owner, `Carte ${id.slice(0, 4)}${extra}`, status, `submissions/${id}/a/map.zip`, `submissions/${id}/a/cover`);
}
function insertMod(id: string, owner: string, status: string) {
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, revision, created_at, updated_at, file_key, file_name, file_size, cover_key, cover_type) VALUES (?, ?, 'community', ?, ?, 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', ?, 'mod.zip', 4, ?, 'image/png')",
    )
    .run(id, owner, JSON.stringify({ title: `Mod ${id.slice(0, 4)}`, summary: "résumé de test", kind: "gameplay" }), status, `mods/${id}/a/mod.zip`, `mods/${id}/a/cover`);
}
const row = (table: "maps" | "community_mods", id: string) =>
  sqlite.prepare(`SELECT status, visibility, revision FROM ${table} WHERE id = ?`).get(id) as {
    status: string;
    visibility: string;
    revision: number;
  };

type Handler = (req: Request, ctx: { params: Promise<{ path?: string[] }> }) => Promise<Response>;
function hit(handler: Handler, api: string, method: string, path: string[], body?: unknown, origin = ORIGIN) {
  const req = new Request(`${ORIGIN}/api/${api}/${path.join("/")}`, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(req, { params: Promise.resolve({ path }) });
}
const mapApi = (method: string, path: string[], body?: unknown, origin?: string) =>
  hit((method === "GET" ? atlas.GET : method === "POST" ? atlas.POST : atlas.PATCH) as Handler, "atlas", method, path, body, origin);
const modApi = (method: string, path: string[], body?: unknown, origin?: string) =>
  hit((method === "GET" ? mods.GET : method === "POST" ? mods.POST : mods.PATCH) as Handler, "mods", method, path, body, origin);
const setMapVisibility = (id: string, visibility: string, revision: number, origin?: string) =>
  mapApi("PATCH", ["visibility", id], { visibility, revision }, origin);
const setModVisibility = (id: string, visibility: string, revision: number) =>
  modApi("PATCH", ["visibility", id], { visibility, revision });

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: {
      put: async () => undefined,
      get: async () => ({ body: "PK\u0003\u0004" }),
      delete: async () => undefined,
    },
    ADMIN_EMAILS: "admin@sites.test",
  });
  insertMap(MAP, ALICE, "approved");
  insertMap(MAP_PENDING, ALICE, "pending");
  insertMap(MAP_BOB, BOB, "approved");
  insertMod(MOD, ALICE, "approved");
  insertMod(MOD_BOB, BOB, "approved");
  as(null);
});

/* ------------------------------------------------------------------ */

describe("règles pures (lib/visibility.ts)", () => {
  it("public = approuvé ET public ; valeur absente → public, inconnue → privé", () => {
    expect(visibilityOf({})).toBe("public");
    expect(visibilityOf({ visibility: "private" })).toBe("private");
    expect(visibilityOf({ visibility: "PUBLIC" })).toBe("private");
    expect(isPublicCreation({ status: "approved", visibility: "public" })).toBe(true);
    expect(isPublicCreation({ status: "approved", visibility: "private" })).toBe(false);
    for (const status of ["pending", "rejected", "withdrawn"])
      expect(isPublicCreation({ status, visibility: "public" })).toBe(false);
  });
  it("canView : propriétaire et admin voient le privé, l'anonyme et les tiers non", () => {
    const r = { status: "approved", visibility: "private", owner_id: ALICE };
    expect(canViewCreation(r, {})).toBe(false);
    expect(canViewCreation(r, { userId: BOB })).toBe(false);
    expect(canViewCreation(r, { userId: ALICE })).toBe(true);
    expect(canViewCreation(r, { userId: BOB, admin: true })).toBe(true);
    expect(canViewCreation({ ...r, owner_id: null }, { userId: "" })).toBe(false);
  });
  it("bascule : seulement approuvé, seulement propriétaire/admin, jamais une entrée éditoriale", () => {
    const base = { status: "approved", visibility: "public", owner_id: ALICE };
    const actor = { userId: ALICE, admin: false };
    expect(decideVisibilityChange(base, actor, "private")).toEqual({ ok: true, changed: true });
    expect(decideVisibilityChange(base, actor, "public")).toEqual({ ok: true, changed: false });
    for (const status of ["pending", "rejected", "withdrawn"])
      expect(decideVisibilityChange({ ...base, status }, actor, "private")).toMatchObject({ ok: false, status: 409, code: "not_published" });
    expect(decideVisibilityChange(base, { userId: BOB, admin: false }, "private")).toMatchObject({ status: 403 });
    expect(decideVisibilityChange({ ...base, visibility: "private" }, { userId: BOB, admin: false }, "public")).toMatchObject({ status: 404 });
    expect(decideVisibilityChange(base, { userId: BOB, admin: true }, "private")).toEqual({ ok: true, changed: true });
    expect(decideVisibilityChange({ ...base, origin: "github" }, { userId: BOB, admin: true }, "private")).toMatchObject({ status: 409, code: "curated" });
    expect(decideVisibilityChange(null, actor, "private")).toMatchObject({ status: 404 });
  });
  it("actions auteur contextuelles", () => {
    expect(authorActions({ status: "approved", visibility: "public" })).toEqual({ edit: true, makePrivate: true, makePublic: false, withdraw: true, view: true });
    expect(authorActions({ status: "approved", visibility: "private" })).toMatchObject({ makePrivate: false, makePublic: true });
    expect(authorActions({ status: "pending" })).toEqual({ edit: true, makePrivate: false, makePublic: false, withdraw: true, view: false });
    expect(authorActions({ status: "rejected" })).toMatchObject({ edit: true, withdraw: false, makePrivate: false });
    expect(authorActions({ status: "withdrawn" })).toMatchObject({ edit: false, withdraw: false });
  });
});

describe("migration 0024", () => {
  it("ajoute visibility NOT NULL DEFAULT 'public' sur maps et community_mods", () => {
    for (const table of ["maps", "community_mods"]) {
      const col = (sqlite.prepare(`SELECT * FROM pragma_table_info('${table}') WHERE name = 'visibility'`).get() as {
        notnull: number;
        dflt_value: string;
      });
      expect(col.notnull).toBe(1);
      expect(col.dflt_value).toBe("'public'");
    }
    expect(row("maps", MAP).visibility).toBe("public");
    expect(row("community_mods", MOD).visibility).toBe("public");
  });
});

describe("cartes : bascule et masquage", () => {
  it("autrice → privé : invisible anonyme/tiers (404), visible autrice/admin, journalisé", async () => {
    as(alice);
    const res = await setMapVisibility(MAP, "private", 2);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: MAP, visibility: "private", revision: 3 });
    expect(row("maps", MAP)).toMatchObject({ status: "approved", visibility: "private", revision: 3 });
    const log = sqlite.prepare("SELECT action, reviewer_id FROM reviews WHERE map_id = ?").all(MAP);
    expect(log).toEqual([{ action: "visibility_private", reviewer_id: ALICE }]);

    for (const viewer of [null, bob]) {
      as(viewer);
      expect((await mapApi("GET", ["maps", MAP])).status).toBe(404);
      expect((await mapApi("GET", ["files", MAP])).status).toBe(404);
      const list = (await (await mapApi("GET", ["maps"])).json()) as { items: { id: string }[] };
      expect(list.items.map((m) => m.id)).toEqual([MAP_BOB]);
    }
    expect((await approvedMaps(0, null)).items.map((m) => m.id)).toEqual([MAP_BOB]);
    expect(await voteTarget("map", MAP)).toBeNull();
    expect((await claimableItems(null)).maps.map((m) => m.id)).toEqual([MAP_BOB]);

    as(alice);
    expect((await mapApi("GET", ["maps", MAP])).status).toBe(200);
    expect((await mapApi("GET", ["files", MAP])).status).toBe(200);
    const own = (await (await mapApi("GET", ["submissions"])).json()) as { items: { id: string; visibility: string }[] };
    expect(own.items.find((m) => m.id === MAP)?.visibility).toBe("private");
    as(admin);
    expect((await mapApi("GET", ["maps", MAP])).status).toBe(200);

    // Retour en public : immédiatement visible par l'anonyme.
    as(alice);
    expect((await setMapVisibility(MAP, "public", 3)).status).toBe(200);
    as(null);
    expect((await mapApi("GET", ["maps", MAP])).status).toBe(200);
    expect((await approvedMaps(0, null)).items.map((m) => m.id).sort()).toEqual([MAP, MAP_BOB].sort());
  });

  it("tiers : 403 sur une carte publique d'autrui, 404 sur une privée ; anonyme 401 ; aucune écriture", async () => {
    as(bob);
    expect((await setMapVisibility(MAP, "private", 2)).status).toBe(403);
    expect(row("maps", MAP).visibility).toBe("public");
    sqlite.prepare("UPDATE maps SET visibility = 'private' WHERE id = ?").run(MAP);
    expect((await setMapVisibility(MAP, "public", 2)).status).toBe(404);
    expect(row("maps", MAP).visibility).toBe("private");
    as(null);
    expect((await setMapVisibility(MAP, "public", 2)).status).toBe(401);
    expect(row("maps", MAP).visibility).toBe("private");
  });

  it("pending/rejected/withdrawn → 409 not_published ; même-origine imposée ; révision périmée → 409", async () => {
    as(alice);
    const res = await setMapVisibility(MAP_PENDING, "private", 2);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "not_published" });
    expect((await setMapVisibility(MAP, "private", 2, "https://evil.test")).status).toBe(403);
    expect((await setMapVisibility(MAP, "private", 1)).status).toBe(409);
    expect((await mapApi("PATCH", ["visibility", MAP], { visibility: "hidden", revision: 2 })).status).toBe(400);
    expect(row("maps", MAP)).toMatchObject({ visibility: "public", revision: 2 });
  });

  it("édition d'une carte « code seul » (file_key vide) : enregistrée, repasse en pending", async () => {
    sqlite.prepare("UPDATE maps SET file_key = '', file_name = '', file_size = 0, map_code = 'map-1c54042c' WHERE id = ?").run(MAP);
    as(alice);
    const form = new FormData();
    for (const [k, v] of Object.entries({
      title: "Carte code seul",
      author: "Alice",
      summary: "résumé de test modifié",
      description: "description de test suffisamment longue pour la validation, version 2.",
      players: "8",
      category: "历史战役",
      map_code: "map-1c54042c",
      revision: "2",
    }))
      form.set(k, v);
    const res = await editorPatch(
      new Request(`${ORIGIN}/api/editor/${MAP}`, { method: "PATCH", headers: { origin: ORIGIN }, body: form }),
      { params: Promise.resolve({ id: MAP }) },
    );
    expect(res.status).toBe(200);
    expect(sqlite.prepare("SELECT status, file_key FROM maps WHERE id = ?").get(MAP)).toEqual({ status: "pending", file_key: "" });
  });

  it("admin peut basculer la carte d'autrui (modération)", async () => {
    as(admin);
    expect((await setMapVisibility(MAP_BOB, "private", 2)).status).toBe(200);
    expect(row("maps", MAP_BOB).visibility).toBe("private");
  });

  it("édition d'une carte approuvée (publique ou privée) → pending, invisible jusqu'à ré-approbation", async () => {
    as(alice);
    await setMapVisibility(MAP, "private", 2);
    expect((await setMapVisibility(MAP, "public", 3)).status).toBe(200);
    const form = new FormData();
    for (const [k, v] of Object.entries({
      title: "Carte modifiée",
      author: "Alice",
      summary: "résumé de test modifié",
      description: "description de test suffisamment longue pour la validation, version 2.",
      game_version: "v2",
      players: "8",
      category: "历史战役",
      mods: "",
      map_code: "",
      revision: "4",
    }))
      form.set(k, v);
    const res = await editorPatch(
      new Request(`${ORIGIN}/api/editor/${MAP}`, { method: "PATCH", headers: { origin: ORIGIN }, body: form }),
      { params: Promise.resolve({ id: MAP }) },
    );
    expect(res.status).toBe(200);
    expect(row("maps", MAP)).toMatchObject({ status: "pending", visibility: "public", revision: 5 });
    as(null);
    expect((await mapApi("GET", ["maps", MAP])).status).toBe(404);
    // Sur pending, la bascule est refusée : impossible de republier sans admin.
    as(alice);
    expect((await setMapVisibility(MAP, "public", 5)).status).toBe(409);
    // Ré-approbation admin → de nouveau public.
    as(admin);
    const review = await mapApi("PATCH", ["review", MAP], {
      status: "approved",
      feedback: "Vérifié en jeu",
      revision: 5,
      checks: ["ownership", "files", "gameplay", "description"],
    });
    expect(review.status).toBe(200);
    as(null);
    expect((await mapApi("GET", ["maps", MAP])).status).toBe(200);
  });
});

describe("mods : bascule, masquage, édition, scope", () => {
  it("autrice → privé : absent du listing public, détail/fichier 404 anonyme, visible autrice", async () => {
    as(alice);
    expect((await setModVisibility(MOD, "private", 1)).status).toBe(200);
    expect(row("community_mods", MOD)).toMatchObject({ visibility: "private", revision: 2 });
    expect(sqlite.prepare("SELECT action FROM mod_reviews WHERE mod_id = ?").all(MOD)).toEqual([{ action: "visibility_private" }]);

    as(null);
    const pub = await listMods(undefined, undefined);
    expect(pub.some((m) => m.id === MOD)).toBe(false);
    expect(pub.some((m) => m.id === MOD_BOB)).toBe(true);
    expect((await modApi("GET", [MOD])).status).toBe(404);
    expect((await modApi("GET", ["files", MOD])).status).toBe(404);
    expect(await voteTarget("mod", MOD)).toBeNull();
    expect((await claimableItems(null)).mods.map((m) => m.id)).not.toContain(MOD);

    as(alice);
    expect((await modApi("GET", [MOD])).status).toBe(200);
    expect((await modApi("GET", ["files", MOD])).status).toBe(200);
    expect((await creationCounts(ALICE)).private).toEqual({ maps: 0, mods: 1 });

    expect((await setModVisibility(MOD, "public", 2)).status).toBe(200);
    as(null);
    expect((await modApi("GET", [MOD])).status).toBe(200);
  });

  it("tiers refusé, pending → 409, entrée éditoriale (graine) → 409 curated pour l'admin / 404 sinon", async () => {
    as(bob);
    expect((await setModVisibility(MOD, "private", 1)).status).toBe(403);
    sqlite.prepare("UPDATE community_mods SET status = 'pending' WHERE id = ?").run(MOD);
    as(alice);
    expect((await setModVisibility(MOD, "private", 1)).status).toBe(409);
    const seed = seedMods[0].id;
    as(admin);
    const res = await setModVisibility(seed, "private", 0);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "curated" });
    as(bob);
    expect((await setModVisibility(seed, "private", 0)).status).toBe(403);
  });

  it("« Mes créations » : scope STRICTEMENT propriétaire, même pour un admin", async () => {
    as(admin);
    const mine = (await (await modApi("GET", ["submissions"])).json()) as { items: unknown[] };
    expect(mine.items).toEqual([]);
    const adminScope = await mods.GET(
      new Request(`${ORIGIN}/api/mods/submissions?scope=admin`, { headers: { Origin: ORIGIN } }),
      { params: Promise.resolve({ path: ["submissions"] }) },
    );
    expect(((await adminScope.json()) as { items: unknown[] }).items.length).toBeGreaterThan(2);
    as(alice);
    const own = (await (await modApi("GET", ["submissions"])).json()) as { items: { id: string }[] };
    expect(own.items.map((m) => m.id)).toEqual([MOD]);
    as(admin);
    const maps = (await (await mapApi("GET", ["submissions"])).json()) as { items: unknown[] };
    expect(maps.items).toEqual([]);
  });

  it("édition d'un mod communautaire approuvé et privé → pending (ré-approbation obligatoire)", async () => {
    as(alice);
    await setModVisibility(MOD, "private", 1);
    const form = new FormData();
    for (const [k, v] of Object.entries({
      title: "Mod modifié",
      title_en: "",
      author: "Alice",
      summary: "résumé de test modifié",
      summary_en: "",
      description: "description de test suffisamment longue.",
      description_en: "",
      instructions: "",
      instructions_en: "",
      compatibility: "",
      compatibility_en: "",
      game_version: "",
      mod_code: "",
      source_url: "",
      license: "",
      map_slug: "",
      kind: "gameplay",
      usage_status: "active",
      rights: "true",
      revision: "2",
    }))
      form.set(k, v);
    const res = await mods.PATCH(
      new Request(`${ORIGIN}/api/mods/${MOD}`, { method: "PATCH", headers: { Origin: ORIGIN }, body: form }),
      { params: Promise.resolve({ path: [MOD] }) },
    );
    expect(res.status).toBe(200);
    expect(row("community_mods", MOD)).toMatchObject({ status: "pending", visibility: "private", revision: 3 });
    expect((await setModVisibility(MOD, "public", 3)).status).toBe(409);
    as(null);
    expect((await modApi("GET", [MOD])).status).toBe(404);
  });
});

describe("i18n `creations.*` (audit des clés ajoutées)", async () => {
  const { catalogs } = await import("@/lib/i18n/catalog");
  const flat = (node: unknown, prefix = ""): [string, string][] =>
    typeof node === "string"
      ? [[prefix, node]]
      : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => flat(v, prefix ? `${prefix}.${k}` : k));
  it("fr et en : aucun caractère chinois ; zh : clés identiques et non vides", () => {
    const en = flat(catalogs.en.creations);
    const fr = flat(catalogs.fr.creations);
    const zh = flat(catalogs.zh.creations);
    expect(en.length).toBeGreaterThan(40);
    for (const [key, text] of [...en, ...fr]) expect(/[㐀-鿿]/.test(text), key).toBe(false);
    expect(fr.map(([k]) => k)).toEqual(en.map(([k]) => k));
    expect(zh.map(([k]) => k)).toEqual(en.map(([k]) => k));
    for (const [key, text] of zh) expect(text.trim().length, key).toBeGreaterThan(0);
  });
  it("les libellés hérités du composant (suppression, onglets, catégories) sont traduits en fr/en", async () => {
    const { translate } = await import("@/lib/i18n");
    const src = readFileSync(join(process.cwd(), "components/delete-creation.tsx"), "utf8");
    const keys = [...src.matchAll(/"([^"\n]*[㐀-鿿][^"\n]*)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThanOrEqual(3);
    keys.push("永久删除「Carte QA」？", "地图", "Mod 作品", "回放投稿", "历史战役", "团队对抗", "生存合作", "自定义玩法");
    for (const key of keys)
      for (const locale of ["en", "fr", "ru"] as const)
        expect(/[㐀-鿿]/.test(translate(key, locale)), `${locale}: ${key}`).toBe(false);
  });
});

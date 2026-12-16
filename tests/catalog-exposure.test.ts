import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Nettoyage du 16/12/2026 (« enlève tous les mods et toutes les maps sauf
// Europe Map ») : interrupteurs RÉELS de lib/catalog-exposure.ts (aucun
// mock). D1 = vrai SQLite en mémoire avec toutes les migrations (même
// harnais que tests/featured-items.test.ts).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import {
  COLLECTED_MAPS_PUBLIC,
  SEED_MODS_PUBLIC,
  STALINGRAD_FEATURE_PUBLIC,
} from "@/lib/catalog-exposure";
import { collectedSeeds, collectionSeed } from "@/lib/collection";
import { collectedMap, collectedMaps } from "@/lib/collection-server";
import { seedMods } from "@/lib/mod-seeds";
import { listMods, rawMod, seedRecord, siteModNames } from "@/lib/mod-server";
import { featuredShowcase } from "@/lib/featured-items";
import { GET as featuredGET } from "@/app/api/featured/route";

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
  return { prepare, async batch() { return []; } };
}

const EUROPE = "892a586c-6d7d-42df-848a-42c7077139bd";
const OWNER = "ec4b8a69-d671-48b6-ae01-faed47afc342";
let sqlite: DatabaseSync;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    ADMIN_EMAILS: "admin@sites.test",
  });
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, reviewed_at, visibility) VALUES (?, ?, 'Max', 'Europe Map', 's', 'd', 'r1', 17, '自定义玩法', '', 'approved', '', '', 0, '', '2026-12-09T00:00:00Z', '2026-12-09T00:00:00Z', 'public')",
    )
    .run(EUROPE, OWNER);
  getChatGPTUser.mockResolvedValue(null as never);
});

describe("interrupteurs du catalogue (16/12/2026)", () => {
  it("tout le catalogue éditorial est retiré du site", () => {
    expect(COLLECTED_MAPS_PUBLIC).toBe(false);
    expect(SEED_MODS_PUBLIC).toBe(false);
    expect(STALINGRAD_FEATURE_PUBLIC).toBe(false);
  });

  it("les données sources restent dans le repo (aucune suppression)", () => {
    expect(collectedSeeds.length).toBeGreaterThan(100);
    expect(seedMods.length).toBeGreaterThan(0);
  });
});

describe("archive crawlée (ids map-…)", () => {
  it("aucune graine exposée : fiche, édition, captures, votes → introuvable", async () => {
    for (const m of collectedSeeds) expect(collectionSeed(m.id)).toBeUndefined();
    expect(await collectedMap(collectedSeeds[0].id)).toBeNull();
  });

  it("listing /maps vide, même pour la vue admin (includeHidden)", async () => {
    expect(await collectedMaps()).toEqual([]);
    expect(await collectedMaps(true)).toEqual([]);
  });
});

describe("mods éditoriaux du code", () => {
  it("aucun seed servi : /mods vide, /mods/<slug> → null (404)", async () => {
    for (const m of seedMods) {
      expect(seedRecord(m.id)).toBeNull();
      expect(await rawMod(m.id)).toBeNull();
    }
    expect(await listMods(undefined, false)).toEqual([]);
    expect(await siteModNames()).toEqual([]);
  });

  it("un mod communautaire approuvé et public reste listé", async () => {
    sqlite
      .prepare(
        "INSERT INTO community_mods (id, owner_id, origin, body, status, created_at, updated_at) VALUES ('mod-c', ?, 'community', ?, 'approved', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
      )
      .run(OWNER, JSON.stringify({ title: "Mod C" }));
    expect((await listMods(undefined, false)).map((m) => m.id)).toEqual(["mod-c"]);
  });
});

describe("vitrine « À la une » et /api/featured", () => {
  it("ne garde que Europe Map ; une ligne visant un seed est ignorée", async () => {
    const ins = sqlite.prepare(
      "INSERT INTO featured_items (target_type, target_id, rank, featured_at, featured_by) VALUES (?, ?, ?, '2026-12-11T00:00:00Z', 'admin')",
    );
    ins.run("map", EUROPE, 1);
    ins.run("mod", seedMods[0].id, 1);
    ins.run("map", collectedSeeds[0].id, 2);
    const showcase = await featuredShowcase();
    expect(showcase.map((s) => [s.kind, s.id])).toEqual([["map", EUROPE]]);
  });

  it("/api/featured (Stalingrad : JSON, zip, couverture) → 404", async () => {
    for (const q of ["", "?asset=file", "?asset=cover"]) {
      const res = await featuredGET(new Request(`http://localhost:8787/api/featured${q}`));
      expect(res.status).toBe(404);
    }
  });
});

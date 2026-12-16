import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// « À la une » des cartes et mods (mission 10/12/2026, migration 0026).
// D1 = VRAI SQLite en mémoire avec TOUTES les migrations drizzle (0026
// comprise) — même harnais que tests/votes.test.ts (patron 0022 créateurs).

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

import { GET, PATCH } from "@/app/api/featured-items/route";
import { LocaleProvider } from "@/components/i18n";
import { FeaturedControl } from "@/components/featured-control";
import { approvedMaps } from "@/lib/atlas-server";
import { listMods } from "@/lib/mod-server";
import { seedMods } from "@/lib/mod-seeds";
import { orderFeaturedFirst, featuredShowcase } from "@/lib/featured-items";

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

const ORIGIN = "http://localhost:8787";
const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const SEED = seedMods[0].id;
const SEED2 = seedMods[1].id;

let sqlite: DatabaseSync;

function insertMap(
  id: string,
  owner: string,
  status: string,
  reviewed: string,
  visibility = "public",
) {
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, reviewed_at, visibility) VALUES (?, ?, 'A', ?, 's', 'd', 'r1', 8, '自定义玩法', '', ?, '', '', 0, '', '2026-12-01T00:00:00Z', ?, ?)",
    )
    .run(id, owner, `Carte ${id}`, status, reviewed, visibility);
}

function insertMod(id: string, owner: string | null, status: string) {
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, created_at, updated_at) VALUES (?, ?, 'community', ?, ?, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(id, owner, JSON.stringify({ title: `Mod ${id}` }), status);
}

function as(user: { userId: string; email: string } | null) {
  getChatGPTUser.mockResolvedValue(user as never);
}
const bob = { userId: BOB, email: "bob@sites.test" };
const admin = { userId: "admin", email: "admin@sites.test" };

const patch = (body: unknown, origin = ORIGIN) =>
  PATCH(
    new Request(`${ORIGIN}/api/featured-items`, {
      method: "PATCH",
      headers: { Origin: origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
const ranksOf = async (body: unknown) =>
  ((await (await patch(body)).json()) as { featured: Array<{ id: string; rank: number }> })
    .featured;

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
  insertMap("map-old", ALICE, "approved", "2026-11-01T00:00:00Z");
  insertMap("map-mid", BOB, "approved", "2026-11-15T00:00:00Z");
  insertMap("map-new", ALICE, "approved", "2026-12-01T00:00:00Z");
  insertMap("map-pending", ALICE, "pending", "2026-12-02T00:00:00Z");
  insertMap("map-private", ALICE, "approved", "2026-12-03T00:00:00Z", "private");
  insertMod("mod-alice", ALICE, "approved");
  insertMod("mod-pending", ALICE, "pending");
  as(null);
});

describe("migration 0026", () => {
  it("crée featured_items (clé composite type+id) sans toucher featured_maps", () => {
    const cols = sqlite
      .prepare("SELECT name FROM pragma_table_info('featured_items')")
      .all() as Array<{
      name: string;
    }>;
    expect(cols.map((c) => c.name)).toEqual([
      "target_type",
      "target_id",
      "rank",
      "featured_at",
      "featured_by",
    ]);
    // featured_maps (Stalingrad, lib/featured-server.ts) toujours là.
    expect(
      sqlite
        .prepare(
          "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='featured_maps'",
        )
        .get(),
    ).toEqual({ n: 1 });
    // Idempotence : rejouer la migration ne casse rien.
    const sql = readFileSync(join(process.cwd(), "drizzle/0026_featured_items.sql"), "utf8");
    for (const part of sql.split("--> statement-breakpoint")) sqlite.exec(part);
  });
});

describe("PATCH /api/featured-items — garde", () => {
  it("401 anonyme, 403 non-admin, 403 origine étrangère, 400 type/action/id invalides", async () => {
    expect((await patch({ type: "map", id: "map-old", action: "feature" })).status).toBe(401);
    as(bob);
    expect((await patch({ type: "map", id: "map-old", action: "feature" })).status).toBe(403);
    as(admin);
    expect(
      (await patch({ type: "map", id: "map-old", action: "feature" }, "https://evil.test")).status,
    ).toBe(403);
    expect((await patch({ type: "creator", id: "map-old", action: "feature" })).status).toBe(400);
    expect((await patch({ type: "map", id: "map-old", action: "pin" })).status).toBe(400);
    expect((await patch({ type: "map", id: "../x", action: "feature" })).status).toBe(400);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM featured_items").get()).toEqual({ n: 0 });
  });

  it("404 sur un contenu non public (en attente, privé, inexistant)", async () => {
    as(admin);
    expect((await patch({ type: "map", id: "map-pending", action: "feature" })).status).toBe(404);
    expect((await patch({ type: "map", id: "map-private", action: "feature" })).status).toBe(404);
    expect((await patch({ type: "mod", id: "mod-pending", action: "feature" })).status).toBe(404);
    expect((await patch({ type: "mod", id: "nope", action: "feature" })).status).toBe(404);
    // up/down sur un contenu non à la une → 400.
    expect((await patch({ type: "map", id: "map-old", action: "up" })).status).toBe(400);
  });

  it("GET réservé à l'admin", async () => {
    const get = () => GET(new Request(`${ORIGIN}/api/featured-items?type=map`));
    expect((await get()).status).toBe(401);
    as(bob);
    expect((await get()).status).toBe(403);
    as(admin);
    expect(await (await get()).json()).toEqual({ featured: [] });
    expect((await GET(new Request(`${ORIGIN}/api/featured-items?type=x`))).status).toBe(400);
  });
});

describe("PATCH /api/featured-items — rangs", () => {
  it("feature → rang suivant (idempotent) ; up/down permutent ; unfeature retire", async () => {
    as(admin);
    await patch({ type: "map", id: "map-old", action: "feature" });
    expect(await ranksOf({ type: "map", id: "map-mid", action: "feature" })).toEqual([
      { id: "map-old", rank: 1 },
      { id: "map-mid", rank: 2 },
    ]);
    // Re-feature : rang conservé.
    expect(
      (await ranksOf({ type: "map", id: "map-mid", action: "feature" })).map((f) => f.id),
    ).toEqual(["map-old", "map-mid"]);
    expect(await ranksOf({ type: "map", id: "map-mid", action: "up" })).toEqual([
      { id: "map-mid", rank: 1 },
      { id: "map-old", rank: 2 },
    ]);
    // Bords : monter le premier / descendre le dernier ne change rien.
    expect((await ranksOf({ type: "map", id: "map-mid", action: "up" })).map((f) => f.id)).toEqual([
      "map-mid",
      "map-old",
    ]);
    expect(
      (await ranksOf({ type: "map", id: "map-old", action: "down" })).map((f) => f.id),
    ).toEqual(["map-mid", "map-old"]);
    expect(await ranksOf({ type: "map", id: "map-mid", action: "unfeature" })).toEqual([
      { id: "map-old", rank: 2 },
    ]);
    // Auteur de la mise en avant tracé.
    expect(
      sqlite.prepare("SELECT featured_by FROM featured_items WHERE target_id = 'map-old'").get(),
    ).toEqual({
      featured_by: "admin",
    });
  });

  it("cartes et mods ont des blocs indépendants (seeds compris)", async () => {
    as(admin);
    await patch({ type: "map", id: "map-old", action: "feature" });
    expect(await ranksOf({ type: "mod", id: SEED, action: "feature" })).toEqual([
      { id: SEED, rank: 1 },
    ]);
    expect(await ranksOf({ type: "mod", id: "mod-alice", action: "feature" })).toEqual([
      { id: SEED, rank: 1 },
      { id: "mod-alice", rank: 2 },
    ]);
  });

  it("retrait toujours possible d'un contenu devenu privé", async () => {
    as(admin);
    await patch({ type: "map", id: "map-old", action: "feature" });
    sqlite.prepare("UPDATE maps SET visibility = 'private' WHERE id = 'map-old'").run();
    expect(await ranksOf({ type: "map", id: "map-old", action: "unfeature" })).toEqual([]);
  });
});

describe("listes publiques — à la une d'abord", () => {
  it("approvedMaps : à la une en tête (rang), puis reviewed_at DESC ; featured_rank exposé", async () => {
    let { items } = await approvedMaps(0, null);
    expect(items.map((m) => m.id)).toEqual(["map-new", "map-mid", "map-old"]);
    expect(items.every((m) => m.featured_rank === null)).toBe(true);
    as(admin);
    await patch({ type: "map", id: "map-old", action: "feature" });
    await patch({ type: "map", id: "map-mid", action: "feature" });
    ({ items } = await approvedMaps(0, null));
    expect(items.map((m) => [m.id, m.featured_rank])).toEqual([
      ["map-old", 1],
      ["map-mid", 2],
      ["map-new", null],
    ]);
    // Une ligne orpheline (carte dépubliée) n'affiche rien.
    sqlite.prepare("UPDATE maps SET status = 'withdrawn' WHERE id = 'map-old'").run();
    ({ items } = await approvedMaps(0, null));
    expect(items.map((m) => m.id)).toEqual(["map-mid", "map-new"]);
  });

  it("approvedMaps : repli sans la table (build déployé avant 0026)", async () => {
    sqlite.exec("DROP TABLE featured_items");
    const { items } = await approvedMaps(0, null);
    expect(items.map((m) => m.id)).toEqual(["map-new", "map-mid", "map-old"]);
  });

  it("listMods : mods à la une en tête, ordre par défaut conservé ensuite", async () => {
    const before = (await listMods(undefined, false)).map((m) => m.id);
    as(admin);
    await patch({ type: "mod", id: SEED2, action: "feature" });
    await patch({ type: "mod", id: "mod-alice", action: "feature" });
    const after = await listMods(undefined, false);
    expect(after.slice(0, 2).map((m) => [m.id, m.featured_rank])).toEqual([
      [SEED2, 1],
      ["mod-alice", 2],
    ]);
    expect(after.slice(2).map((m) => m.id)).toEqual(
      before.filter((id) => id !== SEED2 && id !== "mod-alice"),
    );
  });

  it("orderFeaturedFirst : tri stable, non-classés dans l'ordre d'origine", () => {
    const items = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(
      orderFeaturedFirst(
        items,
        new Map([
          ["c", 2],
          ["d", 1],
        ]),
      ).map((i) => i.id),
    ).toEqual(["d", "c", "a", "b"]);
  });
});

// ------------------------------------------------------------------ UI admin
// Point ouvert du rapport 20261210-2014 : l'UI « À la une » n'avait pas été
// vérifiée en rendu. La session admin réelle reste à valider en un clic
// (OAuth Discord — pas de contournement), mais le composant rend bien ses
// états (ajout / rang + flèches + retrait) via le catalogue typé.

describe("UI admin — contrôle « À la une » (rendu)", () => {
  it("non classé → bouton « Mettre à la une » ; classé → rang + flèches + retrait", () => {
    const add = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(FeaturedControl, {
          id: "map-1",
          rank: null,
          onRanks: () => undefined,
          itemType: "map",
        }),
      }),
    );
    expect(add).toContain("Mettre à la une");
    expect(add).not.toContain("Retirer de la une");
    const ranked = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(FeaturedControl, {
          id: "map-1",
          rank: 2,
          onRanks: () => undefined,
          itemType: "map",
        }),
      }),
    );
    expect(ranked).toContain("À la une n° 2");
    expect(ranked).toContain('aria-label="Monter dans « À la une »"');
    expect(ranked).toContain('aria-label="Descendre dans « À la une »"');
    expect(ranked).toContain("Retirer de la une");
  });
});

/* ------------------------------------------------------------------ */
/* Vitrine publique « À la une » (mission likes 12/12/2026 — bloc /maps) */

describe("featuredShowcase — vitrine /maps", () => {
  it("cartes puis mods dans l'ordre des rangs ; contenus publics seuls", async () => {
    as(admin);
    await ranksOf({ type: "map", id: "map-mid", action: "feature" });
    await ranksOf({ type: "map", id: "map-new", action: "feature" });
    await ranksOf({ type: "mod", id: "mod-alice", action: "feature" });
    await ranksOf({ type: "mod", id: SEED, action: "feature" });
    const items = await featuredShowcase();
    // Ordre admin : rang PAR TYPE → cartes (rang croissant) puis mods.
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual([
      "map:map-mid",
      "map:map-new",
      "mod:mod-alice",
      "mod:" + SEED,
    ]);
    expect(items[0]).toMatchObject({
      kind: "map",
      title: "Carte map-mid",
      summary: "s",
      hasCover: false,
      titleEn: null,
    });
    expect(items[2]).toMatchObject({ kind: "mod", title: "Mod mod-alice" });
    expect(items[3]!.title).toBeTruthy(); // seed : titre réel du code
  });

  it("créateur remonté par item (cartes : author + author_verified ; mods : body.author), requêtes bornées", async () => {
    as(admin);
    await ranksOf({ type: "map", id: "map-mid", action: "feature" });
    await ranksOf({ type: "map", id: "map-new", action: "feature" });
    await ranksOf({ type: "mod", id: "mod-alice", action: "feature" });
    await ranksOf({ type: "mod", id: SEED, action: "feature" });
    sqlite
      .prepare("UPDATE maps SET author = 'Alice', author_verified = 1 WHERE id = 'map-mid'")
      .run();
    sqlite
      .prepare("UPDATE community_mods SET body = ? WHERE id = 'mod-alice'")
      .run(JSON.stringify({ title: "Mod mod-alice", author: "  Alice Modder " }));
    queries.length = 0;
    const items = await featuredShowcase();
    expect(items.map((i) => [i.id, i.author, i.authorVerified])).toEqual([
      ["map-mid", "Alice", true],
      ["map-new", "A", false],
      ["mod-alice", "Alice Modder", false],
      [SEED, seedMods[0].author.trim(), false],
    ]);
    // Une seule requête cartes (IN borné) pour 2 cartes, jamais une par item.
    expect(queries.filter((q) => /FROM maps WHERE/.test(q))).toHaveLength(1);
    // Structure sérialisable (props serveur → rendu).
    expect(JSON.parse(JSON.stringify(items))).toEqual(items);
  });

  it("créateur absent (mod sans auteur) → chaîne vide, pas de crash", async () => {
    as(admin);
    await ranksOf({ type: "mod", id: "mod-alice", action: "feature" });
    const [item] = await featuredShowcase();
    expect(item).toMatchObject({ id: "mod-alice", author: "", authorVerified: false });
  });

  it("ligne orpheline (contenu devenu non public) ignorée, jamais affichée", async () => {
    as(admin);
    await ranksOf({ type: "map", id: "map-mid", action: "feature" });
    await ranksOf({ type: "map", id: "map-new", action: "feature" });
    await ranksOf({ type: "mod", id: "mod-alice", action: "feature" });
    // map-new passe en attente APRÈS avoir été mise à la une (ligne orpheline)
    sqlite.prepare("UPDATE maps SET status = 'pending' WHERE id = 'map-new'").run();
    // Ligne orpheline d'emblée : contenu privé jamais éligible au feature,
    // mais la ligne existe (retrait toujours possible) → ignorée en lecture.
    sqlite
      .prepare(
        "INSERT INTO featured_items (target_type, target_id, rank, featured_at, featured_by) VALUES ('map', 'map-private', 1, '2026-12-10T00:00:00Z', 'admin')",
      )
      .run();
    const items = await featuredShowcase();
    expect(items.map((i) => i.id)).toEqual(["map-mid", "mod-alice"]);
  });

  it("repli propre : table absente (build avant 0026) ou vide → section absente", async () => {
    expect(await featuredShowcase()).toEqual([]); // aucun item
    sqlite.exec("DROP TABLE featured_items");
    expect(await featuredShowcase()).toEqual([]); // panne tolérée
  });
});

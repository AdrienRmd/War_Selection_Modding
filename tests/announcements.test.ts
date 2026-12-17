import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Annonces du site (migration 0029, 11/12/2026) : CRUD admin via
// /api/announcements (garde identity() + sameOrigin), sélection accueil
// (publiées, important d'abord, 3 max), repli bloc REPLAY si aucune annonce
// ou table absente, rendu TEXTE (aucun HTML interprété).
// D1 = VRAI SQLite en mémoire avec TOUTES les migrations (harnais votes /
// featured-items).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET, POST, PATCH, DELETE } from "@/app/api/announcements/[[...path]]/route";
import { LocaleProvider } from "@/components/i18n";
import { HomeAnnouncements } from "@/components/home/home-sections";
import { homeAnnouncements } from "@/lib/announcements-server";
import { selectHomeAnnouncements, type AnnouncementView } from "@/lib/announcements";

const ORIGIN = "http://localhost:8787";
const ADMIN = { userId: "admin-1", email: "admin@sites.test" };
const VISITOR = { userId: "visitor", email: "visitor@sites.test" };

function migrate(db: DatabaseSync, upTo = "9999") {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= upTo)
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
  return { prepare };
}

let sqlite: DatabaseSync;
function setup(upTo?: string) {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, upTo);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    ADMIN_EMAILS: "admin@sites.test",
  });
}
const as = (user: { userId: string; email: string } | null) => getChatGPTUser.mockResolvedValue(user as never);
const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const send = (method: string, path: string[], body?: unknown, origin = ORIGIN) => {
  const req = new Request(`${ORIGIN}/api/announcements/${path.join("/")}`, {
    method,
    headers: { Origin: origin, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const fn = { GET, POST, PATCH, DELETE }[method as "GET"];
  return fn(req, ctx(...path));
};
const create = async (body: Record<string, unknown>) => {
  const r = await send("POST", [], body);
  expect(r.status).toBe(201);
  return (await r.json()) as AnnouncementView;
};

beforeEach(() => {
  setup();
  as(null);
});

describe("migration 0029", () => {
  it("crée la table announcements (8 colonnes) et reste idempotente", () => {
    const cols = sqlite.prepare("SELECT name FROM pragma_table_info('announcements')").all() as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toEqual([
      "id",
      "title",
      "body",
      "level",
      "published",
      "created_at",
      "updated_at",
      "author_id",
    ]);
    // Rejouer 0029 ne casse rien (CREATE … IF NOT EXISTS).
    const sql = readFileSync(join(process.cwd(), "drizzle/0029_announcements.sql"), "utf8");
    for (const s of sql.split("--> statement-breakpoint")) if (s.trim()) sqlite.exec(s);
  });
});

describe("API admin /api/announcements", () => {
  it("refuse anonyme et non-admin (403), y compris en lecture", async () => {
    expect((await send("GET", [])).status).toBe(403);
    as(VISITOR);
    expect((await send("GET", [])).status).toBe(403);
    expect((await send("POST", [], { title: "x", body: "y" })).status).toBe(403);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM announcements").get()).toEqual({ n: 0 });
  });

  it("refuse une origine étrangère (403) et un corps invalide (400)", async () => {
    as(ADMIN);
    expect((await send("POST", [], { title: "x", body: "y" }, "https://evil.test")).status).toBe(403);
    expect((await send("POST", [], { title: "", body: "y" })).status).toBe(400);
    expect((await send("POST", [], { title: "x", body: "y", level: "urgent" })).status).toBe(400);
    expect((await send("GET", ["not-an-id"])).status).toBe(404);
  });

  it("CRUD complet : création (brouillon), édition, publier/dépublier, suppression", async () => {
    as(ADMIN);
    const a = await create({ title: "  Saison 4  ", body: "Lancement ce soir." });
    expect(a).toMatchObject({ title: "Saison 4", level: "info", published: false });
    const row = sqlite.prepare("SELECT author_id FROM announcements WHERE id = ?").get(a.id);
    expect(row).toEqual({ author_id: "admin-1" });

    const edited = (await (await send("PATCH", [a.id], { title: "Saison 4 !", level: "important" })).json()) as AnnouncementView;
    expect(edited).toMatchObject({ title: "Saison 4 !", body: "Lancement ce soir.", level: "important", published: false });

    const pub = (await (await send("PATCH", [a.id], { published: true })).json()) as AnnouncementView;
    expect(pub.published).toBe(true);
    expect(await homeAnnouncements()).toHaveLength(1);

    const unpub = (await (await send("PATCH", [a.id], { published: false })).json()) as AnnouncementView;
    expect(unpub.published).toBe(false);
    expect(await homeAnnouncements()).toEqual([]);

    const list = (await (await send("GET", [])).json()) as { items: AnnouncementView[] };
    expect(list.items.map((i) => i.id)).toEqual([a.id]);

    expect((await send("PATCH", [a.id], {})).status).toBe(400);
    expect((await send("PATCH", ["0123456789ab"], { published: true })).status).toBe(404);
    expect((await send("DELETE", [a.id])).status).toBe(200);
    expect((await send("DELETE", [a.id])).status).toBe(404);
  });
});

describe("sélection accueil", () => {
  const v = (id: string, createdAt: string, level: "info" | "important", published = true): AnnouncementView => ({
    id,
    title: id,
    body: id,
    level,
    published,
    createdAt,
    updatedAt: createdAt,
  });

  it("publiées uniquement, important d'abord, puis récentes, 3 max", () => {
    const items = [
      v("old-info", "2026-12-01T00:00:00Z", "info"),
      v("new-info", "2026-12-05T00:00:00Z", "info"),
      v("draft", "2026-12-09T00:00:00Z", "important", false),
      v("old-imp", "2026-11-01T00:00:00Z", "important"),
      v("mid-info", "2026-12-03T00:00:00Z", "info"),
    ];
    expect(selectHomeAnnouncements(items).map((a) => a.id)).toEqual(["old-imp", "new-info", "mid-info"]);
    expect(selectHomeAnnouncements([v("d", "2026-12-01T00:00:00Z", "info", false)])).toEqual([]);
  });

  it("homeAnnouncements : même ordre depuis D1, brouillons exclus", async () => {
    as(ADMIN);
    const info = await create({ title: "Info", body: "a", published: true });
    await create({ title: "Brouillon", body: "b" });
    const imp = await create({ title: "Important", body: "c", level: "important", published: true });
    expect((await homeAnnouncements()).map((a) => a.id)).toEqual([imp.id, info.id]);
  });

  it("repli : table absente (0029 non appliquée) ou D1 indisponible → []", async () => {
    setup("0028");
    expect(await homeAnnouncements()).toEqual([]);
    delete envStub.DB;
    expect(await homeAnnouncements()).toEqual([]);
  });
});

describe("rendu accueil", () => {
  it("affiche titre, badge niveau, date, sans CTA /replay ; texte échappé (pas de HTML)", () => {
    const html = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(HomeAnnouncements, {
          items: [
            {
              id: "0123456789ab",
              title: "Maintenance <b>ce soir</b>",
              body: '<img src=x onerror="alert(1)">',
              level: "important",
              published: true,
              createdAt: "2026-12-11T10:00:00.000Z",
              updatedAt: "2026-12-11T10:00:00.000Z",
            },
          ],
        }),
      }),
    );
    expect(html).toContain("WS ATLAS · ANNONCES");
    expect(html).toContain('data-level="important"');
    expect(html).toContain("Important");
    expect(html).toContain("Publiée le 11 décembre 2026");
    // Le bloc annonces n'embarque plus de CTA replay (détaché le 16/12/2026).
    expect(html).not.toContain('href="/replay"');
    expect(html).not.toContain("Analyser un replay");
    expect(html).toContain("Maintenance &lt;b&gt;ce soir&lt;/b&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });

  it("corps structuré (m16a → m32) : accroche, liste épurée, objectif, PS — toujours échappé", () => {
    const html = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(HomeAnnouncements, {
          items: [
            {
              id: "0123456789ac",
              title: "Bêta ouverte",
              body: "Au menu :\n\n   - Archives de mods\n   - <i>Cartes</i>\n\nMerci !\n\nPS : publiez vos mods",
              level: "info",
              published: true,
              createdAt: "2026-12-11T10:00:00.000Z",
              updatedAt: "2026-12-11T10:00:00.000Z",
            },
          ],
        }),
      }),
    );
    // m23-annonce : rendu par rôle (lib/announcement-layout), texte inchangé.
    expect(html).toContain('<p class="ds-reveal home-ann-p home-ann-lead" style="--ds-i:0">Au menu :</p>');
    expect(html).toContain('<ul class="home-ann-features" role="list">');
    // m32-annonce2 : liste épurée, ni numéros ni décalage par item.
    expect(html).toContain('<li class="home-ann-feature">Archives de mods</li>');
    expect(html).toContain('<li class="home-ann-feature">&lt;i&gt;Cartes&lt;/i&gt;</li>');
    expect(html).not.toContain("home-ann-feature-mark");
    expect(html).not.toMatch(/>0[1-9]</);
    expect(html).toContain('home-ann-callout" style="--ds-i:0">Merci !</p>');
    expect(html).toContain('<span class="home-ann-ps-tag">PS</span> publiez vos mods</p>');
    expect(html).not.toContain("<i>");
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mission likes (12/12/2026) — liker les maps/mods des AUTRES joueurs :
//  A — VoteButton : compteur lisible (Intl/compactCount, cohérent avec le
//      reste du site), valeur exacte conservée pour le lecteur d'écran ;
//  B — collection /maps : vote à côté du code de partage (« Copier »),
//      tri « Les plus aimées » (votes décroissants, ex æquo par ordre de
//      publication), URL partageable ?sort=…, gestion admin sans vote ;
//  C — fiche détail mod (/mods/<id>) : bloc « code + vote », publique
//      seule (jamais sur une fiche privée) ;
//  D — fiche détail carte collection : même bloc dans l'encadré du code ;
//  E — profil créateur (/createurs/<id>) : chaque fiche map/mod porte son
//      vote, compteurs servis par la page (SSR, aucun décalage).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: () => {},
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/atlas-shell", () => ({
  AtlasHeader: () => null,
  AtlasFooter: () => null,
}));
vi.mock("@/components/motion", () => ({
  Reveal: ({ children }: { children?: ReactElement }) => children ?? null,
}));
vi.mock("@/lib/page-metadata", async (orig) => ({
  ...(await orig<typeof import("@/lib/page-metadata")>()),
  requestLocale: vi.fn(async () => "zh"),
}));

import { LocaleProvider } from "@/components/i18n";
import { VoteButton } from "@/components/vote-button";
import { CollectedMaps } from "@/components/collected-maps";
import { parseCollectionSort } from "@/lib/collection";
import { CollectedMapDetail } from "@/components/collected-map-detail";
import { ModDetail } from "@/components/mod-detail";
import CreatorProfilePage from "@/app/createurs/[id]/page";
import MapsPage from "@/app/maps/page";
import { requestLocale } from "@/lib/page-metadata";
import { emptyMod, type ModEntry } from "@/lib/mod-types";
import type { CollectedMap } from "@/lib/collection";
import type { Locale } from "@/lib/i18n";

const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));
const occurrences = (html: string, needle: string) =>
  html.split(needle).length - 1;

/* ------------------------------------------------------------------ */
/* Fabriques                                                           */

const mapItem = (
  id: string,
  over: Partial<CollectedMap & { votes?: number; voted?: boolean }> = {},
): CollectedMap & { votes?: number; voted?: boolean } =>
  ({
    id,
    map_code: id,
    title: "",
    title_en: "",
    author: "Max",
    players: 16,
    category: "PVP",
    summary: "",
    summary_en: "",
    description: "",
    description_en: "",
    mods: "",
    mods_en: "",
    game_version: "",
    test_status: "untested",
    tested_at: "",
    test_notes: "",
    test_notes_en: "",
    visibility: "listed",
    source_note: "",
    source_note_en: "",
    source_order: 1,
    collected_at: "2026-09-22",
    revision: 0,
    updated_at: "",
    images: [],
    ...over,
  }) as CollectedMap & { votes?: number; voted?: boolean };

const modItem = (over: Partial<ModEntry> = {}): ModEntry => ({
  ...emptyMod,
  id: "mod-x",
  title: "Mod X",
  title_en: "Mod X EN",
  summary: "Résumé",
  mod_code: "mod-abc123",
  origin: "community",
  status: "approved",
  visibility: "public",
  revision: 1,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  file_name: "",
  file_size: 0,
  sha256: "",
  has_file: false,
  ...over,
});

/* ------------------------------------------------------------------ */
/* A — VoteButton                                                      */

describe("A — VoteButton : compteur lisible (Intl), valeur exacte au lecteur", () => {
  it("zh : groupé « 1,234 » ; aria-label porte le compte exact", () => {
    const html = renderIn(
      h(VoteButton, {
        type: "map",
        id: "map-1c54042c",
        count: 1234,
        voted: false,
        signedIn: true,
        name: "America Map",
        returnTo: "/maps",
      }),
    );
    expect(html).toContain("1,234");
    // Libellé lecteur d'écran : compte exact, jamais compacté.
    expect(html).toContain("1234 票");
  });

  it("fr : séparateur de milliers français", () => {
    const html = renderIn(
      h(VoteButton, {
        type: "mod",
        id: "mod-x",
        count: 1234,
        voted: false,
        signedIn: true,
        name: "Mod X",
        returnTo: "/mods",
      }),
      "fr",
    );
    const frGroup = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(1234);
    expect(html).toContain(frGroup);
  });

  it("anonyme : invitation discrète (lien connexion), pas de blocage", () => {
    const html = renderIn(
      h(VoteButton, {
        type: "map",
        id: "map-1c54042c",
        count: 3,
        voted: false,
        signedIn: false,
        name: "America Map",
        returnTo: "/maps",
      }),
    );
    expect(html).toContain('href="/signin?return_to=%2Fmaps"');
    expect(html).toContain("登录后投票");
    expect(html).toContain("3");
  });

  it("propre contenu : compteur seul (statique), jamais de bouton actif", () => {
    const html = renderIn(
      h(VoteButton, {
        type: "mod",
        id: "mod-x",
        count: 7,
        voted: false,
        signedIn: true,
        own: true,
        name: "Mod X",
        returnTo: "/mods",
      }),
    );
    expect(html).toContain("is-static");
    expect(html).not.toContain("aria-pressed");
  });
});

/* ------------------------------------------------------------------ */
/* B — Collection /maps                                                */

describe("B — collection /maps : vote à côté du code, tri « Les plus aimées »", () => {
  it("parseCollectionSort : ?sort=likes valide, tout le reste replie sur recent", () => {
    expect(parseCollectionSort("likes")).toBe("likes");
    expect(parseCollectionSort("az")).toBe("az");
    expect(parseCollectionSort("tested")).toBe("tested");
    expect(parseCollectionSort("recent")).toBe("recent");
    expect(parseCollectionSort("nimporte")).toBe("recent");
    expect(parseCollectionSort(undefined)).toBe("recent");
    expect(parseCollectionSort(["likes", "az"])).toBe("recent");
  });

  it("chaque fiche porte un vote avec son compteur (SSR, dimensions fixes)", () => {
    const items = [
      mapItem("map-a", { title: "Carte A", votes: 2 }),
      mapItem("map-b", { title: "Carte B", votes: 0 }),
      mapItem("map-c", { title: "Carte C", votes: 12, voted: true }),
    ];
    const html = renderIn(h(CollectedMaps, { items, signedIn: true }));
    // 3 fiches = 3 boutons de vote (hors zone de gestion).
    expect(occurrences(html, 'class="vote-btn')).toBe(3);
    // Compteur visible dans le HTML servi (anti-CLS : servies par la page).
    expect(occurrences(html, ">12</span>")).toBe(1);
    // Fiche votée par le lecteur : état actif.
    expect(html).toContain("is-voted");
    // Le vote vit À CÔTÉ du code de partage (« Copier »).
    expect(html.indexOf("collection-actions")).toBeGreaterThan(-1);
    expect(html.indexOf("复制")).toBeGreaterThan(-1);
  });

  it("anonyme : invitation discrète vers la connexion, page jamais bloquée", () => {
    const html = renderIn(h(CollectedMaps, { items: [mapItem("map-a", { title: "A" })] }));
    expect(occurrences(html, 'href="/signin?return_to=%2Fmaps"')).toBe(1);
  });

  it("tri « Les plus aimées » : votes décroissants, ex æquo par publication", () => {
    const items = [
      mapItem("map-old", { title: "Vieux", votes: 1, source_order: 10 }),
      mapItem("map-t2", { title: "Populaire2", votes: 5, source_order: 2 }),
      mapItem("map-t1", { title: "Populaire1", votes: 5, source_order: 1 }),
      mapItem("map-zero", { title: "Zero", votes: 0, source_order: 99 }),
    ];
    const html = renderIn(h(CollectedMaps, { items, initialSort: "likes" }));
    const order = ["Populaire2", "Populaire1", "Vieux", "Zero"].map((t) => html.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // L'option est sélectionnée dans le sélecteur (SSR cohérent).
    expect(html).toMatch(/<option value="likes"[^>]*selected/);
  });

  it("option visible dans les 3 locales (zh / en / fr)", () => {
    const items = [mapItem("map-a", { title: "A" })];
    for (const [locale, label] of [
      ["zh", "最受喜爱"],
      ["en", "Most liked"],
      ["fr", "Les plus aimées"],
    ] as const) {
      const html = renderIn(h(CollectedMaps, { items }), locale);
      expect(html).toContain(label);
    }
  });

  it("surface de gestion admin : pas de vote (édition, pas consommation)", () => {
    const html = renderIn(h(CollectedMaps, { items: [mapItem("map-a", { title: "A" })], manage: true }));
    expect(occurrences(html, 'class="vote-btn')).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* C — Fiche détail mod                                                */

describe("C — /mods/<id> : bloc « code + vote » sur la fiche publique", () => {
  it("lecteur connecté : bouton voté + compteur + libellé, à côté des codes", () => {
    const html = renderIn(
      h(ModDetail, {
        entry: modItem(),
        votes: 4,
        voted: true,
        signedIn: true,
      }),
    );
    expect(html).toContain('data-testid="mod-share-vote"');
    expect(html).toContain("喜欢这个 Mod 吗？");
    expect(html).toContain("is-voted");
    expect(html).toContain("已投票");
    expect(occurrences(html, ">4</span>")).toBe(1);
    // Le bloc vit dans l'encadré « Mod 码 » (même famille que la fiche carte).
    expect(html.indexOf("Mod 码")).toBeGreaterThan(-1);
  });

  it("anonyme : invitation discrète (lien), compteur servi", () => {
    const html = renderIn(
      h(ModDetail, { entry: modItem(), votes: 9, voted: false, signedIn: false }),
    );
    expect(html).toContain('data-testid="mod-share-vote"');
    expect(html).toContain('href="/signin?return_to=%2Fmods%2Fmod-x"');
    expect(occurrences(html, ">9</span>")).toBe(1);
  });

  it("fiche privée (non votable côté API) : pas de bloc", () => {
    const html = renderIn(
      h(ModDetail, { entry: modItem({ visibility: "private" }), votes: 0, signedIn: true }),
    );
    expect(html).not.toContain("mod-share-vote");
  });

  it("fiche non approuvée : pas de bloc", () => {
    const html = renderIn(h(ModDetail, { entry: modItem({ status: "pending" }), signedIn: true }));
    expect(html).not.toContain("mod-share-vote");
  });
});

/* ------------------------------------------------------------------ */
/* D — Fiche détail carte collection                                   */

describe("D — /maps/<id> collection : vote dans l'encadré du code de partage", () => {
  it("bloc présent avec compteur ; anonyme → invitation discrète", () => {
    const html = renderIn(
      h(CollectedMapDetail, { map: mapItem("map-a", { title: "A" }), admin: false, votes: 6, voted: false, signedIn: false }),
    );
    expect(html).toContain('data-testid="collected-share-vote"');
    expect(html).toContain("喜欢这张地图？");
    expect(html).toContain('href="/signin?return_to=%2Fmaps%2Fmap-a"');
    expect(occurrences(html, ">6</span>")).toBe(1);
  });

  it("connecté + voté : état actif", () => {
    const html = renderIn(
      h(CollectedMapDetail, {
        map: mapItem("map-a", { title: "A" }),
        admin: false,
        votes: 2,
        voted: true,
        signedIn: true,
      }),
    );
    expect(html).toContain('data-testid="collected-share-vote"');
    expect(html).toContain("is-voted");
  });

  it("fiche cachée (admin seul) : pas de vote — l'API la refuse", () => {
    const html = renderIn(
      h(CollectedMapDetail, {
        map: mapItem("map-a", { title: "A", visibility: "hidden" }),
        admin: true,
        votes: 0,
        signedIn: true,
      }),
    );
    expect(html).not.toContain("collected-share-vote");
  });
});

/* ------------------------------------------------------------------ */
/* E — Profil créateur (page serveur, vraie D1 en mémoire)             */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

/** Adaptateur D1 minimal (prepare → bind/first/all/run), même patron que
 * tests/votes.test.ts : l'app attend l'API D1, pas DatabaseSync brut. */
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

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const C_ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let sqlite: DatabaseSync;

function as(user: { userId: string; email: string } | null) {
  getChatGPTUser.mockResolvedValue(user as never);
}
const bob = { userId: BOB, email: "bob@sites.test" };
const alice = { userId: ALICE, email: "alice@sites.test" };

function vote(userId: string, type: string, targetId: string) {
  sqlite
    .prepare(
      "INSERT INTO votes (id, target_type, target_id, user_id, created_at) VALUES (?, ?, ?, ?, '2026-12-10T00:00:00Z')",
    )
    .run(`v-${type}-${targetId}-${userId}`, type, targetId, userId);
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
  });
  sqlite
    .prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at, discord_id) VALUES (?, ?, 'n1', 'x', 1, 'd')",
    )
    .run(ALICE, "alice@sites.test");
  sqlite
    .prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at, discord_id) VALUES (?, ?, 'n2', 'x', 1, 'd2')",
    )
    .run(BOB, "bob@sites.test");
  sqlite
    .prepare(
      "INSERT INTO creators (id, name, role, position, created_at, user_id, bio, status) VALUES (?, 'AliceCreator', '', 0, '2026-12-01T00:00:00Z', ?, '', 'published')",
    )
    .run(C_ALICE, ALICE);
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, reviewed_at) VALUES ('map-alice', ?, 'Alice', 'Carte Alice', 's', 'd', 'r1', 8, 'pvp', '', 'approved', '', '', 0, '', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(ALICE);
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, created_at, updated_at) VALUES ('mod-alice', ?, 'community', ?, 'approved', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(ALICE, JSON.stringify({ title: "Mod Alice" }));
  as(null);
});

/** Nombre de compteurs de vote (.vote-count) affichant exactement `n`. */
const voteCounts = (html: string, n: number) =>
  (html.match(new RegExp(`class="vote-count"[^>]*>${n}</span>`, "g")) ?? []).length;

const renderProfile = async () =>
  renderIn(await CreatorProfilePage({ params: Promise.resolve({ id: C_ALICE }) }));

describe("E — /createurs/<id> : chaque fiche map/mod porte son vote", () => {
  it("lecteur votant (autre joueur) : 2 boutons actifs, compteurs servis en SSR", async () => {
    vote(BOB, "map", "map-alice");
    vote(BOB, "mod", "mod-alice");
    as(bob);
    const html = await renderProfile();
    expect(occurrences(html, 'class="vote-btn')).toBe(2);
    expect(occurrences(html, 'aria-pressed="true"')).toBe(2);
    // Compteurs agrégés par la page (une fiche map + une fiche mod = 1 chacun).
    // Ciblé sur .vote-count : le profil affiche aussi des pastilles de total
    // (« Cartes 1 », « Mods 1 ») depuis la mission createurs-ui.
    expect(voteCounts(html, 1)).toBe(2);
    expect(html).toContain("Carte Alice");
    expect(html).toContain("Mod Alice");
  });

  it("anonyme : invitation discrète vers la connexion, page intacte", async () => {
    const html = await renderProfile();
    expect(occurrences(html, 'href="/signin?return_to=%2Fcreateurs%2F')).toBe(2);
    expect(html).toContain("登录后投票");
  });

  it("créateur sur SON profil : fiches automatiques = compteur seul (is-static)", async () => {
    vote(BOB, "map", "map-alice");
    vote(BOB, "mod", "mod-alice");
    as(alice);
    const html = await renderProfile();
    expect(occurrences(html, "is-static")).toBe(2);
    expect(html).not.toContain("aria-pressed");
    expect(voteCounts(html, 1)).toBe(2);
  });
});

/* ------------------------------------------------------------------ */
/* F — Mission m-cartes : like sur la vitrine + cartes unifiées        */

/** Aucun contrôle interactif (button/a/input/select) dans un <a>. */
function nestedInteractiveInLinks(html: string): string[] {
  const out: string[] = [];
  const re = /<a\b[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)))
    if (/<(button|a|input|select|textarea)\b/.test(m[1])) out.push(m[0].slice(0, 120));
  return out;
}

function feature(type: "map" | "mod", id: string, rank: number) {
  sqlite
    .prepare(
      "INSERT INTO featured_items (target_type, target_id, rank, featured_at, featured_by) VALUES (?, ?, ?, '2026-12-10T00:00:00Z', NULL)",
    )
    .run(type, id, rank);
}

const renderMaps = async () => renderIn(await MapsPage({ searchParams: Promise.resolve({}) }));

describe("F — /maps vitrine « À la une » : like sur chaque carte (SSR)", () => {
  it("lecteur connecté : vote carte ET mod, compteurs + état servis, hors du lien", async () => {
    feature("map", "map-alice", 1);
    feature("mod", "mod-alice", 1);
    vote(BOB, "map", "map-alice");
    vote(ALICE, "map", "map-alice");
    vote(BOB, "mod", "mod-alice");
    as(bob);
    const html = await renderMaps();
    const start = html.indexOf('class="pg-showcase"');
    expect(start).toBeGreaterThan(-1);
    const showcase = html.slice(start, html.indexOf("</section>", start));
    expect(occurrences(showcase, 'class="vote-btn')).toBe(2);
    expect(occurrences(showcase, 'aria-pressed="true"')).toBe(2);
    expect(showcase).toContain(">2</span>");
    expect(showcase).toContain(">1</span>");
    // Jamais de bouton imbriqué dans le lien de la carte.
    expect(nestedInteractiveInLinks(showcase)).toEqual([]);
    expect(occurrences(showcase, 'class="pg-showcase-foot"')).toBe(2);
    expect(showcase).toContain('href="/maps/map-alice"');
    expect(showcase).toContain('href="/mods/mod-alice"');
  });

  it("anonyme : invitation /signin, vitrine rendue", async () => {
    feature("map", "map-alice", 1);
    const html = await renderMaps();
    const start = html.indexOf('class="pg-showcase"');
    const showcase = html.slice(start, html.indexOf("</section>", start));
    expect(occurrences(showcase, 'href="/signin?return_to=%2Fmaps"')).toBe(1);
    expect(showcase).toContain("Carte Alice");
  });

  it("ordre m26 : vitrine rendue après le hero et AVANT la liste communautaire", async () => {
    feature("map", "map-alice", 1);
    const html = await renderMaps();
    const hero = html.indexOf('class="pg-hero-title"');
    const showcase = html.indexOf('class="pg-showcase"');
    const community = html.indexOf('class="pg-community-');
    expect(hero).toBeGreaterThan(-1);
    expect(community).toBeGreaterThan(-1);
    expect(showcase).toBeGreaterThan(hero);
    expect(showcase).toBeLessThan(community);
  });

  it("panne des votes : vitrine toujours rendue, compteurs à 0", async () => {
    feature("map", "map-alice", 1);
    sqlite.exec("DROP TABLE votes");
    as(bob);
    const html = await renderMaps();
    const start = html.indexOf('class="pg-showcase"');
    expect(start).toBeGreaterThan(-1);
    const showcase = html.slice(start, html.indexOf("</section>", start));
    expect(occurrences(showcase, 'class="vote-btn')).toBe(1);
    expect(showcase).toContain(">0</span>");
    expect(showcase).not.toContain('aria-pressed="true"');
  });
});

describe("F — /maps vitrine « À la une » : créateur visible (même rendu que la liste)", () => {
  const showcaseOf = (html: string) => {
    const start = html.indexOf('class="pg-showcase"');
    expect(start).toBeGreaterThan(-1);
    return html.slice(start, html.indexOf("</section>", start));
  };

  it("carte : auteur + badge vérifié dans la ligne meta ; mod : auteur seul", async () => {
    sqlite.prepare("UPDATE maps SET author_verified = 1 WHERE id = 'map-alice'").run();
    sqlite
      .prepare("UPDATE community_mods SET body = ? WHERE id = 'mod-alice'")
      .run(JSON.stringify({ title: "Mod Alice", author: "Alice Modder" }));
    feature("map", "map-alice", 1);
    feature("mod", "mod-alice", 1);
    const showcase = showcaseOf(await renderMaps());
    expect(occurrences(showcase, 'class="pg-showcase-meta"')).toBe(2);
    expect(occurrences(showcase, 'class="map-card-author"')).toBe(2);
    expect(showcase).toMatch(/class="map-card-author">Alice<em class="verified-chip"/);
    expect(showcase).toContain('class="map-card-author">Alice Modder</span>');
    expect(occurrences(showcase, 'class="verified-chip"')).toBe(1);
    expect(showcase).toContain("创作者已验证");
    expect(nestedInteractiveInLinks(showcase)).toEqual([]);
  });

  it("badge vérifié localisé (en / fr)", async () => {
    sqlite.prepare("UPDATE maps SET author_verified = 1 WHERE id = 'map-alice'").run();
    feature("map", "map-alice", 1);
    for (const [locale, label] of [
      ["en", "Verified creator"],
      ["fr", "Créateur vérifié"],
    ] as const) {
      vi.mocked(requestLocale).mockResolvedValueOnce(locale);
      const showcase = showcaseOf(await renderMaps());
      expect(showcase).toContain(label);
      expect(showcase).toContain('class="map-card-author">Alice<');
    }
  });

  it("créateur absent : aucune ligne meta (pas de span vide)", async () => {
    feature("mod", "mod-alice", 1); // corps sans author
    const showcase = showcaseOf(await renderMaps());
    expect(showcase).not.toContain("pg-showcase-meta");
    expect(showcase).not.toContain("map-card-author");
  });
});

describe("F — collection /maps : cartes dans la famille vitrine", () => {
  const items = [
    mapItem("map-a", { title: "Carte A", votes: 3, images: ["/img/a.png"], test_status: "working" }),
    mapItem("map-b", { title: "Carte B" }),
  ];

  it("structure vitrine : couverture dimensionnée, CTA, actions hors du lien", () => {
    const html = renderIn(h(CollectedMaps, { items, signedIn: true, admin: true }), "fr");
    expect(occurrences(html, 'class="pg-showcase-card collection-item pg-cat pg-cat--')).toBe(2);
    expect(html).toContain('width="640" height="360"');
    expect(html).toContain("pg-showcase-art--contain");
    // Repli sans image : icône + libellé existant.
    expect(html).toContain("pg-showcase-art--empty");
    expect(occurrences(html, "Voir la fiche")).toBe(2);
    expect(html).toContain("pg-showcase-state is-working");
    expect(occurrences(html, 'href="/maps/map-a/edit"')).toBe(1);
    expect(nestedInteractiveInLinks(html)).toEqual([]);
    // Nom accessible du lien = titre + CTA (ids présents).
    expect(html).toContain('aria-labelledby="collection-map-a-title collection-map-a-cta"');
    expect(html).toContain('id="collection-map-a-title"');
  });

  it("CTA localisé dans les 3 locales (clé pages.archives.showcaseCta)", () => {
    for (const [locale, cta] of [
      ["zh", "查看档案"],
      ["en", "View the record"],
      ["fr", "Voir la fiche"],
    ] as const)
      expect(renderIn(h(CollectedMaps, { items }), locale)).toContain(cta);
  });

  it("gestion admin : surface fonctionnelle (code + modifier), toujours sans vote", () => {
    const html = renderIn(h(CollectedMaps, { items, admin: true, manage: true }));
    expect(occurrences(html, 'class="vote-btn')).toBe(0);
    expect(occurrences(html, "collection-code")).toBe(2);
    expect(occurrences(html, "/edit\"")).toBe(2);
  });
});

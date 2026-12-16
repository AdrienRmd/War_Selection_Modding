import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sitemap dynamique des profils joueurs (02/12/2026) : /sitemap.xml devient un
// <sitemapindex> (statique + /sitemap-players-<n>.xml paginés depuis D1).

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import {
  activityDay,
  isIndexablePlayerName,
  pageCount,
  parsePageParam,
  playerSitemapEntries,
  renderPlayersUrlset,
  renderSitemapIndex,
  resetPlayerSitemapCacheForTests,
  staticSitemapLastmod,
  PLAYER_SITEMAP_MIN_GAMES,
  PLAYER_SITEMAP_PAGE_SIZE,
} from "@/lib/player-sitemap";
import { GET as indexGET } from "@/app/api/sitemap/route";
import { GET as chunkGET } from "@/app/api/sitemap/players/[n]/route";

const ORIGIN = "https://stats.warselection.fr";
let rows: { player_name: string; last_played: string | null }[] = [];
let queries = 0;
let lastSql = "";
let lastBound: unknown[] = [];

beforeEach(() => {
  resetPlayerSitemapCacheForTests();
  queries = 0;
  envStub.BUCKET = {};
  envStub.DB = {
    prepare(sql: string) {
      expect(sql).toMatch(/^SELECT /); // lecture seule
      // L'index lit aussi replays/contenu (tests/content-sitemap.test.ts) :
      // ici, seules les lectures des profils renvoient des lignes.
      const players = sql.includes("replay_player_games");
      if (players) lastSql = sql;
      return {
        bind(...values: unknown[]) {
          if (players) lastBound = values;
          return {
            async all<T>() {
              if (!players) return { results: [] as T[] };
              queries += 1;
              return { results: rows as unknown as T[] };
            },
          };
        },
      };
    },
  };
});
afterEach(() => {
  rows = [];
});

const chunk = (n: string) =>
  chunkGET(new Request(`${ORIGIN}/sitemap-players-${n}.xml`), {
    params: Promise.resolve({ n }),
  });
const locsOf = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);

describe("lib/player-sitemap — pages minces exclues (SEO 12/12)", () => {
  it("ne déclare que les profils à ≥ 5 parties publiées (filtre SQL lié)", async () => {
    expect(PLAYER_SITEMAP_MIN_GAMES).toBe(5);
    rows = [{ player_name: "dbat", last_played: "2026-12-01T10:00:00.000Z" }];
    await playerSitemapEntries(new Date("2026-12-12T00:00:00Z"));
    expect(lastSql).toMatch(/GROUP BY player_name HAVING COUNT\(\*\) >= \? ORDER BY/);
    expect(lastBound).toEqual([PLAYER_SITEMAP_MIN_GAMES]);
  });
});

describe("lib/player-sitemap — règles pures", () => {
  it("ne retient que les noms résolus tels quels par /player/<nom>", () => {
    expect(isIndexablePlayerName("dbat")).toBe(true);
    expect(isIndexablePlayerName("Café & 'co'")).toBe(true);
    expect(isIndexablePlayerName("x".repeat(40))).toBe(true);
    for (const bad of ["", " dbat", "dbat ", "x".repeat(41), ".", "..", "a\u0001b", "a￾b"])
      expect(isIndexablePlayerName(bad), JSON.stringify(bad)).toBe(false);
  });

  it("lastmod = jour de dernière activité, jamais futur", () => {
    expect(activityDay("2026-11-30T23:59:59.000Z", "2026-12-02")).toBe("2026-11-30");
    expect(activityDay("2027-01-01T00:00:00.000Z", "2026-12-02")).toBe("2026-12-02");
    expect(activityDay("n/a", "2026-12-02")).toBeUndefined();
    expect(activityDay(null, "2026-12-02")).toBeUndefined();
  });

  it("bornes de pagination : 1..pages, forme canonique uniquement", () => {
    expect(PLAYER_SITEMAP_PAGE_SIZE).toBeLessThanOrEqual(50_000);
    expect(pageCount(0)).toBe(0);
    expect(pageCount(50_000)).toBe(1);
    expect(pageCount(50_001)).toBe(2);
    expect(parsePageParam("1", 2)).toBe(1);
    expect(parsePageParam("2", 2)).toBe(2);
    for (const bad of ["0", "3", "01", "-1", "1.5", "abc", "", "99999999999"])
      expect(parsePageParam(bad, 2), bad).toBeNull();
  });

  it("index paginé : un chunk par tranche, lastmod = max du chunk", () => {
    const entries = [
      { name: "a", lastmod: "2026-01-01" },
      { name: "b", lastmod: "2026-03-01" },
      { name: "c", lastmod: "2026-02-01" },
    ];
    const xml = renderSitemapIndex({ staticLastmod: "2026-12-01", players: entries }, 2);
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/sitemap-static.xml`,
      `${ORIGIN}/sitemap-players-1.xml`,
      `${ORIGIN}/sitemap-players-2.xml`,
    ]);
    expect([...xml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((m) => m[1])).toEqual([
      "2026-12-01",
      "2026-03-01",
      "2026-02-01",
    ]);
  });

  it("URL encodées comme le canonical de la page et échappées XML", () => {
    const xml = renderPlayersUrlset([{ name: "Café & 'co'", lastmod: undefined }]);
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/player/${encodeURIComponent("Café & 'co'").replace(/'/g, "&apos;")}`,
    ]);
    expect(xml).not.toContain("<lastmod>");
  });
});

describe("routes /sitemap.xml et /sitemap-players-<n>.xml (D1 stub)", () => {
  it("index valide : statique + 1 chunk, XML application/xml", async () => {
    rows = [
      { player_name: "dbat", last_played: "2026-11-20T10:00:00.000Z" },
      { player_name: "zed", last_played: "2026-12-01T10:00:00.000Z" },
    ];
    const res = await indexGET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    expect(res.headers.get("cache-control")).toMatch(/max-age=\d+/);
    const xml = await res.text();
    expect(xml).toMatch(
      /^<\?xml version="1.0" encoding="UTF-8"\?>\n<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/,
    );
    expect(xml.trim().endsWith("</sitemapindex>")).toBe(true);
    expect(xml).not.toContain("<url>");
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/sitemap-static.xml`,
      `${ORIGIN}/sitemap-players-1.xml`,
    ]);
    expect(xml).toContain(`<lastmod>${staticSitemapLastmod}</lastmod>`);
    expect(xml).toContain("<lastmod>2026-12-01</lastmod>");
  });

  it("chunk 1 → 200 avec les profils filtrés, sans lastmod futur", async () => {
    rows = [
      { player_name: "dbat", last_played: "2026-11-20T10:00:00.000Z" },
      { player_name: " padded", last_played: "2026-11-20T10:00:00.000Z" },
      { player_name: "future", last_played: "2999-01-01T00:00:00.000Z" },
    ];
    const res = await chunk("1");
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<urlset");
    expect(locsOf(xml)).toEqual([`${ORIGIN}/player/dbat`, `${ORIGIN}/player/future`]);
    const today = new Date().toISOString().slice(0, 10);
    for (const m of xml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)) expect(m[1]! <= today).toBe(true);
  });

  it("n hors bornes → 404 (0, n > pages, non canonique)", async () => {
    rows = [{ player_name: "dbat", last_played: "2026-11-20T10:00:00.000Z" }];
    for (const n of ["0", "2", "01", "999"]) expect((await chunk(n)).status, n).toBe(404);
  });

  it("aucun joueur → index sans chunk, /sitemap-players-1.xml → 404", async () => {
    const xml = await (await indexGET()).text();
    expect(locsOf(xml)).toEqual([`${ORIGIN}/sitemap-static.xml`]);
    expect((await chunk("1")).status).toBe(404);
  });

  it("D1 indisponible : index statique seul, chunk 503", async () => {
    envStub.DB = undefined;
    const xml = await (await indexGET()).text();
    expect(locsOf(xml)).toEqual([`${ORIGIN}/sitemap-static.xml`]);
    expect((await chunk("1")).status).toBe(503);
  });

  it("une seule lecture D1 par fenêtre de cache (crawl de l'index + chunks)", async () => {
    rows = [{ player_name: "dbat", last_played: "2026-11-20T10:00:00.000Z" }];
    await indexGET();
    await chunk("1");
    await playerSitemapEntries();
    expect(queries).toBe(1);
  });
});

describe("câblage : rewrites, partie statique, robots", () => {
  it("aucun public/sitemap.xml (masquerait l'index servi par route)", () => {
    expect(existsSync(new URL("../public/sitemap.xml", import.meta.url))).toBe(false);
  });

  it("les rewrites next.config matchent via le moteur vinext", async () => {
    const { default: config } = await import("../next.config");
    const rules = (await config.rewrites!()) as { source: string; destination: string }[];
    // Module interne de vinext (non exporté) : chargé par chemin de fichier.
    const matcherUrl = new URL(
      "../node_modules/vinext/dist/config/config-matchers.js",
      import.meta.url,
    ).href;
    const { matchConfigPattern } = (await import(/* @vite-ignore */ matcherUrl)) as {
      matchConfigPattern: (path: string, pattern: string) => Record<string, string> | null;
    };
    const find = (p: string) =>
      rules.map((r) => ({ r, m: matchConfigPattern(p, r.source) })).find((x) => x.m !== null);
    expect(find("/sitemap.xml")?.r.destination).toBe("/api/sitemap");
    expect(find("/sitemap-players-3.xml")?.m).toEqual({ n: "3" });
    expect(find("/sitemap-players-x.xml")).toBeUndefined();
  });

  it("lib/sitemap-static.json est cohérent avec public/sitemap-static.xml", () => {
    const xml = readFileSync(new URL("../public/sitemap-static.xml", import.meta.url), "utf8");
    const meta = JSON.parse(
      readFileSync(new URL("../lib/sitemap-static.json", import.meta.url), "utf8"),
    ) as { lastmod: string; urls: number };
    const days = [...xml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((m) => m[1]!).sort();
    expect(meta.urls).toBe(locsOf(xml).length);
    expect(meta.lastmod).toBe(days.at(-1));
    expect(xml).not.toContain("/player/");
  });

  it("robots.txt référence toujours /sitemap.xml (index)", () => {
    const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    expect(robots).toContain("Sitemap: https://stats.warselection.fr/sitemap.xml");
  });
});

// Discord uniquement (09/12/2026) : /signup n'a plus de rendu (redirection
// permanente vers /signin, testée dans auth-discord-ui.test.ts).
describe("/signin hors index (point ouvert n°3, audit 02/12)", () => {
  it.each(["signin"])("/%s : robots noindex,follow + canonical propre", async (p) => {
    vi.doMock("@/lib/page-metadata", () => ({
      pageMetadata: async (_key: string, path?: string) => ({
        title: "t",
        ...(path ? { alternates: { canonical: `${ORIGIN}${path}` } } : {}),
      }),
    }));
    const mod = (await import(`@/app/${p}/page.tsx`)) as {
      generateMetadata: () => Promise<{
        robots?: { index?: boolean; follow?: boolean };
        alternates?: { canonical?: string };
      }>;
    };
    const meta = await mod.generateMetadata();
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe(`${ORIGIN}/${p}`);
  });
});

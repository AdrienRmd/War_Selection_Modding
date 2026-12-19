import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sitemap solide (SEO 16/12/2026) : /sitemap-content.xml (créateurs, cartes,
// mods publiés) + /sitemap-replays-<n>.xml (replays publiés, URL propre
// /replay/<code>), index étendu dans un ordre stable, zéro doublon.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import {
  CONTENT_SITEMAP_SQL,
  REPLAY_SITEMAP_PAGE_SIZE,
  REPLAY_SITEMAP_SQL,
  contentSitemapEntries,
  contentUrl,
  isIndexableId,
  renderContentUrlset,
  renderReplaysUrlset,
  replaySitemapEntries,
  resetContentSitemapCachesForTests,
} from "@/lib/content-sitemap";
import { renderSitemapIndex, resetPlayerSitemapCacheForTests } from "@/lib/player-sitemap";
import {
  isCanonicalReplayCode,
  replayCodeFromLocation,
  replayCodeFromPath,
  replayHref,
} from "@/lib/replay-url";
import { GET as indexGET } from "@/app/api/sitemap/route";
import { GET as replaysGET } from "@/app/api/sitemap/replays/[n]/route";
import { GET as contentGET } from "@/app/api/sitemap/content/route";

const ORIGIN = "https://stats.warselection.fr";
const A = "ZoGZhtFPewj";
const B = "JUqOV1ljGxg";
const C = "vjaltkPV6C6";

type Row = Record<string, unknown>;
let tables: { replays: Row[]; creators: Row[]; maps: Row[]; mods: Row[]; players: Row[] };
let sqls: string[] = [];

/** D1 simulée : aiguillage par table, toute requête doit être un SELECT. */
beforeEach(() => {
  resetContentSitemapCachesForTests();
  resetPlayerSitemapCacheForTests();
  tables = { replays: [], creators: [], maps: [], mods: [], players: [] };
  sqls = [];
  envStub.BUCKET = {};
  envStub.DB = {
    prepare(sql: string) {
      expect(sql).toMatch(/^SELECT /); // lecture seule
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i);
      sqls.push(sql);
      const rows = sql.includes("replay_player_games")
        ? tables.players
        : sql.includes("FROM replays")
          ? tables.replays
          : sql.includes("FROM creators")
            ? tables.creators
            : sql.includes("FROM maps")
              ? tables.maps
              : sql.includes("FROM community_mods")
                ? tables.mods
                : [];
      return {
        bind: () => ({ all: async <T>() => ({ results: rows as unknown as T[] }) }),
      };
    },
  };
});

const locsOf = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);
const lastmodsOf = (xml: string) =>
  [...xml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((m) => m[1]!);
const replaysChunk = (n: string) =>
  replaysGET(new Request(`${ORIGIN}/sitemap-replays-${n}.xml`), {
    params: Promise.resolve({ n }),
  });

describe("lib/replay-url — URL propre des replays", () => {
  it("code canonique → /replay/<code>, saisie brute → forme query", () => {
    expect(replayHref(A)).toBe(`/replay/${A}`);
    expect(replayHref(A, "[TIR] k")).toBe(`/replay/${A}?p=%5BTIR%5D+k`);
    expect(replayHref(A, null, { view: "classic" })).toBe(`/replay/${A}?view=classic`);
    expect(replayHref(`rep-${A}`)).toBe(`/replay?code=rep-${A}`);
    expect(replayHref(`${A}6v6`, "x")).toBe(`/replay?code=${A}6v6&p=x`);
  });

  it("lecture du code : chemin prioritaire, query de /replay en repli", () => {
    expect(replayCodeFromPath(`/replay/${A}`)).toBe(A);
    expect(replayCodeFromPath(`/replay/${A}/`)).toBe(A);
    expect(replayCodeFromPath(`/replay/rep-${A}`)).toBeNull();
    expect(replayCodeFromPath("/replay")).toBeNull();
    expect(replayCodeFromLocation(`/replay/${A}`, `?code=${B}`)).toBe(A);
    expect(replayCodeFromLocation("/replay", `?code=rep-${B}`)).toBe(`rep-${B}`);
    expect(replayCodeFromLocation("/players", `?code=${B}`)).toBeNull();
    for (const bad of ["", "short", `${A}x`, "abc-def-ghi", "ÀoGZhtFPewj"])
      expect(isCanonicalReplayCode(bad), bad).toBe(false);
  });
});

describe("/sitemap-replays-<n>.xml — replays publiés", () => {
  it("filtre SQL status='published', ordre stable, lecture seule", async () => {
    expect(REPLAY_SITEMAP_SQL).toMatch(
      /FROM replays WHERE status = 'published' ORDER BY created_at, code$/,
    );
    tables.replays = [{ code: A, created_at: "2026-11-01T10:00:00Z" }];
    await replaySitemapEntries(new Date("2026-12-16T12:00:00Z"));
    expect(sqls).toEqual([REPLAY_SITEMAP_SQL]);
  });

  it("loc /replay/<code>, codes non résolubles exclus, lastmod jour ISO borné", async () => {
    tables.replays = [
      { code: A, created_at: "2026-10-31T09:15:00Z" },
      { code: "rep-xxxxxxxxxxx", created_at: "2026-11-01T00:00:00Z" },
      { code: "trop-court", created_at: "2026-11-01T00:00:00Z" },
      { code: B, created_at: "2999-01-01T00:00:00Z" },
      { code: C, created_at: null },
      { code: A, created_at: "2026-11-02T00:00:00Z" }, // doublon défensif
    ];
    const entries = await replaySitemapEntries(new Date("2026-12-16T12:00:00Z"));
    expect(entries).toEqual([
      { code: A, lastmod: "2026-10-31" },
      { code: B, lastmod: "2026-12-16" },
      { code: C, lastmod: undefined },
    ]);
    const xml = renderReplaysUrlset(entries);
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/replay/${A}`,
      `${ORIGIN}/replay/${B}`,
      `${ORIGIN}/replay/${C}`,
    ]);
    expect(lastmodsOf(xml)).toEqual(["2026-10-31", "2026-12-16"]);
    expect(xml).not.toContain("?code=");
  });

  it("route : 200 urlset, 404 hors bornes, 503 si D1 indisponible", async () => {
    tables.replays = [{ code: A, created_at: "2026-11-01T00:00:00Z" }];
    const res = await replaysChunk("1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(locsOf(await res.text())).toEqual([`${ORIGIN}/replay/${A}`]);
    for (const n of ["0", "2", "01", "x"]) expect((await replaysChunk(n)).status, n).toBe(404);
    resetContentSitemapCachesForTests();
    envStub.DB = undefined;
    expect((await replaysChunk("1")).status).toBe(503);
  });

  it("mémoïsation : une lecture D1 par fenêtre de 15 min", async () => {
    tables.replays = [{ code: A, created_at: "2026-11-01T00:00:00Z" }];
    const t0 = new Date("2026-12-16T12:00:00Z");
    await replaySitemapEntries(t0);
    await replaySitemapEntries(new Date(t0.getTime() + 14 * 60_000));
    expect(sqls.length).toBe(1);
    await replaySitemapEntries(new Date(t0.getTime() + 15 * 60_000));
    expect(sqls.length).toBe(2);
  });

  it("pagination ≤ 50 000 URL par fichier", () => {
    expect(REPLAY_SITEMAP_PAGE_SIZE).toBe(50_000);
  });
});

describe("/sitemap-content.xml — créateurs, cartes, mods publiés", () => {
  it("filtres de statut : créateurs published, cartes/mods approved ET public", () => {
    expect(CONTENT_SITEMAP_SQL.creator).toMatch(/FROM creators WHERE status = 'published'/);
    expect(CONTENT_SITEMAP_SQL.creator).toContain("COALESCE(updated_at, moderated_at, created_at)");
    expect(CONTENT_SITEMAP_SQL.map).toMatch(
      /FROM maps WHERE status = 'approved' AND visibility = 'public'/,
    );
    expect(CONTENT_SITEMAP_SQL.mod).toMatch(
      /FROM community_mods WHERE status = 'approved' AND visibility = 'public'/,
    );
  });

  it("ordre créateurs → cartes → mods, lastmod = updated_at (jour, borné)", async () => {
    tables.creators = [
      { id: "c1", lastmod: "2026-12-09T12:55:19.604Z" },
      { id: "c2", lastmod: "2026-12-16T21:41:42+01:00" },
      { id: " bad", lastmod: "2026-12-01" },
    ];
    tables.maps = [
      { id: "m1", created_at: "2026-12-09T22:01:24Z", updated_at: "2026-12-10T18:41:19Z" },
    ];
    tables.mods = [
      { id: "d1", created_at: "2026-12-16T13:24:52Z", updated_at: "2999-01-01T00:00:00Z" },
    ];
    const entries = await contentSitemapEntries(new Date("2026-12-16T22:00:00Z"));
    const xml = renderContentUrlset(entries);
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/createurs/c1`,
      `${ORIGIN}/createurs/c2`,
      `${ORIGIN}/maps/m1`,
      `${ORIGIN}/mods/d1`,
    ]);
    expect(lastmodsOf(xml)).toEqual(["2026-12-09", "2026-12-16", "2026-12-10", "2026-12-16"]);
  });

  it("identifiants encodés comme le canonical des pages", () => {
    expect(contentUrl({ kind: "creator", id: "a b&c" })).toBe(`${ORIGIN}/createurs/a%20b%26c`);
    expect(isIndexableId("")).toBe(false);
    expect(isIndexableId("..")).toBe(false);
    expect(isIndexableId("a\u0001")).toBe(false);
  });

  it("route : 200, 404 sans contenu, 503 si D1 indisponible", async () => {
    expect((await contentGET()).status).toBe(404);
    resetContentSitemapCachesForTests();
    tables.creators = [{ id: "c1", lastmod: "2026-12-09" }];
    const res = await contentGET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(locsOf(await res.text())).toEqual([`${ORIGIN}/createurs/c1`]);
    resetContentSitemapCachesForTests();
    envStub.DB = undefined;
    expect((await contentGET()).status).toBe(503);
  });
});

describe("index /sitemap.xml étendu", () => {
  it("ordre stable : static, content, replays, players ; lastmod = max par fichier", () => {
    const xml = renderSitemapIndex(
      {
        staticLastmod: "2026-12-16",
        content: [{ lastmod: "2026-12-09" }, { lastmod: "2026-12-10" }],
        replays: [{ lastmod: "2026-11-01" }, { lastmod: "2026-11-05" }, { lastmod: "2026-11-03" }],
        players: [{ lastmod: "2026-12-01" }],
      },
      2,
    );
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/sitemap-static.xml`,
      `${ORIGIN}/sitemap-content.xml`,
      `${ORIGIN}/sitemap-replays-1.xml`,
      `${ORIGIN}/sitemap-replays-2.xml`,
      `${ORIGIN}/sitemap-players-1.xml`,
    ]);
    expect(lastmodsOf(xml)).toEqual([
      "2026-12-16",
      "2026-12-10",
      "2026-11-05",
      "2026-11-03",
      "2026-12-01",
    ]);
  });

  it("route : toutes les parties, une partie vide est omise", async () => {
    tables.replays = [{ code: A, created_at: "2026-11-01T00:00:00Z" }];
    tables.players = [{ player_name: "dbat", last_played: "2026-11-20T10:00:00.000Z" }];
    const xml = await (await indexGET()).text();
    expect(locsOf(xml)).toEqual([
      `${ORIGIN}/sitemap-static.xml`,
      `${ORIGIN}/sitemap-replays-1.xml`,
      `${ORIGIN}/sitemap-players-1.xml`,
    ]);
  });

  it("D1 indisponible : index réduit à la partie statique", async () => {
    envStub.DB = undefined;
    const res = await indexGET();
    expect(res.status).toBe(200);
    expect(locsOf(await res.text())).toEqual([`${ORIGIN}/sitemap-static.xml`]);
  });
});

describe("zéro doublon entre fichiers", () => {
  it("la partie statique ne recoupe ni le contenu, ni les replays, ni les profils", async () => {
    const staticXml = readFileSync(
      new URL("../public/sitemap-static.xml", import.meta.url),
      "utf8",
    );
    const staticLocs = new Set(locsOf(staticXml));
    tables.creators = [{ id: "1e0829ea-b6f7-438f-a621-0cbbbf191393", lastmod: "2026-12-09" }];
    tables.maps = [
      { id: "892a586c-6d7d-42df-848a-42c7077139bd", created_at: "2026-12-09", updated_at: null },
    ];
    tables.mods = [
      { id: "f0403c53-dfff-47c3-bc6c-73f4e8a2e232", created_at: "2026-12-16", updated_at: null },
    ];
    tables.replays = [{ code: A, created_at: "2026-11-01" }];
    const dyn = [
      ...locsOf(renderContentUrlset(await contentSitemapEntries())),
      ...locsOf(renderReplaysUrlset(await replaySitemapEntries())),
    ];
    for (const loc of dyn) expect(staticLocs.has(loc), loc).toBe(false);
    expect(new Set(dyn).size).toBe(dyn.length);
    // Les fiches dynamiques ont chacune leur fichier : aucun préfixe partagé
    // entre la partie statique et un sitemap dynamique.
    for (const loc of staticLocs)
      expect(loc).not.toMatch(/\/(createurs|maps|mods|replay|player)\/(?!candidature$)[^/]+$/);
  });

  it("/lab/battle-table déclaré, /maps/stalingrad jamais (décision Adrien)", () => {
    const staticXml = readFileSync(
      new URL("../public/sitemap-static.xml", import.meta.url),
      "utf8",
    );
    expect(locsOf(staticXml)).toContain(`${ORIGIN}/lab/battle-table`);
    expect(locsOf(staticXml)).not.toContain(`${ORIGIN}/maps/stalingrad`);
  });
});

describe("câblage : rewrites et robots.txt", () => {
  it("rewrites vinext : sitemaps dynamiques + /replay/<code> → /replay?code=", async () => {
    const { default: config } = await import("../next.config");
    const rules = (await config.rewrites!()) as { source: string; destination: string }[];
    const matcherUrl = new URL(
      "../node_modules/vinext/dist/config/config-matchers.js",
      import.meta.url,
    ).href;
    const { matchRewrite } = (await import(/* @vite-ignore */ matcherUrl)) as {
      matchRewrite: (path: string, rewrites: unknown[], ctx: unknown) => string | null;
    };
    const ctx = { headers: new Headers(), cookies: {}, query: new URLSearchParams(), host: "" };
    const rw = (p: string) => matchRewrite(p, rules, ctx);
    expect(rw("/sitemap-content.xml")).toBe("/api/sitemap/content");
    expect(rw("/sitemap-replays-2.xml")).toBe("/api/sitemap/replays/2");
    expect(rw(`/replay/${A}`)).toBe(`/replay?code=${A}`);
    expect(rw("/replay/rep-xxxxxxxxxxx")).toBeNull();
    expect(rw(`/replay/${A}x`)).toBeNull();
    expect(rw(`/replay/${A}/extra`)).toBeNull();
  });

  it("robots.txt : forme query bloquée, forme chemin autorisée (groupes RFC 9309)", () => {
    const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    // RFC 9309 §2.2.1 : un crawler n'évalue QUE le groupe à son nom (s'il
    // existe), sinon le groupe « * » — jamais un mélange des deux. On
    // regroupe donc les Disallow par User-agent au lieu de collecter toutes
    // les lignes du fichier (sinon le Disallow /replay/ du groupe dédié
    // meta-externalagent fausserait le verdict pour un crawler générique).
    const groups = new Map<string, string[]>();
    let current: string[] | null = null;
    for (const line of robots.split(/\r?\n/)) {
      const ua = /^User-agent:\s*(\S+)\s*$/.exec(line);
      const rule = /^Disallow:\s*(\S+)/.exec(line);
      if (ua) {
        current = groups.get(ua[1]!) ?? [];
        groups.set(ua[1]!, current);
      } else if (rule && current) {
        current.push(rule[1]!);
      }
    }
    // Crawleur générique (Google/Bing) : règles du groupe « * » seules.
    const generic = groups.get("*") ?? [];
    expect(generic).toContain("/replay?");
    const blocked = (url: string) => generic.some((r) => url.startsWith(r));
    expect(blocked(`/replay?code=${A}`)).toBe(true);
    expect(blocked(`/replay/${A}`)).toBe(false);
    // Groupe dédié meta-externalagent (anti-OOM, commit 45902c8) : pages de
    // détail bloquées ET reprise intégrale des Disallow du groupe « * »
    // (sinon Meta pourrait crawler /admin, /api…).
    const meta = groups.get("meta-externalagent") ?? [];
    expect(meta).toContain("/replay/");
    for (const r of generic) {
      expect(meta).toContain(r);
    }
  });
});

describe("page /replay — canonical toujours en forme chemin", () => {
  const meta = async (params: Record<string, string>) => {
    vi.doMock("@/lib/page-metadata", () => ({
      pageMetadata: async (_key: string, path?: string) => ({
        title: "t",
        alternates: { canonical: `${ORIGIN}${path ?? "/replay"}` },
        openGraph: { url: `${ORIGIN}${path ?? "/replay"}` },
      }),
      requestLocale: async () => "fr",
    }));
    const mod = (await import("@/app/replay/page.tsx")) as {
      generateMetadata: (a: { searchParams: Promise<Record<string, string>> }) => Promise<{
        robots?: unknown;
        alternates?: { canonical?: string };
      }>;
    };
    return mod.generateMetadata({ searchParams: Promise.resolve(params) });
  };

  // Premier import (à froid) de app/replay/page.tsx : ~5 s de transformation
  // sur le VPS → délai par défaut (5 s) dépassé, échec préexistant constaté
  // sur afbb297 (19/12/2026). Délai explicite, assertions inchangées.
  it("vue match : canonical /replay/<code>, indexable", { timeout: 30_000 }, async () => {
    const m = await meta({ code: A });
    expect(m.alternates?.canonical).toBe(`${ORIGIN}/replay/${A}`);
    expect(m.robots).toBeUndefined();
  });

  it("code saisi non normalisé : canonical vers le code normalisé, noindex", async () => {
    const m = await meta({ code: `rep-${A}` });
    expect(m.alternates?.canonical).toBe(`${ORIGIN}/replay/${A}`);
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("fiche joueur / vue classique : canonical propre, noindex,follow", async () => {
    const variants: Record<string, string>[] = [
      { code: A, p: "dbat" },
      { code: A, view: "classic" },
    ];
    for (const params of variants) {
      const m = await meta(params);
      expect(m.alternates?.canonical).toBe(`${ORIGIN}/replay/${A}`);
      expect(m.alternates?.canonical).not.toContain("?");
      expect(m.robots).toEqual({ index: false, follow: true });
    }
  });

  it("sans code ou code invalide : canonical /replay", async () => {
    expect((await meta({})).alternates?.canonical).toBe(`${ORIGIN}/replay`);
    const bad = await meta({ code: "nimporte" });
    expect(bad.alternates?.canonical).toBe(`${ORIGIN}/replay`);
    expect(bad.robots).toEqual({ index: false, follow: true });
  });
});

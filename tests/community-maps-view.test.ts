import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyCommunityView,
  communityStats,
  defaultCommunityFilters,
  foldText,
  isDefaultView,
  parseCommunityFilters,
  playerBucketOf,
  writeCommunityFilters,
  type CommunityMapLike,
} from "@/lib/community-maps-view";

const map = (o: Partial<CommunityMapLike> & { id: string }): CommunityMapLike => ({
  title: o.id,
  author: "auteur",
  summary: "",
  category: "自定义玩法",
  players: 8,
  reviewed_at: "2026-12-01T00:00:00Z",
  created_at: "2026-11-01T00:00:00Z",
  test_status: "untested",
  votes: 0,
  featured_rank: null,
  ...o,
});

const items = [
  map({
    id: "a",
    title: "Europe Map",
    players: 17,
    votes: 3,
    featured_rank: 1,
    test_status: "working",
  }),
  map({ id: "b", title: "Désert", players: 4, votes: 9, category: "历史战役" }),
  map({ id: "c", title: "Arctique", players: 12, votes: 1, reviewed_at: "2026-12-10T00:00:00Z" }),
];

describe("filtres d'URL /maps (soumissions)", () => {
  it("lit les paramètres valides et retombe sur le défaut sinon", () => {
    expect(parseCommunityFilters({})).toEqual(defaultCommunityFilters);
    expect(
      parseCommunityFilters({
        q: "europe",
        test: "working",
        players: "large",
        order: "votes",
        cat: "历史战役",
      }),
    ).toEqual({ q: "europe", cat: "历史战役", test: "working", players: "large", order: "votes" });
    expect(parseCommunityFilters({ test: "bidon", players: "xxl", order: "drop" })).toEqual(
      defaultCommunityFilters,
    );
    expect(parseCommunityFilters(new URLSearchParams("q=x&order=name")).order).toBe("name");
    expect(parseCommunityFilters({ q: "x".repeat(200) }).q).toHaveLength(80);
  });

  it("écrit l'URL sans les défauts et conserve `sort` de la collection", () => {
    const url = writeCommunityFilters(new URL("https://x.test/maps?sort=likes&q=old"), {
      ...defaultCommunityFilters,
      test: "working",
    });
    expect(url.searchParams.get("sort")).toBe("likes");
    expect(url.searchParams.get("test")).toBe("working");
    expect(url.searchParams.has("q")).toBe(false);
    expect(url.searchParams.has("order")).toBe(false);
  });

  it("isDefaultView ignore les espaces de recherche", () => {
    expect(isDefaultView({ ...defaultCommunityFilters, q: "  " })).toBe(true);
    expect(isDefaultView({ ...defaultCommunityFilters, players: "small" })).toBe(false);
  });
});

describe("vue des soumissions", () => {
  it("ordre serveur conservé par défaut (à la une d'abord)", () => {
    expect(applyCommunityView(items, defaultCommunityFilters).map((m) => m.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("recherche insensible à la casse et aux accents", () => {
    expect(foldText("Désert")).toBe("desert");
    const r = applyCommunityView(items, { ...defaultCommunityFilters, q: "DESERT" });
    expect(r.map((m) => m.id)).toEqual(["b"]);
  });

  it("facettes catégorie, statut de test et taille", () => {
    const f = defaultCommunityFilters;
    expect(applyCommunityView(items, { ...f, cat: "历史战役" }).map((m) => m.id)).toEqual(["b"]);
    expect(applyCommunityView(items, { ...f, test: "working" }).map((m) => m.id)).toEqual(["a"]);
    expect(applyCommunityView(items, { ...f, players: "medium" }).map((m) => m.id)).toEqual(["c"]);
    expect(playerBucketOf(8)).toBe("small");
    expect(playerBucketOf(16)).toBe("medium");
    expect(playerBucketOf(17)).toBe("large");
  });

  it("tris : votes, récence, nom, joueurs", () => {
    const by = (order: typeof defaultCommunityFilters.order) =>
      applyCommunityView(items, { ...defaultCommunityFilters, order }).map((m) => m.id);
    expect(by("votes")).toEqual(["b", "a", "c"]);
    expect(by("recent")[0]).toBe("c");
    expect(by("name")).toEqual(["c", "b", "a"]);
    expect(by("players")).toEqual(["a", "c", "b"]);
  });

  it("statistiques du bandeau", () => {
    const s = communityStats(items);
    expect(s).toMatchObject({ total: 3, authors: 1, working: 1, featured: 1 });
    expect(s.categories[0]).toEqual({ category: "自定义玩法", count: 2 });
  });
});

describe("ordre de la page /maps", () => {
  it("la vitrine « À la une » précède les soumissions des joueurs, puis l'archive", () => {
    const page = readFileSync("app/maps/page.tsx", "utf8");
    const jsx = page.slice(page.indexOf("<main"));
    const community = jsx.indexOf("<CommunityMaps");
    const showcase = jsx.indexOf('className="pg-showcase"');
    expect(community).toBeGreaterThan(0);
    // m26-mapsordre (17/12/2026) : vitrine juste après le hero.
    expect(showcase).toBeGreaterThan(jsx.indexOf("<PageHero"));
    expect(showcase).toBeLessThan(community);
    expect(community).toBeLessThan(jsx.indexOf("{content}"));
    expect(jsx.indexOf("<CommunityMaps")).toBe(jsx.lastIndexOf("<CommunityMaps"));
  });

  it("toutes les règles de la section soumissions sont scopées .pg-maps", () => {
    const css = readFileSync("app/maps.css", "utf8");
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((b) => b.split("{")[0].trim())
      .filter((s) => /pg-(community|facet|linkbtn|card-skeleton)/.test(s));
    expect(selectors.length).toBeGreaterThan(10);
    for (const s of selectors)
      for (const part of s.split(",")) expect(part.trim()).toMatch(/^\.pg-maps /);
  });
});

import { describe, expect, it } from "vitest";
import { makeT } from "@/lib/i18n/catalog";
import {
  CATEGORY_FALLBACK_MAX,
  filterCreatorMaps,
  mapCategoryKey,
  mapCategoryLabel,
  normalizeSearch,
  parseCreatorListSort,
  parseCreatorMapSort,
  sortCreatorList,
  sortCreatorMaps,
  type CreatorMapItem,
} from "@/lib/creator-maps";

// Mission createurs-ui (11/12/2026) — pages créateurs : catégories
// localisées, tri/filtre des cartes du profil, tri de l'annuaire.

const item = (over: Partial<CreatorMapItem>): CreatorMapItem => ({
  id: "x",
  title: "X",
  players: 8,
  category: "自定义玩法",
  createdAt: "2026-12-01T00:00:00Z",
  hasCover: false,
  manual: false,
  votes: 0,
  voted: false,
  ...over,
});

describe("mapCategoryLabel — plus de chinois brut (« 自定义玩法 »)", () => {
  it("relie les 4 catégories canoniques aux clés existantes / dédiées", () => {
    expect(mapCategoryKey("自定义玩法")).toBe("home.modes.custom");
    expect(mapCategoryKey("团队对抗")).toBe("home.modes.team");
    expect(mapCategoryKey("历史战役")).toBe("pages.creators.categories.historical");
    expect(mapCategoryKey(" 生存合作 ")).toBe("pages.creators.categories.survival");
    expect(mapCategoryKey("Custom")).toBe("home.modes.custom");
  });
  it("fr/en : aucun caractère chinois pour les catégories connues", () => {
    for (const locale of ["fr", "en", "ru"] as const) {
      const t = makeT(locale);
      for (const c of ["历史战役", "团队对抗", "生存合作", "自定义玩法"])
        expect(/[㐀-鿿]/.test(mapCategoryLabel(c, t))).toBe(false);
    }
    expect(mapCategoryLabel("自定义玩法", makeT("fr"))).toBe("Partie perso");
    expect(mapCategoryLabel("历史战役", makeT("en"))).toBe("Historical campaign");
  });
  it("repli propre : valeur inconnue nettoyée et tronquée, vide → « inconnu »", () => {
    const t = makeT("en");
    expect(mapCategoryLabel("  Battle   royale ", t)).toBe("Battle royale");
    const long = "A very long and unexpected game mode label from the game";
    const out = mapCategoryLabel(long, t);
    expect(Array.from(out).length).toBe(CATEGORY_FALLBACK_MAX);
    expect(out.endsWith("…")).toBe(true);
    expect(mapCategoryLabel("", t)).toBe("Mode unknown");
    expect(mapCategoryLabel(null, makeT("fr"))).toBe("Mode inconnu");
    // ne coupe jamais au milieu d'un caractère multi-octet
    const cjk = "未知模式".repeat(10);
    expect(Array.from(mapCategoryLabel(cjk, t)).length).toBe(CATEGORY_FALLBACK_MAX);
  });
});

describe("tri des cartes d'un profil", () => {
  const maps = [
    item({ id: "a", title: "Zulu", votes: 2, players: 4, createdAt: "2026-10-01" }),
    item({ id: "b", title: "alpha", votes: 5, players: 16, createdAt: "2026-09-01" }),
    item({ id: "c", title: "Map 10", votes: 2, players: 16, createdAt: "2026-11-01" }),
    item({ id: "d", title: "Map 9", votes: 0, players: 0, createdAt: "2026-12-01" }),
  ];
  const ids = (l: CreatorMapItem[]) => l.map((m) => m.id);
  it("parse : valeur d'URL validée, défaut votes", () => {
    expect(parseCreatorMapSort("recent")).toBe("recent");
    expect(parseCreatorMapSort("players")).toBe("players");
    expect(parseCreatorMapSort("az")).toBe("az");
    expect(parseCreatorMapSort("<script>")).toBe("votes");
    expect(parseCreatorMapSort(undefined)).toBe("votes");
  });
  it("votes ↓ (ex æquo → plus récente), date ↓, nom (numérique), joueurs ↓", () => {
    expect(ids(sortCreatorMaps(maps, "votes", "fr"))).toEqual(["b", "c", "a", "d"]);
    expect(ids(sortCreatorMaps(maps, "recent", "fr"))).toEqual(["d", "c", "a", "b"]);
    expect(ids(sortCreatorMaps(maps, "az", "en"))).toEqual(["b", "d", "c", "a"]);
    expect(ids(sortCreatorMaps(maps, "players", "fr"))).toEqual(["b", "c", "a", "d"]);
  });
  it("ne modifie pas la liste d'entrée", () => {
    const before = ids(maps);
    sortCreatorMaps(maps, "az", "fr");
    expect(ids(maps)).toEqual(before);
  });
});

describe("filtre des cartes d'un profil", () => {
  const t = makeT("fr");
  const label = (c: string) => mapCategoryLabel(c, t);
  const maps = [
    item({ id: "eu", title: "Europe Map", players: 17, category: "自定义玩法" }),
    item({ id: "st", title: "Stalingrad", players: 8, category: "历史战役" }),
  ];
  it("nom, insensible à la casse et aux accents", () => {
    expect(filterCreatorMaps(maps, "  ÉUROPE ", label).map((m) => m.id)).toEqual(["eu"]);
    expect(normalizeSearch("Équipe  Été")).toBe("equipe ete");
  });
  it("mode : libellé localisé ou valeur source", () => {
    expect(filterCreatorMaps(maps, "campagne", label).map((m) => m.id)).toEqual(["st"]);
    expect(filterCreatorMaps(maps, "自定义", label).map((m) => m.id)).toEqual(["eu"]);
  });
  it("plusieurs mots = ET ; joueurs ; vide = tout", () => {
    expect(filterCreatorMaps(maps, "map 17", label).map((m) => m.id)).toEqual(["eu"]);
    expect(filterCreatorMaps(maps, "map 8", label)).toEqual([]);
    expect(filterCreatorMaps(maps, "   ", label)).toHaveLength(2);
  });
});

describe("tri de l'annuaire /createurs", () => {
  const cards = [
    { id: "1", name: "maxyfr", votes: 3, mapsCount: 1, modsCount: 0 },
    { id: "2", name: "Alice", votes: 1, mapsCount: 4, modsCount: 2 },
    { id: "3", name: "bob", votes: 3, mapsCount: 4, modsCount: 0 },
  ];
  it("parse : défaut votes", () => {
    expect(parseCreatorListSort("maps")).toBe("maps");
    expect(parseCreatorListSort("name")).toBe("name");
    expect(parseCreatorListSort("x")).toBe("votes");
  });
  it("votes (stable), cartes puis mods, nom A→Z", () => {
    expect(sortCreatorList(cards, "votes", "fr").map((c) => c.id)).toEqual(["1", "3", "2"]);
    expect(sortCreatorList(cards, "maps", "fr").map((c) => c.id)).toEqual(["2", "3", "1"]);
    expect(sortCreatorList(cards, "name", "en").map((c) => c.id)).toEqual(["2", "3", "1"]);
  });
});

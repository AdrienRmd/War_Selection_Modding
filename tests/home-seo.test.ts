import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  coverageText,
  datasetJsonLd,
  faqJsonLd,
  homeFaqEntries,
  jsonLdScript,
  pickTopCombatUnits,
  seoDate,
  type HomeSeoFacts,
  type UnitLookupEntry,
} from "@/lib/home-seo";
import { makeT } from "@/lib/i18n/catalog";

// Mission SEO on-page 12/12/2026 : la home est la page cible unique de
// « war selection stat(s) » (h1, texte factuel, FAQ, JSON-LD), /stats est
// différencié (moyennes par partie), llms.txt + clé IndexNow statiques.

const facts: HomeSeoFacts = {
  replays: 35988,
  playerGames: 483105,
  players: 36153,
  activePlayers30d: 6146,
  regularPlayers: 16072,
  firstGameAt: "2025-01-03T13:21:41.000Z",
  updatedAt: "2026-12-12T17:20:25.230Z",
  topUnits: [
    { id: "4/chn/militia", names: { en: "Militiaman", fr: "Milicien", zh: "民兵" }, count: 152913 },
    { id: "2/e/archer", names: { en: "Archer", fr: "Archer", zh: "弓箭手" }, count: 102877 },
    { id: "4/pl/horseman", names: { en: "Ulan", fr: "Ulan", zh: "'乌兰'骑兵" }, count: 94452 },
  ],
};

const lookup = (id: string): UnitLookupEntry | undefined =>
  ({
    "1/worker": {
      category: "unitCategoryWorker",
      names: { en: "Worker", fr: "Ouvrier", zh: "工人" },
    },
    "1/house": { category: "unitCategoryEcoBuild", names: { en: "Hut", fr: "Hutte", zh: "小屋" } },
    "2/e/archer": {
      category: "unitCategoryLand",
      names: { en: "Archer", fr: "Archer", zh: "弓箭手" },
    },
    "9/ship": { category: "unitCategoryFleet", names: { en: "Ship", fr: "Navire", zh: "船" } },
    "9/plane": { category: "unitCategoryAir", names: { en: "Plane", fr: "Avion", zh: "飞机" } },
  })[id];

describe("pickTopCombatUnits", () => {
  it("exclut ouvriers, bâtiments, inconnus et lignes invalides ; trie par total", () => {
    const top = pickTopCombatUnits(
      [
        { unit: "WarSelection/1/worker", total: 999 },
        { unit: "WarSelection/1/house", total: 500 },
        { unit: "WarSelection/2/e/archer", total: 10 },
        { unit: "WarSelection/9/ship", total: 30 },
        { unit: "WarSelection/zz/unknown", total: 400 },
        { unit: "WarSelection/9/plane", total: "20" },
        { unit: 42, total: 1000 },
        { unit: "WarSelection/2/e/archer", total: -1 },
        { unit: "other/9/ship", total: 1000 },
      ],
      lookup,
    );
    expect(top.map((u) => [u.id, u.count])).toEqual([
      ["9/ship", 30],
      ["9/plane", 20],
      ["2/e/archer", 10],
    ]);
    expect(pickTopCombatUnits([], lookup)).toEqual([]);
  });
});

describe("textes de l'accueil (FAQ + couverture)", () => {
  it("EN : chiffres réels formatés, 5 questions, requête cible présente", () => {
    const t = makeT("en");
    const faq = homeFaqEntries(t, facts, "en");
    expect(faq).toHaveLength(5);
    expect(faq[0]!.a).toContain("36,153 distinct players");
    expect(faq[0]!.a).toContain("6,146");
    expect(faq[0]!.a).toContain("16,072");
    expect(faq[1]!.a).toContain("the Militiaman (at least 152,913 trained)");
    expect(faq[1]!.a).toContain("Ulan (at least 94,452)");
    expect(faq[2]!.a).toContain("2 per MVP");
    expect(coverageText(t, facts, "en")).toBe(
      "The archive holds 35,988 published replays: 483,105 player-games by 36,153 distinct players, recorded since January 3, 2025.",
    );
    expect(t("home.hero.eyebrow")).toMatch(/^War Selection stats/);
    expect(t("home.about.title")).toContain("War Selection stats");
  });

  it("aucun chiffre inventé sans D1 : questions de données retirées", () => {
    for (const loc of ["en", "fr", "zh", "ru"] as const) {
      const faq = homeFaqEntries(makeT(loc), null, loc);
      expect(faq).toHaveLength(3);
      expect(faq.some((e) => /\{|\d{3}/.test(e.q + e.a.replace(/0–10|100|S\+/g, "")))).toBe(false);
      expect(coverageText(makeT(loc), null, loc)).toBeNull();
    }
  });

  it("une seule unité → variante courte ; aucune → question absente", () => {
    const one = { ...facts, topUnits: facts.topUnits.slice(0, 1) };
    expect(homeFaqEntries(makeT("fr"), one, "fr")[1]!.a).toBe(
      "Sur les 30 derniers jours, l'unité de combat la plus produite est : Milicien (au moins 152\u202f913 exemplaires). Ouvriers et bâtiments ne sont pas comptés.",
    );
    const none = { ...facts, topUnits: [] };
    expect(homeFaqEntries(makeT("en"), none, "en")).toHaveLength(4);
  });

  it("FR/ZH : aucune variable non interpolée", () => {
    for (const loc of ["fr", "zh"] as const) {
      const t = makeT(loc);
      const all = [
        coverageText(t, facts, loc),
        ...homeFaqEntries(t, facts, loc).flatMap((e) => [e.q, e.a]),
      ];
      for (const s of all) expect(s).not.toMatch(/\{\w+\}/);
    }
  });

  it("date en UTC, déterministe", () => {
    expect(seoDate("2026-12-12T23:59:00.000Z", "en")).toBe("December 12, 2026");
    expect(seoDate("2026-12-12T23:59:00.000Z", "fr")).toBe("12 décembre 2026");
    expect(seoDate(null, "en")).toBe("");
    expect(seoDate("n/a", "en")).toBe("");
  });
});

describe("JSON-LD", () => {
  it("Dataset : champs vérifiables uniquement, couverture et date réelles", () => {
    const ld = datasetJsonLd(facts, {
      origin: "https://stats.warselection.fr",
      inLanguage: "en",
      name: "N",
      description: "D",
    });
    expect(ld["@type"]).toBe("Dataset");
    expect(ld.url).toBe("https://stats.warselection.fr/");
    expect(ld.dateModified).toBe("2026-12-12");
    expect(ld.temporalCoverage).toBe("2025-01-03/2026-12-12");
    expect(ld).not.toHaveProperty("license");
    const v = ld.variableMeasured as { name: string; value: number }[];
    expect(v.find((x) => x.name === "Distinct players")?.value).toBe(36153);
    const bare = datasetJsonLd(
      { ...facts, firstGameAt: null, updatedAt: null },
      {
        origin: "o",
        inLanguage: "en",
        name: "N",
        description: "D",
      },
    );
    expect(bare).not.toHaveProperty("dateModified");
    expect(bare).not.toHaveProperty("temporalCoverage");
  });

  it("FAQPage = miroir des questions visibles ; script sans « </ »", () => {
    const faq = homeFaqEntries(makeT("en"), facts, "en");
    const ld = faqJsonLd(faq, "en") as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    expect(ld.mainEntity.map((q) => q.name)).toEqual(faq.map((e) => e.q));
    expect(ld.mainEntity[0]!.acceptedAnswer.text).toBe(faq[0]!.a);
    const html = jsonLdScript([{ a: "</script><b>" }]);
    expect(html).not.toContain("</");
    expect(JSON.parse(html)).toEqual([{ a: "</script><b>" }]);
  });
});

describe("anti-cannibalisation /stats", () => {
  it("meta /stats orientée moyennes par partie, lien vers l'accueil « War Selection stats »", () => {
    const en = makeT("en");
    expect(en("stats.meta.title")).toMatch(/^Average match stats/);
    expect(en("stats.meta.title")).not.toMatch(/War Selection stat/i);
    expect(en("stats.homeLink")).toBe("War Selection stats");
    expect(en("home.meta.title")).toMatch(/^War Selection Stats/);
    const view = readFileSync("app/stats/stats-view.tsx", "utf8");
    expect(view).toMatch(/<Link href="\/">\{t\("stats\.homeLink"\)\}<\/Link>/);
  });
});

describe("fichiers statiques GEO", () => {
  it("llms.txt : titre, résumé, pages clés absolues", () => {
    const txt = readFileSync("public/llms.txt", "utf8");
    expect(txt.startsWith("# WS ATLAS — War Selection stats\n")).toBe(true);
    expect(txt).toMatch(/^> /m);
    for (const path of ["/", "/replay", "/players", "/stats", "/units", "/maps", "/methodologie"])
      expect(txt).toContain(`(https://stats.warselection.fr${path})`);
  });

  it("clé IndexNow : même clé que le fichier <clé>.txt déjà câblé", () => {
    const key = readFileSync("public/indexnow-key.txt", "utf8").trim();
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(readFileSync(`public/${key}.txt`, "utf8").trim()).toBe(key);
  });
});

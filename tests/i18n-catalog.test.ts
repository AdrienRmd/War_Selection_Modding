import { describe, expect, it } from "vitest";
import { catalogs, interpolate, makeT, translateKey } from "@/lib/i18n/catalog";

// Refonte M0 — catalogue typé : parité des clés, repli EN, interpolation.

const flatten = (node: unknown, prefix = ""): string[] =>
  typeof node === "string"
    ? [prefix]
    : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));

describe("catalogue i18n typé", () => {
  it("fr, zh et ru ont exactement les clés de en (aucune vide)", () => {
    const ref = flatten(catalogs.en).sort();
    for (const locale of ["fr", "zh", "ru"] as const) {
      expect(flatten(catalogs[locale]).sort()).toEqual(ref);
      for (const key of ref) expect(translateKey(locale, key as never).length).toBeGreaterThan(0);
    }
  });
  it("traduit par locale", () => {
    expect(makeT("fr")("nav.leaderboard")).toBe("Classement");
    expect(makeT("en")("nav.live")).toBe("Live");
    expect(makeT("zh")("replay.axes.economy")).toBe("经济");
    expect(makeT("ru")("nav.leaderboard")).toBe("Таблица лидеров");
  });
  it("repli final : en, puis la clé", () => {
    expect(translateKey("xx" as never, "nav.creators")).toBe("Creators");
    expect(translateKey("fr", "nope.missing" as never)).toBe("nope.missing");
  });
  it("interpolation {var}", () => {
    expect(makeT("fr")("common.basedOnGames", { n: 42 })).toBe("Basé sur 42 parties");
    expect(interpolate("{a} et {b}", { a: 1 })).toBe("1 et {b}");
  });
});

describe("localizeCatalogVars — variables canoniques chinoises (10/12/2026)", () => {
  it("traduit la catégorie de carte dans l'eyebrow (plus de « 自定义玩法 · Carte communautaire »)", async () => {
    const { localizeCatalogVars, translateKey } = await import("@/lib/i18n/catalog");
    const vars = { category: "自定义玩法" };
    expect(translateKey("fr", "pages.archives.mapEyebrow", localizeCatalogVars(vars, "fr"))).toBe(
      "Gameplay personnalisé · Carte communautaire",
    );
    expect(translateKey("en", "pages.archives.mapEyebrow", localizeCatalogVars(vars, "en"))).toBe(
      "Custom gameplay · Community map",
    );
    // zh : valeur source conservée ; nombres et inconnues inchangés.
    expect(localizeCatalogVars(vars, "zh")).toEqual(vars);
    expect(localizeCatalogVars({ n: 3, x: "Europe Map" }, "fr")).toEqual({ n: 3, x: "Europe Map" });
    for (const c of ["历史战役", "团队对抗", "生存合作", "自定义玩法"])
      for (const l of ["fr", "en", "ru"] as const)
        expect(/[㐀-鿿]/.test(String(localizeCatalogVars({ c }, l).c))).toBe(false);
  });

  it("formulaire de soumission : libellés « (Facultatif) » dédiés, clé replay intacte", async () => {
    const { translate } = await import("@/lib/i18n");
    // 12/12/2026 — champ « Version du jeu » retiré du formulaire : clé supprimée.
    expect(translate("游戏版本（选填）", "fr")).toBe("游戏版本（选填）");
    expect(translate("所需 Mod 与加载顺序（选填）", "fr")).toBe("Mods requis et ordre de chargement (Facultatif)");
    expect(translate("所需 Mod 与加载顺序（选填）", "en")).toBe("Required mods and load order (Optional)");
    // Affichage replay (replay-result.tsx) : inchangé.
    expect(translate("游戏版本", "fr")).toBe("Version du jeu");
  });
});

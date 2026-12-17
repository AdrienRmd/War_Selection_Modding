import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";

// Chantiers E/F/K (10/12/2026) :
//  E — menu « choisir un mod du site » : candidats = mods publiés non pris ;
//  F — aperçu live (LivePreview / MapPreviewCard / ModPreviewCard) : mêmes
//      composants publics que la fiche (MapModsList, ShareCode, UsageBadge),
//      valeurs du formulaire, libellés d'attente sans contenu ;
//  K — version du site injectée à la build (footer « vNNN ») : repli « v? »
//      hors substitution Vite (Vitest), lien League présent.

import { LocaleProvider } from "@/components/i18n";
import { LivePreview, MapPreviewCard, ModPreviewCard, type MapDraft } from "@/components/live-preview";
import { MapModsField } from "@/components/map-mods-field";
import { SiteFooter } from "@/components/site-footer";
import { emptyMod } from "@/lib/mod-types";
import { availableModSuggestions } from "@/lib/map-mods";
import { SITE_VERSION } from "@/lib/site-version";
import { hasHan } from "@/lib/bilingual";
import type { Locale } from "@/lib/i18n";

const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));
const text = (html: string) => html.replace(/<[^>]+>/g, "");

// ------------------------------------------------------------------ E — lib

describe("E — menu « choisir un mod du site » : candidats", () => {
  it("exclut les mods déjà pris (insensible à la casse) et garde l'ordre du catalogue", () => {
    expect(
      availableModSuggestions(["Balance", "Heroes", "Winter"], ["balance", " Other "]),
    ).toEqual(["Heroes", "Winter"]);
  });
  it("filtre par la recherche, insensible à la casse", () => {
    expect(availableModSuggestions(["Balance", "Heroes"], [], "HERO")).toEqual(["Heroes"]);
    expect(availableModSuggestions(["Balance", "Heroes"], [], "zzz")).toEqual([]);
  });
  it("borne le nombre de candidats affichés", () => {
    expect(availableModSuggestions(["a", "b", "c", "d"], [], "", 2)).toEqual(["a", "b"]);
  });
});

describe("E — éditeur : déclencheur du menu déroulant", () => {
  it("bouton « choisir depuis le site » présent (aria-haspopup) quand le site a des mods", () => {
    const html = renderIn(
      h(MapModsField, { defaultValue: "", suggestions: ["Balance"] }),
      "fr",
    );
    expect(html).toContain("Choisir depuis le site");
    expect(html).toMatch(/aria-haspopup="dialog"/);
  });
  it("aucun bouton menu quand le site ne publie aucun mod", () => {
    const html = renderIn(h(MapModsField, { defaultValue: "", suggestions: [] }), "fr");
    expect(html).not.toContain("Choisir depuis le site");
  });
});

// ------------------------------------------------------------------ F — aperçu

const draftOf = (over: Partial<MapDraft> = {}): MapDraft => ({
  title: "Carte A",
  author: "Ada",
  category: "历史战役",
  summary: "Un résumé fidèle",
  description: "La description complète de la carte.",
  gameVersion: "1.2",
  players: "30",
  mods: "Balance\nHeroes",
  coverUrl: "",
  mapCode: "map-1c54042c",
  ...over,
});

describe("F — aperçu live d'une carte", () => {
  it("rend les valeurs du formulaire avec les composants publics (mods numérotés, code de partage)", () => {
    const html = renderIn(h(MapPreviewCard, { draft: draftOf() }), "fr");
    expect(html).toContain("Carte A");
    expect(html).toContain("Un résumé fidèle");
    expect(html).toContain("La description complète de la carte.");
    expect(html).toContain('data-testid="map-mods-list"');
    expect(html).toMatch(/<li[^>]*>Balance</);
    expect(html).toMatch(/<li[^>]*>Heroes</);
    expect(html).toContain('data-testid="share-code"');
    expect(html).toContain("map-1c54042c");
    expect(html).toContain("Ada");
    expect(hasHan(text(html))).toBe(false);
  });
  it("champs vides → libellés d'attente, jamais de bloc vide", () => {
    const html = renderIn(
      h(MapPreviewCard, {
        draft: draftOf({
          title: "",
          summary: "",
          description: "",
          author: "",
          mods: "",
          mapCode: "",
          gameVersion: "",
        }),
      }),
      "fr",
    );
    expect(html).toContain("(Carte sans titre)");
    expect(html).toContain("(Description à venir)");
    expect(html).toContain("(sans auteur)");
    expect(html).toContain("Aucun code de partage renseigné");
    expect(html).toContain("aucun mod supplémentaire");
  });
  it("version de jeu renseignée → ligne présente ; absente → ligne absente", () => {
    const withVersion = renderIn(h(MapPreviewCard, { draft: draftOf() }), "fr");
    expect(withVersion).toContain("1.2");
    const without = renderIn(
      h(MapPreviewCard, { draft: draftOf({ gameVersion: "" }) }),
      "fr",
    );
    expect(without).not.toContain("1.2");
  });
});

describe("F — aperçu live d'un mod", () => {
  it("rend la structure de la fiche publique (type, badge, sections, codes) avec les valeurs en direct", () => {
    const html = renderIn(
      h(ModPreviewCard, {
        data: {
          ...emptyMod,
          title: "Balance+",
          author: "Ada",
          kind: "gameplay",
          usage_status: "active",
          summary: "Rééquilibrage complet",
          description: "Description détaillée du mod.",
          mod_code: "Équilibrage: mod-abc123",
          game_version: "1.2",
          license: "MIT",
        },
      }),
      "fr",
    );
    expect(html).toContain("Balance+");
    expect(html).toContain("Gameplay"); // kind traduit
    expect(html).toContain("Conservé"); // usage_status via UsageBadge
    expect(html).toContain("Description détaillée du mod.");
    expect(html).toContain("mod-abc123");
    expect(html).toContain("MIT");
    expect(hasHan(text(html))).toBe(false);
  });
  it("sans code → message de la fiche publique, pas de liste vide", () => {
    const html = renderIn(h(ModPreviewCard, { data: { ...emptyMod, title: "X" } }), "en");
    expect(html).toContain("No published code supplied");
  });
});

describe("Aperçu mod — zéro chinois résiduel, type libre (10/12)", () => {
  // Régression : les libellés d'attente passaient par ContentText avec le
  // littéral chinois en `en` → rendus bruts hors locale zh.
  for (const locale of ["fr", "en", "ru"] as const) {
    it(`mod vide en ${locale} : libellés d'attente traduits, aucun caractère Han`, () => {
      const html = renderIn(h(ModPreviewCard, { data: { ...emptyMod } }), locale);
      expect(hasHan(text(html))).toBe(false);
      expect(text(html)).not.toMatch(/[（）]/);
    });
  }
  it("mod vide en fr : (Mod sans titre) / (Présentation à venir) / Codes de mod", () => {
    const html = renderIn(h(ModPreviewCard, { data: { ...emptyMod } }), "fr");
    expect(html).toContain("(Mod sans titre)");
    expect(html).toContain("(Présentation à venir)");
    expect(html).toContain("Codes de mod");
  });
  it("en zh, les libellés d'attente restent en chinois", () => {
    const html = renderIn(h(ModPreviewCard, { data: { ...emptyMod } }), "zh");
    expect(html).toContain("（未命名 Mod）");
  });
  it("titre d'auteur sans EN : affiché tel quel en en/fr (repli origine)", () => {
    const html = renderIn(h(ModPreviewCard, { data: { ...emptyMod, title: "Sons réalistes" } }), "en");
    expect(html).toContain("Sons réalistes");
  });
  it("type « Autre » : texte libre tel quel, repli « Autre » si vide", () => {
    const custom = renderIn(
      h(ModPreviewCard, { data: { ...emptyMod, kind: "other" }, kindCustom: "Pack sonore" }),
      "fr",
    );
    expect(custom).toContain("Pack sonore");
    const empty = renderIn(h(ModPreviewCard, { data: { ...emptyMod, kind: "other" } }), "fr");
    expect(empty).toContain("Autre");
    expect(hasHan(text(empty))).toBe(false);
  });
  it("aucune « carte associée » dans l'aperçu mod", () => {
    const html = renderIn(
      h(ModPreviewCard, { data: { ...emptyMod, title: "X", map_slug: "stalingrad" } }),
      "fr",
    );
    expect(html).not.toMatch(/Stalingrad|Carte associée|Associated map/i);
  });
});

describe("F — cadre repliable", () => {
  it("ouvert par défaut : bouton Aperçu + corps rendu ; aria-expanded vrai", () => {
    const html = renderIn(h(LivePreview, { children: h("p", null, "contenu") }), "fr");
    expect(html).toContain("Aperçu en direct");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("contenu");
  });
});

// ------------------------------------------------------------------ K — version

describe("K — version du site (footer)", () => {
  it("hors substitution Vite (Vitest), repli « v? » — la build injecte vNNN", () => {
    expect(SITE_VERSION).toBe("v?");
  });
  it("le footer affiche la version et la mention de fans, avec le lien League", () => {
    const html = renderIn(h(SiteFooter), "fr");
    expect(html).toMatch(/WS <b>ATLAS<\/b> · v\?/);
    expect(html).toContain("Projet de fans non officiel, sans lien avec Glyph Worlds.");
    expect(html).toContain('href="https://warselection.fr/league"');
    expect(html).toContain("Ligue War Selection");
    expect(hasHan(text(html))).toBe(false);
  });
});

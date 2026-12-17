import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { english } from "@/lib/english";
import { french } from "@/lib/french";
import { russian } from "@/lib/russian";
import { translate } from "@/lib/i18n";
import { catalogs, makeT, translateKey } from "@/lib/i18n/catalog";
import { isLocale, negotiateLocale, resolveDisplayLocale, SUPPORTED_LOCALES, tagToLocale } from "@/lib/locale-negotiate";
import { ogLocaleOf } from "@/lib/page-metadata";
import { normalizeAccountLocale } from "@/lib/profile";
import { localizePageMeta, pageRoutes } from "@/lib/page-titles";
import { LanguageSwitcher, LocaleProvider } from "@/components/i18n";
import { localizedFieldText } from "@/lib/simple-workbench";
import { formatElapsed } from "@/lib/site-update-clock";
import { defaultMapName } from "@/lib/collection-i18n";

// m20 (17/12/2026) — russe = 4e langue du site. Parité stricte avec les
// dictionnaires zh→en/fr (lib/russian.ts) et le catalogue typé (ru.ts +
// sections/*.ru.ts), placeholders intacts, aucun chinois résiduel, câblage
// (négociation, cookie/compte, og:locale, sélecteur « Русский »).

const HAN = /[㐀-鿿]/;
const CYRILLIC = /[Ѐ-ӿ]/;
const dollarSlots = (s: string) => (s.match(/\$\{[^{}]+\}/g) ?? []).sort();
const braceSlots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

const flatten = (node: unknown, prefix = ""): [string, string][] =>
  typeof node === "string"
    ? [[prefix, node]]
    : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
        flatten(v, prefix ? `${prefix}.${k}` : k),
      );

describe("dictionnaire russe (lib/russian.ts)", () => {
  it("couvre exactement les clés de en et fr", () => {
    const ru = Object.keys(russian).sort();
    expect(ru).toEqual(Object.keys(english).sort());
    expect(ru).toEqual(Object.keys(french).sort());
  });

  it("n'a aucune valeur vide", () => {
    // Seule exception admise : une valeur anglaise elle-même vide (fragment).
    const empty = Object.keys(russian).filter((k) => russian[k].trim() === "" && english[k].trim() !== "");
    expect(empty, `Valeurs RU vides : ${empty.join(" | ")}`).toEqual([]);
  });

  it("conserve les placeholders ${...} (mêmes noms que la valeur anglaise)", () => {
    const broken = Object.keys(english).filter(
      (k) => dollarSlots(russian[k]).join("|") !== dollarSlots(english[k]).join("|"),
    );
    expect(broken, `Placeholders altérés : ${broken.join(" | ")}`).toEqual([]);
  });

  it("ne laisse aucun chinois (sauf s'il figure déjà dans la valeur anglaise)", () => {
    const holes = Object.keys(russian).filter((k) => HAN.test(russian[k]) && !HAN.test(english[k]));
    expect(holes, `Valeurs RU encore chinoises : ${holes.join(" | ")}`).toEqual([]);
  });

  it("est réellement en russe (cyrillique dans ≥ 90 % des valeurs)", () => {
    const values = Object.values(russian);
    const cyr = values.filter((v) => CYRILLIC.test(v)).length;
    expect(cyr / values.length).toBeGreaterThan(0.9);
  });

  it("traduit les termes du domaine via translate(..., 'ru') (glossaire)", () => {
    expect(translate("地图", "ru")).toBe("Карты");
    expect(translate("Mod", "ru")).toBe("Моды");
    expect(translate("搜索单位", "ru")).toBe("Поиск юнитов");
    expect(translate("提交地图", "ru")).toBe("Отправить карту");
    expect(translate("待审核", "ru")).toBe("Ожидает модерации");
    expect(translate("斯大林格勒", "ru")).toBe("Сталинград");
    expect(translate("Language / 语言", "ru")).toBe("Язык");
  });

  it("résout les templates ${...} et replie sur l'anglais pour une clé inconnue", () => {
    expect(translate("5 个月 · 最新在前", "ru")).toBe("Месяцев: 5 · сначала новые");
    expect(translate("已导入工程，共 12 项有效改动。", "ru")).toBe(
      "Проект импортирован. Корректных изменений: 12.",
    );
    expect(translate("texte inconnu", "ru")).toBe("texte inconnu");
  });
});

describe("catalogue typé russe (ru.ts + sections/*.ru.ts)", () => {
  const en = new Map(flatten(catalogs.en));
  const ru = new Map(flatten(catalogs.ru));

  it("a exactement les clés de en / fr / zh", () => {
    const ref = [...en.keys()].sort();
    expect([...ru.keys()].sort()).toEqual(ref);
    for (const locale of ["fr", "zh"] as const)
      expect(flatten(catalogs[locale]).map(([k]) => k).sort()).toEqual(ref);
  });

  it("aucune valeur vide, aucun chinois, placeholders {var} identiques à en", () => {
    for (const [key, value] of ru) {
      expect(value.trim(), key).not.toBe("");
      expect(HAN.test(value) && !HAN.test(en.get(key)!), `chinois : ${key}`).toBe(false);
      expect(braceSlots(value).join("|"), `placeholders : ${key}`).toBe(braceSlots(en.get(key)!).join("|"));
    }
  });

  it("traduit et interpole en russe", () => {
    const t = makeT("ru");
    expect(t("nav.maps")).toBe("Карты");
    expect(t("nav.leaderboard")).toBe("Таблица лидеров");
    expect(t("common.basedOnGames", { n: 42 })).toBe("Матчей в выборке: 42");
    expect(translateKey("ru", "nope.missing" as never)).toBe("nope.missing");
  });
});

describe("câblage de la locale ru", () => {
  it("fait partie des langues soutenues", () => {
    expect(SUPPORTED_LOCALES).toEqual(["zh", "en", "fr", "ru"]);
    expect(isLocale("ru")).toBe(true);
    expect(isLocale("de")).toBe(false);
  });

  it("négocie Accept-Language ru*", () => {
    expect(tagToLocale("ru")).toBe("ru");
    expect(tagToLocale("ru-RU")).toBe("ru");
    expect(tagToLocale("RU_by")).toBe("ru");
    expect(negotiateLocale("ru-RU,ru;q=0.9,en-US;q=0.8")).toBe("ru");
    expect(negotiateLocale("de-DE,ru;q=0.5,en;q=0.4")).toBe("ru");
    expect(negotiateLocale("en-US,ru;q=0.5")).toBe("en");
  });

  it("cookie et préférence de compte ru acceptés", () => {
    expect(resolveDisplayLocale({ cookie: "ru", acceptLanguage: "fr-FR" })).toBe("ru");
    expect(resolveDisplayLocale({ accountLocale: "ru", acceptLanguage: "zh-CN" })).toBe("ru");
    expect(normalizeAccountLocale("ru")).toBe("ru");
    expect(normalizeAccountLocale("ru-RU")).toBeNull();
  });

  it("og:locale ru_RU", () => {
    expect(ogLocaleOf("ru")).toBe("ru_RU");
  });

  it("sélecteur de langue : bouton « РУССКИЙ » lang=ru, pressé en ru", () => {
    const html = renderToStaticMarkup(h(LocaleProvider, { initial: "ru", children: h(LanguageSwitcher) }));
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*lang="ru"[^>]*>РУССКИЙ<\/button>/);
    expect(html).toContain('aria-label="Язык"');
    expect(html.match(/<button/g)).toHaveLength(4);
  });

  it("titres de page traduits en russe, marque conservée", () => {
    for (const [key, route] of Object.entries(pageRoutes)) {
      const meta = localizePageMeta(route.meta, "ru");
      expect(meta.title, `titre ru brut pour ${key}`).not.toBe(route.meta.title);
      expect(HAN.test(meta.title), `chinois dans le titre ru de ${key}`).toBe(false);
      expect(meta.title, key).toContain("WS ATLAS");
      if (meta.description) expect(HAN.test(meta.description), `desc ru ${key}`).toBe(false);
    }
  });

  it("libellés de l'atelier simple : ru via dictionnaire, repli anglais (jamais fr)", () => {
    expect(localizedFieldText("ru", "地图", "Maps EN", "Cartes FR")).toBe("Карты");
    expect(localizedFieldText("ru", "未知字段", "Unknown EN", "Inconnu FR")).toBe("Unknown EN");
    expect(localizedFieldText("fr", "地图", "Maps EN", "Cartes FR")).toBe("Cartes FR");
  });

  it("formats dédiés : chronomètre et nom de carte par défaut", () => {
    expect(formatElapsed(3 * 86400_000 + 4 * 3600_000 + 12 * 60_000 + 30_000, "ru")).toBe(
      "3 д 04 ч 12 мин 30 с",
    );
    expect(defaultMapName("ru", "map-1234")).toBe("Карта map-1234");
  });
});

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { english } from "@/lib/english";
import { french } from "@/lib/french";
import { russian } from "@/lib/russian";
import { translate } from "@/lib/i18n";
import { unitsIndex, type UnitIndexEntry } from "@/lib/units";
import {
  COMPARE_MAX,
  bestDiff,
  bestIndexes,
  compareValues,
  parseStoredCompare,
  toggleCompare,
  unitPopulation,
} from "@/lib/unit-compare";
import { LocaleProvider } from "@/components/i18n";
import { UnitCompareBar, UnitComparePanel, UnitCompareToggle } from "@/components/unit-compare";
import { UnitsBrowser } from "@/components/units-browser";

// m34-compare (18/12/2026) — comparateur d'unités /units : sélection 2-3,
// persistance locale, meilleure valeur directionnelle, « — » pour l'absent,
// i18n ×4, population recoupée avec public/unit-catalog.json.

const HAN = /[㐀-鿿]/;
const unit = (id: string): UnitIndexEntry => {
  const found = unitsIndex.units.find((u) => u.id === id);
  if (!found) throw new Error(id);
  return found;
};
const known = new Set(unitsIndex.units.map((u) => u.id));

describe("sélection (2 à 3 unités)", () => {
  it("ajoute jusqu'à 3, ignore le 4e, retire au second clic", () => {
    let ids: string[] = [];
    for (const id of ["1/slinger", "1/warrior", "1/worker", "1/house"]) ids = toggleCompare(ids, id);
    expect(ids).toEqual(["1/slinger", "1/warrior", "1/worker"]);
    expect(ids.length).toBe(COMPARE_MAX);
    expect(toggleCompare(ids, "1/warrior")).toEqual(["1/slinger", "1/worker"]);
  });

  it("relit le localStorage de façon défensive", () => {
    const isKnown = (id: string) => known.has(id);
    expect(parseStoredCompare(null, isKnown)).toEqual([]);
    expect(parseStoredCompare("{pas du json", isKnown)).toEqual([]);
    expect(parseStoredCompare('{"a":1}', isKnown)).toEqual([]);
    expect(
      parseStoredCompare(
        JSON.stringify(["1/slinger", 42, "inconnu", "1/slinger", "1/warrior", "1/worker", "1/house"]),
        isKnown,
      ),
    ).toEqual(["1/slinger", "1/warrior", "1/worker"]);
  });
});

describe("meilleure valeur et différentiel", () => {
  it("sens plus haut / plus bas / inconnu, égalités", () => {
    expect(bestIndexes([10, 30, undefined], "higher")).toEqual([1]);
    expect(bestIndexes([2, 1, 1], "lower")).toEqual([1, 2]);
    expect(bestIndexes([10, 30], null)).toEqual([]);
    expect(bestIndexes([5, 5, 5], "higher")).toEqual([]);
    expect(bestIndexes([5, undefined, undefined], "higher")).toEqual([]);
  });

  it("×ratio si l'écart atteint ×1,5, sinon écart signé", () => {
    expect(bestDiff([9, 5], "higher")).toEqual({ kind: "ratio", value: 1.8 });
    expect(bestDiff([112, 100], "higher")).toEqual({ kind: "delta", value: 12 });
    expect(bestDiff([1.1, 1.9, 1.5], "lower")).toEqual({ kind: "delta", value: -0.4 });
    expect(bestDiff([1, 1], "lower")).toBeUndefined();
    expect(bestDiff([1, 2], null)).toBeUndefined();
  });

  it("valeurs d'unité : combat de l'arme principale, absent = undefined", () => {
    expect(compareValues(unit("1/slinger"))).toMatchObject({
      health: 40,
      speed: 56,
      view: 100,
      population: 1,
      damage: 9,
      reload: 1.9,
      range: 80,
    });
    const house = compareValues(unit("1/house"));
    expect(house.damage).toBeUndefined();
    expect(house.speed).toBeUndefined();
    expect(house.population).toBeUndefined();
  });
});

describe("population recoupée avec public/unit-catalog.json", () => {
  const catalog = JSON.parse(
    gunzipSync(readFileSync("public/unit-catalog.json.gz")).toString("utf8"),
  ) as {
    units: { nationId: number; nameEn: string; health: number; view: number; population: number | null }[];
  };
  it("même nombre d'unités à coût de population, valeurs identiques sur les appariements sûrs", () => {
    const withPop = (n: number | null | undefined) => n !== null && n !== undefined && n > 0;
    expect(unitsIndex.units.filter((u) => withPop(unitPopulation(u.id))).length).toBe(
      catalog.units.filter((c) => withPop(c.population)).length,
    );
    const byKey = new Map<string, (typeof catalog.units)[number][]>();
    for (const c of catalog.units) {
      const key = [c.nationId, c.nameEn, c.health, c.view].join("|");
      byKey.set(key, [...(byKey.get(key) ?? []), c]);
    }
    let checked = 0;
    for (const u of unitsIndex.units) {
      const key = [u.nationId, u.names?.en, u.s?.health, u.s?.viewRange].join("|");
      const matches = byKey.get(key) ?? [];
      if (matches.length !== 1) continue;
      checked += 1;
      expect(unitPopulation(u.id) ?? 0, u.id).toBe(matches[0].population ?? 0);
    }
    expect(checked).toBeGreaterThan(400);
  });
});

const NEW_KEYS = [
  "对比",
  "已加入对比",
  "加入对比：${name}",
  "移出对比：${name}",
  "对比已满（最多 ${max} 个单位）",
  "单位对比",
  "已选 ${count} 个，最多 ${max} 个",
  "查看对比",
  "清空对比",
  "再选择至少一个单位即可对比。",
  "特征",
  "主武器",
  "每秒伤害",
  "最优",
  "高亮为该行最优值（血量、伤害越高越好；人口、装填越低越好）；“—”表示无数据。",
  "对比选择仅保存在本设备。",
];

describe("i18n ×4 du comparateur", () => {
  it("chaque clé existe en en/fr/ru, sans chinois résiduel", () => {
    for (const key of NEW_KEYS) {
      for (const [name, dict] of [
        ["en", english],
        ["fr", french],
        ["ru", russian],
      ] as const) {
        expect(Object.hasOwn(dict, key), `${name}:${key}`).toBe(true);
        expect(HAN.test(dict[key]), `${name}:${key}`).toBe(false);
      }
    }
  });

  it("les modèles ${...} se résolvent dans chaque langue", () => {
    expect(translate("加入对比：Frondeur", "fr")).toBe("Ajouter Frondeur à la comparaison");
    expect(translate("移出对比：Пращник", "ru")).toBe("Убрать «Пращник» из сравнения");
    expect(translate("已选 2 个，最多 3 个", "en")).toBe("2 selected, 3 max");
    expect(translate("已选 2 个，最多 3 个", "ru")).toBe("Выбрано: 2, максимум 3");
    expect(translate("对比已满（最多 3 个单位）", "fr")).toBe("Comparaison complète (3 unités max.)");
  });
});

const wrap = (locale: "zh" | "en" | "fr" | "ru", child: ReturnType<typeof h>) =>
  renderToStaticMarkup(h(LocaleProvider, { initial: locale, children: child }));
const panel = (locale: "zh" | "en" | "fr" | "ru", ids: string[]) =>
  wrap(locale, h(UnitComparePanel, { units: ids.map(unit), index: unitsIndex }));
const cell = (html: string, metric: string) => {
  const row = html.match(new RegExp(`<tr data-metric="${metric}">([\\s\\S]*?)</tr>`));
  return row ? row[1] : "";
};

describe("panneau de comparaison (rendu)", () => {
  it("moins de 2 unités → rien", () => {
    expect(panel("fr", ["1/slinger"])).toBe("");
  });

  it("fr : colonnes, badge d'ère, « — » pour l'absent, surbrillance directionnelle", () => {
    const html = panel("fr", ["1/slinger", "1/warrior", "1/house"]);
    expect(html).toContain('id="units-compare"');
    expect(html).toContain("Comparaison d&#x27;unités");
    expect(html).toContain("cols-3");
    expect(html).toContain("units-compare-era");
    expect(html).toContain("Age de Pierre");
    // Santé : plus haut meilleur → la maison (150) ; écart ×2,3 sur 65.
    const health = cell(html, "health");
    expect(health).toMatch(/<td class="is-best">150<span class="units-compare-sr"> \(Meilleure valeur\)<\/span><span class="units-compare-diff">×2,3<\/span><\/td>/);
    // Dégâts : 9 vs 5 → ×1,8 ; la maison sans arme → « — ».
    const damage = cell(html, "damage");
    expect(damage).toContain("×1,8");
    expect(damage).toContain("<td>—</td>");
    // Rechargement : plus bas meilleur → 1,1 s, écart −0,8 s sur 1,9 s.
    const reload = cell(html, "reload");
    expect(reload).toContain('<td class="is-best">1,1 s');
    expect(reload).toContain("−0,8 s");
    // Population : égalité 1/1 + absent → aucune surbrillance.
    expect(cell(html, "population")).not.toContain("is-best");
    expect(cell(html, "population")).toContain("<td>—</td>");
    // Menace : direction inconnue → jamais surlignée.
    expect(cell(html, "threat")).not.toContain("is-best");
    expect(html).toContain("Arme principale");
    expect(html).toContain("Dégâts par seconde");
  });

  it("aucune ligne inventée : sans arme chez personne, pas de lignes de combat", () => {
    const html = panel("fr", ["1/house", "1/barracks"]);
    expect(html).not.toContain('data-metric="damage"');
    expect(html).not.toContain("Arme principale");
    expect(html).toContain('data-metric="health"');
  });

  it("en / zh / ru : libellés traduits", () => {
    expect(panel("en", ["1/slinger", "1/warrior"])).toContain("Unit comparison");
    expect(panel("zh", ["1/slinger", "1/warrior"])).toContain("单位对比");
    const ru = panel("ru", ["1/slinger", "1/warrior"]);
    expect(ru).toContain("Сравнение юнитов");
    expect(ru).toContain("Урон в секунду");
    expect(HAN.test(ru.replace(/<img[^>]*>/g, ""))).toBe(false);
  });
});

describe("bouton et barre", () => {
  it("toggle : aria-pressed + aria-label ; désactivé quand la sélection est pleine", () => {
    const off = wrap("fr", h(UnitCompareToggle, { name: "Frondeur", selected: false, full: false, onToggle: () => {} }));
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain('aria-label="Ajouter Frondeur à la comparaison"');
    const on = wrap("fr", h(UnitCompareToggle, { name: "Frondeur", selected: true, full: true, onToggle: () => {} }));
    expect(on).toContain('aria-pressed="true"');
    expect(on).not.toContain("aria-disabled");
    const blocked = wrap("fr", h(UnitCompareToggle, { name: "Frondeur", selected: false, full: true, onToggle: () => {} }));
    expect(blocked).toContain('aria-disabled="true"');
  });

  it("barre : compteur, invitation à 1 unité, lien vers le panneau à 2", () => {
    const one = wrap("fr", h(UnitCompareBar, { units: [unit("1/slinger")], onRemove: () => {}, onClear: () => {} }));
    expect(one).toContain("1 sélectionnée(s), 3 max.");
    expect(one).toContain("Sélectionnez au moins une unité de plus");
    expect(one).not.toContain('href="#units-compare"');
    const two = wrap("ru", h(UnitCompareBar, { units: [unit("1/slinger"), unit("1/warrior")], onRemove: () => {}, onClear: () => {} }));
    expect(two).toContain('href="#units-compare"');
    expect(two).toContain("Выбрано: 2, максимум 3");
    expect(wrap("fr", h(UnitCompareBar, { units: [], onRemove: () => {}, onClear: () => {} }))).toBe("");
  });

  it("navigateur /units : un bouton « Comparer » par carte, aucune sélection côté serveur", () => {
    const html = wrap("fr", h(UnitsBrowser, { index: unitsIndex }));
    const toggles = html.match(/class="units-compare-toggle"/g) ?? [];
    const cards = html.match(/<li class="units-card"/g) ?? [];
    expect(cards.length).toBeGreaterThan(0);
    expect(toggles.length).toBe(cards.length);
    expect(html).not.toContain('id="units-compare"');
  });
});

describe("palette (CHARTES-COULEURS, WS ATLAS)", () => {
  it("le bloc CSS m34 n'utilise que des jetons --ds-*", () => {
    const css = readFileSync("app/units.css", "utf8");
    const block = css.slice(css.indexOf("m34-compare (18/12/2026)"));
    expect(block.length).toBeGreaterThan(100);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(/);
    expect(block).not.toMatch(/--ws-/);
  });
});

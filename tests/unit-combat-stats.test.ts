import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { english } from "@/lib/english";
import { french } from "@/lib/french";
import { russian } from "@/lib/russian";
import { translate } from "@/lib/i18n";
import { combatSourceLink, unitCombat, unitCombatStats } from "@/lib/unit-combat";
import { unitsIndex } from "@/lib/units";
import { LocaleProvider } from "@/components/i18n";
import { UnitCombatTable, UnitsBrowser } from "@/components/units-browser";

// m33-unitsstats (17/12/2026) — stats de combat des fiches /units :
// parité avec le dataset publié, cohérence avec l'index, i18n ×4, rendu.

const SERVED_DIR = "/home/ubuntu/War-Selection/datasets/served";
const HAN = /[㐀-鿿]/;

describe("données lib/unit-combat-stats.json", () => {
  it("vise le même dataset que lib/units-index.json", () => {
    expect(unitCombatStats.datasetId).toBe(unitsIndex.datasetId);
    expect(unitCombatStats.gameVersion).toBe(unitsIndex.gameVersion);
  });

  it("ne référence que des unités de l'index, chacune avec sa provenance", () => {
    const ids = new Set(unitsIndex.units.map((u) => u.id));
    for (const [id, combat] of Object.entries(unitCombatStats.units)) {
      expect(ids.has(id), id).toBe(true);
      expect(combat.src === "dataset" || typeof combat.src === "object", id).toBe(true);
    }
    expect(Object.keys(unitCombatStats.units).length).toBeGreaterThan(250);
  });

  it("chaque arme a dégâts, rechargement et portée chiffrés", () => {
    for (const [id, combat] of Object.entries(unitCombatStats.units)) {
      for (const w of combat.weapons ?? []) {
        expect(typeof w.damage, id).toBe("number");
        expect(w.reload, id).toBeGreaterThan(0);
        expect(w.max, id).toBeGreaterThanOrEqual(0);
        if (w.min !== undefined) expect(w.min, id).toBeLessThanOrEqual(w.max!);
        if (w.spread !== undefined) expect(w.spread, id).toBeGreaterThan(0);
      }
    }
  });

  it("recoupe les armes du corps déjà résumées dans l'index (rechargement, portée)", () => {
    for (const unit of unitsIndex.units) {
      const summarized = unit.s?.weapons ?? [];
      const body = (unitCombat(unit.id)?.weapons ?? []).filter((w) => w.turret === undefined);
      expect(body.length, unit.id).toBe(summarized.length);
      summarized.forEach((w, i) => {
        expect(body[i].reload, unit.id).toBe(w.recharge);
        expect(body[i].max, unit.id).toBe(w.max);
      });
    }
  });

  it("points de contrôle connus (1/slinger, tour à tourelle 1/tower)", () => {
    expect(unitCombat("1/slinger")).toEqual({
      src: "dataset",
      speed: 56,
      weapons: [{ type: "weaponTypeRange", damage: 9, reload: 1.9, spread: 11, min: 25, max: 80 }],
    });
    expect(unitCombat("1/tower")?.weapons?.[0]).toMatchObject({
      turret: 0,
      type: "weaponTypeTurret",
    });
    expect(unitCombat("inexistant")).toBeUndefined();
  });

  it("« à compléter » = unités réelles dont une arme n'a aucun dégât chiffré", () => {
    for (const id of unitCombatStats.incomplete) {
      expect(
        unitCombat(id)?.weapons?.some((w) => w.damage === 0 && !w.bonus),
        id,
      ).toBe(true);
    }
  });

  it.skipIf(!existsSync(SERVED_DIR))(
    "parité : le générateur reproduit le fichier versionné",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "m33-combat-"));
      try {
        const out = join(dir, "combat.json");
        execFileSync("node", ["scripts/gen-unit-combat-stats.mjs"], {
          env: { ...process.env, WUS_COMBAT_OUT: out },
          stdio: "pipe",
        });
        expect(readFileSync(out, "utf8")).toBe(readFileSync("lib/unit-combat-stats.json", "utf8"));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});

describe("source et attribution", () => {
  it("dataset → fiche JSON publiée ; wiki → page Fandom + licence CC BY-SA", () => {
    expect(combatSourceLink("1/slinger", "dataset")).toEqual({
      kind: "dataset",
      href: "/wus-data/content/units/WarSelection/1/slinger.json",
    });
    expect(combatSourceLink("1/house", { fandom: "Stone Hut" })).toEqual({
      kind: "fandom",
      href: "https://war-selection.fandom.com/wiki/Stone_Hut",
      license: "CC BY-SA 3.0",
    });
  });
});

const NEW_KEYS = [
  "战斗数据",
  "兵器",
  "炮塔武器",
  "精度（散布）",
  "散布越低，射击越精准；“—”表示无散布。",
  "额外伤害",
  "溅射半径",
  "正面范围",
  "弹药次数",
  "已停用",
  "来源",
  "游戏官方导出数据",
  "War Selection 维基（Fandom）",
];

describe("i18n ×4 des libellés de combat", () => {
  it("chaque clé existe en en/fr/ru, traduite, sans chinois résiduel", () => {
    for (const key of NEW_KEYS) {
      for (const [name, dict] of [
        ["en", english],
        ["fr", french],
        ["ru", russian],
      ] as const) {
        expect(Object.hasOwn(dict, key), `${name}:${key}`).toBe(true);
        expect(HAN.test(dict[key]), `${name}:${key}`).toBe(false);
      }
      expect(translate(key, "ru")).toBe(russian[key]);
    }
  });
});

const render = (locale: "zh" | "en" | "fr" | "ru", unitId: string) =>
  renderToStaticMarkup(
    h(LocaleProvider, {
      initial: locale,
      children: h(UnitCombatTable, { unitId, index: unitsIndex }),
    }),
  );

describe("rendu de la fiche — tableau des stats de combat", () => {
  it("fr : en-têtes, valeurs localisées et source", () => {
    const html = render("fr", "1/slinger");
    for (const text of [
      "Statistiques de combat",
      "Dégâts",
      "Rechargement",
      "Précision (dispersion)",
      "Portée",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("<td>9</td>");
    expect(html).toContain("1,9 s");
    expect(html).toContain("11 %");
    expect(html).toContain("25–80");
    expect(html).toContain('href="/wus-data/content/units/WarSelection/1/slinger.json"');
    expect(html).toContain("Export officiel du jeu");
  });

  it("en / zh / ru : en-têtes traduits", () => {
    expect(render("en", "1/slinger")).toContain("Accuracy (spread)");
    expect(render("zh", "1/slinger")).toContain("精度（散布）");
    const ru = render("ru", "1/slinger");
    expect(ru).toContain("Боевые характеристики");
    expect(ru).toContain("Точность (разброс)");
    expect(ru).toContain("Источник");
    expect(ru).toContain("1,9 с");
  });

  it("mêlée sans dispersion → « — » ; tourelle numérotée", () => {
    expect(render("fr", "1/warrior")).toContain("<td>—</td>");
    expect(render("fr", "1/tower")).toContain("Arme de tourelle #1");
  });

  it("unité sans arme → rien", () => {
    expect(render("fr", "1/house")).toBe("");
  });
});

describe("fiche complète (lien profond, rendu serveur)", () => {
  it("la fiche 1/slinger contient le tableau de combat et la vitesse, sans doublon d'armes", () => {
    const html = renderToStaticMarkup(
      h(LocaleProvider, {
        initial: "fr",
        children: h(UnitsBrowser, { index: unitsIndex, initialUnitId: "1/slinger" }),
      }),
    );
    expect(html).toContain("data-combat-stats");
    expect(html).toContain("Vitesse de déplacement");
    expect(html.match(/data-combat-stats/g)).toHaveLength(1);
    // L'ancien bloc « Armes » (liste) est remplacé, pas dupliqué.
    expect(html).not.toContain("<h4>Armes</h4>");
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { METHOD_ANCHORS, methodHref } from "@/components/method-link";
import {
  AXIS_METRICS,
  GRADE_THRESHOLDS,
  combineScore,
  gradeOf,
  withMatchRank,
} from "@/lib/replay/rating";
import { makeT } from "@/lib/i18n/catalog";

// lane-methodologie (11/12/2026) : la page /methodologie affirme des chiffres
// — ils doivent rester ceux du code. Si un seuil ou un poids change, ce test
// casse et rappelle de mettre à jour les textes (catalog section methodology).

const root = join(__dirname, "..");
const pageSources =
  readFileSync(join(root, "app/methodologie/page.tsx"), "utf8") +
  readFileSync(join(root, "app/methodologie/rating-sections.tsx"), "utf8");

describe("page méthodologie", () => {
  it("chaque ancre des liens contextuels existe sur la page", () => {
    for (const anchor of METHOD_ANCHORS) {
      const literal = pageSources.includes(`id="${anchor}"`);
      const viaSection = pageSources.includes(`<Section id="${anchor}"`);
      const viaToc = pageSources.includes(`["${anchor}", "methodology.toc.`);
      expect(literal || viaSection || viaToc, anchor).toBe(true);
    }
    expect(methodHref("grades")).toBe("/methodologie#grades");
    expect(methodHref()).toBe("/methodologie");
  });

  it("exemple chiffré = calcul réel (combineScore + withMatchRank + gradeOf)", () => {
    const base = combineScore(
      { economy: 70, production: 55, combat: 80, construction: 40, technology: 60 },
      30,
    );
    expect(base).toBe(5.5);
    // Meilleure note de base d'une partie à 10 joueurs ⇒ rang 100.
    const ten = [5.5, 5.4, 5.3, 5.2, 5.1, 5, 4.9, 4.8, 4.7, 4.6];
    expect(withMatchRank(ten)[0]).toBe(7.3);
    expect(gradeOf(7.3)).toBe("A");
    // Même base au milieu de la partie ⇒ rang 50.
    expect(withMatchRank([4, 5.5, 7])[1]).toBe(5.3);
    expect(gradeOf(5.3)).toBe("B");
  });

  it("seuils et poids cités dans les textes", () => {
    expect(GRADE_THRESHOLDS.map(([g, min]) => `${g}:${min}`)).toEqual([
      "S+:8.2",
      "S:7.4",
      "A:6.4",
      "B:5",
      "C:3.5",
      "D:2",
      "E:0",
    ]);
    expect(AXIS_METRICS.combat).toEqual([
      ["kills", 0.4],
      ["kd", 0.35],
      ["army_max", 0.25],
    ]);
    expect(AXIS_METRICS.technology).toEqual([
      ["researches", 0.6],
      ["bronze_ms", 0.4],
    ]);
    expect(AXIS_METRICS.economy).toEqual([
      ["res_total", 0.5],
      ["res_per_min", 0.5],
    ]);
  });

  it("libellés du lien et de l'accueil dans les trois langues (échelle S+ → E)", () => {
    expect(makeT("fr")("methodology.footer.title")).toBe("Comment ça marche ?");
    expect(makeT("en")("methodology.footer.title")).toBe("How does it work?");
    expect(makeT("zh")("methodology.footer.title").length).toBeGreaterThan(0);
    for (const locale of ["en", "fr", "zh"] as const) {
      const text = makeT(locale)("home.replay.rating");
      expect(text).toContain("S+");
      expect(text).toContain("E");
      expect(text).not.toContain("S–D");
    }
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHART_ROLES, WS, WS_TOKEN_NAMES, withAlpha } from "../components/replay/chart-palette";
import { CHART_PAGE, CHART_PANEL, CHART_TEXT, contrastRatio } from "../components/replay/chart-theme";

const globals = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

describe("palette des graphiques replay — miroir des tokens --ws-*", () => {
  it("chaque constante JS égale la valeur du token CSS correspondant", () => {
    for (const [key, token] of Object.entries(WS_TOKEN_NAMES)) {
      const m = globals.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`));
      expect(m, `${token} absent de globals.css`).not.toBeNull();
      expect(WS[key as keyof typeof WS], token).toBe(m![1].toLowerCase());
    }
  });

  it("fond des graphes = charte (neutral-900 / neutral-950), plus d'olive", () => {
    expect(CHART_PANEL).toBe(WS.neutral900);
    expect(CHART_PAGE).toBe(WS.neutral950);
    expect(contrastRatio(CHART_TEXT, CHART_PANEL)).toBeGreaterThanOrEqual(4.5);
  });

  it("withAlpha produit un #rrggbbaa", () => {
    expect(withAlpha("#171717", 0.96)).toBe("#171717f5");
    expect(CHART_ROLES.grid).toMatch(/^#[0-9a-f]{8}$/);
  });
});

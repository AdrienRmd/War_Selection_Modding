import { describe, expect, it } from "vitest";
import {
  areaPath,
  axisFormatter,
  barPath,
  colorVar,
  crisp,
  directLabelIds,
  foldBars,
  formatClock,
  labelRows,
  linearScale,
  nearestIndex,
  niceDomain,
  radarPoint,
  radarSegments,
  stackSeries,
  timeTicks,
  truncate,
  valueAt,
  vizSlot,
} from "@/components/charts/core";

// Refonte M2 — géométrie pure du kit graphique SVG natif.

describe("couleurs", () => {
  it("jetons DS uniquement, ordre fixe jamais cyclé", () => {
    expect(colorVar("viz-3")).toBe("var(--ds-viz-3)");
    expect(colorVar("res-food")).toBe("var(--ds-res-food)");
    expect(colorVar("team-red")).toBe("var(--ds-team-red)");
    expect(colorVar(undefined)).toBe("var(--ds-viz-1)");
    expect([0, 1, 2, 3, 4, 5].map(vizSlot)).toEqual([
      "viz-1",
      "viz-2",
      "viz-3",
      "viz-4",
      "viz-5",
      "viz-6",
    ]);
    expect(vizSlot(6)).toBe("muted");
    expect(vizSlot(11)).toBe("muted");
  });
});

describe("échelles et graduations", () => {
  it("linearScale (et domaine nul → milieu)", () => {
    const s = linearScale([0, 100], [0, 200]);
    expect(s(50)).toBe(100);
    expect(linearScale([5, 5], [0, 10])(5)).toBe(5);
  });
  it("niceDomain arrondit à un pas propre", () => {
    expect(niceDomain(18420, 4)).toEqual({
      domain: [0, 20000],
      ticks: [0, 5000, 10000, 15000, 20000],
    });
    expect(niceDomain(0).domain[1]).toBeGreaterThan(0);
    expect(niceDomain(87, 4).ticks.at(-1)).toBe(100);
    expect(niceDomain(10, 4, -3).domain[0]).toBeLessThan(0);
  });
  it("timeTicks : pas de minutes rondes, borné", () => {
    const ticks = timeTicks(1476, 6);
    expect(ticks[0]).toBe(0);
    expect(ticks.length).toBeLessThanOrEqual(7);
    expect(ticks.every((t) => t % 60 === 0)).toBe(true);
    expect(timeTicks(0, 5)).toEqual([0]);
  });
  it("crisp aligne sur la grille de pixels, DPR plafonné à 2", () => {
    expect(crisp(10, 1)).toBe(10.5);
    expect(crisp(10, 2)).toBe(10.25);
    expect(crisp(10, 3)).toBe(10.25);
  });
});

describe("formatage", () => {
  it("formatClock mm:ss / h:mm:ss", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(372)).toBe("6:12");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-4)).toBe("0:00");
    expect(formatClock(Number.NaN)).toBe("0:00");
  });
  it("axe compact dès 10 000, plein en dessous", () => {
    expect(axisFormatter("en", 20000)(15000)).toBe("15K");
    expect(axisFormatter("en", 5000)(2500)).toBe("2,500");
  });
  it("truncate ne dépasse pas la largeur", () => {
    expect(truncate("Spearmen", 500)).toBe("Spearmen");
    expect(truncate("Advance to Age 3 with a very long name", 60).endsWith("…")).toBe(true);
  });
});

describe("séries temporelles", () => {
  const a = {
    id: "a",
    name: "A",
    color: "viz-1" as const,
    points: [
      { t: 0, v: 0 },
      { t: 60, v: 100 },
    ],
  };
  const b = {
    id: "b",
    name: "B",
    color: "viz-2" as const,
    points: [
      { t: 0, v: 10 },
      { t: 30, v: 20 },
      { t: 60, v: 30 },
    ],
  };
  it("valueAt interpole et borne", () => {
    expect(valueAt(a.points, 30)).toBe(50);
    expect(valueAt(a.points, 90)).toBe(100);
    expect(valueAt([{ t: 60, v: 5 }], 0)).toBe(0);
    expect(valueAt([], 10)).toBe(0);
  });
  it("stackSeries empile sur l'union des instants", () => {
    const { times, layers, totals } = stackSeries([a, b]);
    expect(times).toEqual([0, 30, 60]);
    expect(layers[0].bands[1]).toEqual([0, 50]);
    expect(layers[1].bands[1]).toEqual([50, 70]);
    expect(totals).toEqual([10, 70, 130]);
  });
  it("stackSeries normalisé = 100 % à chaque instant non vide", () => {
    const { layers } = stackSeries([a, b], true);
    expect(layers[1].bands[2][1]).toBeCloseTo(100);
    expect(layers[0].bands[0]).toEqual([0, 0]);
  });
  it("nearestIndex", () => {
    expect(nearestIndex([0, 30, 60], 44)).toBe(1);
    expect(nearestIndex([0, 30, 60], 46)).toBe(2);
    expect(nearestIndex([], 3)).toBe(-1);
  });
});

describe("tracés", () => {
  it("areaPath fermé", () => {
    expect(
      areaPath(
        [
          [0, 0],
          [10, 5],
        ],
        [
          [0, 10],
          [10, 10],
        ],
      ),
    ).toBe("M0,0L10,5L10,10L0,10Z");
    expect(areaPath([], [])).toBe("");
  });
  it("barPath : extrémité arrondie, base carrée, vide si nul", () => {
    const h = barPath(0, 0, 100, 20, "horizontal");
    expect(h.startsWith("M0,0H96A4,4")).toBe(true);
    expect(h.endsWith("H0Z")).toBe(true);
    const v = barPath(0, 0, 20, 100, "vertical");
    expect(v.startsWith("M0,100V4A4,4")).toBe(true);
    expect(barPath(0, 0, 0, 20, "horizontal")).toBe("");
  });
  it("foldBars replie le reste dans « Autre »", () => {
    const data = [5, 9, 1, 7, 3].map((v, i) => ({ id: `u${i}`, label: `U${i}`, value: v }));
    const out = foldBars(data, 3, "Other");
    expect(out.map((d) => d.value)).toEqual([9, 7, 9]);
    expect(out[2]).toMatchObject({ id: "__other", label: "Other", color: "muted" });
    expect(foldBars(data, undefined, "Other").map((d) => d.value)).toEqual([9, 7, 5, 3, 1]);
  });
  it("directLabelIds : top 3 sélectif", () => {
    const data = [5, 9, 1, 7].map((v, i) => ({ id: `u${i}`, label: "", value: v }));
    expect([...directLabelIds(data, "top3")].sort()).toEqual(["u0", "u1", "u3"]);
    expect(directLabelIds(data, "none").size).toBe(0);
    expect(directLabelIds(data, "all").size).toBe(4);
  });
});

describe("radar", () => {
  it("axe 0 vers le haut, valeurs bornées 0–100", () => {
    const [x, y] = radarPoint(0, 5, 100, 50, 100, 100);
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(50);
    expect(radarPoint(0, 5, 250, 50, 100, 100)[1]).toBeCloseTo(50);
    expect(radarPoint(2, 5, -5, 50, 100, 100)).toEqual([100, 100]);
  });
  it("un null coupe le tracé (jamais comblé)", () => {
    expect(radarSegments([1, 2, 3, 4, 5])).toEqual({ closed: true, runs: [[0, 1, 2, 3, 4]] });
    expect(radarSegments([1, 2, null, 4, 5])).toEqual({ closed: false, runs: [[3, 4, 0, 1]] });
    expect(radarSegments([null, 2, null, 4, null]).runs).toEqual([[1], [3]]);
    expect(radarSegments([])).toEqual({ closed: false, runs: [] });
  });
});

describe("étiquettes", () => {
  it("labelRows place les chevauchements sur une 2e rangée", () => {
    expect(
      labelRows([
        { x: 10, width: 40 },
        { x: 200, width: 40 },
      ]),
    ).toEqual([0, 0]);
    expect(
      labelRows([
        { x: 100, width: 80 },
        { x: 120, width: 80 },
      ]),
    ).toEqual([0, 1]);
  });
});

describe("étiquettes sur 3 rangées", () => {
  it("trois étiquettes empilées au même endroit → rangées 0, 1, 2", () => {
    expect(
      labelRows([
        { x: 100, width: 80 },
        { x: 110, width: 80 },
        { x: 120, width: 80 },
      ]),
    ).toEqual([0, 1, 2]);
    expect(
      labelRows(
        [
          { x: 100, width: 80 },
          { x: 110, width: 80 },
          { x: 120, width: 80 },
        ],
        6,
        2,
      ),
    ).toEqual([0, 1, 0]);
  });
});

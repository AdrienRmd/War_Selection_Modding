import { describe, expect, it } from "vitest";
import {
  AXIS_METRICS,
  BENCHMARK_MIN_N,
  RATING_AXES,
  combineScore,
  fromDigestRating,
  gradeOf,
  percentileFromQuantiles,
  percentileWithin,
  playerMetrics,
  toDigestRating,
  type BenchmarkQuantiles,
} from "@/lib/replay/rating";

// Refonte M0 — helpers purs figés de lib/replay/rating.ts.

const q = (over: Partial<BenchmarkQuantiles> = {}): BenchmarkQuantiles => ({
  mode: "big",
  season: "2026-12",
  metric: "res_total",
  n: 120,
  p10: 1000,
  p25: 2500,
  p50: 5000,
  p75: 8000,
  p90: 12000,
  p95: 15000,
  p99: 20000,
  ...over,
});

describe("percentileFromQuantiles", () => {
  it("interpole entre les quantiles", () => {
    expect(percentileFromQuantiles(5000, q())).toBe(50);
    expect(percentileFromQuantiles(6500, q())).toBeCloseTo(62.5);
    expect(percentileFromQuantiles(500, q())).toBeCloseTo(5);
    expect(percentileFromQuantiles(0, q())).toBe(0);
    expect(percentileFromQuantiles(20000, q())).toBe(99);
    expect(percentileFromQuantiles(99999, q())).toBe(100);
  });
  it("démarrage à froid : n < seuil ⇒ null", () => {
    expect(percentileFromQuantiles(5000, q({ n: BENCHMARK_MIN_N - 1 }))).toBeNull();
    expect(percentileFromQuantiles(5000, q({ n: BENCHMARK_MIN_N }))).toBe(50);
  });
  it("valeur ou benchmark absent ⇒ null", () => {
    expect(percentileFromQuantiles(null, q())).toBeNull();
    expect(percentileFromQuantiles(5, undefined)).toBeNull();
    expect(percentileFromQuantiles(Number.NaN, q())).toBeNull();
  });
  it("métrique « plus bas = meilleur » inversée (bronze_ms)", () => {
    expect(percentileFromQuantiles(1000, q({ metric: "bronze_ms" }))).toBe(90);
  });
  it("quantiles plats (tous égaux) ⇒ pas de division par zéro", () => {
    const flat = q({ p10: 3, p25: 3, p50: 3, p75: 3, p90: 3, p95: 3, p99: 3 });
    expect(percentileFromQuantiles(3, flat)).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(percentileFromQuantiles(3, flat)!)).toBe(true);
  });
});

describe("percentileWithin (repli intra-partie)", () => {
  it("meilleur = 100, pire = 0, égalités au rang moyen", () => {
    expect(percentileWithin(10, [1, 5, 10])).toBe(100);
    expect(percentileWithin(1, [1, 5, 10])).toBe(0);
    expect(percentileWithin(5, [5, 5, 1, 10])).toBeCloseTo(50);
    expect(percentileWithin(1, [1, 5, 10], true)).toBe(100);
  });
  it("partie à un seul joueur mesuré ⇒ null", () => {
    expect(percentileWithin(3, [3, null])).toBeNull();
  });
});

describe("note et lettre", () => {
  it("lettres aux seuils", () => {
    expect(gradeOf(10)).toBe("S");
    expect(gradeOf(8.5)).toBe("S");
    expect(gradeOf(8.49)).toBe("A");
    expect(gradeOf(7)).toBe("A");
    expect(gradeOf(5.5)).toBe("B");
    expect(gradeOf(4)).toBe("C");
    expect(gradeOf(0)).toBe("D");
  });
  it("combineScore : 80 % axes + 20 % impact, axes null ignorés", () => {
    expect(combineScore({ economy: 100, production: 100, combat: 100, construction: 100, technology: 100 }, 100)).toBe(10);
    expect(combineScore({ economy: 50, combat: null }, 50)).toBe(5);
    expect(combineScore({ economy: 80 }, 30)).toBe(7);
    expect(combineScore({})).toBeNull();
    expect(combineScore({ economy: 60 })).toBe(6); // impact absent ⇒ neutre
  });
  it("aller-retour digest rt (×10)", () => {
    expect(toDigestRating(7.44)).toBe(74);
    expect(fromDigestRating(74)).toBeCloseTo(7.4);
    expect(toDigestRating(12)).toBe(100);
  });
  it("poids des axes : somme = 1", () => {
    for (const axis of RATING_AXES) {
      const sum = AXIS_METRICS[axis].reduce((s, [, w]) => s + w, 0);
      expect(sum).toBeCloseTo(1);
    }
  });
});

describe("playerMetrics", () => {
  it("v3 : seuls kills/kd mesurés, le reste null (rien d'inventé)", () => {
    const m = playerMetrics({ n: "a", w: 1, m: 0, k: 50, l: 0 }, { durationS: 600 });
    expect(m.kills).toBe(50);
    expect(m.kd).toBe(50);
    expect(m.res_total).toBeNull();
    expect(m.units_created).toBeNull();
    expect(m.bronze_ms).toBeNull();
  });
  it("v4 : ressources, taux/minute, bronze depuis ageReach", () => {
    const m = playerMetrics(
      { n: "a", w: 1, m: 0, k: 10, l: 5, rf: 600, rw: 300, ri: 300, c: 40, b: 12, rs: 20, am: 30, rt: 74 },
      { durationS: 600, ageReach: [["a", [[7, 400_000], [1, 372_000]]]] },
    );
    expect(m.res_total).toBe(1200);
    expect(m.res_per_min).toBe(120);
    expect(m.kd).toBe(2);
    expect(m.bronze_ms).toBe(372_000);
    expect(m.rating).toBe(74);
  });
});

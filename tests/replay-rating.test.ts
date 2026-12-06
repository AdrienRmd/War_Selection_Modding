import { describe, expect, it } from "vitest";
import {
  AXIS_METRICS,
  BENCHMARK_MIN_N,
  RATING_AXES,
  GRADE_THRESHOLDS,
  RATING_GRADES,
  benchmarkUsable,
  blendPercentile,
  combineScore,
  fromDigestRating,
  gradeOf,
  gradeOfPercentile,
  gradeToken,
  withMatchRank,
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
  it("quantiles plats (tous égaux) ⇒ benchmark inexploitable (null, repli intra-partie)", () => {
    const flat = q({ p10: 3, p25: 3, p50: 3, p75: 3, p90: 3, p95: 3, p99: 3 });
    expect(benchmarkUsable(flat)).toBe(false);
    expect(percentileFromQuantiles(3, flat)).toBeNull();
    expect(percentileFromQuantiles(0, q({ p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0, p99: 0 }))).toBeNull();
    expect(benchmarkUsable(q())).toBe(true);
    expect(benchmarkUsable(undefined)).toBe(false);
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
  it("échelle unique S+ → E (7 lettres), seuils aux bornes basses", () => {
    expect(RATING_GRADES).toEqual(["S+", "S", "A", "B", "C", "D", "E"]);
    expect(GRADE_THRESHOLDS.map(([g]) => g)).toEqual([...RATING_GRADES]);
    expect(gradeOf(10)).toBe("S+");
    expect(gradeOf(8.2)).toBe("S+");
    expect(gradeOf(8.19)).toBe("S");
    expect(gradeOf(7.4)).toBe("S");
    expect(gradeOf(7.39)).toBe("A");
    expect(gradeOf(6.4)).toBe("A");
    expect(gradeOf(6.39)).toBe("B");
    expect(gradeOf(5)).toBe("B");
    expect(gradeOf(3.5)).toBe("C");
    expect(gradeOf(2)).toBe("D");
    expect(gradeOf(1.99)).toBe("E");
    expect(gradeOf(0)).toBe("E");
  });
  it("lettre d'un percentile de métrique : S+ top 3 %, E sous P10", () => {
    expect(gradeOfPercentile(100)).toBe("S+");
    expect(gradeOfPercentile(97)).toBe("S+");
    expect(gradeOfPercentile(96.9)).toBe("S");
    expect(gradeOfPercentile(80)).toBe("A");
    expect(gradeOfPercentile(50)).toBe("B");
    expect(gradeOfPercentile(30)).toBe("C");
    expect(gradeOfPercentile(12)).toBe("D");
    expect(gradeOfPercentile(0)).toBe("E");
    // Loi uniforme : parts S+ 3 %, S 7 %, A 15 %, B 25 %, C 25 %, D 15 %, E 10 %.
    const counts = new Map<string, number>();
    for (let p = 0; p < 100; p++) counts.set(gradeOfPercentile(p + 0.5), (counts.get(gradeOfPercentile(p + 0.5)) ?? 0) + 1);
    expect(Object.fromEntries(counts)).toEqual({ "S+": 3, S: 7, A: 15, B: 25, C: 25, D: 15, E: 10 });
  });
  it("jeton CSS : « + » remplacé (--ds-grade-splus)", () => {
    expect(gradeToken("S+")).toBe("splus");
    expect(gradeToken("E")).toBe("e");
  });
  it("blendPercentile : max(global, intra), repli sur le connu", () => {
    expect(blendPercentile(40, 100)).toBe(100);
    expect(blendPercentile(90, 10)).toBe(90);
    expect(blendPercentile(null, 30)).toBe(30);
    expect(blendPercentile(70, null)).toBe(70);
    expect(blendPercentile(null, null)).toBeNull();
  });
  it("withMatchRank : 1er de partie relevé, dernier abaissé, ordre préservé, null conservé", () => {
    const base = [6.6, 6.0, 5.5, 5.0, 4.6, null];
    const out = withMatchRank(base);
    expect(out[5]).toBeNull();
    for (let i = 1; i < 5; i++) expect(out[i]!).toBeLessThan(out[i - 1]!);
    expect(out[0]).toBeCloseTo(0.6 * 6.6 + 4, 1); // rang 100 ⇒ +4
    expect(out[4]).toBeCloseTo(0.6 * 4.6, 1); // rang 0
    expect(gradeOf(out[0]!)).toBe("S");
    expect(gradeOf(out[4]!)).toBe("D");
    expect(withMatchRank([5.2])).toEqual([5.2]);
  });
  it("répartition : partie de 16 joueurs compressés (6,6 → 2,2) ⇒ A/S en haut, E en bas", () => {
    const base = Array.from({ length: 16 }, (_, i) => Math.round((6.6 - (i * 4.4) / 15) * 10) / 10);
    const grades = withMatchRank(base).map((s) => gradeOf(s!));
    expect(["S", "S+"]).toContain(grades[0]);
    expect(grades.slice(0, 4).some((g) => g === "A" || g === "S" || g === "S+")).toBe(true);
    expect(grades[15]).toBe("E");
    expect(new Set(grades).size).toBeGreaterThanOrEqual(5);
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

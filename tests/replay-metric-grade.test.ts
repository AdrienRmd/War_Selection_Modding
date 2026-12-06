import { describe, expect, it } from "vitest";
import {
  BENCHMARK_METRICS,
  METRIC_GRADES,
  METRIC_GRADE_THRESHOLDS,
  gradeFromPercentile,
  gradeOf,
  metricGrade,
  type BenchmarkMetric,
  type BenchmarksResponse,
} from "@/lib/replay/rating";
import type { MatchSheet, PlayerSheet } from "@/components/replay-v2/model";
import { rateMatch } from "@/components/replay-v2/rate";
import { killMatrix } from "@/components/replay-v2/kill-matrix";

// Mission m11 — notes S+ → E par métrique (seuils) + matrice des kills.

describe("gradeFromPercentile — seuils globaux", () => {
  it("bornes basses incluses : échelle unifiée M14 97/90/75/50/25/10", () => {
    expect(gradeFromPercentile(100)).toBe("S+");
    expect(gradeFromPercentile(97)).toBe("S+");
    expect(gradeFromPercentile(96.9)).toBe("S");
    expect(gradeFromPercentile(90)).toBe("S");
    expect(gradeFromPercentile(89.9)).toBe("A");
    expect(gradeFromPercentile(75)).toBe("A");
    expect(gradeFromPercentile(74.9)).toBe("B");
    expect(gradeFromPercentile(50)).toBe("B");
    expect(gradeFromPercentile(49.9)).toBe("C");
    expect(gradeFromPercentile(25)).toBe("C");
    expect(gradeFromPercentile(24.9)).toBe("D");
    expect(gradeFromPercentile(10)).toBe("D");
    expect(gradeFromPercentile(9.9)).toBe("E");
    expect(gradeFromPercentile(0)).toBe("E");
  });
  it("table ordonnée et complète (7 lettres)", () => {
    expect(METRIC_GRADE_THRESHOLDS.map(([g]) => g)).toEqual([...METRIC_GRADES]);
    const mins = METRIC_GRADE_THRESHOLDS.map(([, m]) => m);
    expect([...mins].sort((a, b) => b - a)).toEqual(mins);
  });
  it("même échelle que la note de fiche (gradeOf, M14)", () => {
    expect(gradeOf(8.5)).toBe("S+");
    expect(gradeOf(3.9)).toBe("C");
    expect(gradeOf(1.9)).toBe("E");
  });
});

describe("metricGrade", () => {
  const base = { metric: "kills" as BenchmarkMetric, position: 3, of: 10 };
  it("valeur absente ⇒ null ; valeur nulle ⇒ E", () => {
    expect(metricGrade({ ...base, value: null, percentile: null, scope: "match" })).toBeNull();
    expect(metricGrade({ ...base, value: 0, percentile: 40, scope: "global" })).toEqual({
      grade: "E",
      scope: "global",
    });
  });
  it("global : seuils sur le percentile (bronze_ms déjà orienté)", () => {
    expect(metricGrade({ ...base, value: 900, percentile: 99.4, scope: "global" })?.grade).toBe(
      "S+",
    );
    expect(metricGrade({ ...base, value: 9, percentile: 30, scope: "global" })?.grade).toBe("C");
    // bronze_ms : percentileFromQuantiles inverse déjà ⇒ temps très bas = pct haut.
    expect(
      metricGrade({
        metric: "bronze_ms",
        value: 120000,
        percentile: 96,
        scope: "global",
        position: 1,
        of: 2,
      })?.grade,
    ).toBe("S");
  });
  it("partie : 1er ⇒ S, 1er avec ≥ 25 % d'avance ⇒ S+", () => {
    const m = { ...base, position: 1, scope: "match" as const, percentile: 100 };
    expect(metricGrade({ ...m, value: 120, runnerUp: 100 })?.grade).toBe("S");
    expect(metricGrade({ ...m, value: 125, runnerUp: 100 })?.grade).toBe("S+");
    expect(metricGrade({ ...m, value: 100, runnerUp: 100 })?.grade).toBe("S"); // égalité
  });
  it("partie, plus bas = mieux : écart franc inversé", () => {
    const m = {
      metric: "bronze_ms" as BenchmarkMetric,
      position: 1,
      of: 4,
      scope: "match" as const,
      percentile: 100,
    };
    expect(metricGrade({ ...m, value: 300000, runnerUp: 380000 })?.grade).toBe("S+");
    expect(metricGrade({ ...m, value: 300000, runnerUp: 330000 })?.grade).toBe("S");
  });
  it("partie : non-1er plafonné à A ; E seulement en grande partie", () => {
    const m = { ...base, value: 10, scope: "match" as const };
    expect(metricGrade({ ...m, position: 2, of: 30, percentile: 96.5 })?.grade).toBe("A");
    expect(metricGrade({ ...m, position: 10, of: 10, percentile: 0 })?.grade).toBe("E");
    expect(metricGrade({ ...m, position: 2, of: 2, percentile: 0 })?.grade).toBe("D");
    expect(metricGrade({ ...m, position: 1, of: 1, percentile: null })).toBeNull();
  });
});

/* ------------------------------------------------------------------ */

function fake(
  name: string,
  m: Partial<Record<BenchmarkMetric, number | null>>,
  side: 0 | 1 = 0,
): PlayerSheet {
  const metrics = Object.fromEntries(
    BENCHMARK_METRICS.map((k) => [k, m[k] ?? null]),
  ) as PlayerSheet["metrics"];
  return {
    name,
    id: 0,
    side,
    teamId: side,
    squad: null,
    win: side === 0,
    mvp: false,
    mmr: null,
    share: 50,
    lastAgeResearch: null,
    diedAtS: null,
    metrics,
    resources: { food: [], wood: [], iron: [], totals: null, perMin: null, efficiencyPct: null },
    units: { total: 0, byAge: [], byGroup: [], top: [], armySeries: [], armyMaxPoints: null },
    kills: {
      total: 0,
      lost: 0,
      kd: 0,
      pointsSeries: [],
      byGroup: [],
      byVictim: [],
      hasBreakdown: false,
    },
    buildings: { total: 0, bySubgroup: [], territorySeries: [] },
    researches: { steps: [], ages: [] },
  };
}

const sheetOf = (players: PlayerSheet[]): MatchSheet => ({
  code: "Xx",
  durationS: 1800,
  startedAt: null,
  modeKey: "replayMatchTypeTeamMatch",
  mode: "big",
  season: "all",
  teamSize: 2,
  winnerSide: 0,
  players,
});

describe("rateMatch (UI) — note par métrique", () => {
  const a = fake("A", { res_total: 40000, kills: 0, bronze_ms: 300000 });
  const b = fake("B", { res_total: 20000, kills: 10, bronze_ms: 420000 });
  const c = fake("C", { res_total: 10000, kills: 12, bronze_ms: 360000 });

  it("intra-partie : runnerUp, S+ franc, 0 kill ⇒ E", () => {
    const r = rateMatch(sheetOf([a, b, c]));
    expect(r.get("A")!.metrics.res_total.runnerUp).toBe(20000);
    expect(r.get("A")!.metrics.res_total.grade).toEqual({ grade: "S+", scope: "match" });
    expect(r.get("C")!.metrics.kills.grade?.grade).toBe("S"); // 12 vs 10 : < 25 %
    expect(r.get("A")!.metrics.kills.grade?.grade).toBe("E");
    expect(r.get("A")!.metrics.bronze_ms.grade?.grade).toBe("S"); // 300 vs 360 s : +20 %
    expect(r.get("B")!.metrics.army_max.grade).toBeNull(); // non mesuré
  });

  it("global (n ≥ 30) : badge global sur seuils de percentile", () => {
    const q = (metric: BenchmarkMetric) => ({
      mode: "big" as const,
      season: "2026-12",
      metric,
      n: 200,
      p10: 3000,
      p25: 6000,
      p50: 10000,
      p75: 14000,
      p90: 18000,
      p95: 21000,
      p99: 30000,
    });
    const bench: BenchmarksResponse = {
      mode: "big",
      season: "2026-12",
      metrics: { res_total: q("res_total") },
      updatedAt: null,
    };
    const r = rateMatch(sheetOf([a, b, c]), bench);
    expect(r.get("A")!.metrics.res_total.grade).toEqual({ grade: "S+", scope: "global" });
    expect(r.get("B")!.metrics.res_total.grade?.grade).toBe("S"); // ≈ P93 (S ≥ 90, échelle M14)
    expect(r.get("C")!.metrics.res_total.grade?.grade).toBe("B"); // = p50
    expect(r.get("A")!.metrics.kills.grade?.scope).toBe("match"); // pas de benchmark kills
  });
});

describe("killMatrix", () => {
  it("tués par / tués chez chaque adversaire, tri décroissant, sans inconnus", () => {
    const me = fake("Moi", {});
    const leo = fake("Léoréo", {}, 1);
    const bob = fake("Bob", {}, 1);
    const ally = fake("Allié", {});
    me.kills.byVictim = [
      { name: "Léoréo", total: 37 },
      { name: "Bob", total: 5 },
    ];
    bob.kills.byVictim = [{ name: "Moi", total: 12 }];
    const rows = killMatrix(sheetOf([me, leo, bob, ally]), me);
    expect(rows.map((r) => [r.player.name, r.killed, r.killedBy])).toEqual([
      ["Léoréo", 37, 0],
      ["Bob", 5, 12],
    ]);
  });
});

describe("benchmark dégénéré (quantiles tous à 0)", () => {
  it("ignoré : repli intra-partie, pas de S+ global abusif", () => {
    const zero = (metric: BenchmarkMetric) => ({
      mode: "big" as const,
      season: "2026-12",
      metric,
      n: 229,
      p10: 0,
      p25: 0,
      p50: 0,
      p75: 0,
      p90: 0,
      p95: 0,
      p99: 0,
    });
    const bench: BenchmarksResponse = {
      mode: "big",
      season: "2026-12",
      metrics: { units_created: zero("units_created") },
      updatedAt: null,
    };
    const x = fake("X", { units_created: 151 });
    const y = fake("Y", { units_created: 624 });
    const v = rateMatch(sheetOf([x, y]), bench).get("X")!.metrics.units_created;
    expect(v.scope).toBe("match");
    expect(v.globalMedian).toBeNull();
    expect(v.grade?.grade).toBe("D");
  });
});

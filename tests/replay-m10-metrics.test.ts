import { describe, expect, it } from "vitest";

// Mission m10 (06/12/2026) — métriques replay :
//  B1 efficacité de récolte bornée [0,100], plus de recalibrage médiane ;
//  B2 benchmarks dégénérés (unités/bâtiments à 0 faute de données) ⇒ jamais
//     de P100 global, repli intra-partie, médiane globale masquée ;
//  B3 exploits diversifiés (métrique saturée pour tous ⇒ rang intra-partie).
import { clampEfficiencyPct } from "@/lib/replay/analysis";
import type { DigestPlayer, ReplayDigest } from "@/lib/replay/digest";
import {
  BENCHMARK_METRICS,
  isUsableBenchmark,
  matchPlayerMetrics,
  type BenchmarkMetric,
  type BenchmarkQuantiles,
  type BenchmarksResponse,
} from "@/lib/replay/rating";
import {
  computeAllBenchmarks,
  computeBenchmarks,
  toBenchmarksResponse,
  type BenchmarkSourceRow,
} from "@/lib/replay-benchmarks-pure";
import { rateMatch, saturatedMetrics } from "@/components/replay-v2/rate";
import type { MatchSheet, PlayerSheet } from "@/components/replay-v2/model";
import { replayUiFr as fr } from "@/lib/i18n/catalog/sections/replay-ui.fr";
import { replayUiEn as en } from "@/lib/i18n/catalog/sections/replay-ui.en";
import { replayUiZh as zh } from "@/lib/i18n/catalog/sections/replay-ui.zh";

/* ------------------------------------------------------------------ */
/* B1 — efficacité                                                     */
/* ------------------------------------------------------------------ */

describe("B1 — clampEfficiencyPct", () => {
  it("borne à [0,100] (113 % ⇒ 100, négatif ⇒ 0), valeur valide inchangée", () => {
    expect(clampEfficiencyPct(113)).toBe(100);
    expect(clampEfficiencyPct(-4)).toBe(0);
    expect(clampEfficiencyPct(57.3)).toBe(57.3);
    expect(clampEfficiencyPct(0)).toBe(0);
    expect(clampEfficiencyPct(100)).toBe(100);
  });
  it("absent / non fini ⇒ undefined (affiché « — »)", () => {
    expect(clampEfficiencyPct(undefined)).toBeUndefined();
    expect(clampEfficiencyPct(null)).toBeUndefined();
    expect(clampEfficiencyPct(Number.NaN)).toBeUndefined();
    expect(clampEfficiencyPct(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
  it("hint i18n : rendement théorique, plus « médiane » (fr/en/zh)", () => {
    const hints = [fr, en, zh].map((c) => c.res.efficiencyHint);
    expect(hints).toEqual([
      "100 % = rendement théorique maximum",
      "100% = theoretical maximum yield",
      "100% = 理论最大产量",
    ]);
    for (const h of hints) expect(h).not.toMatch(/médiane de la partie|match median|本局中位数/);
  });
});

/* ------------------------------------------------------------------ */
/* B2 — benchmarks : 531 parties dont 400 sans unités                  */
/* ------------------------------------------------------------------ */

const PLAYERS = 16;

/** Digest 8v8 : `units` = false ⇒ forme archivée réelle (c = b = 0 pour
 *  tous les joueurs, stats d'unités absentes du replay). */
function digest(tag: string, units: boolean): ReplayDigest {
  const players: DigestPlayer[] = Array.from({ length: PLAYERS }, (_, i) => ({
    n: `${tag}-${i}`,
    w: (i % 2) as 0 | 1,
    m: 0,
    k: 10 + i,
    l: 5 + i,
    rf: 1000 * (i + 1),
    rw: 500,
    ri: 500,
    c: units ? 50 + 10 * i : 0,
    b: units ? 10 + i : 0,
    rs: 10 + i,
    am: 100 * (i + 1),
    rt: 50,
  }));
  return {
    startedAt: 1_796_000_000,
    durationS: 1800,
    region: "europe",
    mapCode: null,
    players,
    units: [],
    ageReach: players.map(
      (p, i) => [p.n, [[1, 300_000 + 1000 * i]]] as [string, Array<[number, number]>],
    ),
    v: 4,
  };
}

const row = (d: ReplayDigest): BenchmarkSourceRow => ({
  season: "2026-12",
  category: "big",
  duration_s: d.durationS,
  players: JSON.stringify(d.players),
  age_reach: JSON.stringify(d.ageReach),
});

describe("B2 — mesure au niveau de la partie", () => {
  it("c = b = 0 chez TOUS les joueurs ⇒ units_created/buildings null (non mesurés)", () => {
    const m = matchPlayerMetrics(digest("x", false));
    expect(m.every((r) => r.units_created === null && r.buildings === null)).toBe(true);
    expect(m.every((r) => r.researches !== null && r.army_max !== null)).toBe(true);
  });
  it("un vrai 0 dans une partie mesurée reste 0", () => {
    const d = digest("y", true);
    d.players[3].c = 0;
    const m = matchPlayerMetrics(d);
    expect(m[3].units_created).toBe(0);
    expect(m[4].units_created).toBe(60 + 30);
  });
});

describe("B2 — 531 parties dont 400 sans unités", () => {
  const rows = [
    ...Array.from({ length: 400 }, (_, i) => row(digest(`old${i}`, false))),
    ...Array.from({ length: 131 }, (_, i) => row(digest(`new${i}`, true))),
  ];
  const out = computeBenchmarks(rows, { mode: "big", season: "all" });
  const by = (m: BenchmarkMetric) => out.find((q) => q.metric === m);

  it("n = parties où la métrique est connue (131 × 16), médiane > 0", () => {
    expect(by("units_created")?.n).toBe(131 * PLAYERS);
    expect(by("buildings")?.n).toBe(131 * PLAYERS);
    expect(by("units_created")!.p50).toBeGreaterThan(0);
    expect(by("buildings")!.p50).toBeGreaterThan(0);
    // Les métriques mesurées partout gardent tout l'échantillon.
    expect(by("researches")?.n).toBe(531 * PLAYERS);
  });

  it("531 parties toutes sans unités ⇒ aucune ligne units_created/buildings", () => {
    const all = computeAllBenchmarks(
      Array.from({ length: 531 }, (_, i) => row(digest(`z${i}`, false))),
    );
    expect(all.some((q) => q.metric === "units_created" || q.metric === "buildings")).toBe(false);
    expect(all.some((q) => q.metric === "researches")).toBe(true);
  });
});

/** Ligne stockée telle qu'en production avant m10 (n = 13 853, tout à 0). */
const degenerate = (metric: BenchmarkMetric): BenchmarkQuantiles => ({
  mode: "big",
  season: "all",
  metric,
  n: 13853,
  p10: 0,
  p25: 0,
  p50: 0,
  p75: 0,
  p90: 0,
  p95: 0,
  p99: 0,
});
const healthy = (metric: BenchmarkMetric, p50: number): BenchmarkQuantiles => ({
  mode: "big",
  season: "all",
  metric,
  n: 13853,
  p10: p50 * 0.3,
  p25: p50 * 0.6,
  p50,
  p75: p50 * 1.4,
  p90: p50 * 1.8,
  p95: p50 * 2.1,
  p99: p50 * 3,
});

describe("B2 — isUsableBenchmark / toBenchmarksResponse", () => {
  it("médiane 0 d'un comptage ⇒ inutilisable ; n < 30 ⇒ inutilisable", () => {
    expect(isUsableBenchmark(degenerate("units_created"), "units_created")).toBe(false);
    expect(isUsableBenchmark(degenerate("buildings"), "buildings")).toBe(false);
    expect(isUsableBenchmark({ ...healthy("buildings", 40), n: 12 }, "buildings")).toBe(false);
    expect(isUsableBenchmark(healthy("buildings", 40), "buildings")).toBe(true);
    expect(isUsableBenchmark(healthy("kills", 40), "buildings")).toBe(false);
  });
  it("lignes dégénérées déjà stockées masquées à la lecture (avant recalcul)", () => {
    const res = toBenchmarksResponse("big", "all", [
      degenerate("units_created"),
      healthy("researches", 21),
    ]);
    expect(Object.keys(res.metrics)).toEqual(["researches"]);
  });
});

/* ------------------------------------------------------------------ */
/* UI : metricView / exploits                                          */
/* ------------------------------------------------------------------ */

function fakePlayer(
  name: string,
  m: Partial<Record<BenchmarkMetric, number | null>>,
  share = 50,
): PlayerSheet {
  const metrics = Object.fromEntries(
    BENCHMARK_METRICS.map((k) => [k, m[k] ?? null]),
  ) as PlayerSheet["metrics"];
  return {
    name,
    id: 0,
    side: 0,
    teamId: 0,
    squad: null,
    win: true,
    mvp: false,
    mmr: null,
    share,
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
  code: "7IUff3TOe4b",
  durationS: 1800,
  startedAt: null,
  modeKey: "replayMatchTypeTeamMatch",
  mode: "big",
  season: "all",
  teamSize: 8,
  winnerSide: 0,
  players,
});

/** Partie de 8 joueurs aux profils contrastés (chacun 1er sur une métrique). */
const STRENGTHS: BenchmarkMetric[] = [
  "units_created",
  "buildings",
  "army_max",
  "researches",
  "res_total",
  "kills",
  "bronze_ms",
  "kd",
];
function contrastedMatch(): PlayerSheet[] {
  return STRENGTHS.map((strong, i) => {
    const base: Partial<Record<BenchmarkMetric, number>> = {
      units_created: 200 + i,
      buildings: 60 + i,
      army_max: 4000 + i,
      researches: 20 + (i % 3),
      res_total: 200000 + i,
      res_per_min: (200000 + i) / 30,
      kills: 200 + i,
      kd: 1 + i / 100,
      bronze_ms: 370000 - i,
    };
    if (strong === "bronze_ms") base.bronze_ms = 250000;
    else if (strong === "kd") base.kd = 9;
    else base[strong] = (base[strong] as number) * 3;
    if (strong === "res_total") base.res_per_min = base.res_total! / 30;
    return fakePlayer(`P${i}`, base, 50);
  });
}

/** Benchmarks de prod (réalistes) avec unités/bâtiments dégénérés. */
const prodBench = (): BenchmarksResponse => ({
  mode: "big",
  season: "all",
  updatedAt: null,
  metrics: {
    units_created: degenerate("units_created"),
    buildings: degenerate("buildings"),
    army_max: healthy("army_max", 4445),
    researches: healthy("researches", 21),
    res_total: healthy("res_total", 225464),
    res_per_min: healthy("res_per_min", 3973),
    kills: healthy("kills", 245),
    kd: healthy("kd", 0.965),
    bronze_ms: { ...healthy("bronze_ms", 368450), p10: 298850, p99: 648323 },
    rating: healthy("rating", 52),
  },
});

describe("B2 — metricView : repli intra-partie sur benchmark dégénéré", () => {
  const rated = rateMatch(sheetOf(contrastedMatch()), prodBench());

  it("units_created/buildings : scope match, médiane globale null, pas de P100 pour tous", () => {
    for (const r of rated.values()) {
      for (const m of ["units_created", "buildings"] as const) {
        expect(r.metrics[m].scope).toBe("match");
        expect(r.metrics[m].globalMedian).toBeNull();
        expect(r.metrics[m].sampleSize).toBe(0);
      }
    }
    const pcts = [...rated.values()].map((r) => r.metrics.units_created.percentile);
    expect(pcts.filter((p) => p === 100)).toHaveLength(1);
    expect(Math.min(...(pcts as number[]))).toBe(0);
  });

  it("axes production/construction différenciés (plus de 100 pour tous)", () => {
    const prod = [...rated.values()].map((r) => r.rating.axes.production);
    const cons = [...rated.values()].map((r) => r.rating.axes.construction);
    expect(new Set(prod).size).toBeGreaterThan(1);
    expect(new Set(cons).size).toBeGreaterThan(1);
    expect(prod.every((v) => v === 100)).toBe(false);
  });

  it("métrique saine : reste globale", () => {
    expect(rated.get("P0")!.metrics.researches.scope).toBe("global");
    expect(rated.get("P0")!.metrics.researches.globalMedian).toBe(21);
  });
});

describe("B3 — exploits diversifiés", () => {
  it("benchmark dégénéré : les exploits diffèrent d'un joueur à l'autre", () => {
    const rated = rateMatch(sheetOf(contrastedMatch()), prodBench());
    const firsts = [...rated.values()].map((r) => r.exploits[0]?.metric);
    const signatures = new Set(
      [...rated.values()].map((r) => r.exploits.map((e) => e.metric).join(",")),
    );
    expect(new Set(firsts).size).toBeGreaterThan(3);
    expect(signatures.size).toBeGreaterThan(4);
    // Le point fort de chaque joueur (ou son jumeau sémantique) figure dans ses exploits.
    const twin: Partial<Record<BenchmarkMetric, BenchmarkMetric>> = {
      res_total: "res_per_min",
      kd: "kills",
    };
    STRENGTHS.forEach((strong, i) => {
      const ms = rated.get(`P${i}`)!.exploits.map((e) => e.metric);
      expect(ms.includes(strong) || ms.includes(twin[strong] ?? strong)).toBe(true);
    });
  });

  it("percentile global saturé (≥ 99) pour TOUS ⇒ déprécié en rang intra-partie", () => {
    const bench = prodBench();
    // Benchmark sain mais périmé : tous les joueurs > p99.
    bench.metrics.units_created = healthy("units_created", 10);
    const players = contrastedMatch();
    expect(saturatedMetrics(players, bench).has("units_created")).toBe(true);
    const rated = rateMatch(sheetOf(players), bench);
    for (const r of rated.values()) expect(r.metrics.units_created.scope).toBe("match");
    const withUnits = [...rated.values()].filter((r) =>
      r.exploits.some((e) => e.metric === "units_created"),
    );
    expect(withUnits.length).toBeLessThan(players.length);
  });

  it("non saturé ⇒ pas de dépréciation", () => {
    const bench = prodBench();
    bench.metrics.units_created = healthy("units_created", 210);
    expect(saturatedMetrics(contrastedMatch(), bench).has("units_created")).toBe(false);
  });
});

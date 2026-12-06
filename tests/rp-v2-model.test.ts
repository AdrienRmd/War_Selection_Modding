import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGameContext } from "@/lib/replay/context";
import { ReplayInfoParser } from "@/lib/replay/parser";
import { isReplaySuccess } from "@/lib/replay/structure";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import {
  BENCHMARK_METRICS,
  RATING_AXES,
  type BenchmarksResponse,
  type BenchmarkMetric,
} from "@/lib/replay/rating";
import {
  buildMatchSheet,
  cumulative,
  findPlayer,
  seasonOf,
  type MatchSheet,
  type PlayerSheet,
} from "@/components/replay-v2/model";
import { exploitKey, rateMatch } from "@/components/replay-v2/rate";

// Fiche de combat (M3) — modèle de vue + notation UI. Fixtures réelles du
// VPS (skip hors VPS, comme replay-analysis.test.ts) + cas synthétiques.
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const FIXTURE = "Jd894wx6so9";

let sheet: MatchSheet | null = null;
if (existsSync(CONTEXT_PATH) && existsSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`)) {
  const context = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
  const json = JSON.parse(readFileSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`, "utf8"));
  const result = new ReplayInfoParser(context, FIXTURE).parse(json);
  if (isReplaySuccess(result)) sheet = buildMatchSheet(result, buildReplayAnalysis(result));
}
const real = sheet ? describe : describe.skip;

real("buildMatchSheet — fixture réelle 8v8", () => {
  it("16 joueurs, 2 camps, mode big, durée cohérente", () => {
    expect(sheet!.players).toHaveLength(16);
    expect(sheet!.mode).toBe("big");
    expect(sheet!.teamSize).toBe(8);
    expect(sheet!.durationS).toBe(3356);
    expect(new Set(sheet!.players.map((p) => p.side))).toEqual(new Set([0, 1]));
  });

  it("ressources : séries cumulées croissantes, total = somme des 3", () => {
    for (const p of sheet!.players) {
      const { food, wood, iron, totals } = p.resources;
      expect(totals).not.toBeNull();
      expect(totals!.total).toBe(totals!.food + totals!.wood + totals!.iron);
      for (const s of [food, wood, iron]) {
        expect(s[0]).toEqual({ t: 0, v: 0 });
        for (let i = 1; i < s.length; i++) expect(s[i].v).toBeGreaterThanOrEqual(s[i - 1].v);
        expect(s.at(-1)!.t).toBeLessThanOrEqual(sheet!.durationS + 30);
      }
      expect(p.metrics.res_total).toBe(totals!.total);
    }
  });

  it("unités : bâtiments exclus de la production, grille par âge = total", () => {
    for (const p of sheet!.players) {
      const ageSum = p.units.byAge.reduce((s, a) => s + a.total, 0);
      expect(ageSum).toBeLessThanOrEqual(p.units.total);
      expect(p.units.top.length).toBeLessThanOrEqual(10);
      expect(p.metrics.units_created).toBe(p.units.total);
      expect(p.metrics.buildings).toBe(p.buildings.total);
      expect(p.buildings.bySubgroup.reduce((s, g) => s + g.total, 0)).toBe(p.buildings.total);
    }
  });

  it("tués : K/D = k / max(1, l), points cumulés monotones", () => {
    for (const p of sheet!.players) {
      expect(p.kills.kd).toBeCloseTo(p.kills.total / Math.max(1, p.kills.lost), 6);
      const s = p.kills.pointsSeries;
      for (let i = 1; i < s.length; i++) expect(s[i].v).toBeGreaterThanOrEqual(s[i - 1].v);
    }
  });

  it("recherches triées, passages d'âge ⊂ recherches", () => {
    for (const p of sheet!.players) {
      const steps = p.researches.steps;
      for (let i = 1; i < steps.length; i++)
        expect(steps[i].t).toBeGreaterThanOrEqual(steps[i - 1].t);
      for (const a of p.researches.ages) expect(steps).toContainEqual(a);
      expect(p.metrics.researches).toBe(steps.length);
    }
  });

  it("findPlayer : exact puis insensible à la casse, null sinon", () => {
    const name = sheet!.players[3].name;
    expect(findPlayer(sheet!, name)?.name).toBe(name);
    expect(findPlayer(sheet!, name.toUpperCase())?.name).toBe(name);
    expect(findPlayer(sheet!, "zz-nobody-zz")).toBeNull();
  });

  it("rateMatch (froid) : portée intra-partie, notes 0–10, un seul PotM", () => {
    const rated = rateMatch(sheet!);
    expect(rated.size).toBe(16);
    let potm = 0;
    for (const r of rated.values()) {
      expect(r.rating.scope).toBe("match");
      expect(r.rating.sampleSize).toBe(0);
      expect(r.rating.score).not.toBeNull();
      expect(r.rating.score!).toBeGreaterThanOrEqual(0);
      expect(r.rating.score!).toBeLessThanOrEqual(10);
      for (const a of RATING_AXES) {
        const v = r.rating.axes[a];
        if (v !== null) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
      expect(r.exploits.length).toBeLessThanOrEqual(3);
      if (r.rating.playerOfTheMatch) potm++;
    }
    expect(potm).toBe(1);
    const best = [...rated.values()].sort(
      (a, b) => (b.rating.score ?? 0) - (a.rating.score ?? 0),
    )[0];
    expect(best.rating.playerOfTheMatch).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Cas synthétiques (indépendants des fixtures)                        */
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

function fakeSheet(players: PlayerSheet[]): MatchSheet {
  return {
    code: "Xx",
    durationS: 1800,
    startedAt: null,
    modeKey: "replayMatchTypeTeamMatch",
    mode: "big",
    season: "all",
    teamSize: 2,
    winnerSide: 0,
    players,
  };
}

const q = (metric: BenchmarkMetric, n: number, p50: number) => ({
  mode: "big" as const,
  season: "2026-12",
  metric,
  n,
  p10: p50 * 0.3,
  p25: p50 * 0.6,
  p50,
  p75: p50 * 1.4,
  p90: p50 * 1.8,
  p95: p50 * 2.1,
  p99: p50 * 3,
});

describe("rateMatch — synthétique", () => {
  const a = fakePlayer(
    "A",
    { res_total: 30000, res_per_min: 1000, kills: 300, kd: 2, bronze_ms: 300000 },
    70,
  );
  const b = fakePlayer(
    "B",
    { res_total: 10000, res_per_min: 333, kills: 50, kd: 0.5, bronze_ms: 420000 },
    30,
  );
  const c = fakePlayer(
    "C",
    { res_total: 20000, res_per_min: 666, kills: 150, kd: 1, bronze_ms: 360000 },
    50,
  );

  it("métrique absente ⇒ axe null (jamais 0)", () => {
    const r = rateMatch(fakeSheet([a, b, c])).get("A")!;
    expect(r.rating.axes.production).toBeNull();
    expect(r.rating.axes.construction).toBeNull();
    expect(r.rating.axes.economy).toBe(100);
  });

  it("bronze_ms : plus bas = meilleur (rang 1 = plus rapide, exploit « fastest »)", () => {
    const r = rateMatch(fakeSheet([a, b, c]));
    expect(r.get("A")!.metrics.bronze_ms.position).toBe(1);
    expect(r.get("A")!.metrics.bronze_ms.matchBest).toBe(300000);
    expect(r.get("B")!.metrics.bronze_ms.percentile).toBe(0);
    expect(exploitKey("bronze_ms", "match", 1)).toBe("replay.ui.exploit.fastest");
    expect(exploitKey("kills", "match", 1)).toBe("replay.ui.exploit.best");
    expect(exploitKey("kills", "match", 2)).toBe("replay.ui.exploit.rank");
    expect(exploitKey("kills", "global", 2)).toBe("replay.ui.exploit.global");
  });

  it("exploits : ≤ 3, sans jumeaux (kills/kd, res_total/res_per_min)", () => {
    const ex = rateMatch(fakeSheet([a, b, c])).get("A")!.exploits;
    expect(ex.length).toBe(3);
    const ms = ex.map((e) => e.metric);
    expect(ms.includes("kills") && ms.includes("kd")).toBe(false);
    expect(ms.includes("res_total") && ms.includes("res_per_min")).toBe(false);
    for (const e of ex) expect(e.rank.scope).toBe("match");
  });

  it("démarrage à froid : n < 30 ⇒ intra-partie, globalMedian null", () => {
    const bench: BenchmarksResponse = {
      mode: "big",
      season: "2026-12",
      metrics: { res_total: q("res_total", 12, 15000) },
      updatedAt: null,
    };
    const r = rateMatch(fakeSheet([a, b, c]), bench).get("A")!;
    expect(r.metrics.res_total.scope).toBe("match");
    expect(r.metrics.res_total.globalMedian).toBeNull();
    expect(r.rating.scope).toBe("match");
  });

  it("n ≥ 30 sur toutes les métriques ⇒ portée globale, sampleSize = n minimal", () => {
    const metrics: BenchmarksResponse["metrics"] = {};
    for (const m of BENCHMARK_METRICS) metrics[m] = q(m, m === "kills" ? 40 : 120, 1000);
    // res_total : médiane réaliste (sinon A/B/C tous > p99 ⇒ saturé ⇒ intra-partie, m10).
    metrics.res_total = q("res_total", 120, 20000);
    const bench: BenchmarksResponse = { mode: "big", season: "2026-12", metrics, updatedAt: null };
    const r = rateMatch(fakeSheet([a, b, c]), bench).get("A")!;
    expect(r.metrics.res_total.scope).toBe("global");
    expect(r.metrics.res_total.globalMedian).toBe(20000);
    expect(r.rating.scope).toBe("global");
    expect(r.rating.sampleSize).toBe(40);
    expect(
      r.exploits.every((e) => e.rank.scope === "global" && (e.rank.topPercent ?? 0) >= 1),
    ).toBe(true);
  });
});

describe("aides pures", () => {
  it("cumulative : garde un compteur monotone, somme sinon", () => {
    expect(cumulative([0, 2, 5, 5, 9])).toEqual([0, 2, 5, 5, 9]);
    expect(cumulative([0, 3, 1, 2])).toEqual([0, 3, 4, 6]);
  });
  it("seasonOf : AAAA-MM UTC, « all » sans date", () => {
    expect(seasonOf(Date.UTC(2026, 11, 5) / 1000)).toBe("2026-12");
    expect(seasonOf(null)).toBe("all");
  });
});

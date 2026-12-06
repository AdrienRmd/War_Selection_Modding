import { describe, expect, it } from "vitest";
import {
  MARSHAL_MIN_N,
  RANK_TIERS,
  TIER_THRESHOLDS,
  buildPointsIndex,
  nextTier,
  pointsPercentile,
  pointsToNextTier,
  standingFromCounts,
  standingOf,
  tierOf,
  tierProgress,
  topPercentOf,
} from "@/app/players/_ranking/tiers";
import {
  normalizeQuery,
  pageOf,
  pageWindow,
  rankRows,
  sortRows,
  type LadderSource,
} from "@/app/players/_ranking/ladder";
import {
  careerAverages,
  factsFromDigest,
  parseDigest,
  personalRecords,
  ratingForm,
  type GameRating,
} from "@/app/players/_ranking/ratings";
import type { ReplayDigest } from "@/lib/replay/digest";

describe("paliers de rang", () => {
  it("11 paliers ordonnés, seuils croissants, resserrés vers le haut", () => {
    expect(RANK_TIERS).toHaveLength(11);
    const th = RANK_TIERS.map((t) => TIER_THRESHOLDS[t]);
    expect(th[0]).toBe(0);
    for (let i = 1; i < th.length; i++) expect(th[i]).toBeGreaterThan(th[i - 1]);
    // Les écarts ne croissent jamais au-delà de 12 points et se resserrent au sommet.
    const gaps = th.slice(1).map((v, i) => v - th[i]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(12);
    expect(gaps[gaps.length - 1]).toBeLessThanOrEqual(gaps[0]);
    expect(TIER_THRESHOLDS.marshal).toBe(99);
  });
  it("tierOf : bornes basses incluses, null ⇒ recrue", () => {
    expect(tierOf(null)).toBe("recruit");
    expect(tierOf(0)).toBe("recruit");
    expect(tierOf(9.9)).toBe("recruit");
    expect(tierOf(10)).toBe("private");
    expect(tierOf(46)).toBe("staffSergeant");
    expect(tierOf(80)).toBe("major");
    expect(tierOf(94.9)).toBe("colonel");
    expect(tierOf(95)).toBe("general");
    expect(tierOf(98.9)).toBe("general");
    expect(tierOf(99)).toBe("marshal");
    expect(tierOf(100)).toBe("marshal");
  });
  it("garde de population : n < 30 ⇒ plafond Colonel", () => {
    expect(MARSHAL_MIN_N).toBe(30);
    expect(tierOf(100, 29)).toBe("colonel");
    expect(tierOf(96, 10)).toBe("colonel");
    expect(tierOf(50, 10)).toBe("staffSergeant");
    expect(tierOf(100, 30)).toBe("marshal");
    expect(nextTier("colonel", 29)).toBeNull();
    expect(nextTier("colonel", 30)).toBe("general");
    expect(tierProgress(100, 29)).toBe(1);
    // 2e sur 20 : percentile 94,7, plafonné Colonel, top 10 % (jamais « top 1 % »).
    const small = buildPointsIndex(Array.from({ length: 20 }, (_, i) => i));
    const s = standingOf(small, 18, 2);
    expect(s.tier).toBe("colonel");
    expect(s.next).toBeNull();
    expect(s.pointsToNext).toBeNull();
    expect(s.topPercent).toBe(10);
    expect(standingOf(small, 19, 1).tier).toBe("colonel");
    expect(standingFromCounts(20, 19, 1).tier).toBe("colonel");
    // 2e sur 40 (début de saison) : percentile 97,4 ⇒ Général, top 5 %.
    const early = buildPointsIndex(Array.from({ length: 40 }, (_, i) => i));
    expect(standingOf(early, 38, 2).tier).toBe("general");
    expect(standingOf(early, 38, 2).topPercent).toBe(5);
    expect(standingOf(early, 39, 1).tier).toBe("marshal");
  });
  it("répartition sur une population uniforme de 1000 : chaque palier peuplé, Maréchal ≈ 1 %", () => {
    const idx = buildPointsIndex(Array.from({ length: 1000 }, (_, i) => i));
    const counts = new Map<string, number>();
    for (let p = 0; p < 1000; p++) {
      const t = standingOf(idx, p, 1000 - p).tier;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    for (const t of RANK_TIERS) expect(counts.get(t) ?? 0).toBeGreaterThan(0);
    expect(counts.get("marshal")).toBeLessThanOrEqual(11);
    expect(counts.get("general")).toBe(40);
  });
  it("progression : 0 au seuil, 1 pour Maréchal, null ⇒ 0", () => {
    expect(tierProgress(58)).toBe(0);
    expect(tierProgress(64)).toBeCloseTo(0.5);
    expect(tierProgress(99.5)).toBe(1);
    expect(tierProgress(null)).toBe(0);
    expect(nextTier("marshal")).toBeNull();
    expect(nextTier("recruit")).toBe("private");
    expect(nextTier("sergeant")).toBe("staffSergeant");
  });
});

describe("percentile des points", () => {
  const index = buildPointsIndex([1, 1, 1, 3, 5, 8, 13, 21, 34, 55]);
  it("convention percentileWithin : premier = 100, dernier = 0, égalités au rang moyen", () => {
    expect(pointsPercentile(index, 55)).toBe(100);
    expect(pointsPercentile(index, 1)).toBeCloseTo((100 * 1) / 9);
    expect(pointsPercentile(index, 13)).toBeCloseTo((100 * 6) / 9);
  });
  it("moins de 2 joueurs ⇒ null (non classé)", () => {
    expect(pointsPercentile(buildPointsIndex([7]), 7)).toBeNull();
    const s = standingOf(buildPointsIndex([7]), 7, 1);
    expect(s.percentile).toBeNull();
    expect(s.tier).toBe("recruit");
    expect(s.next).toBeNull();
  });
  it("points vers le palier suivant : minimal et suffisant", () => {
    const big = buildPointsIndex(Array.from({ length: 200 }, (_, i) => i));
    const p = 100;
    const need = pointsToNextTier(big, p);
    expect(need).not.toBeNull();
    const target = TIER_THRESHOLDS[nextTier(tierOf(pointsPercentile(big, p), 200), 200)!];
    // Vérification par reconstruction : avec p+need le joueur atteint le seuil, pas avec p+need-1.
    const pctWith = (v: number) => {
      const others = big.asc.filter((_, i) => i !== big.asc.indexOf(p));
      const below = others.filter((x) => x < v).length;
      const eq = others.filter((x) => x === v).length;
      return (100 * (below + eq / 2)) / others.length;
    };
    expect(pctWith(p + need!)).toBeGreaterThanOrEqual(target);
    expect(pctWith(p + need! - 1)).toBeLessThan(target);
  });
  it("Maréchal : plus de palier suivant", () => {
    const big = buildPointsIndex(Array.from({ length: 200 }, (_, i) => i));
    expect(pointsToNextTier(big, 199)).toBeNull();
    expect(standingOf(big, 199, 1).tier).toBe("marshal");
  });
  it("top % : ≥ 1, arrondi supérieur", () => {
    expect(topPercentOf(1, 1000)).toBe(1);
    expect(topPercentOf(51, 100)).toBe(51);
    expect(topPercentOf(0, 100)).toBeNull();
  });
  it("standingFromCounts ≡ standingOf (même convention)", () => {
    const pts = [1, 1, 2, 4, 4, 4, 9, 12];
    const idx = buildPointsIndex(pts);
    const a = standingOf(idx, 4, null);
    const b = standingFromCounts(8, 3, 3);
    expect(b.percentile).toBe(a.percentile);
    expect(b.tier).toBe(a.tier);
    expect(b.rank).toBe(3);
  });
});

const src = (name: string, points: number, o: Partial<LadderSource> = {}): LadderSource => ({
  player_name: name,
  games: 10,
  wins: 5,
  mvps: 0,
  kills: 0,
  losses: 0,
  points,
  last_played: "2026-12-01T00:00:00.000Z",
  ...o,
});

describe("classement : tri, recherche, pagination", () => {
  const { rows } = rankRows([
    src("Charlie", 30, { games: 3, wins: 3, last_played: "2026-12-04T00:00:00.000Z" }),
    src("alpha", 50, { games: 20, wins: 10 }),
    src("Bravo", 50, { games: 12, wins: 12 }),
    src("Delta", 10, { games: 40, wins: 8, losses: 4, kills: 10 }),
  ]);
  it("rang aux points (égalité : victoires ↓) et insigne pour chacun", () => {
    expect(rows.map((r) => r.name)).toEqual(["Bravo", "alpha", "Charlie", "Delta"]);
    expect(rows[0].rank).toBe(1);
    // Bravo et alpha à égalité de points : même percentile (rang moyen, 83,3) ⇒ même palier.
    expect(rows[0].standing.tier).toBe("major");
    expect(rows[1].standing.percentile).toBe(rows[0].standing.percentile);
    expect(rows[3].standing.tier).toBe("recruit");
    expect(rows[3].kd).toBe(2.5);
    expect(rows[0].kd).toBeNull();
  });
  it("tri par taux de victoire : petits échantillons après", () => {
    expect(sortRows(rows, "winrate").map((r) => r.name)).toEqual([
      "Bravo",
      "alpha",
      "Delta",
      "Charlie",
    ]);
  });
  it("tri par parties / activité récente", () => {
    expect(sortRows(rows, "games")[0].name).toBe("Delta");
    expect(sortRows(rows, "recent")[0].name).toBe("Charlie");
  });
  it("recherche insensible à la casse, rang d'origine conservé", () => {
    const p = pageOf(rows, { query: "ALP" });
    expect(p.matched).toBe(1);
    expect(p.rows[0].rank).toBe(2);
    expect(p.total).toBe(4);
  });
  it("pagination bornée (page hors plage ⇒ dernière)", () => {
    const p = pageOf(rows, { page: 99, pageSize: 3 });
    expect(p.pages).toBe(2);
    expect(p.page).toBe(2);
    expect(p.rows.map((r) => r.name)).toEqual(["Delta"]);
    expect(pageOf(rows, { page: Number.NaN }).page).toBe(1);
  });
  it("fenêtre de pages compacte", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(6, 20)).toEqual([1, null, 5, 6, 7, null, 20]);
    expect(pageWindow(3, 20)).toEqual([1, 2, 3, 4, null, 20]);
  });
  it("normalisation de la recherche", () => {
    expect(normalizeQuery("  ab\u0000c  ")).toBe("abc");
    expect(normalizeQuery(undefined)).toBe("");
    expect(normalizeQuery("x".repeat(80))).toHaveLength(40);
  });
});

const v3: ReplayDigest = {
  startedAt: 1,
  durationS: 1200,
  region: null,
  mapCode: null,
  units: [],
  players: [
    { n: "A", w: 1, m: 1, k: 12, l: 2, s: 60 },
    { n: "B", w: 1, m: 0, k: 4, l: 6, s: 40 },
    { n: "C", w: 0, m: 0, k: 2, l: 10, s: 55 },
    { n: "D", w: 0, m: 0, k: 1, l: 1, s: 45 },
  ],
  ageReach: [
    ["A", [[3, 300000]]],
    ["B", [[3, 360000]]],
    ["C", [[3, 420000]]],
  ],
};

describe("notes : digest v4 (rt) et repli v3", () => {
  it("v3 : note recalculée intra-partie, marquée estimée", () => {
    const facts = factsFromDigest(v3);
    const a = facts.get("A")!;
    expect(a.v4).toBe(false);
    expect(a.rating?.estimated).toBe(true);
    expect(a.rating!.score).toBeGreaterThan(facts.get("C")!.rating!.score);
  });
  it("v4 : rt fait foi (×10), non estimée, métriques v4 lues", () => {
    const v4: ReplayDigest = {
      ...v3,
      v: 4,
      players: v3.players.map((p, i) => ({
        ...p,
        rt: 80 - i * 10,
        rf: 1000,
        rw: 500,
        ri: 250 + i,
        c: 30,
        b: 12,
        rs: 20,
      })),
    };
    const facts = factsFromDigest(v4);
    expect(facts.get("A")!.rating).toEqual({ score: 8, grade: "S", estimated: false });
    expect(facts.get("A")!.v4).toBe(true);
    expect(facts.get("A")!.metrics.res_total).toBe(1750);
  });
  it("kills non mesurés (Σ k + l = 0) ⇒ null, jamais 0", () => {
    const silent: ReplayDigest = { ...v3, players: v3.players.map((p) => ({ ...p, k: 0, l: 0 })) };
    const facts = factsFromDigest(silent);
    expect(facts.get("A")!.metrics.kills).toBeNull();
  });
  it("parseDigest défensif", () => {
    expect(parseDigest("{")).toBeNull();
    expect(parseDigest('{"players":3}')).toBeNull();
    expect(parseDigest(null)).toBeNull();
    expect(parseDigest(JSON.stringify(v3))?.players).toHaveLength(4);
  });
});

describe("forme, records, carrière", () => {
  const r = (score: number, estimated = false): GameRating => ({ score, grade: "B", estimated });
  it("forme : moyenne, tendance par moitiés, nulls ignorés", () => {
    const f = ratingForm([r(4), null, r(5), r(7), r(8)]);
    expect(f.rated).toBe(4);
    expect(f.average).toBe(6);
    expect(f.delta).toBe(3);
    expect(f.trend).toBe("up");
    expect(f.spark).toEqual([4, 5, 7, 8]);
  });
  it("forme : < 4 parties ⇒ pas de tendance ; aucune ⇒ vide", () => {
    expect(ratingForm([r(5), r(6)]).trend).toBeNull();
    expect(ratingForm([null]).average).toBeNull();
    expect(ratingForm([r(5, true), r(6), r(6), r(5)]).estimated).toBe(true);
  });
  it("records personnels : meilleure valeur, bronze = plus rapide, rien d'inventé", () => {
    const facts = factsFromDigest(v3);
    const games = [
      { code: "G1", at: "2026-11-01", facts: facts.get("A")! },
      { code: "G2", at: "2026-11-02", facts: facts.get("B")! },
    ];
    const rec = personalRecords(games);
    const kills = rec.find((x) => x.metric === "kills")!;
    expect(kills).toMatchObject({ value: 12, code: "G1" });
    expect(rec.find((x) => x.metric === "bronze_ms")).toMatchObject({ value: 300000, code: "G1" });
    expect(rec.find((x) => x.metric === "res_total")).toBeUndefined();
    expect(rec[0].metric).toBe("rating");
  });
  it("moyennes de carrière : seulement les parties v4", () => {
    const v4: ReplayDigest = { ...v3, players: v3.players.map((p) => ({ ...p, c: 40, b: 10 })) };
    const games = [
      { code: "G1", at: "x", facts: factsFromDigest(v3).get("A")! },
      { code: "G2", at: "y", facts: factsFromDigest(v4).get("A")! },
    ];
    const c = careerAverages(games);
    expect(c.v4Games).toBe(1);
    expect(c.averages.units_created).toBe(40);
    expect(c.averages.res_total).toBeUndefined();
  });
});

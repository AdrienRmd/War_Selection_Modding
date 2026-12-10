import { describe, expect, it } from "vitest";
import {
  RANK_GROUPS,
  RANK_TIERS,
  XP_THRESHOLDS,
  buildPointsIndex,
  careerStandingOf,
  groupLevels,
  groupOf,
  metalOf,
  nextTier,
  pointsPercentile,
  standingFromCounts,
  standingOf,
  tierForXp,
  topPercentOf,
  xpProgress,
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

describe("grades de carrière (XP v1, 22 grades)", () => {
  it("22 grades dans l'ordre arrêté, 5 groupes", () => {
    expect(RANK_TIERS).toEqual([
      "private2",
      "private1",
      "corporal",
      "corporalChief",
      "corporalChief1",
      "sergeant",
      "staffSergeant",
      "warrantOfficer",
      "chiefWarrantOfficer",
      "major",
      "aspirant",
      "secondLieutenant",
      "lieutenant",
      "captain",
      "commandant",
      "ltColonel",
      "colonel",
      "brigadierGeneral",
      "divisionGeneral",
      "corpsGeneral",
      "armyGeneral",
      "marshal",
    ]);
    expect(RANK_GROUPS.map((g) => groupLevels(g))).toEqual([
      [1, 5],
      [6, 10],
      [11, 14],
      [15, 17],
      [18, 22],
    ]);
    expect(groupOf("corporalChief1")).toBe("ranks");
    expect(groupOf("major")).toBe("nco");
    expect(groupOf("aspirant")).toBe("juniorOfficers");
    expect(groupOf("colonel")).toBe("seniorOfficers");
    expect(groupOf("brigadierGeneral")).toBe("generals");
    expect(metalOf("private2")).toBe("bronze");
    expect(metalOf("sergeant")).toBe("silver");
    expect(metalOf("captain")).toBe("gold");
    expect(metalOf("commandant")).toBe("gold");
    expect(metalOf("marshal")).toBe("legend");
  });
  it("seuils EXACTS : grade 1 = 0, puis ceil(1000 × 2,5ⁿ) (vérifié en BigInt)", () => {
    expect(XP_THRESHOLDS).toHaveLength(22);
    expect(XP_THRESHOLDS[0]).toBe(0);
    for (let n = 0; n < 21; n++) {
      const one = BigInt(1);
      const num = BigInt(1000) * BigInt(5) ** BigInt(n);
      const den = BigInt(2) ** BigInt(n);
      expect(XP_THRESHOLDS[n + 1], `palier ${n}`).toBe(Number((num + den - one) / den));
      expect(Number.isSafeInteger(XP_THRESHOLDS[n + 1])).toBe(true);
    }
    expect(XP_THRESHOLDS[1]).toBe(1000);
    expect(XP_THRESHOLDS[5]).toBe(39_063);
    expect(XP_THRESHOLDS[21]).toBe(90_949_470_178);
  });
  it("échelle strictement monotone, ratio ×2,5 (à l'arrondi près)", () => {
    for (let i = 2; i < XP_THRESHOLDS.length; i++) {
      expect(XP_THRESHOLDS[i]).toBeGreaterThan(XP_THRESHOLDS[i - 1]);
      expect(XP_THRESHOLDS[i] / XP_THRESHOLDS[i - 1]).toBeCloseTo(2.5, 3);
    }
  });
  it("tierForXp : bornes basses incluses", () => {
    expect(tierForXp(0)).toBe("private2");
    expect(tierForXp(-5)).toBe("private2");
    expect(tierForXp(Number.NaN)).toBe("private2");
    expect(tierForXp(999)).toBe("private2");
    expect(tierForXp(1000)).toBe("private1");
    expect(tierForXp(2499)).toBe("private1");
    expect(tierForXp(2500)).toBe("corporal");
    expect(tierForXp(39_062)).toBe("corporalChief1");
    expect(tierForXp(39_063)).toBe("sergeant");
    for (let i = 0; i < RANK_TIERS.length; i++) {
      expect(tierForXp(XP_THRESHOLDS[i])).toBe(RANK_TIERS[i]);
      if (i > 0) expect(tierForXp(XP_THRESHOLDS[i] - 1)).toBe(RANK_TIERS[i - 1]);
    }
    expect(tierForXp(1e12)).toBe("marshal");
  });
  it("progression : XP manquantes exactes, sommet ⇒ 1", () => {
    expect(xpProgress(0)).toEqual({ progress: 0, xpToNext: 1000 });
    expect(xpProgress(500)).toEqual({ progress: 0.5, xpToNext: 500 });
    expect(xpProgress(1870)).toEqual({ progress: 870 / 1500, xpToNext: 630 });
    expect(xpProgress(XP_THRESHOLDS[21])).toEqual({ progress: 1, xpToNext: null });
    expect(nextTier("marshal")).toBeNull();
    expect(nextTier("private2")).toBe("private1");
  });
  it("careerStandingOf : grade, groupe, métal, XP avant le suivant, pseudo partagé", () => {
    const c = careerStandingOf(11_245, 230);
    expect(c).toMatchObject({
      tier: "corporalChief",
      level: 4,
      group: "ranks",
      metal: "bronze",
      xp: 11_245,
      games: 230,
      next: "corporalChief1",
      xpToNext: 15_625 - 11_245,
      shared: false,
    });
    expect(careerStandingOf(50, 1, true).shared).toBe(true);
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
    expect(s.topPercent).toBe(100);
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
  it("rang aux points (égalité : victoires ↓) et top % de saison pour chacun", () => {
    expect(rows.map((r) => r.name)).toEqual(["Bravo", "alpha", "Charlie", "Delta"]);
    expect(rows[0].rank).toBe(1);
    // Bravo et alpha à égalité de points : même percentile (rang moyen, 83,3).
    expect(rows[0].standing.percentile).toBe(83.3);
    expect(rows[1].standing.percentile).toBe(rows[0].standing.percentile);
    expect(rows[3].standing.percentile).toBe(0);
    expect(rows[3].standing.topPercent).toBe(100);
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

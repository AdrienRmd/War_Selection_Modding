import { describe, expect, it } from "vitest";
import researchesIndex from "@/lib/researches-index.json";
import {
  AGE_KEYS,
  AGE_RESEARCH_IDS,
  TEAMMATES_LIMIT,
  TOP_IMPACT_MIN_GAMES,
  ageOfResearch,
  clockMs,
  computeSeasonInsights,
  countryLabel,
  fastestByAge,
  firstReachByAge,
  ladderMetricsFromRows,
  median,
  niceMax,
  parseAgeReach,
  pointsCurveGeometry,
  teammatesFromRows,
  topPerformerKeys,
  type SeasonGameRow,
} from "@/lib/insights";

// P0 « référence » (19/12/2026, spéc 20261219-1728) — agrégations PURES :
// âges, meilleurs temps, courbe cumulative, coéquipiers, impact/MMR du
// classement, médianes / top impact / records / pays de la saison.

const reach = (pairs: Array<[number, number]>) => JSON.stringify(pairs);

describe("âges — regroupement des recherches de transition", () => {
  it("couvre TOUTES les recherches researchTypeAgeTransition de l'index, sans doublon", () => {
    const ids = (researchesIndex.researches as Array<{ gameId: number; type: string }>)
      .filter((r) => r.type === "researchTypeAgeTransition")
      .map((r) => r.gameId);
    for (const id of ids) expect(ageOfResearch(id), `id ${id}`).not.toBeNull();
    const all = AGE_KEYS.flatMap((a) => AGE_RESEARCH_IDS[a]);
    expect(new Set(all).size).toBe(all.length);
    expect(ageOfResearch(146)).toBe("ir2");
    expect(ageOfResearch(61)).toBe("ir1");
    expect(ageOfResearch(3)).toBe("bronze");
    expect(ageOfResearch(25)).toBeNull(); // merveille : hors age_reach
  });

  it("parseAgeReach : JSON sale → [], entrées invalides écartées", () => {
    expect(parseAgeReach("not json")).toEqual([]);
    expect(parseAgeReach(null)).toEqual([]);
    expect(parseAgeReach('{"a":1}')).toEqual([]);
    expect(parseAgeReach('[[3,1000],["x",2],[4,-5],[1,"9"],[2,2000]]')).toEqual([
      [3, 1000],
      [2, 2000],
    ]);
  });

  it("firstReachByAge : min par âge toutes variantes confondues", () => {
    expect(firstReachByAge(reach([[4, 300_000], [90, 290_000], [2, 700_000]]))).toEqual({
      bronze: 290_000,
      iron: 700_000,
    });
  });

  it("clockMs tronque (record 19:48,95 → 19:48 ; jamais arrondi au-dessus)", () => {
    expect(clockMs(1_188_950)).toBe("19:48");
    expect(clockMs(276_150)).toBe("4:36");
    expect(clockMs(3_725_000)).toBe("62:05");
    expect(clockMs(-5)).toBe("0:00");
  });
});

describe("P0-4 — meilleurs temps par âge", () => {
  const rows = [
    { code: "AAAAAAAAAA1", started_at: "2026-12-02T10:00:00Z", age_reach: reach([[3, 300_000], [1, 760_000]]) },
    { code: "AAAAAAAAAA2", started_at: "2026-11-02T10:00:00Z", age_reach: reach([[4, 280_000], [61, 1_900_000]]) },
    { code: "AAAAAAAAAA3", started_at: "2026-10-02T10:00:00Z", age_reach: "garbage" },
    { code: "AAAAAAAAAA4", started_at: "2026-09-02T10:00:00Z", age_reach: reach([[59, 1_188_950]]) },
  ];

  it("une ligne par âge ATTEINT, dans l'ordre des âges, min sur les variantes", () => {
    const best = fastestByAge(rows);
    expect(best.map((b) => b.age)).toEqual(["bronze", "iron", "ir1"]);
    expect(best[0]).toEqual({ age: "bronze", ms: 280_000, code: "AAAAAAAAAA2", at: "2026-11-02T10:00:00Z" });
    expect(best[2]).toMatchObject({ age: "ir1", ms: 1_188_950, code: "AAAAAAAAAA4" });
    // Aucun âge non atteint (earlyMed, lateMed, ir2) ni temps nul inventé.
    expect(best.every((b) => b.ms > 0)).toBe(true);
  });

  it("égalité → la partie la plus ancienne ; aucune donnée → []", () => {
    const tie = fastestByAge([
      { code: "NEW00000000", started_at: "2026-12-01T00:00:00Z", age_reach: reach([[3, 250_000]]) },
      { code: "OLD00000000", started_at: "2026-01-01T00:00:00Z", age_reach: reach([[3, 250_000]]) },
    ]);
    expect(tie[0].code).toBe("OLD00000000");
    expect(fastestByAge([{ code: "X", started_at: "", age_reach: "[]" }])).toEqual([]);
  });
});

describe("P0-2 — géométrie de la courbe cumulative (sans hooks)", () => {
  const steps = [
    { code: "c1", at: "2026-12-01T10:00:00Z", cumulative: 5 },
    { code: "c2", at: "2026-12-03T10:00:00Z", cumulative: 12 },
    { code: "c3", at: "2026-12-05T10:00:00Z", cumulative: 12 },
    { code: "c4", at: "2026-12-07T10:00:00Z", cumulative: 49 },
  ];

  it("un point par partie, viewBox fixe, axe Y rond, x croissant, y monotone", () => {
    const g = pointsCurveGeometry(steps);
    expect(g.width).toBe(640);
    expect(g.height).toBe(220);
    expect(g.points).toHaveLength(4);
    expect(g.maxY).toBe(50);
    expect(g.yTicks.map((t) => t.value)).toEqual([0, 25, 50]);
    for (let i = 1; i < g.points.length; i++) {
      expect(g.points[i].x).toBeGreaterThan(g.points[i - 1].x);
      expect(g.points[i].y).toBeLessThanOrEqual(g.points[i - 1].y);
    }
    expect(g.points[0].x).toBe(g.plot.left);
    expect(g.points[3].x).toBe(g.plot.right);
    expect(g.points[3].cumulative).toBe(49);
    expect(g.line.split(" ")).toHaveLength(4);
    expect(g.area.split(" ")).toHaveLength(6);
    expect(g.xTickIndices[0]).toBe(0);
    expect(g.xTickIndices.at(-1)).toBe(3);
  });

  it("déterministe (même entrée → même géométrie) ; 1 point centré ; vide sans NaN", () => {
    expect(pointsCurveGeometry(steps)).toEqual(pointsCurveGeometry(steps));
    const one = pointsCurveGeometry([steps[0]]);
    expect(one.points[0].x).toBe((one.plot.left + one.plot.right) / 2);
    const none = pointsCurveGeometry([]);
    expect(none.points).toEqual([]);
    expect(none.area).toBe("");
    expect(JSON.stringify(none)).not.toMatch(/NaN|null/);
  });

  it("niceMax : 1/2/5 × 10^k", () => {
    expect(niceMax(49)).toBe(50);
    expect(niceMax(51)).toBe(100);
    expect(niceMax(130)).toBe(200);
    expect(niceMax(0)).toBe(1);
  });
});

describe("P0-3 — coéquipiers", () => {
  it("tri parties ↓, victoires ↓, pseudo ; seuil 2 parties ; top 10 ; taux", () => {
    const rows = [
      { player_name: "b", games: 5, wins: 1 },
      { player_name: "a", games: 5, wins: 3 },
      { player_name: "solo", games: 1, wins: 1 },
      ...Array.from({ length: 12 }, (_, i) => ({ player_name: `p${i}`, games: 3, wins: 2 })),
    ];
    const out = teammatesFromRows(rows);
    expect(out).toHaveLength(TEAMMATES_LIMIT);
    expect(out[0]).toEqual({ name: "a", games: 5, wins: 3, winRate: 0.6 });
    expect(out[1].name).toBe("b");
    expect(out.some((t) => t.name === "solo")).toBe(false);
    expect(teammatesFromRows([])).toEqual([]);
  });
});

describe("P0-1 — impact moyen et MMR du classement", () => {
  it("1 décimale ; impact jamais mesuré → null ; MMR nul/absent → null", () => {
    const m = ladderMetricsFromRows([
      { player_name: "2", impact_avg: 16.509, impact_max: 51, mmr: 222 },
      { player_name: "old", impact_avg: 0, impact_max: 0, mmr: null },
      { player_name: "z", impact_avg: 7.25, impact_max: 9, mmr: 0 },
    ]);
    expect(m["2"]).toEqual({ impactAvg: 16.5, mmr: 222 });
    expect(m.old).toEqual({ impactAvg: null, mmr: null });
    expect(m.z).toEqual({ impactAvg: 7.3, mmr: null });
  });
});

describe("P0-5 — agrégats de saison", () => {
  // Deux parties 2v2 : top performer = meilleur impact de chaque camp.
  const row = (
    code: string,
    name: string,
    won: number,
    impact: number,
    ar: Array<[number, number]>,
    nation: number | null = null,
    at = "2026-12-10T00:00:00Z",
  ): SeasonGameRow => ({
    code,
    player_name: name,
    won,
    impact_pct: impact,
    age_reach: reach(ar),
    last_nation: nation,
    started_at: at,
  });
  const rows: SeasonGameRow[] = [
    row("G1", "ana", 1, 60, [[3, 300_000], [61, 1_800_000]], 20),
    row("G1", "bob", 1, 40, [[3, 360_000]], 10),
    row("G1", "cid", 0, 70, [[4, 320_000]], 20),
    row("G1", "dan", 0, 30, [[4, 400_000]], 9),
    row("G2", "ana", 0, 50, [[3, 310_000]], 20, "2026-12-11T00:00:00Z"),
    row("G2", "bob", 0, 50, [[3, 290_000]], null, "2026-12-11T00:00:00Z"),
    row("G2", "cid", 1, 10, [], 15, "2026-12-11T00:00:00Z"),
    row("G2", "dan", 1, 90, [[90, 280_000], [93, 2_900_000]], 15, "2026-12-11T00:00:00Z"),
  ];

  it("top performer = max impact par (code, camp), égalité → pseudo le plus petit", () => {
    const top = topPerformerKeys(rows);
    expect([...top].sort()).toEqual(["G1\u0000ana", "G1\u0000cid", "G2\u0000ana", "G2\u0000dan"]);
  });

  it("médianes tous / top performers par âge (n et ms), âges absents → null", () => {
    const s = computeSeasonInsights(rows);
    expect(s.games).toBe(2);
    expect(s.playerGames).toBe(8);
    expect(s.measuredPlayerGames).toBe(7);
    const bronze = s.medians.find((m) => m.age === "bronze")!;
    // tous : 300 360 320 400 310 290 280 → médiane 310 s
    expect(bronze.all).toEqual({ n: 7, ms: 310_000 });
    // top : ana 300, cid 320, ana 310, dan 280 → (300+310)/2
    expect(bronze.top).toEqual({ n: 4, ms: 305_000 });
    expect(s.medians.find((m) => m.age === "iron")!.all).toEqual({ n: 0, ms: null });
    expect(s.medians.map((m) => m.age)).toEqual([...AGE_KEYS]);
  });

  it("records d'âge : min de la saison avec détenteur et code", () => {
    const s = computeSeasonInsights(rows);
    expect(s.records.map((r) => r.age)).toEqual(["bronze", "ir1", "ir2"]);
    expect(s.records[0]).toMatchObject({ ms: 280_000, name: "dan", code: "G2" });
    expect(s.records[1]).toMatchObject({ ms: 1_800_000, name: "ana", code: "G1" });
  });

  it("top impact : seuil ≥ 10 parties, tri impact ↓, 1 décimale", () => {
    const many: SeasonGameRow[] = [];
    for (let i = 0; i < 12; i++) {
      many.push(row(`H${i}`, "veteran", i % 2, 30 + (i % 3), [], null));
      many.push(row(`H${i}`, "partner", i % 2, 20, [], null));
    }
    for (let i = 0; i < 9; i++) many.push(row(`K${i}`, "rookie", 1, 99, [], null));
    const s = computeSeasonInsights(many);
    expect(s.topImpact.map((p) => p.name)).toEqual(["veteran", "partner"]);
    expect(s.topImpact.every((p) => p.games >= TOP_IMPACT_MIN_GAMES)).toBe(true);
    expect(s.topImpact[0]).toEqual({ name: "veteran", impactAvg: 31, games: 12, winRate: 0.5 });
    expect(computeSeasonInsights(rows).topImpact).toEqual([]);
  });

  it("pays : last_nation ≥ 9 seulement, part de top performers", () => {
    const s = computeSeasonInsights(rows);
    const it20 = s.countries.find((c) => c.nationId === 20)!;
    expect(it20).toEqual({ nationId: 20, picks: 3, topPicks: 3, topShare: 1 });
    const cn = s.countries.find((c) => c.nationId === 15)!;
    expect(cn).toMatchObject({ picks: 2, topPicks: 1, topShare: 0.5 });
    expect(s.countries[0].nationId).toBe(20);
  });

  it("id 20 libellé Italie (recherche 146 = 4/it/townhall), autres ids inchangés", () => {
    expect(countryLabel(20, "en")).toBe("Italy");
    expect(countryLabel(20, "fr")).toBe("Italie");
    expect(countryLabel(10, "en")).toBe("India");
    const r146 = (researchesIndex.researches as Array<{ gameId: number; producers?: Array<{ by: string }> }>).find(
      (r) => r.gameId === 146,
    );
    expect(r146?.producers?.[0]?.by).toBe("4/it/townhall");
  });

  it("median : impair, pair, vide", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

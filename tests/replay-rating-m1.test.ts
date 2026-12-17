import { describe, expect, it } from "vitest";
import { catalogs, translateKey } from "@/lib/i18n/catalog";
import type { DigestPlayer, ReplayDigest } from "@/lib/replay/digest";
import {
  BENCHMARK_METRICS,
  BENCHMARK_MIN_N,
  EXPLOIT_GLOBAL_MAX_TOP,
  EXPLOIT_METRICS,
  EXPLOIT_METRIC_KEYS,
  RATING_AXES,
  buildExploits,
  gradeOf,
  matchPlayerMetrics,
  rateMatch,
  ratePlayer,
  type BenchmarkMetric,
  type BenchmarkQuantiles,
  type BenchmarksResponse,
} from "@/lib/replay/rating";

// Refonte M1 — note de match (rateMatch / ratePlayer) et exploits factuels
// (buildExploits) : cas limites, référentiels global / intra-partie, règle
// « rien d'inventé ».

type Digest = Pick<ReplayDigest, "players" | "durationS" | "ageReach">;

const v4 = (n: string, over: Partial<DigestPlayer> = {}): DigestPlayer => ({
  n,
  w: 1,
  m: 0,
  k: 100,
  l: 50,
  s: 25,
  rf: 10_000,
  rw: 10_000,
  ri: 5_000,
  c: 200,
  b: 40,
  rs: 15,
  am: 3_000,
  ...over,
});

/** Partie 4 joueurs : « ace » domine toutes les métriques. */
const match4: Digest = {
  durationS: 1800,
  players: [
    v4("ace", { k: 400, l: 50, s: 60, rf: 40_000, rw: 30_000, ri: 20_000, c: 600, b: 90, rs: 30, am: 9_000 }),
    v4("mid", { s: 20 }),
    v4("low", { k: 20, l: 120, s: 10, rf: 4_000, rw: 3_000, ri: 1_000, c: 80, b: 15, rs: 6, am: 600 }),
    v4("zero", { k: 0, l: 200, s: 10, rf: 1_000, rw: 1_000, ri: 0, c: 10, b: 3, rs: 2, am: 100 }),
  ],
  ageReach: [
    ["ace", [[1, 300_000]]],
    ["mid", [[1, 420_000]]],
    ["low", [[1, 600_000]]],
  ],
};

const bench = (metric: BenchmarkMetric, n: number, p50: number): BenchmarkQuantiles => ({
  mode: "big",
  season: "2026-12",
  metric,
  n,
  p10: p50 * 0.2,
  p25: p50 * 0.5,
  p50,
  p75: p50 * 1.5,
  p90: p50 * 2,
  p95: p50 * 2.5,
  p99: p50 * 4,
});

/** Benchmarks complets (toutes les métriques, n donné, médiane = « mid »). */
function fullBenchmarks(n = 500, over: Partial<Record<BenchmarkMetric, BenchmarkQuantiles>> = {}): BenchmarksResponse {
  const mid: Record<BenchmarkMetric, number> = {
    res_total: 25_000,
    res_per_min: 25_000 / 30,
    units_created: 200,
    kills: 100,
    kd: 2,
    army_max: 3_000,
    buildings: 40,
    researches: 15,
    bronze_ms: 420_000,
    rating: 50,
  };
  const metrics: BenchmarksResponse["metrics"] = {};
  for (const m of BENCHMARK_METRICS) metrics[m] = bench(m, n, mid[m]);
  return { mode: "big", season: "2026-12", metrics: { ...metrics, ...over }, updatedAt: "2026-12-05T20:00:00.000Z" };
}

describe("rateMatch — intra-partie (démarrage à froid)", () => {
  const ratings = rateMatch(match4);

  it("une note par joueur, dans l'ordre du digest", () => {
    expect(ratings.map((r) => r.name)).toEqual(["ace", "mid", "low", "zero"]);
  });

  it("note 0–10 à 1 décimale, lettre = gradeOf(note), axes 0–100", () => {
    for (const r of ratings) {
      expect(r.score).not.toBeNull();
      expect(r.score!).toBeGreaterThanOrEqual(0);
      expect(r.score!).toBeLessThanOrEqual(10);
      expect(Math.round(r.score! * 10) / 10).toBe(r.score);
      expect(r.grade).toBe(gradeOf(r.score!));
      for (const axis of RATING_AXES) {
        const v = r.axes[axis];
        expect(v).not.toBeNull();
        expect(v!).toBeGreaterThanOrEqual(0);
        expect(v!).toBeLessThanOrEqual(100);
      }
      expect(r.scope).toBe("match");
      expect(r.sampleSize).toBe(0);
    }
  });

  it("le dominant obtient 10/S+ et seul le liseré Player of the Match", () => {
    expect(ratings[0].score).toBe(10);
    expect(ratings[0].grade).toBe("S+");
    expect(ratings.filter((r) => r.playerOfTheMatch).map((r) => r.name)).toEqual(["ace"]);
  });

  it("ordre des notes cohérent avec la domination", () => {
    const [ace, mid, low, zero] = ratings.map((r) => r.score!);
    expect(ace).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(low);
    expect(low).toBeGreaterThanOrEqual(zero);
  });

  it("bronze manquant (« zero ») : technologie mesurée sur les recherches seules", () => {
    // zero : pire en recherches → 0 ; bronze absent ignoré (jamais pénalisé à 0 inventé)
    expect(ratings[3].axes.technology).toBe(0);
  });

  it("ne modifie pas le digest fourni (fonction pure)", () => {
    const copy = JSON.parse(JSON.stringify(match4));
    rateMatch(match4, { benchmarks: fullBenchmarks() });
    expect(match4).toEqual(copy);
  });

  it("déterministe", () => {
    expect(rateMatch(match4)).toEqual(ratings);
  });
});

describe("rateMatch — cas limites", () => {
  it("partie vide ⇒ []", () => {
    expect(rateMatch({ durationS: 0, players: [] })).toEqual([]);
  });

  it("joueur seul ⇒ aucune comparaison possible : note null, pas de POTM", () => {
    const [r] = rateMatch({ durationS: 600, players: [v4("solo")] });
    expect(r.score).toBeNull();
    expect(r.grade).toBeNull();
    expect(r.playerOfTheMatch).toBe(false);
    for (const axis of RATING_AXES) expect(r.axes[axis]).toBeNull();
  });

  it("joueur seul + benchmarks globaux ⇒ notable (référentiel global)", () => {
    const [r] = rateMatch({ durationS: 1800, players: [v4("solo")] }, { benchmarks: fullBenchmarks() });
    expect(r.scope).toBe("global");
    expect(r.score).not.toBeNull();
  });

  it("digest v3 (k/l seuls) : combat seul mesuré, autres axes null", () => {
    const v3: Digest = {
      durationS: 1200,
      players: [
        { n: "a", w: 1, m: 1, k: 300, l: 100, s: 70 },
        { n: "b", w: 0, m: 0, k: 100, l: 300, s: 30 },
      ],
    };
    const [a, b] = rateMatch(v3);
    expect(a.axes.combat).not.toBeNull();
    expect(a.axes.economy).toBeNull();
    expect(a.axes.production).toBeNull();
    expect(a.axes.construction).toBeNull();
    expect(a.axes.technology).toBeNull();
    expect(a.score).toBe(10);
    expect(b.score).toBe(0);
    expect(a.playerOfTheMatch).toBe(true);
  });

  it("égalité parfaite ⇒ notes identiques, tous Player of the Match", () => {
    const ratings = rateMatch({ durationS: 900, players: [v4("x"), v4("y")] });
    expect(ratings[0].score).toBe(ratings[1].score);
    expect(ratings[0].score).toBe(5);
    expect(ratings.every((r) => r.playerOfTheMatch)).toBe(true);
  });

  it("part d'impact absente ⇒ impact neutre (moyenne des axes)", () => {
    const players = match4.players.map((p) => {
      const copy = { ...p };
      delete copy.s;
      return copy;
    });
    const ratings = rateMatch({ ...match4, players });
    expect(ratings[0].score).toBe(10);
    expect(ratings.every((r) => r.score !== null)).toBe(true);
  });

  it("durée nulle : taux/minute ignoré sans planter", () => {
    const ratings = rateMatch({ ...match4, durationS: 0 });
    expect(ratings[0].axes.economy).toBe(100);
  });
});

describe("matchPlayerMetrics — kills non mesurés (Σ k + l = 0)", () => {
  const noKills: Digest = {
    durationS: 1200,
    players: [v4("a", { k: 0, l: 0, rf: 30_000 }), v4("b", { k: 0, l: 0 }), v4("c", { k: 0, l: 0, rf: 1_000 })],
  };

  it("kills et K/D null pour tous, les autres métriques intactes", () => {
    for (const m of matchPlayerMetrics(noKills)) {
      expect(m.kills).toBeNull();
      expect(m.kd).toBeNull();
      expect(m.res_total).not.toBeNull();
    }
  });

  it("un seul kill OU une seule perte dans la partie ⇒ mesuré (vrais zéros)", () => {
    const one = { ...noKills, players: [...noKills.players.slice(0, 2), v4("c", { k: 0, l: 1 })] };
    expect(matchPlayerMetrics(one).map((m) => m.kills)).toEqual([0, 0, 0]);
  });

  it("note : combat mesuré sur l'armée max seule (kills/K-D ignorés, pas d'égalité à 50 inventée)", () => {
    const d: Digest = {
      ...noKills,
      players: noKills.players.map((p, i) => ({ ...p, am: [9_000, 3_000, 600][i] })),
    };
    expect(rateMatch(d).map((r) => r.axes.combat)).toEqual([100, 50, 0]);
    expect(rateMatch(d)[0].axes.economy).toBe(100);
    const v3Like = { ...noKills, players: noKills.players.map((p) => ({ ...p, am: undefined })) };
    expect(rateMatch(v3Like).every((r) => r.axes.combat === null)).toBe(true);
  });

  it("digest v3 sans kills mesurés ⇒ aucune note (rien à comparer)", () => {
    const v3: Digest = { durationS: 600, players: [{ n: "a", w: 1, m: 0, k: 0, l: 0 }, { n: "b", w: 0, m: 0, k: 0, l: 0 }] };
    expect(rateMatch(v3).map((r) => r.score)).toEqual([null, null]);
  });

  it("exploits : jamais sur des kills non mesurés", () => {
    expect(buildExploits("a", noKills).some((e) => e.metric === "kills" || e.metric === "kd")).toBe(false);
  });
});

describe("rateMatch — référentiel global", () => {
  it("benchmarks complets n ≥ seuil ⇒ scope global, sampleSize = n minimal", () => {
    const b = fullBenchmarks(500, { kills: bench("kills", 120, 100) });
    const ratings = rateMatch(match4, { benchmarks: b });
    for (const r of ratings) {
      expect(r.scope).toBe("global");
      expect(r.sampleSize).toBe(120);
    }
  });

  it("joueur médian global, 2e de sa partie ⇒ axes = max(global ≈ 50, intra 66,7) (M14)", () => {
    const r = ratePlayer("mid", match4, { benchmarks: fullBenchmarks() })!;
    for (const axis of RATING_AXES) {
      expect(r.axes[axis]!).toBeGreaterThanOrEqual(49.5);
      expect(r.axes[axis]!).toBeLessThanOrEqual(66.7);
    }
  });

  it("UNE métrique mesurée sous le seuil ⇒ toute la partie en intra-partie", () => {
    const b = fullBenchmarks(500, { buildings: bench("buildings", BENCHMARK_MIN_N - 1, 40) });
    const ratings = rateMatch(match4, { benchmarks: b });
    expect(ratings.every((r) => r.scope === "match" && r.sampleSize === 0)).toBe(true);
    expect(ratings).toEqual(rateMatch(match4));
  });

  it("métrique manquante dans les benchmarks ⇒ intra-partie", () => {
    const b = fullBenchmarks();
    delete b.metrics.army_max;
    expect(rateMatch(match4, { benchmarks: b })[0].scope).toBe("match");
  });

  it("seuil minN personnalisable", () => {
    const b = fullBenchmarks(10);
    expect(rateMatch(match4, { benchmarks: b })[0].scope).toBe("match");
    expect(rateMatch(match4, { benchmarks: b, minN: 10 })[0].scope).toBe("global");
  });

  it("v3 + benchmarks : seules les métriques mesurées comptent pour le scope", () => {
    const b: BenchmarksResponse = {
      mode: "solo",
      season: "all",
      metrics: { kills: bench("kills", 40, 100), kd: bench("kd", 40, 1) },
      updatedAt: null,
    };
    const ratings = rateMatch(
      { durationS: 600, players: [{ n: "a", w: 1, m: 0, k: 100, l: 50 }, { n: "b", w: 0, m: 0, k: 50, l: 100 }] },
      { benchmarks: b },
    );
    expect(ratings[0].scope).toBe("global");
    expect(ratings[0].sampleSize).toBe(40);
  });
});

describe("ratePlayer", () => {
  it("par pseudo ou par objet = entrée correspondante de rateMatch", () => {
    const all = rateMatch(match4);
    expect(ratePlayer("low", match4)).toEqual(all[2]);
    expect(ratePlayer(match4.players[1], match4)).toEqual(all[1]);
  });
  it("joueur absent ⇒ null", () => {
    expect(ratePlayer("ghost", match4)).toBeNull();
  });
});

describe("buildExploits — valeur + contexte + rang, rien d'inventé", () => {
  it("dominant : « meilleur de la partie » sur ses métriques, rang 1/N", () => {
    const exploits = buildExploits("ace", match4);
    expect(exploits.length).toBeGreaterThan(0);
    for (const e of exploits) {
      // `of` = joueurs MESURÉS sur la métrique (« zero » n'a pas de bronze).
      expect(e.rank).toEqual({ scope: "match", position: 1, of: e.metric === "bronze_ms" ? 3 : 4 });
      expect(Number.isFinite(e.value) && e.value > 0).toBe(true);
    }
    expect(exploits.find((e) => e.metric === "kills")?.value).toBe(400);
    expect(exploits.find((e) => e.metric === "bronze_ms")?.value).toBe(300_000);
  });

  it("ressources totales et par minute dédoublonnées", () => {
    const metrics = buildExploits("ace", match4).map((e) => e.metric);
    expect(metrics.filter((m) => m === "res_total" || m === "res_per_min")).toHaveLength(1);
  });

  it("joueur jamais premier ⇒ aucun exploit (pas de « 3e sur 4 » gonflé)", () => {
    expect(buildExploits("low", match4)).toEqual([]);
  });

  it("valeur nulle ⇒ jamais d'exploit, même premier", () => {
    const d: Digest = { durationS: 600, players: [v4("a", { k: 0 }), v4("b", { k: 0 })] };
    expect(buildExploits("a", d).some((e) => e.metric === "kills")).toBe(false);
  });

  it("égalité générale au sommet ⇒ pas d'exploit « meilleur de la partie »", () => {
    expect(buildExploits("x", { durationS: 900, players: [v4("x"), v4("y")] })).toEqual([]);
  });

  it("ex æquo en tête avec un moins bon ⇒ exploit pour chacun des premiers", () => {
    const d: Digest = { durationS: 600, players: [v4("a", { k: 500 }), v4("b", { k: 500 }), v4("c", { k: 1 })] };
    expect(buildExploits("a", d).find((e) => e.metric === "kills")?.rank).toEqual({ scope: "match", position: 1, of: 3 });
    expect(buildExploits("b", d).find((e) => e.metric === "kills")?.rank).toEqual({ scope: "match", position: 1, of: 3 });
  });

  it("global : top X % (≤ 25) prioritaire, au-delà de p99 ⇒ top 1 %", () => {
    const b = fullBenchmarks();
    const exploits = buildExploits("ace", match4, { benchmarks: b });
    const kills = exploits.find((e) => e.metric === "kills")!;
    expect(kills.rank.scope).toBe("global");
    expect(kills.rank.topPercent).toBe(1); // 400 = p99 (4 × médiane)
    for (const e of exploits.filter((x) => x.rank.scope === "global"))
      expect(e.rank.topPercent!).toBeLessThanOrEqual(EXPLOIT_GLOBAL_MAX_TOP);
  });

  it("global trop commun (> top 25 %) ⇒ repli sur le rang de la partie", () => {
    // mid est la médiane globale ; dans une partie où il bat tout le monde :
    const d: Digest = { durationS: 1800, players: [v4("mid"), v4("weak", { k: 10 })] };
    const kills = buildExploits("mid", d, { benchmarks: fullBenchmarks() }).find((e) => e.metric === "kills")!;
    expect(kills.rank).toEqual({ scope: "match", position: 1, of: 2 });
  });

  it("benchmark sous le seuil ⇒ jamais de « top X % »", () => {
    const b = fullBenchmarks(BENCHMARK_MIN_N - 1);
    expect(buildExploits("ace", match4, { benchmarks: b }).every((e) => e.rank.scope === "match")).toBe(true);
  });

  it("record personnel battu ⇒ personalBest, même sans être premier", () => {
    const exploits = buildExploits("low", match4, { personalBests: { kills: 10, researches: 99 } });
    const kills = exploits.find((e) => e.metric === "kills")!;
    expect(kills.personalBest).toBe(true);
    expect(kills.rank).toEqual({ scope: "match", position: 3, of: 4 });
    expect(exploits.some((e) => e.metric === "researches")).toBe(false); // record non battu
  });

  it("record personnel « plus bas = meilleur » (bronze)", () => {
    const e = buildExploits("mid", match4, { personalBests: { bronze_ms: 500_000 } }).find((x) => x.metric === "bronze_ms");
    expect(e?.personalBest).toBe(true);
  });

  it("tri du plus rare au plus commun, limite respectée", () => {
    const d: Digest = {
      durationS: 1800,
      players: [v4("ace", { k: 400 }), ...Array.from({ length: 7 }, (_, i) => v4(`p${i}`, { k: 10 + i }))],
    };
    const exploits = buildExploits("ace", d, { benchmarks: fullBenchmarks() });
    expect(exploits[0].metric).toBe("kills"); // top 1 % global
    expect(buildExploits("ace", d, { benchmarks: fullBenchmarks(), limit: 1 })).toHaveLength(1);
    expect(buildExploits("ace", d, { limit: 0 })).toEqual([]);
  });

  it("joueur absent ⇒ []", () => {
    expect(buildExploits("ghost", match4)).toEqual([]);
  });

  it("la note (rating) n'est jamais un exploit", () => {
    const d: Digest = { ...match4, players: match4.players.map((p, i) => ({ ...p, rt: 90 - i * 10 })) };
    expect(buildExploits("ace", d).some((e) => (e.metric as string) === "rating")).toBe(false);
  });

  it("chaque clé d'exploit existe dans le catalogue en/fr/zh avec {value}", () => {
    for (const metric of EXPLOIT_METRICS) {
      const key = EXPLOIT_METRIC_KEYS[metric];
      expect(key).toBe(`replay.exploit.metric.${metric}`);
      for (const locale of ["en", "fr", "zh", "ru"] as const) {
        const text = translateKey(locale, key, { value: 1234 });
        expect(text).not.toBe(key);
        expect(text).toContain("1234");
      }
    }
    for (const e of buildExploits("ace", match4)) expect(translateKey("en", e.key as never)).not.toBe(e.key);
    for (const locale of ["en", "fr", "zh", "ru"] as const) {
      expect(catalogs[locale].replay.exploit.rankInMatch).toContain("{position}");
      expect(catalogs[locale].replay.exploit.rankInMatch).toContain("{of}");
      expect(catalogs[locale].replay.modes.big.length).toBeGreaterThan(0);
      expect(catalogs[locale].replay.scope.global).toContain("{mode}");
    }
  });
});

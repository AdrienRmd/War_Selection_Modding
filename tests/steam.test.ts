import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  availableRanges,
  axisTicks,
  estimateLabelWidth,
  buildMonthlyTable,
  parseSteamPlayerCount,
  parseSteamSeed,
  samplesInRange,
  seedHeaderTs,
  steamSummary,
  validateSteamIngest,
  type SteamMonth,
} from "../lib/steam";

const SEED = `# Seed mensuel Steam
# Format TSV : mois(YYYY-MM) | joueurs_moyens | gain | pct_gain | pic_joueurs
# En-tête live fourni le 2026-12-02 : 666 joueurs il y a une heure · pic 24 h = 878 · record absolu = 1984
2026-11\t592.3\t-45.3\t-7.11%\t1227
2026-10\t637.7\t15.7\t2.53%\t1409
2019-10\t287.7\t-\t-\t660
`;
const H = 3600;
const NOW = Date.parse("2026-12-02T13:00:00Z") / 1000;

describe("seed Steam (TSV utilisateur)", () => {
  it("parse les mois (desc), les gains absents et l'en-tête live", () => {
    const seed = parseSteamSeed(SEED);
    expect(seed.months.map((m) => m.month)).toEqual(["2026-11", "2026-10", "2019-10"]);
    expect(seed.months[0]).toMatchObject({ avg: 592.3, gain: -45.3, gainPct: -7.11, peak: 1227 });
    expect(seed.months[2]).toMatchObject({ gain: null, gainPct: null, peak: 660 });
    expect(seed.header).toEqual({ date: "2026-12-02", players: 666, peak24h: 878, record: 1984 });
    expect(seedHeaderTs(seed.header!)).toBe(Date.parse("2026-12-02T12:00:00Z") / 1000);
  });

  it("le seed réel fourni se parse intégralement (86 mois 2019-10 → 2026-11)", () => {
    let text: string;
    try {
      text = readFileSync(`${process.env.HOME}/rapports/20261202-steamcharts-seed.tsv`, "utf8");
    } catch {
      return; // fichier hors repo : test sauté ailleurs que sur le VPS
    }
    const seed = parseSteamSeed(text);
    expect(seed.months.length).toBe(86);
    expect(seed.months.at(-1)!.month).toBe("2019-10");
    expect(seed.months[0]!.month).toBe("2026-11");
    expect(Math.max(...seed.months.map((m) => m.peak))).toBeLessThanOrEqual(seed.header!.record);
  });
});

describe("agrégats", () => {
  const seedMonths = parseSteamSeed(SEED).months;

  it("ajoute le mois courant calculé depuis les échantillons, gain vs mois précédent", () => {
    const samples = [
      { ts: NOW - 4 * H, players: 600, source: "api" as const },
      { ts: NOW - 2 * H, players: 700, source: "api" as const },
      { ts: NOW - 1 * H, players: 666, source: "seed" as const },
    ];
    const table = buildMonthlyTable(seedMonths, samples);
    expect(table[0]).toMatchObject({ month: "2026-12", avg: 650, peak: 700, source: "samples" });
    expect(table[0]!.gain).toBeCloseTo(57.7, 5);
    expect(table[0]!.gainPct).toBeCloseTo(9.74, 2);
    expect(table[1]!.month).toBe("2026-11");
  });

  it("le seed fait foi pour ses mois (pas d'écrasement par les échantillons)", () => {
    const samples = [
      { ts: Date.parse("2026-11-15T00:00:00Z") / 1000, players: 9999, source: "api" as const },
    ];
    const table = buildMonthlyTable(seedMonths, samples);
    expect(table.find((m) => m.month === "2026-11")!.peak).toBe(1227);
  });

  it("cartes : live = dernier échantillon, pic 24 h, record absolu", () => {
    const months: SteamMonth[] = seedMonths;
    const header = { date: "2026-12-02", players: 666, peak24h: 878, record: 1984, ts: NOW - H };
    const samples = [
      { ts: NOW - 30 * H, players: 950, source: "api" as const },
      { ts: NOW - 2 * H, players: 700, source: "api" as const },
      { ts: NOW - 10 * 60, players: 686, source: "api" as const },
    ];
    const s = steamSummary(samples, months, header, NOW);
    expect(s.current).toEqual({ players: 686, ts: NOW - 600, source: "api" });
    expect(s.peak24h).toBe(878); // 950 date de > 24 h ; pic seed < 24 h retenu
    expect(s.record).toBe(1984);
    expect(steamSummary([], [], null, NOW)).toEqual({ current: null, peak24h: null, record: null });
  });
});

describe("plages du graphique", () => {
  const samples = [
    { ts: NOW - 10 * 86400, players: 1 },
    { ts: NOW - 3 * 86400, players: 2 },
    { ts: NOW - H, players: 3 },
  ];
  it("filtre par plage", () => {
    expect(samplesInRange(samples, "48h", NOW).map((s) => s.players)).toEqual([3]);
    expect(samplesInRange(samples, "7d", NOW).map((s) => s.players)).toEqual([2, 3]);
    expect(samplesInRange(samples, "all", NOW)).toHaveLength(3);
  });
  it("ne propose que les plages utiles selon les données", () => {
    expect(availableRanges([], NOW)).toEqual([]);
    expect(availableRanges([{ ts: NOW - H, players: 1 }], NOW)).toEqual(["48h", "all"]);
    expect(availableRanges(samples, NOW)).toEqual(["48h", "7d", "30d", "all"]);
  });
});

describe("ingestion et API Steam", () => {
  it("valide un corps correct et refuse les entrées hors bornes", () => {
    const ok = validateSteamIngest({
      samples: [{ ts: NOW, players: 686 }],
      months: [{ month: "2026-11", avg: 592.3, gain: null, gainPct: null, peak: 1227 }],
      meta: { seed_header: "{}" },
    });
    expect(ok.samples[0]).toEqual({ ts: NOW, players: 686, source: "api" });
    expect(() => validateSteamIngest({ samples: [{ ts: NOW, players: -1 }] })).toThrow();
    expect(() =>
      validateSteamIngest({ months: [{ month: "2026-13", avg: 1, peak: 1 }] }),
    ).toThrow();
    expect(() => validateSteamIngest({ meta: { evil: "x" } })).toThrow();
    expect(() =>
      validateSteamIngest({ samples: new Array(501).fill({ ts: NOW, players: 1 }) }),
    ).toThrow();
    expect(() => validateSteamIngest("nope")).toThrow();
  });
  it("lit player_count de la réponse officielle", () => {
    expect(parseSteamPlayerCount({ response: { player_count: 686, result: 1 } })).toBe(686);
    expect(() => parseSteamPlayerCount({ response: { result: 42 } })).toThrow();
  });
});

describe("axisTicks (axe X sans chevauchement)", () => {
  it("réduit le nombre de ticks quand le tracé est étroit", () => {
    const wide = axisTicks(0, 100, 900, 60);
    const narrow = axisTicks(0, 100, 270, 60);
    expect(wide.length).toBe(6);
    expect(narrow.length).toBe(3);
    // espacement minimal respecté
    const step = 270 / (narrow.length - 1);
    expect(step).toBeGreaterThanOrEqual(1.5 * 60 + 14);
    expect(narrow[0]).toBe(0);
    expect(narrow.at(-1)).toBe(100);
  });
  it("recale sur les points fournis (vue mensuelle) sans doublon", () => {
    const months = Array.from({ length: 86 }, (_, i) => i * 10);
    const t = axisTicks(0, 850, 280, 60, { snap: months });
    expect(t.every((x) => months.includes(x))).toBe(true);
    expect(new Set(t).size).toBe(t.length);
    expect(t[0]).toBe(0);
    expect(t.at(-1)).toBe(850);
  });
  it("un seul tick si même deux libellés ne tiennent pas", () => {
    expect(axisTicks(0, 100, 100, 60)).toEqual([0]);
  });
  it("estimateLabelWidth : CJK plus large que latin", () => {
    expect(estimateLabelWidth("2019年1月")).toBeGreaterThan(estimateLabelWidth("janv. 19"));
  });
});

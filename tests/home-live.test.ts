import { describe, expect, it, vi } from "vitest";

// Stub D1 minimal (lecture seule) : chaque requête renvoie les lignes de
// `rows` selon un motif SQL ; `fail` simule une panne D1.
const { state, envStub } = vi.hoisted(() => {
const state: { fail: boolean; sql: string[] } = { fail: false, sql: [] };
const rowsFor = (sql: string): Record<string, unknown>[] => {
  if (sql.includes("FROM replays r")) return [
    { code: "ZoGZhtFPewj", team_size: 6, mode_key: "replayMatchTypeTeamMatch", mvp_name: "kaktus", created_at: "2026-12-05T19:00:00Z", duration_s: 2605, region: "europe", data: '{"players":[{"n":"kaktus","s":30,"r":210}]}' },
    { code: "dkz9HPz4V7c", team_size: 2, mode_key: "replayMatchTypeUndef", mvp_name: null, created_at: "2026-12-05T18:00:00Z", duration_s: null, region: null, data: null },
  ];
  if (sql.includes("COUNT(*) AS replays")) return [{ replays: 7189, last24h: 41 }];
  if (sql.includes("COUNT(DISTINCT")) return [{ players: 14360, games: 96630 }];
  if (sql.includes("SUM(duration_s)")) return [{ secs: 7443 * 3600 + 1200 }];
  if (sql.includes("MAX(season)")) return [{ s: "2026-12" }];
  if (sql.includes("FROM player_stats")) return [{ player_name: "zwierzak40", points: 31, games: 9, wins: 7 }];
  return [];
};
const stmt = (sql: string) => {
  const run = () => {
    state.sql.push(sql);
    if (state.fail) throw new Error("D1 down");
    return rowsFor(sql);
  };
  const s = {
    bind: () => s,
    all: async () => ({ results: run() }),
    first: async () => run()[0] ?? null,
    _all: () => ({ results: run() }),
  };
  return s;
};
const envStub = {
  BUCKET: {},
  DB: {
    prepare: stmt,
    batch: async (list: Array<{ _all: () => unknown }>) => list.map((x) => x._all()),
  },
};
  return { state, envStub };
});
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import { homeLeaders, homeRecentMatches, homeStats, modeOf, summarizeMatch } from "@/lib/home-live";
import { formatDuration, regionKey, relativeTime } from "@/components/home/format";
import { translateKey } from "@/lib/i18n/catalog";

describe("home-live — fonctions pures (refonte M4)", () => {
  it("modeOf mappe les clés de mode du jeu", () => {
    expect(modeOf("replayMatchTypeRank1")).toBe("ranked1");
    expect(modeOf("replayMatchTypeRank2")).toBe("ranked2");
    expect(modeOf("replayMatchTypeTeamMatch")).toBe("team");
    expect(modeOf("replayMatchTypeUndef")).toBe("custom");
    expect(modeOf("")).toBe("custom");
  });

  it("summarizeMatch : top 3 par part d'impact, MMR max, nombre de joueurs", () => {
    const raw = JSON.stringify({
      players: [
        { n: "a", s: 10, r: 150 },
        { n: "b", s: 40, r: 278 },
        { n: "c", s: 25 },
        { n: "d", s: 25, r: 0 },
        { n: 7 },
      ],
    });
    const out = summarizeMatch(raw);
    expect(out.players).toBe(4);
    expect(out.top).toEqual(["b", "c", "d"]);
    expect(out.topMmr).toBe(278);
  });

  it("summarizeMatch ne lève jamais (digest absent, JSON invalide, forme inattendue)", () => {
    const empty = { players: 0, top: [], topMmr: null };
    expect(summarizeMatch(null)).toEqual(empty);
    expect(summarizeMatch("{not json")).toEqual(empty);
    expect(summarizeMatch('{"players":"x"}')).toEqual(empty);
    expect(summarizeMatch("null")).toEqual(empty);
  });
});

describe("home-live — lecteurs D1 (stub, lecture seule)", () => {
  it("homeStats agrège replays, joueurs, participations, heures et 24 h", async () => {
    state.fail = false;
    expect(await homeStats()).toEqual({ replays: 7189, last24h: 41, players: 14360, playerGames: 96630, hours: 7443 });
  });

  it("homeRecentMatches résume chaque replay, digest manquant toléré", async () => {
    const list = await homeRecentMatches(12);
    expect(list).toHaveLength(2);
    expect(list?.[0]).toMatchObject({ code: "ZoGZhtFPewj", mode: "team", mvp: "kaktus", durationS: 2605, region: "europe", players: 1, top: ["kaktus"], topMmr: 210 });
    expect(list?.[1]).toMatchObject({ mode: "custom", mvp: null, durationS: null, players: 0, topMmr: null });
  });

  it("homeLeaders lit la saison la plus récente (catégorie big)", async () => {
    expect(await homeLeaders()).toEqual({ season: "2026-12", rows: [{ name: "zwierzak40", points: 31, games: 9, wins: 7 }] });
  });

  it("aucune écriture : uniquement des SELECT", () => {
    expect(state.sql.length).toBeGreaterThan(0);
    for (const sql of state.sql) expect(sql.trim()).toMatch(/^SELECT/i);
  });

  it("panne D1 → null (section indisponible), jamais de throw", async () => {
    state.fail = true;
    expect(await homeStats()).toBeNull();
    expect(await homeRecentMatches()).toBeNull();
    expect(await homeLeaders()).toBeNull();
    state.fail = false;
  });
});

describe("home format", () => {
  it("formatDuration", () => {
    expect(formatDuration(2605)).toBe("43:25");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(-1)).toBe("—");
  });

  it("relativeTime est déterministe pour un même now (SSR = hydratation)", () => {
    const now = Date.parse("2026-12-05T20:00:00Z");
    expect(relativeTime("2026-12-05T19:48:00Z", now, "en")).toMatch(/12\s*min/);
    expect(relativeTime("2026-12-05T17:00:00Z", now, "fr")).toMatch(/3\s*h/);
    expect(relativeTime("garbage", now, "en")).toBe("");
  });

  it("regionKey couvre les régions récoltées, libellés présents dans les 3 langues", () => {
    for (const r of ["europe", "europe-2", "asia", null, "mars"]) {
      const key = regionKey(r);
      for (const l of ["en", "fr", "zh"] as const) expect(translateKey(l, key)).not.toBe(key);
    }
    expect(regionKey("europe-2")).toBe("home.regions.europe2");
  });

  it("catalogue home : titre SEO EN par défaut et traductions fr/zh distinctes", () => {
    expect(translateKey("en", "home.meta.title")).toMatch(/War Selection/);
    expect(translateKey("fr", "home.hero.title2")).toBe("mesurée.");
    expect(translateKey("zh", "home.hero.ctaReplay")).toBe("分析回放");
  });
});

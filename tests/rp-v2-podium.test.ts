import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGameContext } from "@/lib/replay/context";
import { ReplayInfoParser } from "@/lib/replay/parser";
import { isReplaySuccess, type Match } from "@/lib/replay/structure";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { BENCHMARK_METRICS } from "@/lib/replay/rating";
import {
  buildMatchMeta,
  buildMatchSheet,
  type MatchSheet,
  type PlayerSheet,
} from "@/components/replay-v2/model";
import { rateMatch } from "@/components/replay-v2/rate";
import { buildPodium, categoryValue, PODIUM_CATEGORIES } from "@/components/replay-v2/podium";
import { en } from "@/lib/i18n/catalog/en";
import { fr } from "@/lib/i18n/catalog/fr";
import { zh } from "@/lib/i18n/catalog/zh";

// Mission M12 — métadonnées de partie + podium MVP.

function player(
  name: string,
  side: 0 | 1 | null,
  v: {
    kills?: number;
    army?: number | null;
    eco?: number | null;
    share?: number;
    bld?: number | null;
  },
): PlayerSheet {
  const metrics = Object.fromEntries(
    BENCHMARK_METRICS.map((k) => [k, null]),
  ) as PlayerSheet["metrics"];
  metrics.buildings = v.bld ?? null;
  metrics.res_total = v.eco ?? null;
  metrics.kills = v.kills ?? 0;
  return {
    name,
    id: 0,
    side,
    teamId: side,
    squad: null,
    win: side === 0,
    mvp: false,
    mmr: null,
    share: v.share ?? 0,
    lastAgeResearch: null,
    diedAtS: null,
    metrics,
    resources: {
      food: [],
      wood: [],
      iron: [],
      totals:
        v.eco === undefined || v.eco === null
          ? null
          : { food: v.eco, wood: 0, iron: 0, total: v.eco },
      perMin: null,
      efficiencyPct: null,
    },
    units: {
      total: 0,
      byAge: [],
      byGroup: [],
      top: [],
      armySeries: [],
      armyMaxPoints: v.army ?? null,
    },
    kills: {
      total: v.kills ?? 0,
      lost: 0,
      kd: 0,
      pointsSeries: [],
      byGroup: [],
      byVictim: [],
      hasBreakdown: false,
    },
    buildings: { total: v.bld ?? 0, bySubgroup: [], territorySeries: [] },
    researches: { steps: [], ages: [] },
  };
}

function sheetOf(players: PlayerSheet[]): MatchSheet {
  return {
    code: "peXUIOCafWg",
    durationS: 4216,
    startedAt: null,
    modeKey: "replayMatchTypeTeamMatch",
    mode: "big",
    season: "all",
    teamSize: 2,
    winnerSide: 0,
    players,
  };
}

describe("buildMatchMeta", () => {
  const base = {
    duration: 1,
    mode: "x",
    winnerTeams: [],
    playersCount: 2,
    factionsCount: 2,
  } as const;
  const m = (o: Partial<Match>): Match =>
    ({
      ...base,
      isDevMode: false,
      isComplete: true,
      isWonderWin: false,
      replayCode: "c",
      isMatchmaking: false,
      ...o,
    }) as Match;

  it("matchmaking : région/version reprises, pas de créateur", () => {
    expect(
      buildMatchMeta(
        m({
          region: "europe",
          gameVersion: "297.4027.9e91a377d193e3e7_29234.0",
          isMatchmaking: true,
          creator: "0",
        }),
      ),
    ).toEqual({
      region: "europe",
      gameVersion: "297.4027.9e91a377d193e3e7_29234.0",
      lobby: "matchmaking",
      creator: null,
    });
  });

  it("salon personnalisé : créateur gardé ; champs absents → null (rien d'inventé)", () => {
    expect(buildMatchMeta(m({ creator: "Krieg" }))).toEqual({
      region: null,
      gameVersion: null,
      lobby: "custom",
      creator: "Krieg",
    });
    expect(buildMatchMeta(m({ region: "  ", creator: "0" })).region).toBeNull();
    expect(buildMatchMeta(m({ creator: "0" })).creator).toBeNull();
  });
});

describe("buildPodium — synthétique", () => {
  const players = [
    player("ROCOBRASAURE", 0, { kills: 10, army: 500, eco: 44000, share: 40, bld: 30 }),
    player("Léoréo", 0, { kills: 30, army: 2000, eco: 30000, share: 35, bld: 10 }),
    player("Krieg", 0, { kills: 20, army: 1500, eco: 26000, share: 25, bld: 60 }),
    player("GotInwza007x", 1, { kills: 40, army: 900, eco: 20000, share: 70, bld: 5 }),
    player("Other", 1, { kills: 60, army: 100, eco: 10000, share: 30, bld: 5 }),
  ];
  const sheet = sheetOf(players);
  const rated = rateMatch(sheet);
  const podium = buildPodium(sheet, rated);
  const by = Object.fromEntries(podium.entries.map((e) => [e.category, e]));

  it("un champion par catégorie, dans l'ordre fixe", () => {
    expect(podium.entries.map((e) => e.category)).toEqual([...PODIUM_CATEGORIES]);
    expect(by.kills.name).toBe("Other");
    expect(by.army.name).toBe("Léoréo");
    expect(by.economy.name).toBe("ROCOBRASAURE");
    expect(by.impact.name).toBe("GotInwza007x");
    expect(by.buildings.name).toBe("Krieg");
  });

  it("part de l'ÉQUIPE du champion (arrondie) + écart au 2e", () => {
    expect(by.kills.teamShare).toBe(60); // 60 / (40 + 60)
    expect(by.economy.teamShare).toBe(44); // 44000 / 100000
    expect(by.army.teamShare).toBe(50); // 2000 / 4000
    expect(by.impact.teamShare).toBe(70); // part d'impact déjà intra-équipe
    expect(by.kills.lead).toBe(20);
    expect(by.economy.lead).toBe(14000);
  });

  it("champion de la guerre = Player of the Match de rateMatch", () => {
    const potm = [...rated.values()].find((r) => r.rating.playerOfTheMatch)!;
    expect(podium.champion?.name).toBe(potm.rating.name);
    expect(podium.champion?.score).toBe(potm.rating.score);
    expect(podium.champion?.titles).toBe(
      podium.entries.filter((e) => e.name === potm.rating.name).length,
    );
  });

  it("catégorie sans valeur positive omise ; part null si le camp somme à 0", () => {
    const s = sheetOf([
      player("A", 0, { kills: 0, army: null, eco: null, share: 100, bld: null }),
      player("B", 1, { kills: 0, army: null, eco: null, share: 100, bld: null }),
    ]);
    const p = buildPodium(s, rateMatch(s));
    expect(p.entries.map((e) => e.category)).toEqual(["impact"]);
    expect(categoryValue(s.players[0], "army")).toBeNull();
  });

  it("égalité : départage par part d'impact puis nom", () => {
    const s = sheetOf([
      player("Zed", 0, { kills: 5, share: 60 }),
      player("Amy", 0, { kills: 5, share: 40 }),
    ]);
    expect(buildPodium(s, rateMatch(s)).entries.find((e) => e.category === "kills")!.name).toBe(
      "Zed",
    );
  });
});

describe("i18n M12 — 3 langues complètes", () => {
  it("meta + podium présents en en/fr/zh", () => {
    for (const cat of [en, fr, zh]) {
      const ui = cat.replay.ui;
      expect(ui.meta.lobbyMatchmaking).toBeTruthy();
      expect(ui.meta.copyCode).toContain("{code}");
      for (const c of PODIUM_CATEGORIES) {
        expect(ui.podium.cat[c]).toBeTruthy();
        expect(ui.podium.unit[c]).toContain("{n}");
      }
    }
    expect(fr.replay.ui.podium.champion).toBe("Champion de la guerre");
    expect(fr.replay.ui.meta.lobbyMatchmaking).toBe("Mise en relation");
  });
});

// Fixture réelle VPS (skip ailleurs) : les métadonnées remontent du replay.
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const FIXTURE = "Jd894wx6so9";
const hasFixture = existsSync(CONTEXT_PATH) && existsSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`);

(hasFixture ? describe : describe.skip)("fixture réelle 8v8", () => {
  it("meta : région, version, hall ; podium cohérent", () => {
    const context = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
    const json = JSON.parse(readFileSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`, "utf8"));
    const result = new ReplayInfoParser(context, FIXTURE).parse(json);
    if (!isReplaySuccess(result)) throw new Error("parse");
    const sheet = buildMatchSheet(result, buildReplayAnalysis(result));
    expect(sheet.meta).toBeDefined();
    expect(sheet.meta!.region).toBe(result.match.region ?? null);
    expect(sheet.meta!.gameVersion).toBe(result.match.gameVersion ?? null);
    expect(sheet.meta!.lobby).toBe(result.match.isMatchmaking ? "matchmaking" : "custom");
    const podium = buildPodium(sheet, rateMatch(sheet));
    expect(podium.champion).not.toBeNull();
    expect(podium.entries.length).toBeGreaterThanOrEqual(4);
    for (const e of podium.entries) {
      if (e.teamShare !== null) {
        expect(e.teamShare).toBeGreaterThan(0);
        expect(e.teamShare).toBeLessThanOrEqual(100);
      }
    }
  });
});

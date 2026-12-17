import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

// Stub D1 minimal (lecture seule) : chaque requête renvoie les lignes de
// `rows` selon un motif SQL ; `fail` simule une panne D1.
const { state, envStub } = vi.hoisted(() => {
const state: { fail: boolean; sql: string[]; binds: Array<{ sql: string; args: unknown[] }> } = { fail: false, sql: [], binds: [] };
// Mini-table `replay_player_games` : la requête « joueurs » est évaluée
// réellement sur (player_name, started_at) avec la borne liée ; les
// départs (left_game) suivent la même mini-table.
const rpg = [
  { player_name: "old2025", started_at: "2025-12-31T23:59:59.000Z", left_game: 1 },
  { player_name: "kaktus", started_at: "2025-06-01T10:00:00.000Z", left_game: 1 },
  { player_name: "kaktus", started_at: "2026-01-01T00:00:00.000Z", left_game: 0 },
  { player_name: "zwierzak40", started_at: "2026-05-21T21:03:34.000Z", left_game: 1 },
  { player_name: "zwierzak40", started_at: "2026-12-05T19:00:00.000Z", left_game: 1 },
];
const rowsFor = (sql: string, args: unknown[]): Record<string, unknown>[] => {
  if (sql.includes("FROM replays r")) return [
    { code: "ZoGZhtFPewj", team_size: 6, mode_key: "replayMatchTypeTeamMatch", mvp_name: "kaktus", created_at: "2026-12-05T19:00:00Z", duration_s: 2605, region: "europe", data: '{"players":[{"n":"kaktus","s":30,"r":210}]}' },
    { code: "dkz9HPz4V7c", team_size: 2, mode_key: "replayMatchTypeUndef", mvp_name: null, created_at: "2026-12-05T18:00:00Z", duration_s: null, region: null, data: null },
  ];
  if (sql.includes("COUNT(*) AS replays")) return [{ replays: 7189, last24h: 41 }];
  if (sql.includes("COUNT(DISTINCT player_name) AS players")) {
    const from = String(args[0] ?? "");
    const names = new Set(rpg.filter((r) => /started_at >= \?/.test(sql) && r.started_at >= from).map((r) => r.player_name));
    return [{ players: names.size }];
  }
  if (sql.includes("COUNT(DISTINCT player_name) AS recent")) {
    const from = String(args[0] ?? "");
    return [{ recent: new Set(rpg.filter((r) => r.started_at >= from).map((r) => r.player_name)).size }];
  }
  // Départs avant la fin (mission 15/12) : SUM(left_game) bornée par la
  // valeur liée (année civile ou fenêtre 24 h) — même évaluation réelle.
  if (sql.includes("AS left_games") || sql.includes("AS left_recent")) {
    const from = String(args[0] ?? "");
    const left = rpg.filter((r) => r.started_at >= from).reduce((s, r) => s + (r.left_game ?? 0), 0);
    return [{ left_games: left, left_recent: left }];
  }
  if (sql.includes("COUNT(*) AS games")) return [{ games: 96630 }];
  if (sql.includes("MAX(season)")) return [{ s: "2026-12" }];
  if (sql.includes("FROM player_stats")) return [{ player_name: "zwierzak40", points: 31, games: 9, wins: 7 }];
  return [];
};
const stmt = (sql: string) => {
  let args: unknown[] = [];
  const run = () => {
    state.sql.push(sql);
    state.binds.push({ sql, args });
    if (state.fail) throw new Error("D1 down");
    return rowsFor(sql, args);
  };
  const s = {
    bind: (...a: unknown[]) => {
      args = a;
      return s;
    },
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

import { homeLeaders, homeRecentMatches, homeStats, modeOf, summarizeMatch, yearStartIso } from "@/lib/home-live";
import { formatDuration, regionKey, relativeTime } from "@/components/home/format";
import { translateKey } from "@/lib/i18n/catalog";
import { HomeStatsSection } from "@/components/home/home-sections";
import { LocaleProvider } from "@/components/i18n";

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
  it("homeStats agrège replays, joueurs, participations, départs et 24 h", async () => {
    state.fail = false;
    const now = Date.parse("2026-12-09T22:55:00Z");
    // 2026 : kaktus + zwierzak40 (old2025 et la partie 2025 de kaktus exclues).
    // Départs 2026 : zwierzak40 × 2 (kaktus 01-01 = 0, jamais compté comme départ).
    expect(await homeStats(now)).toEqual({ replays: 7189, last24h: 41, players: 2, playersLast24h: 0, playerGames: 96630, leftGames: 2, leftGamesLast24h: 0 });
  });

  it("homeStats : joueurs filtrés depuis le 1er janvier UTC de l'année de now, participations tout-venant", async () => {
    state.fail = false;
    state.binds = [];
    await homeStats(Date.parse("2026-12-09T22:55:00Z"));
    const players = state.binds.find((b) => b.sql.includes("COUNT(DISTINCT player_name) AS players"));
    expect(players?.sql).toMatch(/FROM replay_player_games WHERE started_at >= \?/);
    expect(players?.args).toEqual(["2026-01-01T00:00:00.000Z"]);
    const games = state.binds.find((b) => b.sql.includes("COUNT(*) AS games"));
    expect(games?.sql).not.toMatch(/WHERE/);
    expect(games?.args).toEqual([]);
    // Bascule d'année : le 1er janvier 00:00 UTC ouvre la nouvelle fenêtre.
    expect(yearStartIso(Date.parse("2027-01-01T00:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
    expect(yearStartIso(Date.parse("2026-12-31T23:59:59Z"))).toBe("2026-01-01T00:00:00.000Z");
    // Fin 2025 : borne 2025-01-01 → old2025, kaktus, zwierzak40 (3) ; 2027 : aucun.
    expect((await homeStats(Date.parse("2025-12-31T23:59:59.999Z")))?.players).toBe(3);
    expect((await homeStats(Date.parse("2027-02-01T00:00:00Z")))?.players).toBe(0);
  });

  it("homeStats : joueurs distincts des dernières 24 h (borne ISO liée, bornée au 1er janvier)", async () => {
    state.fail = false;
    state.binds = [];
    // 2026-12-05T19:00Z (zwierzak40) est dans la fenêtre [12-05T08:00Z, now].
    const s = await homeStats(Date.parse("2026-12-06T08:00:00Z"));
    expect(s?.playersLast24h).toBe(1);
    const recent = state.binds.find((b) => b.sql.includes("AS recent"));
    expect(recent?.sql).toMatch(/COUNT\(DISTINCT player_name\) AS recent FROM replay_player_games WHERE started_at >= \?/);
    expect(recent?.args).toEqual(["2026-12-05T08:00:00.000Z"]);
    // Fenêtre exclusive : 24 h + 1 s après la partie → 0.
    expect((await homeStats(Date.parse("2026-12-06T19:00:01Z")))?.playersLast24h).toBe(0);
    // Bascule d'année : la partie 2025-12-31 23:59:59 n'entre pas dans le compteur
    // 2026 → borne ramenée au 1er janvier (old2025 exclu ; le stub n'a pas de
    // borne haute, d'où kaktus + zwierzak40).
    state.binds = [];
    const jan = await homeStats(Date.parse("2026-01-01T00:30:00Z"));
    expect(jan?.playersLast24h).toBe(2);
    expect(state.binds.find((b) => b.sql.includes("AS recent"))?.args).toEqual(["2026-01-01T00:00:00.000Z"]);
    expect(jan!.playersLast24h).toBeLessThanOrEqual(jan!.players);
  });

  it("homeStats : départs avant la fin annuels + 24 h (bornés au 1er janvier, une par joueur et par partie)", async () => {
    state.fail = false;
    state.binds = [];
    // 2026 : zwierzak40 × 2 (05-21 et 12-05) ; kaktus 01-01 = 0 ; les
    // départs 2025 (old2025, kaktus) restent hors du compteur annuel.
    const s = await homeStats(Date.parse("2026-12-09T22:55:00Z"));
    expect(s?.leftGames).toBe(2);
    expect(s?.leftGamesLast24h).toBe(0);
    const year = state.binds.find((b) => b.sql.includes("AS left_games"));
    expect(year?.sql).toMatch(
      /COALESCE\(SUM\(left_game\), 0\) AS left_games FROM replay_player_games WHERE started_at >= \?/,
    );
    expect(year?.args).toEqual(["2026-01-01T00:00:00.000Z"]);
    // Fenêtre 24 h contenant la partie du 12-05 19:00 → 1 départ.
    state.binds = [];
    const day = await homeStats(Date.parse("2026-12-06T08:00:00Z"));
    expect(day?.leftGamesLast24h).toBe(1);
    const recent = state.binds.find((b) => b.sql.includes("AS left_recent"));
    expect(recent?.sql).toMatch(
      /COALESCE\(SUM\(left_game\), 0\) AS left_recent FROM replay_player_games WHERE started_at >= \?/,
    );
    expect(recent?.args).toEqual(["2026-12-05T08:00:00.000Z"]);
    expect(day!.leftGamesLast24h).toBeLessThanOrEqual(day!.leftGames);
    // Bascule d'année : le 1er janvier 2027 la fenêtre repart à zéro toute
    // seule (aucun cron, aucun reset) — les départs 2026 ne fuient pas.
    state.binds = [];
    const jan = await homeStats(Date.parse("2027-01-01T00:30:00Z"));
    expect(jan?.leftGames).toBe(0);
    expect(jan?.leftGamesLast24h).toBe(0);
    expect(state.binds.find((b) => b.sql.includes("AS left_games"))?.args).toEqual(["2027-01-01T00:00:00.000Z"]);
    expect(state.binds.find((b) => b.sql.includes("AS left_recent"))?.args).toEqual(["2027-01-01T00:00:00.000Z"]);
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

describe("HomeStatsSection — rendu (4 cartes, retrait « Heures de combat »)", () => {
  const render = (locale: "en" | "fr", stats: Awaited<ReturnType<typeof homeStats>>) =>
    renderToString(
      createElement(
        LocaleProvider as (p: { initial: "en" | "fr" }) => ReturnType<typeof LocaleProvider>,
        { initial: locale },
        createElement(HomeStatsSection, { stats }),
      ),
    ).replace(/[\u00a0\u202f]/g, " ");

  it("carte « Départs avant la fin » : libellé, hint annuel, delta 24 h, même gabarit", async () => {
    state.fail = false;
    // now = 2026-12-06T08:00Z : 1 départ dans la fenêtre 24 h (12-05 19:00).
    const stats = await homeStats(Date.parse("2026-12-06T08:00:00Z"));
    const fr = render("fr", stats);
    expect(fr).toContain("Départs avant la fin");
    expect(fr).toContain("départs comptés depuis le 1er janvier, une par joueur et par partie");
    expect(fr).toContain("+1 ces dernières 24 h");
    // Valeur du compteur annuel rendue par Counter (animation d’entrée).
    expect(fr).toMatch(/home-stat-value[^>]*>[\s\S]*?2</);
    // 4 cartes au même gabarit (dt + valeur + hint) — grille 4 colonnes
    // rétablie, plus de 5e carte orpheline (retrait « heures de combat »).
    // Les 4 libellés attendus, dans l'ordre de STAT_KEYS.
    expect(fr).toContain("Replays récoltés");
    expect(fr).toContain("Joueurs suivis cette année");
    expect(fr).toContain("Parties joueur analysées");
    expect(fr).toContain("Départs avant la fin");
    expect(fr.match(/class="home-stat-label"/g)).toHaveLength(4);
    // Plus aucune trace de la carte retirée, dans aucune langue servie.
    expect(fr).not.toContain("Heures de combat");
    const en = render("en", stats);
    expect(en).toContain("Early departures");
    expect(en).toContain("departures since January 1, one per player per match");
    expect(en).toContain("+1 in the last 24 h");
    expect(en).not.toContain("Hours of battle");
  });

  it("delta masqué quand aucun départ récent ; indisponibilité inchangée", async () => {
    state.fail = false;
    const stats = await homeStats(Date.parse("2026-12-09T22:55:00Z"));
    const fr = render("fr", stats);
    expect(fr).toContain("Départs avant la fin");
    expect(fr).not.toContain("+0 ces dernières 24 h");
    expect(render("fr", null)).toContain("Les compteurs sont momentanément indisponibles.");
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
      for (const l of ["en", "fr", "zh", "ru"] as const) expect(translateKey(l, key)).not.toBe(key);
    }
    expect(regionKey("europe-2")).toBe("home.regions.europe2");
  });

  it("catalogue home : titre SEO EN par défaut et traductions fr/zh distinctes", () => {
    expect(translateKey("en", "home.meta.title")).toMatch(/War Selection/);
    expect(translateKey("fr", "home.hero.title2")).toBe("mesurée.");
    expect(translateKey("zh", "home.hero.ctaReplay")).toBe("分析回放");
  });

  it("catalogue home : légendes des compteurs et badge joueurs 24 h dans les 3 langues", () => {
    const keys = [
      "home.stats.hintReplays",
      "home.stats.hintPlayers",
      "home.stats.hintPlayerGames",
      "home.stats.hintLeftGames",
      "home.stats.playersLast24h",
    ] as const;
    for (const l of ["en", "fr", "zh", "ru"] as const) for (const k of keys) expect(translateKey(l, k)).not.toBe(k);
    expect(translateKey("fr", "home.stats.hintPlayers")).toBe("joueurs distincts vus depuis le 1er janvier");
    expect(translateKey("en", "home.stats.playersLast24h", { n: "12" })).toBe("12 active in the last 24 h");
    expect(translateKey("fr", "home.stats.playersLast24h", { n: "12" })).toBe("12 actifs ces dernières 24 h");
    // 5e carte (mission 15/12) : libellé, hint et delta dans les 3 langues.
    expect(translateKey("fr", "home.stats.leftGames")).toBe("Départs avant la fin");
    expect(translateKey("en", "home.stats.leftGames")).toBe("Early departures");
    expect(translateKey("fr", "home.stats.hintLeftGames")).toBe(
      "départs comptés depuis le 1er janvier, une par joueur et par partie",
    );
    expect(translateKey("en", "home.stats.hintLeftGames")).toBe(
      "departures since January 1, one per player per match",
    );
    // Delta 24 h : même gabarit que les replays (+N ces dernières 24 h).
    expect(translateKey("en", "home.stats.last24h", { n: "75" })).toBe("+75 in the last 24 h");
    expect(translateKey("fr", "home.stats.last24h", { n: "75" })).toBe("+75 ces dernières 24 h");
  });
});

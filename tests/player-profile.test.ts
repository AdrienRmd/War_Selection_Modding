import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mémoïsation du classement toutes périodes (fix post-revue 01/11) : le rang
// (#N) exige un GROUP BY complet de replay_player_games — coûteux en D1 et
// amplifiable par crawl (une vue de profil = un scan agrégé de toute la
// table). Le cache 60 s doit garantir UN relevé par fenêtre, quel que soit
// le nombre de vues, et recalculer après expiration.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));

vi.mock("cloudflare:workers", () => ({ env: envStub }));

import {
  gamesOfYear,
  playerProfile,
  yearStartMs,
  resetLeaderboardCacheForTests,
  type LedgerRow,
} from "@/lib/player-profile";

/* ---- Stub D1 : registre + classement en mémoire ---------------------- */

let ledger: LedgerRow[] = [];
let leaderboard: { player_name: string; total: number }[] = [];
let leaderboardCalls = 0;

function installDb() {
  envStub.DB = {
    prepare(sql: string) {
      const stmt = {
        bound: [] as unknown[],
        bind(...values: unknown[]) {
          stmt.bound = values;
          return stmt;
        },
        async all<T>() {
          if (sql.includes("GROUP BY player_name")) {
            leaderboardCalls += 1;
            return { results: leaderboard as unknown as T[] };
          }
          const name = String(stmt.bound[0] ?? "");
          return { results: ledger.filter((r) => r.player_name === name) as unknown as T[] };
        },
      };
      return stmt;
    },
  };
  envStub.BUCKET = {};
}

const row = (o: Partial<LedgerRow> = {}): LedgerRow => ({
  code: "ABC123",
  season: "2026-11",
  category: "1v1",
  player_name: "dbat",
  won: 1,
  mvp: 1,
  impact_pct: 42,
  mmr: 1500,
  kills: 10,
  units_lost: 5,
  points: 100,
  region: "europe",
  bronze_nation: null,
  last_nation: null,
  last_age_research: null,
  medals: "[]",
  units_by_age: "[]",
  age_reach: "[]",
  started_at: "2026-11-01T10:00:00.000Z",
  duration_s: 600,
  team_size: 1,
  mode_key: "1v1",
  ...o,
});

beforeEach(() => {
  vi.useRealTimers();
  resetLeaderboardCacheForTests();
  leaderboardCalls = 0;
  ledger = [row({ player_name: "dbat", points: 300 }), row({ player_name: "rival", points: 100 })];
  leaderboard = [
    { player_name: "dbat", total: 300 },
    { player_name: "rival", total: 100 },
  ];
  installDb();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("classement toutes périodes : mémoïsation 60 s", () => {
  it("un seul GROUP BY par fenêtre de 60 s, quel que soit le nombre de vues", async () => {
    const first = await playerProfile("dbat", "fr");
    expect(leaderboardCalls).toBe(1);
    expect(first.rankAllTime).toBe(1);

    // Crawl simulé : 5 vues de profils différents dans la même fenêtre.
    await playerProfile("dbat", "fr");
    await playerProfile("rival", "en");
    await playerProfile("dbat", "zh");
    await playerProfile("rival", "fr");
    await playerProfile("dbat", "fr");
    expect(leaderboardCalls).toBe(1);

    // Le rang reste exact pendant toute la fenêtre (lecture du cache).
    const rival = await playerProfile("rival", "fr");
    expect(rival.rankAllTime).toBe(2);
  });

  it("recalcule le classement après expiration du TTL (60 s)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-01T12:00:00Z"));
    await playerProfile("dbat", "fr");
    expect(leaderboardCalls).toBe(1);

    // À 59 s : cache encore valide.
    vi.setSystemTime(new Date("2026-11-01T12:00:59Z"));
    await playerProfile("dbat", "fr");
    expect(leaderboardCalls).toBe(1);

    // À 61 s : nouveau relevé (le classement peut avoir changé entre-temps).
    leaderboard = [
      { player_name: "rival", total: 500 },
      { player_name: "dbat", total: 300 },
    ];
    vi.setSystemTime(new Date("2026-11-01T12:01:01Z"));
    const refreshed = await playerProfile("dbat", "fr");
    expect(leaderboardCalls).toBe(2);
    expect(refreshed.rankAllTime).toBe(2);
  });

  it("joueur sans parties : aucune requête de classement", async () => {
    const profile = await playerProfile("Inconnu", "fr");
    expect(profile.found).toBe(false);
    expect(profile.rankAllTime).toBeNull();
    expect(leaderboardCalls).toBe(0);
  });
});

// Préférences de jeu sur base ANNUELLE (09/12/2026) : vue « year » = parties
// depuis le 1ᵉʳ janvier 00:00 UTC de l'année du rendu, ajoutée seulement si
// ≥ 1 partie ; les autres vues (all, saisons) restent inchangées.
describe("vue annuelle « year » (depuis le 1ᵉʳ janvier UTC)", () => {
  it("borne = 1ᵉʳ janvier 00:00 UTC de l'année du rendu", () => {
    expect(new Date(yearStartMs(new Date("2026-12-09T23:40:00Z"))).toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    // Le 1ᵉʳ janvier à 00:30 UTC appartient déjà à la nouvelle année.
    expect(new Date(yearStartMs(new Date("2027-01-01T00:30:00Z"))).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("filtre : 2025 exclu en 2026, bornes incluses/exclues, date illisible exclue", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const rows = [
      row({ code: "Y1", started_at: "2026-01-01T00:00:00.000Z" }),
      row({ code: "Y2", started_at: "2026-12-09T11:00:00.000Z" }),
      row({ code: "OLD", started_at: "2025-12-31T23:59:59.999Z" }),
      row({ code: "OLD2", started_at: "2025-06-01T10:00:00.000Z" }),
      row({ code: "BAD", started_at: "pas une date" }),
    ];
    expect(gamesOfYear(rows, now).map((r) => r.code)).toEqual(["Y1", "Y2"]);
  });

  it("joueur actif cette année : vue year = parties 2026 seulement ; all inchangée", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T23:40:00Z"));
    ledger = [
      row({ code: "A", season: "2026-12", started_at: "2026-12-01T10:00:00.000Z", points: 50 }),
      row({ code: "B", season: "2026-03", started_at: "2026-03-01T10:00:00.000Z", points: 20 }),
      row({ code: "C", season: "2025-11", started_at: "2025-11-20T10:00:00.000Z", points: 999 }),
      row({ code: "D", season: "2025-01", started_at: "2025-01-05T10:00:00.000Z", points: 7 }),
    ];
    const p = await playerProfile("dbat", "fr");
    const year = p.views.find((v) => v.key === "year");
    const all = p.views.find((v) => v.key === "all");
    expect(year?.games).toBe(2);
    expect(year?.points).toBe(70);
    expect(all?.games).toBe(4);
    expect(all?.points).toBe(1076);
    // Ordre : current puis all restent en tête (repli views[0] inchangé).
    expect(p.views[0].key).toBe("current");
    expect(p.views.map((v) => v.key)).toContain("2025-11");
  });

  it("unités favorites : quantité moyenne produite par partie (mission C 11/12)", async () => {
    // Ouvrier : top-3 de l'âge de pierre dans 3 parties, quantités 10, 13, 15
    // → moyenne 12,666… ; entrée invalide (quantité NaN) écartée, pas comptée.
    ledger = [
      row({ code: "U1", units_by_age: '[["stone","WarSelection/1/worker",10]]' }),
      row({ code: "U2", units_by_age: '[["stone","WarSelection/1/worker",13]]' }),
      row({ code: "U3", units_by_age: '[["stone","WarSelection/1/worker",15]]' }),
      row({ code: "U4", units_by_age: '[["stone","WarSelection/1/worker","beaucoup"]]' }),
    ];
    const p = await playerProfile("dbat", "fr");
    const stone = p.views.find((v) => v.key === "all")!.favouriteUnits.find((f) => f.bucket === "stone");
    const worker = stone?.units.find((u) => u.gameId === "WarSelection/1/worker");
    expect(worker?.games).toBe(3);
    expect(worker?.avg).toBeCloseTo(38 / 3);
    // Ordre = fréquence (top-3 du digest), la moyenne est la métrique affichée.
    expect(stone?.units[0]?.gameId).toBe("WarSelection/1/worker");
  });

  it("0 partie dans l'année : aucune vue year (la page retombe sur all)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T23:40:00Z"));
    ledger = [
      row({ code: "C", season: "2025-11", started_at: "2025-11-20T10:00:00.000Z" }),
      row({ code: "D", season: "2025-01", started_at: "2025-01-05T10:00:00.000Z" }),
    ];
    const p = await playerProfile("dbat", "fr");
    expect(p.found).toBe(true);
    expect(p.views.some((v) => v.key === "year")).toBe(false);
    expect(p.views.find((v) => v.key === "all")?.games).toBe(2);
  });
});

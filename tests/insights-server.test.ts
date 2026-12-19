import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { renderToStaticMarkup as render } from "react-dom/server";
import { createElement as h } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// P0 « référence » (19/12/2026) — requêtes D1 sur un VRAI SQLite en mémoire
// (toutes les migrations) + rendu HTML SERVEUR des nouvelles sections :
//  - P0-1 ladderMetrics : lot unique, ordre du classement inchangé ;
//  - P0-3 coéquipiers (même équipe = même code + même camp) ;
//  - P0-4 meilleurs temps sur TOUTE la carrière (pas la fenêtre de 500) ;
//  - P0-5 seasonInsights (population TeamMatch big, cache SWR) ;
//  - HTML : role="img", caption, liens /replay/<code>?p=<nom>, i18n 4 langues.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import { ladderMetrics, resetRankingCachesForTests, seasonLadder } from "@/app/players/_ranking/data";
import {
  SEASON_INSIGHTS_SQL,
  playerInsights,
  resetSeasonInsightsForTests,
  seasonInsights,
} from "@/lib/insights-server";
import { TEAMMATES_SQL } from "@/lib/insights";
import {
  FastestSection,
  PointsCurveSection,
  TeammatesSection,
} from "@/app/player/[name]/insights-sections";
import { SeasonInsightsBlocks } from "@/app/season-statistics/insights-blocks";
import { catalogs } from "@/lib/i18n/catalog";

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

let calls = 0;
function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values.map((v) => (v === undefined ? null : v));
          return stmt;
        },
        async first<T>() {
          calls += 1;
          return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
        },
        async all<T>() {
          calls += 1;
          return { results: db.prepare(sql).all(...(args as never[])) as T[] };
        },
      };
      return stmt;
    },
  };
}

let sqlite: DatabaseSync;

interface G {
  code: string;
  name: string;
  won: number;
  season?: string;
  impact?: number;
  mmr?: number | null;
  points?: number;
  at: string;
  reach?: Array<[number, number]>;
  nation?: number | null;
  category?: string;
  teamSize?: number;
}

function game(g: G) {
  sqlite
    .prepare(
      `INSERT INTO replay_player_games (code, season, category, player_name, won, impact_pct, mmr, points, age_reach, last_nation, started_at, team_size)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      g.code,
      g.season ?? g.at.slice(0, 7),
      g.category ?? "big",
      g.name,
      g.won,
      g.impact ?? 0,
      g.mmr ?? null,
      g.points ?? 1,
      JSON.stringify(g.reach ?? []),
      g.nation ?? null,
      g.at,
      g.teamSize ?? 4,
    );
}
function result(code: string, at: string, mode = "replayMatchTypeTeamMatch") {
  sqlite
    .prepare(
      "INSERT INTO replay_results (code, season, category, started_at, duration_s, mode_key, team_size, data, updated_at) VALUES (?, ?, 'big', ?, 1800, ?, 4, '{}', ?)",
    )
    .run(code, at.slice(0, 7), at, mode, at);
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, { DB: d1(sqlite), BUCKET: {} });
  resetRankingCachesForTests();
  resetSeasonInsightsForTests();
  calls = 0;
});

describe("P0-1 — impact moyen + MMR du classement (lot unique)", () => {
  it("AVG(impact_pct) 1 décimale + dernier MMR non nul de la saison/catégorie", async () => {
    game({ code: "A1", name: "2", won: 1, impact: 20, mmr: 224, at: "2026-12-16T00:00:00Z" });
    game({ code: "A2", name: "2", won: 0, impact: 13, mmr: 222, at: "2026-12-17T00:00:00Z" });
    game({ code: "A3", name: "2", won: 0, impact: 16, mmr: null, at: "2026-12-18T00:00:00Z" });
    // Autre saison / autre catégorie : ignorées.
    game({ code: "A0", name: "2", won: 1, impact: 90, mmr: 999, at: "2026-11-30T00:00:00Z" });
    game({ code: "S1", name: "2", won: 1, impact: 90, mmr: 777, at: "2026-12-19T00:00:00Z", category: "solo", teamSize: 1 });
    game({ code: "O1", name: "old", won: 1, impact: 0, mmr: 0, at: "2026-12-10T00:00:00Z" });
    const m = await ladderMetrics("2026-12", "big", ["2", "old", "absent"]);
    expect(m["2"]).toEqual({ impactAvg: 16.3, mmr: 222 });
    expect(m.old).toEqual({ impactAvg: null, mmr: null });
    expect(m.absent).toBeUndefined();
    expect(calls).toBe(1); // un seul aller-retour pour toute la page
    const solo = await ladderMetrics("2026-12", "solo", ["2"]);
    expect(solo["2"]).toEqual({ impactAvg: 90, mmr: 777 });
  });

  it("n'altère pas l'ordre du classement (player_stats → rankRows)", async () => {
    const ins = sqlite.prepare(
      "INSERT INTO player_stats (season, category, player_name, games, wins, mvps, kills, losses, points, last_played) VALUES ('2026-12','big',?,?,?,0,0,0,?,'2026-12-01')",
    );
    ins.run("b", 3, 2, 40);
    ins.run("a", 3, 2, 40);
    ins.run("c", 9, 1, 50);
    const before = (await seasonLadder("2026-12", "big")).rows.map((r) => [r.rank, r.name, r.points]);
    game({ code: "X1", name: "a", won: 1, impact: 99, mmr: 900, at: "2026-12-02T00:00:00Z" });
    await ladderMetrics("2026-12", "big", ["a", "b", "c"]);
    resetRankingCachesForTests();
    const after = (await seasonLadder("2026-12", "big")).rows.map((r) => [r.rank, r.name, r.points]);
    expect(after).toEqual(before);
    expect(after).toEqual([
      [1, "c", 50],
      [2, "a", 40],
      [3, "b", 40],
    ]);
  });

  it("EXPLAIN : recherche par index (player_name, season), jamais de SCAN", async () => {
    const { ladderMetricsSql } = await import("@/lib/insights");
    const plan = (
      sqlite
        .prepare(`EXPLAIN QUERY PLAN ${ladderMetricsSql("category", 2)}`)
        .all("2026-12", "big", "a", "b", "2026-12", "big") as Array<{ detail: string }>
    )
      .map((r) => r.detail)
      .join(" | ");
    expect(plan).not.toMatch(/\bSCAN replay_player_games\b(?! USING)/);
    expect(plan).toMatch(/SEARCH g USING INDEX/);
  });
});

describe("P0-3 / P0-4 — coéquipiers et meilleurs temps du profil", () => {
  beforeEach(() => {
    // ROCO + mate1 ensemble (même camp) ×3 dont 2 victoires ; mate2 ×1 ;
    // foe = camp adverse ; une vieille partie hors fenêtre de 500.
    for (let i = 0; i < 3; i++) {
      const at = `2026-12-0${i + 1}T10:00:00Z`;
      game({ code: `T${i}`, name: "ROCO", won: i < 2 ? 1 : 0, at, reach: [[3, 300_000 + i]] });
      game({ code: `T${i}`, name: "mate1", won: i < 2 ? 1 : 0, at });
      game({ code: `T${i}`, name: "foe", won: i < 2 ? 0 : 1, at });
    }
    game({ code: "T9", name: "ROCO", won: 1, at: "2026-12-09T10:00:00Z" });
    game({ code: "T9", name: "mate2", won: 1, at: "2026-12-09T10:00:00Z" });
    // Carrière : 2 parties en 2025 avec mate3 + record IR1.
    game({ code: "Y1", name: "ROCO", won: 1, at: "2025-09-04T16:34:28Z", reach: [[3, 276_150], [61, 1_188_950]] });
    game({ code: "Y1", name: "mate3", won: 1, at: "2025-09-04T16:34:28Z" });
    game({ code: "Y2", name: "ROCO", won: 0, at: "2025-09-05T16:34:28Z", reach: [[59, 1_200_000]] });
    game({ code: "Y2", name: "mate3", won: 0, at: "2025-09-05T16:34:28Z" });
    for (let i = 0; i < 510; i++)
      game({ code: `F${String(i).padStart(4, "0")}`, name: "ROCO", won: 0, at: `2026-10-${String((i % 28) + 1).padStart(2, "0")}T00:00:${String(i % 60).padStart(2, "0")}Z` });
  });

  it("coéquipiers : même code + même camp, seuil 2 parties, saison vs carrière", async () => {
    const ins = await playerInsights("ROCO", "2026-12");
    expect(ins.teammates.season).toEqual([{ name: "mate1", games: 3, wins: 2, winRate: 2 / 3 }]);
    expect(ins.teammates.career.map((t) => [t.name, t.games])).toEqual([
      ["mate1", 3],
      ["mate3", 2],
    ]);
    // L'adversaire n'est jamais un coéquipier ; mate2 (1 partie) sous le seuil.
    expect(ins.teammates.career.some((t) => t.name === "foe" || t.name === "mate2")).toBe(false);
  });

  it("meilleurs temps : carrière COMPLÈTE (> 500 parties), saison = mois courant", async () => {
    const ins = await playerInsights("ROCO", "2026-12");
    expect(ins.fastest.career.map((b) => [b.age, b.ms, b.code])).toEqual([
      ["bronze", 276_150, "Y1"],
      ["ir1", 1_188_950, "Y1"],
    ]);
    expect(ins.fastest.season.map((b) => [b.age, b.ms, b.code])).toEqual([["bronze", 300_000, "T0"]]);
  });

  it("EXPLAIN coéquipiers : index nom puis PK (code, player_name)", () => {
    const plan = (
      sqlite.prepare(`EXPLAIN QUERY PLAN ${TEAMMATES_SQL}`).all("ROCO", null, null) as Array<{ detail: string }>
    )
      .map((r) => r.detail)
      .join(" | ");
    expect(plan).toMatch(/SEARCH me USING (COVERING )?INDEX idx_replay_player_games_/);
    expect(plan).toMatch(/SEARCH o USING INDEX pk_replay_player_games/);
  });

  it("panne D1 → sections vides, jamais d'exception", async () => {
    envStub.DB = { prepare: () => ({ bind: () => ({ all: async () => { throw new Error("D1 down"); } }) }) };
    const ins = await playerInsights("ROCO", "2026-12");
    expect(ins.teammates).toEqual({ season: [], career: [] });
    expect(ins.fastest).toEqual({ season: [], career: [] });
  });
});

describe("P0-5 — seasonInsights (TeamMatch big, cache)", () => {
  it("population TeamMatch / big de la saison seulement ; cache : 1 lecture pour 2 appels", async () => {
    result("M1", "2026-12-05T00:00:00Z");
    result("U1", "2026-12-05T00:00:00Z", "replayMatchTypeUndef");
    result("P1", "2026-11-05T00:00:00Z");
    game({ code: "M1", name: "ana", won: 1, impact: 60, at: "2026-12-05T00:00:00Z", reach: [[3, 300_000]], nation: 20 });
    game({ code: "M1", name: "bob", won: 0, impact: 40, at: "2026-12-05T00:00:00Z", reach: [[3, 360_000]], nation: 10 });
    game({ code: "U1", name: "zed", won: 1, impact: 99, at: "2026-12-05T00:00:00Z", reach: [[3, 100_000]] });
    game({ code: "P1", name: "old", won: 1, impact: 99, at: "2026-11-05T00:00:00Z", reach: [[3, 100_000]] });
    const s = await seasonInsights("2026-12");
    expect(s.games).toBe(1);
    expect(s.playerGames).toBe(2);
    expect(s.records[0]).toMatchObject({ age: "bronze", ms: 300_000, name: "ana", code: "M1" });
    expect(s.medians[0].all).toEqual({ n: 2, ms: 330_000 });
    expect(typeof s.computedAt).toBe("string");
    const before = calls;
    await seasonInsights("2026-12");
    expect(calls).toBe(before);
  });

  it("EXPLAIN : index saison de replay_results puis PK — aucun SCAN du registre", () => {
    const plan = (
      sqlite.prepare(`EXPLAIN QUERY PLAN ${SEASON_INSIGHTS_SQL}`).all("2026-12") as Array<{ detail: string }>
    )
      .map((r) => r.detail)
      .join(" | ");
    expect(plan).toMatch(/SEARCH r USING INDEX idx_replay_results_season/);
    expect(plan).toMatch(/SEARCH g USING INDEX pk_replay_player_games/);
    expect(plan).not.toMatch(/SCAN g\b/);
  });
});

describe("rendu HTML serveur (sans JS)", () => {
  const steps = [
    { code: "Zgtz7X2PoQb", at: "2026-12-01T10:00:00Z", cumulative: 9, won: 1 },
    { code: "tdAgRRUta0h", at: "2026-12-02T10:00:00Z", cumulative: 20, won: 1 },
    { code: "E8QkXkJ2vCj", at: "2026-12-03T10:00:00Z", cumulative: 49, won: 0 },
  ];

  it("courbe : figure, role=img + aria, repli caption + th scope=col, un lien replay par partie", () => {
    const html = render(h(PointsCurveSection, { name: "ROCOBRASAURE", season: "2026-12", steps, locale: "fr" }));
    expect(html).toContain("<figure");
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-describedby="ins-curve-desc"/);
    expect(html).toContain("<caption>");
    expect(html).toContain('<th scope="col">');
    expect(html).toContain("Points cette saison");
    const links = new Set(html.match(/href="\/replay\/[A-Za-z0-9]{11}\?p=ROCOBRASAURE/g));
    expect(links.size).toBe(3);
    expect(html).toContain("49 points après la partie 3. Ouvrir le replay.");
    expect(html).toMatch(/aria-label="Points cumulés, jusqu&#x27;à 49 points après 3 parties"/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });

  it("courbe vide : message « Aucune partie ce mois-ci », aucun SVG", () => {
    const html = render(h(PointsCurveSection, { name: "x", season: "2026-12", steps: [], locale: "fr" }));
    expect(html).toContain("Aucune partie ce mois-ci");
    expect(html).not.toContain("<svg");
  });

  it("coéquipiers : titre honnête, mention de méthode, liens encodés ; masqué si vide", () => {
    const data = {
      season: [],
      career: [{ name: "甜酱、咸酱", games: 86, wins: 56, winRate: 56 / 86 }],
    };
    const html = render(h(TeammatesSection, { data, locale: "fr" }));
    expect(html).toContain("Coéquipiers (même équipe)");
    expect(html).toContain("camp vainqueur/vaincu");
    expect(html).toContain(`href="/player/${encodeURIComponent("甜酱、咸酱")}"`);
    // Saison vide → vue initiale carrière cochée.
    expect(html).toMatch(/id="ins-tm-career"[^>]*checked/);
    expect(render(h(TeammatesSection, { data: { season: [], career: [] }, locale: "fr" }))).toBe("");
  });

  it("meilleurs temps : « Voir la rediffusion » ×4 langues, m:ss tronqué, aucun 0:00", () => {
    const data = {
      season: [],
      career: [
        { age: "bronze" as const, ms: 276_150, code: "UqZzGPmCZ1a", at: "2026-09-26T18:59:42Z" },
        { age: "ir1" as const, ms: 1_188_950, code: "xAn2gEbyOng", at: "2025-09-04T16:34:28Z" },
      ],
    };
    const expected = { fr: "Voir la rediffusion", en: "View replay", zh: "查看回放", ru: "Смотреть реплей" } as const;
    for (const [locale, label] of Object.entries(expected)) {
      const html = render(h(FastestSection, { name: "ROCOBRASAURE", data, locale: locale as "fr" }));
      expect(html).toContain(label);
      expect(html).toContain("19:48");
      expect(html).toContain("4:36");
      expect(html).toContain('href="/replay/xAn2gEbyOng?p=ROCOBRASAURE"');
      expect(html).not.toContain("0:00");
      // Âges non atteints jamais rendus.
      expect(html).not.toContain('data-age="iron"');
    }
    const none = render(h(FastestSection, { name: "x", data: { season: [], career: [] }, locale: "fr" }));
    expect(none).toContain("non mesuré pour les replays publiés avant le 01/11/2025");
  });

  it("saison : mention TeamMatch traduite ×4, liens replay des records, Italie", () => {
    const data = {
      games: 1,
      playerGames: 2,
      measuredPlayerGames: 2,
      medians: [
        { age: "bronze" as const, all: { n: 2, ms: 364_000 }, top: { n: 1, ms: 354_000 } },
      ],
      topImpact: [{ name: "LittlePig", impactAvg: 33, games: 15, winRate: 0.6 }],
      records: [{ age: "ir1" as const, ms: 1_188_950, name: "工人会起义", code: "1tXJEF25P02", at: "2026-12-05T00:00:00Z" }],
      countries: [{ nationId: 20, picks: 10, topPicks: 3, topShare: 0.3 }],
    };
    for (const locale of ["fr", "en", "zh", "ru"] as const) {
      const html = render(h(SeasonInsightsBlocks, { data, locale }));
      expect(html).toContain(catalogs[locale].insights.season.basis);
      expect(html).toContain('href="/replay/1tXJEF25P02"');
      expect(html).toContain("6:04");
      expect(html).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    }
    const fr = render(h(SeasonInsightsBlocks, { data, locale: "fr" }));
    expect(fr).toContain("Médianes · parties matchmaking (TeamMatch)");
    expect(fr).toContain("Italie");
    expect(fr).toContain("33,0 %");
  });

  it("en-têtes du classement traduits ×4 (Impact moy. / MMR)", () => {
    expect(catalogs.fr.insights.ladder.impact).toBe("Impact moy.");
    expect(catalogs.en.insights.ladder.impact).toBe("Avg impact");
    expect(catalogs.zh.insights.ladder.impact).toBe("平均影响力");
    expect(catalogs.ru.insights.ladder.impact).toBe("Ср. влияние");
    for (const l of ["fr", "en", "zh", "ru"] as const) expect(catalogs[l].insights.ladder.mmr).toBe("MMR");
  });
});

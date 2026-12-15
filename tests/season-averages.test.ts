import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Page /stats (11/12/2026) — moyennes par joueur et par partie d'une saison.
// - agrégat SQL sur un VRAI SQLite en mémoire (toutes les migrations
//   drizzle) : AVG NULL-safe, couverture COUNT(col)/total, kills mesurés
//   seulement avec la matrice tués/perdus, durée par partie, filtre mode ;
// - saison vide, panne D1 (→ null), cache borné ;
// - rendu de la vue (filtres mois/mode, métriques, états, i18n en/fr/zh).

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("next/navigation", () => ({ usePathname: () => "/stats" }));

import {
  AVERAGE_METRICS,
  AVERAGE_MIN_SAMPLE,
  averageState,
  buildSeasonAverages,
  isStatsCategory,
  leftGamesYearSql,
  matchDurationSql,
  participationAveragesSql,
  pickSeason,
  type SeasonAverages,
} from "@/lib/season-averages";
import { resetSeasonAveragesCacheForTests, seasonAverages } from "@/lib/season-averages-server";
import { StatsView, averageLabel, statsHref } from "@/app/stats/stats-view";
import { LocaleProvider } from "@/components/i18n";
import { formattersFor } from "@/lib/intl-cache";
import { makeT } from "@/lib/i18n/catalog";

/* ------------------------------------------------------------------ */
/* D1 réel                                                             */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort())
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint"))
      if (sql.trim()) db.exec(sql);
}

const prepared: string[] = [];
function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
      prepared.push(sql);
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first<T>() {
          return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
        },
      };
      return stmt;
    },
  };
}

let sqlite: DatabaseSync;

interface G {
  code: string;
  player: string;
  season?: string;
  category?: "big" | "solo";
  duration?: number;
  kills?: number;
  lost?: number;
  units?: number | null;
  buildings?: number | null;
  researches?: number | null;
  ke?: number | null;
  kb?: number | null;
  el?: number | null;
  food?: number | null;
  wood?: number | null;
  iron?: number | null;
  /** Départ volontaire (0/1) — null = non mesuré (mission B 11/12). */
  lg?: number | null;
}

function insert(g: G) {
  sqlite
    .prepare(
      `INSERT INTO replay_player_games (code, season, category, player_name, started_at, duration_s, kills, units_lost,
         units_built, buildings_built, researches, enemy_units_killed, buildings_destroyed, eliminations_x100, left_game,
         res_food, res_wood, res_iron)
       VALUES (?, ?, ?, ?, '2026-12-01T10:00:00.000Z', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      g.code,
      g.season ?? "2026-12",
      g.category ?? "big",
      g.player,
      g.duration ?? 0,
      g.kills ?? 0,
      g.lost ?? 0,
      g.units ?? null,
      g.buildings ?? null,
      g.researches ?? null,
      g.ke ?? null,
      g.kb ?? null,
      g.el ?? null,
      g.lg ?? null,
      g.food ?? null,
      g.wood ?? null,
      g.iron ?? null,
    );
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  envStub.DB = d1(sqlite);
  envStub.BUCKET = {};
  prepared.length = 0;
  resetSeasonAveragesCacheForTests();
});

/** 12 participations mesurées (6 parties × 2 joueurs, big) + 4 v3 (NULL). */
function seedDecember() {
  for (let i = 0; i < 6; i++) {
    for (const [j, player] of ["Alice", "Bob"].entries()) {
      insert({
        code: `BIG${i}`,
        player,
        duration: 1200 + i * 60, // 20 → 25 min
        kills: 10 + j * 10, // Alice 10, Bob 20 → 15
        lost: 5,
        units: 100 + j * 100, // 100 / 200 → 150
        buildings: 40,
        researches: 20 + j * 2, // 20 / 22 → 21
        ke: 8,
        kb: 2,
        el: 50 + j * 100, // 0,5 / 1,5 → 1
        // Départs volontaires : Bob quitte 2 parties sur 6 → 2/12 ≈ 16,7 %
        // (proche des ≈ 15 % mesurés en production).
        lg: j === 1 && i < 2 ? 1 : 0,
        food: 10_000,
        wood: 6_000,
        iron: 4_000,
      });
    }
  }
  // Digest v3 : tout NULL, kills = lost = 0 (non mesuré) — ne doit PAS tirer
  // les moyennes vers 0.
  for (let i = 0; i < 2; i++)
    for (const player of ["Carol", "Dan"]) insert({ code: `OLD${i}`, player, duration: 600 });
  // Une partie solo, autre mode, et une autre saison (exclues selon filtre).
  insert({ code: "SOLO1", player: "Alice", category: "solo", duration: 300, units: 999, kills: 99, lost: 1 });
  insert({ code: "NOV1", player: "Alice", season: "2026-11", units: 5000, duration: 9000 });
}

const metricOf = (a: SeasonAverages, key: (typeof AVERAGE_METRICS)[number]) =>
  a.metrics.find((m) => m.key === key)!;

describe("seasonAverages — agrégat SQL (D1 réel)", () => {
  it("moyennes NULL-safe + couverture par métrique (mode big)", async () => {
    seedDecember();
    const a = (await seasonAverages("2026-12", "big"))!;
    expect(a.participations).toBe(16);
    expect(a.matches).toBe(8);
    expect(a.players).toBe(4);
    const units = metricOf(a, "unitsBuilt");
    expect(units).toMatchObject({ value: 150, measured: 12, total: 16, state: "ok" });
    expect(units.coverage).toBeCloseTo(0.75);
    expect(metricOf(a, "researches").value).toBe(21);
    expect(metricOf(a, "buildingsBuilt").value).toBe(40);
    expect(metricOf(a, "resFood").value).toBe(10_000);
    expect(metricOf(a, "resWood").value).toBe(6_000);
    expect(metricOf(a, "resIron").value).toBe(4_000);
    expect(metricOf(a, "enemyUnitsKilled").value).toBe(8);
    expect(metricOf(a, "buildingsDestroyed").value).toBe(2);
    // Crédits ×100 → décimal.
    expect(metricOf(a, "eliminations").value).toBe(1);
    // kills : v3 (kills = lost = 0) exclues du dénominateur.
    expect(metricOf(a, "kills")).toMatchObject({ value: 15, measured: 12, total: 16 });
    // Départs volontaires : part mesurée sur les seules lignes non NULL
    // (v3 exclues), jamais tirées vers 0 par les non-mesurées.
    expect(metricOf(a, "leftGame")).toMatchObject({ value: 2 / 12, measured: 12, total: 16, state: "ok" });
  });

  it("durée moyenne PAR PARTIE (une valeur par code, 0 exclue)", async () => {
    seedDecember();
    insert({ code: "NODUR", player: "Eve", duration: 0, units: 100 });
    // Partie à 4 joueurs : pèse UNE fois dans la durée moyenne.
    for (const p of ["W", "X", "Y", "Z"]) insert({ code: "BIG4P", player: p, duration: 3000 });
    insert({ code: "EXTRA", player: "Eve", duration: 1800 });
    const a = (await seasonAverages("2026-12", "big"))!;
    const d = metricOf(a, "duration");
    // 6 parties 1200..1500 s + 2 v3 à 600 s + 3000 + 1800 ; NODUR (0 s) exclue.
    expect(d.measured).toBe(10);
    expect(d.total).toBe(11);
    expect(d.state).toBe("ok");
    expect(d.value).toBeCloseTo((1200 + 1260 + 1320 + 1380 + 1440 + 1500 + 600 * 2 + 3000 + 1800) / 10);
  });

  it("mode « all » inclut le solo, la saison filtre les autres mois", async () => {
    seedDecember();
    const all = (await seasonAverages("2026-12", "all"))!;
    expect(all.participations).toBe(17);
    expect(metricOf(all, "unitsBuilt").measured).toBe(13);
    expect(metricOf(all, "unitsBuilt").value).toBeCloseTo((150 * 12 + 999) / 13);
    const solo = (await seasonAverages("2026-12", "solo"))!;
    expect(solo.participations).toBe(1);
    // 1 seule participation mesurée < échantillon minimal → pas de chiffre.
    expect(metricOf(solo, "unitsBuilt")).toMatchObject({ value: null, measured: 1, state: "few" });
    const nov = (await seasonAverages("2026-11", "all"))!;
    expect(nov.participations).toBe(1);
  });

  it("métrique jamais mesurée → none (jamais 0)", async () => {
    for (let i = 0; i < 12; i++) insert({ code: `V3${i}`, player: "Zed", duration: 900, units: 50 });
    const a = (await seasonAverages("2026-12", "all"))!;
    expect(metricOf(a, "researches")).toMatchObject({ value: null, measured: 0, state: "none" });
    expect(metricOf(a, "kills")).toMatchObject({ value: null, measured: 0, state: "none" });
    expect(metricOf(a, "unitsBuilt")).toMatchObject({ value: 50, state: "ok" });
  });

  it("compteur annuel des départs : SUM(left_game) depuis le 1er janvier, même borne que l'accueil", async () => {
    seedDecember();
    // Toutes les lignes seedées démarrent le 2026-12-01 UTC : 18
    // participations cette année-là, 2 départs (Bob × 2) — quel que soit le
    // mode/mois filtré, le compteur ne change pas (fenêtre annuelle).
    const big = (await seasonAverages("2026-12", "big", Date.parse("2026-12-09T22:55:00Z")))!;
    expect(big.leftGamesYear).toEqual({ total: 2, participations: 18, pct: 2 / 18 });
    resetSeasonAveragesCacheForTests();
    const solo = (await seasonAverages("2026-12", "solo", Date.parse("2026-12-09T22:55:00Z")))!;
    expect(solo.leftGamesYear).toEqual({ total: 2, participations: 18, pct: 2 / 18 });
    // Bascule d'année : le 1er janvier 2027 la fenêtre repart à zéro toute
    // seule (année vide → null, note masquée) — les départs 2026 ne fuient pas.
    resetSeasonAveragesCacheForTests();
    const next = (await seasonAverages("2026-12", "big", Date.parse("2027-01-01T00:30:00Z")))!;
    expect(next.leftGamesYear).toBeNull();
    expect(next.participations).toBe(16);
  });

  it("saison vide → zéro participation, toutes les métriques none", async () => {
    const a = (await seasonAverages("2030-01", "all"))!;
    expect(a.participations).toBe(0);
    expect(a.matches).toBe(0);
    expect(a.metrics).toHaveLength(AVERAGE_METRICS.length);
    expect(a.metrics.every((m) => m.state === "none" && m.value === null && m.coverage === 0)).toBe(true);
  });

  it("panne D1 → null (repli de la page), pas d'exception", async () => {
    envStub.DB = {
      prepare() {
        throw new Error("D1_ERROR: no such column: units_built");
      },
    };
    await expect(seasonAverages("2026-12", "all")).resolves.toBeNull();
  });

  it("trois requêtes d'agrégat, liaisons saison (+ mode) et année, mémoïsées", async () => {
    seedDecember();
    await seasonAverages("2026-12", "big", Date.parse("2026-12-09T22:55:00Z"));
    await seasonAverages("2026-12", "big", Date.parse("2026-12-09T23:00:00Z"));
    expect(prepared).toHaveLength(3);
    expect(prepared.filter((sql) => /AVG\(/.test(sql))).toHaveLength(2);
    expect(prepared[2]).toBe(leftGamesYearSql());
    expect(leftGamesYearSql()).toMatch(/COALESCE\(SUM\(left_game\), 0\) AS left_games, COUNT\(\*\) AS games/);
    expect(leftGamesYearSql()).toMatch(/FROM replay_player_games WHERE started_at >= \?$/);
    expect(participationAveragesSql("all")).toMatch(/WHERE season = \?$/);
    expect(participationAveragesSql("big")).toContain("WHERE season = ? AND category = ?");
    expect(matchDurationSql("solo")).toContain("GROUP BY code");
  });
});

describe("pures", () => {
  it("averageState : seuil d'échantillon", () => {
    expect(averageState(0)).toBe("none");
    expect(averageState(AVERAGE_MIN_SAMPLE - 1)).toBe("few");
    expect(averageState(AVERAGE_MIN_SAMPLE)).toBe("ok");
  });
  it("buildSeasonAverages : lignes nulles, incohérence mesurées > total bornée", () => {
    const empty = buildSeasonAverages("2026-12", "all", null, null);
    expect(empty.participations).toBe(0);
    expect(empty.leftGamesYear).toBeNull();
    const odd = buildSeasonAverages("2026-12", "all", { rows_n: 10, unitsBuilt_avg: 3, unitsBuilt_n: 50 }, null);
    expect(metricOf(odd, "unitsBuilt")).toMatchObject({ measured: 10, coverage: 1, value: 3 });
  });
  it("buildSeasonAverages : compteur annuel des départs (5e paramètre optionnel)", () => {
    // Absent / année vide → null (note masquée).
    expect(buildSeasonAverages("2026-12", "all", { rows_n: 5 }, null).leftGamesYear).toBeNull();
    expect(
      buildSeasonAverages("2026-12", "all", { rows_n: 5 }, null, { left_games: 3, games: 0 }).leftGamesYear,
    ).toBeNull();
    // Valeurs cohérentes → total, dénominateur et part.
    expect(buildSeasonAverages("2026-12", "all", { rows_n: 5 }, null, { left_games: 3, games: 20 })).toMatchObject({
      leftGamesYear: { total: 3, participations: 20, pct: 0.15 },
    });
    // Incohérence (départs > participations) → total borné au dénominateur.
    expect(
      buildSeasonAverages("2026-12", "all", { rows_n: 5 }, null, { left_games: 99, games: 20 }).leftGamesYear,
    ).toEqual({ total: 20, participations: 20, pct: 1 });
  });
  it("pickSeason / isStatsCategory : validation des paramètres GET", () => {
    expect(pickSeason(["2026-12", "2026-11"], "2026-11")).toBe("2026-11");
    expect(pickSeason(["2026-12", "2026-11"], "2020-01")).toBe("2026-12");
    expect(pickSeason(["2026-12"], "<script>")).toBe("2026-12");
    expect(pickSeason(["2026-12"], undefined)).toBe("2026-12");
    expect(isStatsCategory("big")).toBe(true);
    expect(isStatsCategory("BIG")).toBe(false);
    expect(isStatsCategory(undefined)).toBe(false);
  });
  it("statsHref : mode « all » omis", () => {
    expect(statsHref("2026-12", "all")).toBe("/stats?season=2026-12");
    expect(statsHref("2026-11", "solo")).toBe("/stats?season=2026-11&cat=solo");
  });
  it("averageLabel : décimale sous 100, entier au-delà, durée en min / h", () => {
    const f = formattersFor("en");
    const t = makeT("en");
    expect(averageLabel({ key: "researches", value: 21.26 }, f, t)).toBe("21.3");
    expect(averageLabel({ key: "resFood", value: 12_345.6 }, f, t)).toBe("12,346");
    expect(averageLabel({ key: "duration", value: 1500 }, f, t)).toBe("25 min");
    expect(averageLabel({ key: "duration", value: 3900 }, f, t)).toBe("1 h 05");
    expect(averageLabel({ key: "kills", value: null }, f, t)).toBe("—");
  });
});

/* ------------------------------------------------------------------ */
/* Rendu                                                               */

type Loc = "en" | "fr" | "zh";
const render = (locale: Loc, props: Parameters<typeof StatsView>[0]) =>
  renderToString(
    createElement(
      LocaleProvider as (p: { initial: Loc }) => ReturnType<typeof LocaleProvider>,
      { initial: locale },
      createElement(StatsView, props),
    ),
  ).replace(/[  ]/g, " ");

describe("StatsView — rendu", () => {
  const seasons = ["2026-12", "2026-11"];

  it("filtres mois + mode, métriques et couverture (en)", async () => {
    seedDecember();
    const averages = await seasonAverages("2026-12", "big");
    const html = render("en", { seasons, season: "2026-12", category: "big", averages });
    expect(html).toContain("<h1");
    expect(html).toContain("Statistics");
    // Mois localisés, mois courant marqué, mode conservé dans les liens.
    expect(html).toContain("December 2026");
    expect(html).toContain("November 2026");
    expect(html).toMatch(/href="\/stats\?season=2026-12&amp;cat=big" aria-current="page" data-season="2026-12"/);
    expect(html).toContain('href="/stats?season=2026-11&amp;cat=big"');
    expect(html).toMatch(/href="\/stats\?season=2026-12&amp;cat=big" aria-current="page">Big games/);
    for (const label of [
      "Troops trained",
      "Buildings built",
      "Researches",
      "Enemy units destroyed in combat",
      "Enemy buildings destroyed",
      "Kills — the game&#x27;s own counter",
      "Players eliminated (combat)",
      "Early departures",
      "Food gathered",
      "Wood gathered",
      "Iron gathered",
      "Game length",
    ])
      expect(html, label).toContain(label);
    // Dictée 11/12 : couverture discrète — phrase complète au survol
    // (title), compacte à l'écran.
    expect(html).toContain("Measured in 12 of 16 player-games (75%)");
    expect(html).toContain("coverage 75%");
    expect(html).toContain("per player, per game");
    // Départs avant la fin (16,7 % ≥ seuil) : mise en avant + part.
    expect(html).toMatch(/data-metric="leftGame" data-state="ok"[^>]*data-highlight="true"/);
    expect(html).toContain("of players leave before the end");
    expect(html).toContain(">17%<");
    expect(html).toContain("≈ 1 player in 6 leaves early");
    expect(html).toMatch(/data-metric="unitsBuilt" data-state="ok"/);
    expect(html).toContain(">150<");
    expect(html).toContain(">21.0<");
  });

  it("fr et zh : libellés traduits, aucune clé brute", async () => {
    seedDecember();
    const averages = await seasonAverages("2026-12", "big");
    const fr = render("fr", { seasons, season: "2026-12", category: "big", averages });
    expect(fr).toContain("Statistique");
    expect(fr).toContain("décembre 2026");
    expect(fr).toContain("Troupes créées");
    expect(fr).toContain("Unités ennemies détruites au combat");
    expect(fr).toContain("Départs avant la fin");
    expect(fr).toContain("≈ 1 joueur sur 6 part avant la fin");
    expect(fr).toContain("Mesuré sur 12 participations sur 16 (75 %)");
    expect(fr).toContain("par joueur et par partie");
    const zh = render("zh", { seasons, season: "2026-12", category: "big", averages });
    expect(zh).toContain("数据统计");
    expect(zh).toContain("2026年12月");
    expect(zh).toContain("训练部队");
    for (const html of [fr, zh]) expect(html).not.toMatch(/stats\.(metrics|coverage|modes|groups)\./);
  });

  it("compteur annuel des départs : note sous la carte moyenne, même quand le mois n'est pas mesuré", async () => {
    seedDecember();
    const averages = await seasonAverages("2026-12", "big", Date.parse("2026-12-09T22:55:00Z"));
    // 2 départs / 18 participations seedées en 2026 → 11 %.
    const en = render("en", { seasons, season: "2026-12", category: "big", averages });
    expect(en).toContain("Early departures this year: 2 (11%)");
    const fr = render("fr", { seasons, season: "2026-12", category: "big", averages });
    expect(fr).toContain("Départs avant la fin cette année : 2 (11 %)");
    const zh = render("zh", { seasons, season: "2026-12", category: "big", averages });
    expect(zh).toContain("今年提前退场：2（11%）");
    // Mode solo : le mois n'a mesuré aucun départ (state none) mais la note
    // annuelle reste affichée — c'est un compteur de l'année, pas du filtre.
    const solo = await seasonAverages("2026-12", "solo", Date.parse("2026-12-09T22:55:00Z"));
    const soloHtml = render("en", { seasons, season: "2026-12", category: "solo", averages: solo });
    expect(soloHtml).toMatch(/data-metric="leftGame" data-state="none"/);
    expect(soloHtml).toContain("Early departures this year: 2 (11%)");
    // Année vide (fenêtre 2027) → note masquée, la carte reste intacte.
    resetSeasonAveragesCacheForTests();
    const none = await seasonAverages("2026-12", "big", Date.parse("2027-01-01T00:30:00Z"));
    const hidden = render("en", { seasons, season: "2026-12", category: "big", averages: none });
    expect(hidden).not.toContain("this year:");
    expect(hidden).toContain("≈ 1 player in 6 leaves early");
  });

  it("états : échantillon trop faible / non mesuré", async () => {
    insert({ code: "S1", player: "A", category: "solo", units: 10, kills: 3, lost: 1, duration: 600 });
    const averages = await seasonAverages("2026-12", "solo");
    const html = render("en", { seasons, season: "2026-12", category: "solo", averages });
    expect(html).toMatch(/data-metric="unitsBuilt" data-state="few"/);
    expect(html).toContain("Too few measured games (1)");
    expect(html).toMatch(/data-metric="researches" data-state="none"/);
    expect(html).toContain("Not measured this month");
  });

  it("saison vide → état vide ; panne → repli indisponible", async () => {
    const empty = await seasonAverages("2026-12", "all");
    const e = render("en", { seasons, season: "2026-12", category: "all", averages: empty });
    expect(e).toContain('data-state="empty"');
    expect(e).toContain("No published game this month");
    expect(e).not.toContain("st-card");
    const down = render("fr", { seasons, season: "2026-12", category: "all", averages: null });
    expect(down).toContain('data-state="unavailable"');
    expect(down).toContain("Statistiques momentanément indisponibles");
    // Les filtres restent utilisables même en panne.
    expect(down).toContain('href="/stats?season=2026-11"');
  });
});

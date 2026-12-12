import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// /stats — unités produites par âge ET par communauté (12/12/2026).
// - agrégat SQL sur un VRAI SQLite en mémoire (toutes les migrations
//   drizzle) : communauté selon l'âge (pierre = tous, bronze = bn,
//   fer/indus = ln), bâtiments exclus, vrais zéros, entrées invalides ⇒
//   participation écartée (jamais 0 inventé), digests v1 écartés, mode ;
// - modèle pur : tri, seuil d'échantillon, lignes sales ignorées ;
// - serveur : panne D1 → null, cache ; rendu en/fr/zh + <details> natif.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("next/navigation", () => ({ usePathname: () => "/stats" }));

import {
  buildUnitsByAgeCommunities,
  communityLabel,
  unitsByAgeCommunitiesBindings,
  unitsByAgeCommunitiesSql,
  type CommunityRaw,
} from "@/lib/units-by-age-communities";
import {
  BUILDING_GAME_IDS,
  nationLabels,
  resetUnitsByAgeCommunitiesCacheForTests,
  unitsByAgeCommunities,
} from "@/lib/units-by-age-communities-server";
import { StatsView, unitsAvgLabel } from "@/app/stats/stats-view";
import { buildSeasonAverages } from "@/lib/season-averages";
import { LocaleProvider } from "@/components/i18n";
import { formattersFor } from "@/lib/intl-cache";

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort())
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint"))
      if (sql.trim()) db.exec(sql);
}

let calls = 0;
function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
      calls++;
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async all<T>() {
          return { results: db.prepare(sql).all(...(args as never[])) as T[] };
        },
      };
      return stmt;
    },
  };
}

let sqlite: DatabaseSync;

type Entry = [string, string, unknown];
interface G {
  code: string;
  player: string;
  bn?: number | null;
  ln?: number | null;
  ua: Entry[] | string;
  season?: string;
  category?: "big" | "solo";
}

function insert(g: G) {
  sqlite
    .prepare(
      `INSERT INTO replay_player_games (code, season, category, player_name, started_at, bronze_nation, last_nation, units_by_age)
       VALUES (?, ?, ?, ?, '2026-12-01T10:00:00.000Z', ?, ?, ?)`,
    )
    .run(
      g.code,
      g.season ?? "2026-12",
      g.category ?? "big",
      g.player,
      g.bn ?? null,
      g.ln ?? null,
      typeof g.ua === "string" ? g.ua : JSON.stringify(g.ua),
    );
}

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  envStub.DB = d1(sqlite);
  envStub.BUCKET = {};
  calls = 0;
  resetUnitsByAgeCommunitiesCacheForTests();
});

const HOUSE = "WarSelection/1/house";

/** 10 Europe (bronze) → Allemagne (12) ; 10 Asie → Chine (15), 2 Asie
 *  restés au bronze (ln 3), + bruit. */
function seed() {
  for (let i = 0; i < 10; i++) {
    insert({
      code: `E${i}`,
      player: "Eu",
      bn: 2,
      ln: 12,
      ua: [
        ["stone", "WarSelection/1/worker", 30],
        ["stone", HOUSE, 50], // bâtiment : exclu
        ["bronze", "WarSelection/2/e/archer", 40],
        ["bronze", "WarSelection/2/e/legioneer", 20],
        ["iron", "WarSelection/3/ew/knight", 10],
        ["industrial1", "WarSelection/4/ger/rifleman", 5],
      ],
    });
    insert({
      code: `E${i}`,
      player: "As",
      bn: 3,
      ln: 15,
      ua: [
        ["stone", "WarSelection/1/worker", 20],
        ["bronze", "WarSelection/2/a/archer", 30],
        // aucune unité du fer : vrai zéro pour l'âge du fer
        ["industrial1", "WarSelection/4/chn/militia", 100],
        ["industrial2", "WarSelection/5/worker", 7],
      ],
    });
  }
  // Asie restée au bronze : compte au bronze, pas au fer (ln 3).
  for (let i = 0; i < 2; i++)
    insert({ code: `A${i}`, player: "Low", bn: 3, ln: 3, ua: [["bronze", "WarSelection/2/a/archer", 10]] });
}

describe("agrégat SQL (D1 réel)", () => {
  it("moyennes par âge × communauté, bâtiments exclus, vrais zéros", async () => {
    seed();
    const v = (await unitsByAgeCommunities("2026-12", "all"))!;
    const age = (b: string) => v.ages.find((a) => a.bucket === b)!;
    // Pierre : 22 participations, (10×30 + 10×20 + 2×0) / 22 — maison exclue.
    expect(age("stone").rows).toHaveLength(1);
    expect(age("stone").rows[0]).toMatchObject({ nation: 0, games: 22, state: "ok", labels: null });
    expect(age("stone").rows[0].value).toBeCloseTo(500 / 22, 6);
    // Bronze : Europe 60, Asie (10×30 + 2×10) / 12.
    const bronze = age("bronze");
    expect(bronze.basis).toBe("bronze");
    expect(bronze.rows.map((r) => [r.nation, r.games])).toEqual([
      [2, 10],
      [3, 12],
    ]);
    expect(bronze.rows[0].value).toBe(60);
    expect(bronze.rows[1].value).toBeCloseTo(320 / 12, 6);
    expect(bronze.games).toBe(22);
    // Fer par nation finale : Allemagne 10, Chine 0 (mesuré, vrai zéro) ;
    // les 2 joueurs ln = 3 n'apparaissent pas.
    expect(age("iron").rows.map((r) => [r.nation, r.value])).toEqual([
      [12, 10],
      [15, 0],
    ]);
    // Industriel I : Chine 100 devant Allemagne 5.
    expect(age("industrial1").rows.map((r) => [r.nation, r.value])).toEqual([
      [15, 100],
      [12, 5],
    ]);
    expect(age("industrial2").rows.map((r) => [r.nation, r.value])).toEqual([
      [15, 7],
      [12, 0],
    ]);
    // Libellés officiels du dataset dans les trois locales.
    expect(bronze.rows[0].labels).toEqual({ en: "Europe", fr: "Europe", zh: "欧洲" });
    expect(age("industrial1").rows[0].labels?.fr).toBe("Chine");
  });

  it("entrée invalide ⇒ participation écartée en entier ; v1 ([]) et JSON cassé écartés", async () => {
    for (let i = 0; i < 10; i++)
      insert({ code: `C${i}`, player: "Ok", bn: 2, ln: 4, ua: [["bronze", "WarSelection/2/e/archer", 10]] });
    insert({
      code: "X1",
      player: "Bad",
      bn: 2,
      ln: 4,
      ua: [
        ["bronze", "WarSelection/2/e/archer", 999],
        ["iron", "WarSelection/3/ew/knight", "beaucoup"],
      ],
    });
    insert({ code: "X2", player: "Neg", bn: 2, ln: 4, ua: [["bronze", "WarSelection/2/e/archer", -5]] });
    insert({ code: "X3", player: "V1", bn: 2, ln: 4, ua: "[]" });
    insert({ code: "X4", player: "Broken", bn: 2, ln: 4, ua: "[[\"bronze\"," });
    const v = (await unitsByAgeCommunities("2026-12", "all"))!;
    const bronze = v.ages.find((a) => a.bucket === "bronze")!;
    expect(bronze.rows).toEqual([expect.objectContaining({ nation: 2, games: 10, value: 10 })]);
    expect(v.ages.find((a) => a.bucket === "stone")!.rows[0].games).toBe(10);
  });

  it("filtre de mode et de saison ; bindings numérotés", async () => {
    seed();
    insert({ code: "S1", player: "Solo", bn: 2, ln: 12, category: "solo", ua: [["bronze", "WarSelection/2/e/archer", 1]] });
    insert({ code: "N1", player: "Nov", bn: 2, ln: 12, season: "2026-11", ua: [["bronze", "WarSelection/2/e/archer", 1]] });
    const solo = (await unitsByAgeCommunities("2026-12", "solo"))!;
    expect(solo.ages.find((a) => a.bucket === "bronze")!.rows).toEqual([
      expect.objectContaining({ nation: 2, games: 1, state: "few", value: null }),
    ]);
    const big = (await unitsByAgeCommunities("2026-12", "big"))!;
    expect(big.ages.find((a) => a.bucket === "bronze")!.games).toBe(22);
    expect(unitsByAgeCommunitiesSql("all")).not.toContain("?3");
    expect(unitsByAgeCommunitiesSql("big")).toContain("g.category = ?3");
    expect(unitsByAgeCommunitiesBindings("2026-12", "big", ["a"])).toEqual(["2026-12", '["a"]', "big"]);
  });

  it("panne D1 → null ; mémoïsation par saison × mode", async () => {
    seed();
    await unitsByAgeCommunities("2026-12", "all");
    await unitsByAgeCommunities("2026-12", "all");
    expect(calls).toBe(1);
    resetUnitsByAgeCommunitiesCacheForTests();
    envStub.DB = {
      prepare() {
        throw new Error("D1 down");
      },
    };
    await expect(unitsByAgeCommunities("2026-12", "all")).resolves.toBeNull();
  });

  it("liste des bâtiments : ids complets, maisons incluses, unités exclues", () => {
    expect(BUILDING_GAME_IDS).toContain(HOUSE);
    expect(BUILDING_GAME_IDS).not.toContain("WarSelection/1/worker");
    expect(BUILDING_GAME_IDS.every((id) => id.startsWith("WarSelection/"))).toBe(true);
    expect(nationLabels(9999)).toBeNull();
  });
});

describe("modèle pur", () => {
  const resolve = { labels: () => null, icon: (b: string) => `/i/${b}.png` };

  it("tri : publiées décroissantes, puis échantillons faibles ; lignes sales ignorées", () => {
    const raw: CommunityRaw[] = [
      { bucket: "iron", nation: 4, games: 20, units: 400 },
      { bucket: "iron", nation: 5, games: 10, units: 500 },
      { bucket: "iron", nation: 6, games: 3, units: 900 },
      { bucket: "iron", nation: 7, games: 5, units: 10 },
      { bucket: "iron", nation: 2, games: 50, units: 1 }, // hors bornes pour le fer
      { bucket: "bronze", nation: 9, games: 50, units: 1 }, // hors bornes pour le bronze
      { bucket: "mars", nation: 4, games: 50, units: 1 },
      { bucket: "iron", nation: 8, games: Number.NaN, units: 1 },
      { bucket: "iron", nation: 9, games: 12, units: -1 },
      { bucket: "iron", nation: 10, games: 0, units: 0 },
    ];
    const v = buildUnitsByAgeCommunities("2026-12", "all", raw, resolve);
    const iron = v.ages.find((a) => a.bucket === "iron")!;
    expect(iron.rows.map((r) => [r.nation, r.state, r.value])).toEqual([
      [5, "ok", 50],
      [4, "ok", 20],
      [7, "few", null],
      [6, "few", null],
    ]);
    expect(iron.rows[0].labels).toEqual({ en: "#5", fr: "#5", zh: "#5" });
    expect(iron.icon).toBe("/i/iron.png");
    expect(v.ages.find((a) => a.bucket === "bronze")!.rows).toEqual([]);
    expect(v.ages.map((a) => a.bucket)).toEqual(["stone", "bronze", "iron", "industrial1", "industrial2"]);
    expect(buildUnitsByAgeCommunities("2026-12", "all", null, resolve).ages.every((a) => a.rows.length === 0)).toBe(true);
  });

  it("libellés et format (1 décimale < 100)", () => {
    const l = { en: "Asia", fr: "Asie", zh: "亚洲" };
    expect(communityLabel(l, "fr")).toBe("Asie");
    expect(communityLabel(l, "zh")).toBe("亚洲");
    expect(communityLabel(l, "de")).toBe("Asia");
    const f = formattersFor("fr");
    expect(unitsAvgLabel(61.43, f)).toBe("61,4");
    expect(unitsAvgLabel(815.2, f)).toBe("815");
    expect(unitsAvgLabel(0, f)).toBe("0");
  });
});

type Loc = "en" | "fr" | "zh";
const render = (locale: Loc, props: Parameters<typeof StatsView>[0]) =>
  renderToString(
    createElement(
      LocaleProvider as (p: { initial: Loc }) => ReturnType<typeof LocaleProvider>,
      { initial: locale },
      createElement(StatsView, props),
    ),
  ).replace(/[  ]/g, " ");

describe("rendu du bloc", () => {
  const averages = buildSeasonAverages("2026-12", "all", { rows_n: 22, matches: 12, players: 3 }, null);
  const base = { seasons: ["2026-12"], season: "2026-12", category: "all" as const, averages };

  it("fr : titre, classement, meneur, note de méthode, <details> au-delà de 5", async () => {
    seed();
    // 6 nations industrielles de plus pour le repli <details>.
    for (const ln of [9, 10, 11, 13, 14, 16])
      for (let i = 0; i < 10; i++)
        insert({ code: `I${ln}-${i}`, player: `P${ln}`, bn: null, ln, ua: [["industrial1", "WarSelection/4/x/rifle", ln]] });
    const communities = await unitsByAgeCommunities("2026-12", "all");
    const html = render("fr", { ...base, communities });
    expect(html).toContain("Unités par âge &amp; communautés");
    expect(html).toContain("Âge du bronze");
    expect(html).toContain("Par nation de l&#x27;âge du bronze");
    expect(html).toContain("Par nation finale (approximation)");
    expect(html).toContain("Tous les joueurs");
    expect(html).toContain("Europe fabrique le plus : ≈ 60,0 unités par partie");
    expect(html).toMatch(/data-nation="2" data-state="ok" data-leader="true"/);
    expect(html).toContain("≈ 26,7");
    expect(html).toContain("12 parties");
    expect(html).toContain("Voir 3 autres communautés");
    expect(html).toContain("<details");
    // Vrai zéro : « 0 » et barre vide (pas de barre minimale trompeuse).
    expect(html).toMatch(/data-nation="9" data-state="ok"><span[^>]*>2<\/span><span class="st-rank-name">Grande Bretagne<\/span><span class="st-rank-value ds-num">≈ 0<\/span><span class="st-rank-bar" aria-hidden="true"><span style="width:0%">/);
    expect(html).toContain("nation FINALE du joueur");
    expect(html).not.toMatch(/stats\.communities\./);
  });

  it("en / zh traduits ; panne → repli local ; absent → bloc non rendu", async () => {
    seed();
    const communities = await unitsByAgeCommunities("2026-12", "all");
    const en = render("en", { ...base, communities });
    expect(en).toContain("Units by age &amp; communities");
    expect(en).toContain("Europe builds the most: ≈ 60.0 units per game");
    expect(en).toContain("By final nation (approximation)");
    const zh = render("zh", { ...base, communities });
    expect(zh).toContain("各时代单位与阵营");
    expect(zh).toContain("欧洲");
    expect(zh).toContain("中国");
    for (const html of [en, zh]) expect(html).not.toMatch(/stats\.communities\./);
    const down = render("fr", { ...base, communities: null });
    expect(down).toContain("Les unités par âge sont momentanément indisponibles.");
    expect(down).not.toContain("st-age\"");
    const absent = render("fr", base);
    expect(absent).not.toContain("st-communities");
  });
});

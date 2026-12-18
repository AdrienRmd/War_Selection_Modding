import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Totaux de carrière du profil joueur (mission 09/12/2026, migration 0023).
// - fonctions pures : modèle de vue, parts de ressources, formats k/M ;
// - digest : champs ke/kb/el (destructions ENNEMIES, crédits d'élimination)
//   sur des replays RÉELS quand les fixtures VPS sont présentes ;
// - D1 = VRAI SQLite en mémoire avec TOUTES les migrations drizzle : écriture
//   du registre à la publication (applyReplayStats), backfill rétroactif
//   idempotent de 0023 depuis les digests stockés, requête d'agrégat.

const { envStub } = vi.hoisted(() => ({ envStub: {} as Record<string, unknown> }));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn() }));

import {
  CAREER_COVERAGE_MIN,
  buildCareerTotals,
  careerCoverageState,
  careerTotalShown,
  compactCount,
  eliminationsLabel,
  resourceShares,
  type CareerTotalsRaw,
} from "@/lib/career-totals";
import { CAREER_TOTALS_SQL, playerCareerTotals } from "@/lib/player-career-totals";
import { applyReplayStats, careerLedgerValues, cleanDigest } from "@/lib/replay-stats";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { buildGameContext } from "@/lib/replay/context";
import {
  DIGEST_CAREER_BOUNDS,
  DIGEST_CAREER_FIELDS,
  DIGEST_V4_FIELDS,
  buildReplayDigest,
  careerFieldsOf,
  enemyKillTally,
  leftGameFlagsOf,
  type DigestPlayer,
  type ReplayDigest,
} from "@/lib/replay/digest";
import { ReplayInfoParser } from "@/lib/replay/parser";
import { isReplaySuccess, type Player, type ReplayParseSuccess } from "@/lib/replay/structure";

/* ------------------------------------------------------------------ */
/* Pures                                                               */

const RAW: CareerTotalsRaw = {
  games: 12,
  kills: 3400,
  k_games: 9,
  res_games: 8,
  res_food: 100_000,
  res_wood: 60_000,
  res_iron: 40_000,
  rs_games: 8,
  researches: 170,
  built_games: 3,
  units_built: 900,
  buildings_built: 210,
  ke_games: 2,
  enemy_units_killed: 450,
  kb_games: 2,
  buildings_destroyed: 31,
  el_games: 2,
  eliminations_x100: 340,
};

describe("buildCareerTotals", () => {
  it("somme, couverture par métrique et crédits /100", () => {
    const t = buildCareerTotals(RAW);
    expect(t.games).toBe(12);
    expect(t.resources).toEqual({ value: 200_000, games: 8, food: 100_000, wood: 60_000, iron: 40_000 });
    expect(t.researches).toEqual({ value: 170, games: 8 });
    expect(t.unitsBuilt).toEqual({ value: 900, games: 3, buildings: 210 });
    // k : décompte du jeu, sur les parties dont le replay détaille les tués.
    expect(t.unitsKilled).toEqual({ value: 3400, games: 9 });
    expect(t.enemyUnitsKilled).toEqual({ value: 450, games: 2 });
    expect(t.buildingsDestroyed).toEqual({ value: 31, games: 2 });
    expect(t.eliminations).toEqual({ value: 3.4, games: 2 });
  });

  it("agrégat vide / NULL / valeurs sales → zéros, jamais NaN", () => {
    for (const raw of [null, { games: 0 } as unknown as CareerTotalsRaw]) {
      const t = buildCareerTotals(raw);
      expect(t.games).toBe(0);
      expect(t.resources.value).toBe(0);
      expect(t.eliminations.value).toBe(0);
    }
    const dirty = buildCareerTotals({ ...RAW, res_food: null, res_wood: Number.NaN, researches: -4 });
    expect(dirty.resources.value).toBe(40_000);
    expect(dirty.researches.value).toBe(0);
  });
});

describe("careerCoverageState — seuil d'affichage (10/12/2026)", () => {
  it("seuil par défaut = 50 % des parties", () => {
    expect(CAREER_COVERAGE_MIN).toBe(0.5);
  });
  it("0 / rare / partielle / complète", () => {
    expect(careerCoverageState({ games: 0 }, 140)).toBe("none");
    // Incident réel : « Troupes créées 197 » mesuré sur 1 partie sur 140.
    expect(careerCoverageState({ games: 1 }, 140)).toBe("rare");
    expect(careerCoverageState({ games: 69 }, 140)).toBe("rare");
    expect(careerCoverageState({ games: 70 }, 140)).toBe("partial");
    expect(careerCoverageState({ games: 139 }, 140)).toBe("partial");
    expect(careerCoverageState({ games: 140 }, 140)).toBe("full");
  });
  it("entrées dégénérées : jamais de total affiché à tort", () => {
    expect(careerCoverageState({ games: 5 }, 0)).toBe("none");
    expect(careerCoverageState({ games: Number.NaN }, 10)).toBe("none");
    expect(careerCoverageState({ games: 12 }, 10)).toBe("full"); // incohérence bornée
    expect(careerCoverageState({ games: 3 }, 10, 0.2)).toBe("partial"); // seuil paramétrable
  });
  it("total affiché seulement pour partial/full", () => {
    expect(careerTotalShown("none")).toBe(false);
    expect(careerTotalShown("rare")).toBe(false);
    expect(careerTotalShown("partial")).toBe(true);
    expect(careerTotalShown("full")).toBe(true);
  });
  it("profil réel de l'incident (140 parties) → états attendus par métrique", () => {
    const t = buildCareerTotals({
      ...RAW,
      games: 140,
      k_games: 60,
      res_games: 139,
      rs_games: 140,
      built_games: 1,
      units_built: 197,
      ke_games: 1,
      kb_games: 0,
      buildings_destroyed: null,
      el_games: 1,
    });
    const s = (m: { games: number }) => careerCoverageState(m, t.games);
    expect(s(t.resources)).toBe("partial");
    expect(s(t.researches)).toBe("full");
    expect(s(t.unitsBuilt)).toBe("rare"); // plus de « 197 » trompeur
    expect(s(t.unitsKilled)).toBe("rare");
    expect(s(t.enemyUnitsKilled)).toBe("rare");
    expect(s(t.buildingsDestroyed)).toBe("none");
    expect(s(t.eliminations)).toBe("rare");
  });
});

describe("resourceShares", () => {
  it("parts entières dont la somme fait exactement 100", () => {
    expect(resourceShares(100_000, 60_000, 40_000)).toEqual([50, 30, 20]);
    for (const [a, b, c] of [
      [1, 1, 1],
      [2, 1, 1],
      [997, 2, 1],
      [123_457, 98_765, 4_321],
    ]) {
      const s = resourceShares(a, b, c);
      expect(s[0] + s[1] + s[2]).toBe(100);
    }
    expect(resourceShares(1, 1, 1)).toEqual([34, 33, 33]);
  });
  it("total nul ou négatif → [0, 0, 0]", () => {
    expect(resourceShares(0, 0, 0)).toEqual([0, 0, 0]);
    expect(resourceShares(-5, 0, 0)).toEqual([0, 0, 0]);
  });
});

describe("formats k/M", () => {
  const plain = (s: string) => s.replace(/[  ]/g, " ");
  it("exact sous 10 000, compact au-delà (fr/en/zh)", () => {
    expect(plain(compactCount(9876, "fr"))).toBe("9 876");
    expect(plain(compactCount(153_255, "fr"))).toBe("153,3 k");
    expect(plain(compactCount(1_234_567, "fr"))).toBe("1,2 M");
    expect(compactCount(153_255, "en")).toBe("153.3K");
    expect(compactCount(1_234_567, "en")).toBe("1.2M");
    expect(compactCount(153_255, "zh")).toBe("15.3万");
    expect(compactCount(Number.NaN, "en")).toBe("0");
  });
  it("éliminations : une décimale si fractionnaire et < 100", () => {
    expect(eliminationsLabel(3.4, "fr")).toBe("3,4");
    expect(eliminationsLabel(3.04, "en")).toBe("3");
    expect(eliminationsLabel(7, "en")).toBe("7");
    expect(eliminationsLabel(123.6, "en")).toBe("124");
    expect(eliminationsLabel(-1, "en")).toBe("0");
  });
});

describe("careerLedgerValues", () => {
  it("ordre SQL de la migration 0023 + 0030, NULL = non mesuré", () => {
    const p: DigestPlayer = { n: "a", w: 1, m: 0, k: 5, l: 2, rf: 1, rw: 2, ri: 3, rs: 4, c: 5, b: 6, ke: 7, kb: 8, el: 950, lg: 1 };
    expect(careerLedgerValues(p)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 950, 1]);
    expect(careerLedgerValues({ n: "v3", w: 0, m: 0, k: 9, l: 1 })).toEqual(Array(10).fill(null));
    // Départ volontaire (mission B 11/12) : 0 = mesuré sans départ, absent
    // = NULL (timeline de survie absente). Hors bornes (ex. 7) : écarté en
    // AMONT par cleanDigest (miroir DIGEST_CAREER_BOUNDS.lg = [0, 1], testé
    // plus bas) — careerLedgerValues ne fait que mapper.
    expect(careerLedgerValues({ ...p, lg: 0 }).at(-1)).toBe(0);
    // Ancien digest v4 : c = b = 0 (table de création vide) = non mesuré.
    expect(careerLedgerValues({ ...p, c: 0, b: 0 }).slice(4, 6)).toEqual([null, null]);
    expect(careerLedgerValues({ ...p, c: 0, b: 3 }).slice(4, 6)).toEqual([0, 3]);
  });
});

/* ------------------------------------------------------------------ */
/* Digest : destructions ennemies & éliminations                      */

describe("cleanDigest — champs de carrière", () => {
  const base = { startedAt: 1_765_000_000, durationS: 900 };
  it("conserve ke/kb/el/lg dans les bornes, ignore le reste sans 400", () => {
    const out = cleanDigest({
      ...base,
      players: [
        { n: "ok", w: 1, m: 0, k: 10, l: 2, ke: 8, kb: 3, el: 150, lg: 1 },
        { n: "zero", w: 0, m: 0, k: 1, l: 9, lg: 0 },
        { n: "bad", w: 0, m: 0, k: 1, l: 9, ke: -1, kb: 1.5, el: 99_999, lg: 7 },
      ],
    })!;
    expect(out.players[0]).toMatchObject({ ke: 8, kb: 3, el: 150, lg: 1 });
    expect(out.players[1]).toMatchObject({ lg: 0 });
    for (const f of DIGEST_CAREER_FIELDS) expect(out.players[2][f]).toBeUndefined();
  });
  it("ensemble séparé : les champs v4 (benchmarks/note) sont inchangés", () => {
    for (const f of DIGEST_CAREER_FIELDS) expect(DIGEST_V4_FIELDS as readonly string[]).not.toContain(f);
    expect(DIGEST_CAREER_BOUNDS.el).toEqual([0, 3200]);
  });
});

/** Joueur minimal pour enemyKillTally. */
const mk = (id: number, team: number, killed?: Player["unitsKilledByFaction"]): Player =>
  ({
    id,
    factionId: id + 10,
    nickname: `p${id}`,
    team,
    isWinner: false,
    unitsKilledByFaction: killed,
    unitsKilledOn: !!killed,
  }) as unknown as Player;

describe("leftGameFlagsOf (synthétique — mission B 11/12)", () => {
  const player = (id: number, nickname: string) =>
    ({ id, nickname, survivalOn: true, isDead: true, survivalTime: 60_000 }) as unknown as Player;
  const analysis = (events: Array<Record<string, unknown>>) =>
    ({
      teams: [
        {
          side: 0,
          players: [
            { player: player(1, "Leaver") },
            { player: player(2, "Stayer") },
          ],
        },
      ],
      events,
    }) as unknown as ReturnType<typeof buildReplayAnalysis>;
  const result = (survival: boolean) =>
    ({
      players: [
        { id: 1, nickname: "Leaver", survivalOn: survival },
        { id: 2, nickname: "Stayer", survivalOn: survival },
      ],
    }) as unknown as ReplayParseSuccess;

  it("départ détecté : événement elimination.leftGame → 1, les autres → 0", () => {
    const flags = leftGameFlagsOf(
      result(true),
      analysis([
        { kind: "elimination", elimination: { victim: "Leaver", leftGame: true } },
        { kind: "elimination", elimination: { victim: "Stayer", leftGame: false } },
        { kind: "swing" },
      ]),
    )!;
    expect(flags.get("Leaver")).toBe(1);
    expect(flags.get("Stayer")).toBe(0);
  });

  it("aucun événement mais survie mesurée → tous à 0 (mesuré, pas de départ)", () => {
    const flags = leftGameFlagsOf(result(true), analysis([]))!;
    expect(flags.get("Leaver")).toBe(0);
    expect(flags.get("Stayer")).toBe(0);
  });

  it("timeline de survie absente → null (non mesuré, jamais de 0 inventé)", () => {
    expect(leftGameFlagsOf(result(false), analysis([]))).toBeNull();
  });
});

describe("enemyKillTally (synthétique)", () => {
  it("ennemis seulement : alliés, soi-même, faction inconnue et faune exclus ; bâtiments à part", async () => {
    const { unitGroupOf } = await import("@/lib/replay/unit-groups");
    const BUILDING = "WarSelection/1/barracks";
    const TROOP = "WarSelection/1/warrior";
    const WORKER = "WarSelection/1/worker";
    const FAUNA = "WarSelection/animals/deer";
    expect([BUILDING, TROOP, WORKER, FAUNA].map(unitGroupOf)).toEqual(["buildings", "melee", "eco", "fauna"]);
    const units = (list: Array<[string, number]>) =>
      new Map([["cat", list.map(([id, number]) => ({ id, number }))]]);
    const killer = mk(0, 0, [
      { factionId: 11, name: "ally", units: units([[TROOP, 50]]) }, // allié (équipe 0)
      { factionId: 10, name: "self", units: units([[TROOP, 7]]) }, // soi-même
      { factionId: 12, name: "enemy", units: units([[TROOP, 20], [WORKER, 5], [BUILDING, 4], [FAUNA, 9]]) },
      { factionId: 99, name: "gaia", units: units([[TROOP, 3]]) }, // faction hors joueurs
    ]);
    const result = { players: [killer, mk(1, 0), mk(2, 1)] } as unknown as ReplayParseSuccess;
    expect(enemyKillTally(result, killer)).toEqual({ troops: 25, buildings: 4 });
  });
});

const DATASETS = "/home/ubuntu/War-Selection/datasets";
const REPLAYS_DIR = join(DATASETS, "replays");
const latestDataset = existsSync(DATASETS)
  ? readdirSync(DATASETS)
      .filter((d) => /^ds-\d{8}T\d{6}-/.test(d) && existsSync(join(DATASETS, d, "content", "context.json")))
      .sort()
      .at(-1)
  : undefined;
const loaded: Array<{ code: string; result: ReplayParseSuccess; digest: ReplayDigest }> = [];
const LEGACY_UNIT_IDS = JSON.parse(
  readFileSync(join(__dirname, "..", "public", "legacy-ids.json"), "utf8"),
).units as Record<string, string>;
if (latestDataset && existsSync(REPLAYS_DIR)) {
  const context = buildGameContext(
    JSON.parse(readFileSync(join(DATASETS, latestDataset, "content", "context.json"), "utf8")),
  );
  for (const file of readdirSync(REPLAYS_DIR).filter((f) => /^(wsva|replay)-[A-Za-z0-9]{11}\.json$/.test(f)).sort()) {
    const code = file.replace(/^(wsva|replay)-/, "").replace(/\.json$/, "");
    // Même moteur que la récolte (10/12/2026) : mapping legacy fourni pour
    // les replays sans section 7.
    const result = new ReplayInfoParser(context, code, LEGACY_UNIT_IDS).parse(
      JSON.parse(readFileSync(join(REPLAYS_DIR, file), "utf8")),
    );
    if (!isReplaySuccess(result)) continue;
    loaded.push({ code, result, digest: buildReplayDigest(result, buildReplayAnalysis(result)) });
  }
}
const real = loaded.length > 0 ? describe : describe.skip;

real("digest réel — champs de carrière", () => {
  it("ke + kb ≤ k (k compte aussi faune, alliés, soi-même) ; bornes respectées", () => {
    for (const { code, digest } of loaded) {
      for (const p of digest.players) {
        expect(p.ke, `${code}/${p.n}`).toBeTypeOf("number");
        expect(p.kb, `${code}/${p.n}`).toBeTypeOf("number");
        expect(p.ke! + p.kb!, `${code}/${p.n}`).toBeLessThanOrEqual(p.k);
        for (const f of DIGEST_CAREER_FIELDS) {
          const [min, max] = DIGEST_CAREER_BOUNDS[f];
          if (p[f] === undefined) continue;
          expect(p[f]).toBeGreaterThanOrEqual(min);
          expect(p[f]).toBeLessThanOrEqual(max);
        }
      }
    }
  });
  it("crédits d'élimination : Σ el ≈ 100 × victimes mortes touchées par un ennemi", () => {
    for (const { code, result, digest } of loaded) {
      const total = digest.players.reduce((s, p) => s + (p.el ?? 0), 0);
      const dead = result.players.filter((p) => p.isDead === true && (p.survivalTime ?? 0) > 0).length;
      expect(total, code).toBeLessThanOrEqual(dead * 100 + digest.players.length); // arrondis
      if (dead > 0) expect(total, code).toBeGreaterThan(0);
    }
  });
  it("passe cleanDigest à l'identique (contrat de récolte)", () => {
    for (const { digest } of loaded) {
      const out = cleanDigest(JSON.parse(JSON.stringify(digest)))!;
      out.players.forEach((p, i) => {
        for (const f of DIGEST_CAREER_FIELDS) expect(p[f]).toBe(digest.players[i][f]);
      });
    }
  });
  it("départs volontaires : lg défini (0/1) sur les replays mesurés et cohérent avec deserter/ghost", () => {
    for (const { code, result, digest } of loaded) {
      const survival = result.players.some((p) => p.survivalOn);
      for (const p of digest.players) {
        if (!survival) continue;
        expect(p.lg, `${code}/${p.n}`).toBeDefined();
        expect([0, 1], `${code}/${p.n}`).toContain(p.lg);
        const md = p.md ?? [];
        const medalLeft = md.includes("deserter") || md.includes("ghost");
        expect(Boolean(p.lg), `${code}/${p.n}`).toBe(medalLeft);
      }
    }
  });
  it("replay sans matrice tués/perdus → champs omis (jamais de 0 inventé)", () => {
    const { result } = loaded[0];
    const stripped = {
      ...result,
      players: result.players.map((p) => ({ ...p, unitsKilledOn: false, unitsKilledByFaction: undefined })),
    } as ReplayParseSuccess;
    expect(careerFieldsOf(stripped).size).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* D1 réel : registre, backfill 0023, agrégat                          */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

/** Instruction de backfill de 0023 (dernière instruction du fichier). */
const BACKFILL_SQL = readFileSync(join(process.cwd(), "drizzle", "0023_career_totals.sql"), "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter(Boolean)
  .at(-1)!;

function d1(db: DatabaseSync) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        args = values.map((v) => (v === undefined ? null : v));
        return stmt;
      },
      async first<T>() {
        return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
      },
      async all<T>() {
        return { results: db.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        const r = db.prepare(sql).run(...(args as never[]));
        return { meta: { changes: Number(r.changes) } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(statements: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
      db.exec("BEGIN");
      try {
        for (const s of statements) await s.run();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

let sqlite: DatabaseSync;

function insertResult(code: string, digest: unknown, startedAt = "2026-12-01T10:00:00.000Z") {
  sqlite
    .prepare(
      `INSERT INTO replay_results (code, season, category, started_at, duration_s, mode_key, team_size, region, map_code, data, updated_at, aggregated_at)
       VALUES (?, '2026-12', 'big', ?, 900, 'm', 3, NULL, NULL, ?, ?, NULL)`,
    )
    .run(code, startedAt, JSON.stringify(digest), startedAt);
}

const V4_ALICE = { n: "Alice", w: 1, m: 1, k: 300, l: 120, rf: 50_000, rw: 30_000, ri: 20_000, c: 400, b: 90, rs: 25 };

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
  });
});

describe("registre + agrégat (D1 réel)", () => {
  it("applyReplayStats écrit les colonnes ; v3 → NULL ; agrégat honnête par couverture", async () => {
    insertResult("CODEV5AAAAA", {
      startedAt: null,
      durationS: 900,
      players: [{ ...V4_ALICE, ke: 250, kb: 12, el: 150 }, { n: "Bob", w: 0, m: 0, k: 10, l: 200 }],
      v: 4,
    });
    insertResult("CODEV3AAAAA", { startedAt: null, durationS: 600, players: [{ n: "Alice", w: 0, m: 0, k: 40, l: 30 }] });
    // Replay sans matrice tués/perdus : k = l = 0 → hors couverture des tués.
    insertResult("CODENOKILLA", { startedAt: null, durationS: 600, players: [{ n: "Alice", w: 0, m: 0, k: 0, l: 0 }] });
    await applyReplayStats("CODEV5AAAAA");
    await applyReplayStats("CODEV3AAAAA");
    await applyReplayStats("CODENOKILLA");
    const rows = sqlite
      .prepare("SELECT code, res_food, researches, enemy_units_killed, eliminations_x100 FROM replay_player_games WHERE player_name = 'Alice' AND code != 'CODENOKILLA' ORDER BY code")
      .all();
    expect(rows).toEqual([
      { code: "CODEV3AAAAA", res_food: null, researches: null, enemy_units_killed: null, eliminations_x100: null },
      { code: "CODEV5AAAAA", res_food: 50_000, researches: 25, enemy_units_killed: 250, eliminations_x100: 150 },
    ]);
    const t = await playerCareerTotals("Alice");
    expect(t).not.toBeNull();
    expect(t!.games).toBe(3);
    expect(t!.unitsKilled).toEqual({ value: 340, games: 2 });
    expect(t!.resources).toEqual({ value: 100_000, games: 1, food: 50_000, wood: 30_000, iron: 20_000 });
    expect(t!.unitsBuilt).toEqual({ value: 400, games: 1, buildings: 90 });
    expect(t!.buildingsDestroyed).toEqual({ value: 12, games: 1 });
    expect(t!.eliminations).toEqual({ value: 1.5, games: 1 });
    // Joueur inconnu : agrégat vide, pas d'erreur.
    expect((await playerCareerTotals("Personne"))!.games).toBe(0);
  });

  it("backfill 0023 : lignes antérieures remplies depuis le digest stocké, rejouable", async () => {
    insertResult("CODEOLDAAAA", { startedAt: null, durationS: 900, players: [V4_ALICE, { n: "Bob", w: 0, m: 0, k: 1, l: 1 }], v: 4 });
    await applyReplayStats("CODEOLDAAAA");
    // Simule une ligne écrite AVANT 0023 (colonnes vides).
    sqlite.exec(
      "UPDATE replay_player_games SET res_food = NULL, res_wood = NULL, res_iron = NULL, researches = NULL, units_built = NULL, buildings_built = NULL",
    );
    const read = () =>
      sqlite
        .prepare("SELECT player_name, res_food, res_wood, res_iron, researches, units_built, buildings_built, enemy_units_killed FROM replay_player_games ORDER BY player_name")
        .all();
    sqlite.exec(BACKFILL_SQL);
    const once = read();
    expect(once).toEqual([
      { player_name: "Alice", res_food: 50_000, res_wood: 30_000, res_iron: 20_000, researches: 25, units_built: 400, buildings_built: 90, enemy_units_killed: null },
      { player_name: "Bob", res_food: null, res_wood: null, res_iron: null, researches: null, units_built: null, buildings_built: null, enemy_units_killed: null },
    ]);
    sqlite.exec(BACKFILL_SQL); // idempotent
    expect(read()).toEqual(once);
    // Lot découpé (deploy/vps/apply-0023.sh) : même résultat.
    const chunked = BACKFILL_SQL.replace("WHERE json_valid(r.data)", "WHERE json_valid(r.data) AND r.rowid > 0 AND r.rowid <= 1000");
    expect(chunked).not.toBe(BACKFILL_SQL);
    sqlite.exec(chunked);
    expect(read()).toEqual(once);
  });

  it("backfill : c = b = 0 (ancien digest v4) → NULL, pas un faux 0", async () => {
    insertResult("CODEZEROAAA", { startedAt: null, durationS: 900, players: [{ ...V4_ALICE, c: 0, b: 0 }], v: 4 });
    sqlite
      .prepare(
        "INSERT INTO replay_player_games (code, season, category, player_name, started_at, units_built, buildings_built) VALUES ('CODEZEROAAA', '2026-12', 'big', 'Alice', '2026-12-01', 0, 0)",
      )
      .run();
    sqlite.exec(BACKFILL_SQL);
    expect(
      sqlite.prepare("SELECT units_built, buildings_built, researches FROM replay_player_games WHERE code = 'CODEZEROAAA'").get(),
    ).toEqual({ units_built: null, buildings_built: null, researches: 25 });
  });

  it("digest illisible : backfill sans erreur, lignes intactes", () => {
    sqlite
      .prepare(
        "INSERT INTO replay_player_games (code, season, category, player_name, started_at, res_food) VALUES ('BROKENAAAAA', '2026-12', 'big', 'Zed', '2026-12-01', 7)",
      )
      .run();
    insertResult("BROKENAAAAA", "x");
    sqlite.prepare("UPDATE replay_results SET data = '{not json' WHERE code = 'BROKENAAAAA'").run();
    sqlite.exec(BACKFILL_SQL);
    expect(sqlite.prepare("SELECT res_food FROM replay_player_games WHERE code = 'BROKENAAAAA'").get()).toEqual({ res_food: 7 });
  });

  it("requête d'agrégat servie par un index préfixé player_name (pas de scan)", () => {
    const plan = sqlite
      .prepare(`EXPLAIN QUERY PLAN ${CAREER_TOTALS_SQL}`)
      .all("Alice") as Array<{ detail: string }>;
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/USING INDEX idx_replay_player_games_(name|season|name_points) \(player_name=\?\)/);
  });
});

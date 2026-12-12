import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// Refonte M1 — calcul du digest v4 (buildReplayDigest) sur des REPLAYS
// RÉELS : contexte du dataset le plus récent (~/War-Selection/datasets/
// ds-*, lecture seule) + replays archivés (datasets/replays). Contrat de
// récolte : le digest v4 produit passe cleanDigest À L'IDENTIQUE (aucun
// champ rejeté), et un digest v3 (champs v4 retirés) reste accepté tel quel.
// Garde-fou hors VPS (données absentes) : les tests réels sont ignorés.

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn() }));

import { cleanDigest } from "@/lib/replay-stats";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { buildGameContext } from "@/lib/replay/context";
import {
  DIGEST_MAX_PLAYERS,
  DIGEST_V4_BOUNDS,
  DIGEST_V4_FIELDS,
  DIGEST_VERSION,
  buildReplayDigest,
  type ReplayDigest,
} from "@/lib/replay/digest";
import { ReplayInfoParser } from "@/lib/replay/parser";
import { buildExploits, rateMatch, toDigestRating } from "@/lib/replay/rating";
import { isReplaySuccess, type ReplayParseSuccess } from "@/lib/replay/structure";

const DATASETS = "/home/ubuntu/War-Selection/datasets";
const REPLAYS_DIR = join(DATASETS, "replays");
/** Dataset le plus récent (ds-AAAAMMJJTHHMMSS-… : tri lexical = chronologique). */
const latestDataset = existsSync(DATASETS)
  ? readdirSync(DATASETS)
      .filter((d) => /^ds-\d{8}T\d{6}-/.test(d) && existsSync(join(DATASETS, d, "content", "context.json")))
      .sort()
      .at(-1)
  : undefined;

interface Loaded {
  code: string;
  result: ReplayParseSuccess;
  analysis: ReturnType<typeof buildReplayAnalysis>;
  digest: ReplayDigest;
}

const loaded: Loaded[] = [];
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
    const analysis = buildReplayAnalysis(result);
    loaded.push({ code, result, analysis, digest: buildReplayDigest(result, analysis) });
  }
}
const real = loaded.length > 0 ? describe : describe.skip;
const byCode = (code: string) => loaded.find((l) => l.code === code);

/** Retire les champs v4 (forme d'un digest produit avant M1). */
function toV3(d: ReplayDigest): ReplayDigest {
  const rest: ReplayDigest = { ...d };
  delete rest.v;
  return {
    ...rest,
    players: d.players.map((p) => {
      const copy = { ...p };
      for (const f of DIGEST_V4_FIELDS) delete copy[f];
      return copy;
    }),
  };
}

real(`digest v4 sur replays réels (dataset ${latestDataset ?? "absent"})`, () => {
  it("charge au moins 4 replays réels (8v8, 6v6, …)", () => {
    expect(loaded.length).toBeGreaterThanOrEqual(4);
  });

  it("version 4 et champs v4 complets, entiers, dans DIGEST_V4_BOUNDS", () => {
    for (const { digest } of loaded) {
      expect(digest.v).toBe(DIGEST_VERSION);
      expect(digest.players.length).toBeGreaterThan(1);
      for (const p of digest.players) {
        for (const f of DIGEST_V4_FIELDS) {
          const value = p[f];
          expect(value, `${p.n}.${f}`).toBeTypeOf("number");
          expect(Number.isInteger(value)).toBe(true);
          const [min, max] = DIGEST_V4_BOUNDS[f];
          expect(value!).toBeGreaterThanOrEqual(min);
          expect(value!).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it("contrat serveur : chaque champ v4 et la version survivent à cleanDigest", () => {
    for (const { digest } of loaded) {
      const out = cleanDigest(JSON.parse(JSON.stringify(digest)))!;
      expect(out.v).toBe(DIGEST_VERSION);
      expect(out.players.map((p) => p.n)).toEqual(digest.players.map((p) => p.n));
      out.players.forEach((p, i) => {
        for (const f of DIGEST_V4_FIELDS) expect(p[f], `${p.n}.${f}`).toBe(digest.players[i][f]);
      });
      // idempotent : le digest stocké repasse à l'identique
      expect(cleanDigest(JSON.parse(JSON.stringify(out)))).toEqual(out);
    }
  });

  it("rétrocompat v3 STRICTE : v3 canonique = point fixe de cleanDigest, sans champ v4", () => {
    for (const { digest } of loaded) {
      const v3 = cleanDigest(JSON.parse(JSON.stringify(toV3(digest))))!;
      expect(v3.v).toBeUndefined();
      for (const p of v3.players) for (const f of DIGEST_V4_FIELDS) expect(p[f]).toBeUndefined();
      expect(cleanDigest(JSON.parse(JSON.stringify(v3)))).toEqual(v3);
      // retirer le v4 commute avec la validation : v3 = v4 stocké moins v4
      expect(toV3(cleanDigest(JSON.parse(JSON.stringify(digest)))!)).toEqual(v3);
      expect(rateMatch(v3).length).toBe(v3.players.length); // notable même en v3
    }
  });

  it("ressources = analyse (même source que « Master of Coin »), arrondies", () => {
    for (const { analysis, digest } of loaded) {
      for (const team of analysis.teams) {
        for (const pi of team.players) {
          const p = digest.players.find((x) => x.n === pi.player.nickname.slice(0, 40))!;
          expect(p.rf).toBe(Math.round(pi.resFood));
          expect(p.rw).toBe(Math.round(pi.resWood));
          expect(p.ri).toBe(Math.round(pi.resIron));
          expect(p.am).toBe(Math.round(pi.armyMax));
          expect(p.c! + p.b!).toBeLessThanOrEqual(pi.created); // faune/décor exclus
          expect(p.rs).toBe(pi.player.researches?.length);
        }
      }
    }
  });

  it("rt = note intra-partie (rateMatch) ×10, un seul niveau de POTM", () => {
    for (const { digest } of loaded) {
      const ratings = rateMatch(digest);
      ratings.forEach((r, i) => expect(digest.players[i].rt).toBe(toDigestRating(r.score!)));
      const best = Math.max(...ratings.map((r) => r.score!));
      expect(ratings.filter((r) => r.playerOfTheMatch).every((r) => r.score === best)).toBe(true);
      expect(ratings.some((r) => r.playerOfTheMatch)).toBe(true);
    }
  });

  it("valeurs épinglées (8v8 Jd894wx6so9, joueur Vzgo) — non-régression", () => {
    const m = byCode("Jd894wx6so9");
    expect(m).toBeDefined();
    const vzgo = m!.digest.players.find((p) => p.n === "Vzgo")!;
    expect(vzgo).toMatchObject({ k: 791, l: 477, rf: 118_881, rw: 112_666, ri: 41_106, c: 434, b: 90, rs: 15, am: 8059 });
  });

  it("exploits réels : valeur mesurée + rang, jamais de valeur absente du digest", () => {
    for (const { digest } of loaded) {
      for (const p of digest.players) {
        for (const e of buildExploits(p, digest)) {
          expect(e.value).toBeGreaterThan(0);
          expect(e.rank.scope).toBe("match");
          expect(e.rank.position).toBe(1);
          expect(e.rank.of).toBeGreaterThan(1);
        }
      }
    }
  });

  it("taille : 16 joueurs ≤ 24 Ko ⇒ 32 joueurs sous la limite /submit (49 152 o, digest v6 à 7 âges)", () => {
    for (const { digest } of loaded) {
      const bytes = new TextEncoder().encode(JSON.stringify(digest)).length;
      const perPlayer = bytes / digest.players.length;
      expect(bytes).toBeLessThan(24_576);
      expect(perPlayer * DIGEST_MAX_PLAYERS).toBeLessThan(49_152);
    }
  });

  it("sources absentes ⇒ champs OMIS, jamais 0 inventé (timeline / stats / recherches coupées)", () => {
    const { result, analysis } = loaded[0];
    const stripped: ReplayParseSuccess = {
      ...result,
      charts: [],
      players: result.players.map((p) => ({ ...p, unitsCreated: undefined, researchOn: false, researches: undefined })),
    };
    const d = buildReplayDigest(stripped, {
      ...analysis,
      teams: analysis.teams.map((t) => ({
        ...t,
        players: t.players.map((pi) => ({ ...pi, player: stripped.players[pi.player.id] })),
      })),
    });
    for (const p of d.players) {
      for (const f of ["rf", "rw", "ri", "c", "b", "rs", "am"] as const) expect(p[f], `${p.n}.${f}`).toBeUndefined();
      expect(p.rt).toBeTypeOf("number"); // note sur kills/K-D, toujours mesurés
    }
    const stored = cleanDigest(JSON.parse(JSON.stringify(d)))!;
    for (const p of stored.players) for (const f of ["rf", "rw", "ri", "c", "b", "rs", "am"] as const) expect(p[f]).toBeUndefined();
  });
});

describe("digest v4 — garde-fous sans données réelles", () => {
  it("DIGEST_VERSION = 6 (7 âges, 12/12/2026) et bornes v4 inchangées (signatures M0)", () => {
    // v5 = même schéma que v4 ; marque les digests dont le parseur résout
    // les ids d'unités (legacy + asset-…). v6 = unitsByAge à 7 âges — cible
    // de la reprise historique (v < 6).
    expect(DIGEST_VERSION).toBe(6);
    expect(DIGEST_V4_FIELDS).toEqual(["rf", "rw", "ri", "c", "b", "rs", "am", "rt"]);
    expect(DIGEST_V4_BOUNDS.rt).toEqual([0, 100]);
  });
});

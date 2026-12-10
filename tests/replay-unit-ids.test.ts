import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { buildGameContext } from "@/lib/replay/context";
import { DIGEST_VERSION, buildReplayDigest, type ReplayDigest } from "@/lib/replay/digest";
import { ReplayInfoParser, canonicalUnitId } from "@/lib/replay/parser";
import { isReplaySuccess } from "@/lib/replay/structure";

// Régression stats de carrière (10/12/2026) : le parseur du récolteur
// écartait TOUTES les unités (tués/perdus/créés vides → k=l=0, c/b/ke/kb/el
// absents) dans deux cas mesurés sur la base :
//  A. replays SANS section 7 (versions de jeu anciennes) : mapping legacy
//     non transmis par les scripts Node (le navigateur, lui, le charge) ;
//  B. replays du jeu ≥ 297 (déc. 2026) : section 7 en ids `asset-<hash>/…`
//     inconnus du contexte (`WarSelection/…`).
// Fixtures = vraies réponses de games-api (garde-fou hors VPS : test sauté).
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const LEGACY_PATH = join(__dirname, "..", "public", "legacy-ids.json");

/** Réponse games-api (forme minimale lue par les tests). */
type ApiFixture = { data: { extraData: Record<string, string | undefined> } };
const load = (code: string): ApiFixture | null => {
  const p = join(REPLAYS_DIR, `replay-${code}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
};
const context = existsSync(CONTEXT_PATH)
  ? buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")))
  : null;
const legacy = JSON.parse(readFileSync(LEGACY_PATH, "utf8")).units as Record<string, string>;

function digestOf(json: unknown, code: string, legacyIds?: Record<string, string>): ReplayDigest {
  const result = new ReplayInfoParser(context!, code, legacyIds).parse(json as object);
  expect(isReplaySuccess(result)).toBe(true);
  if (!isReplaySuccess(result)) throw new Error("parse");
  return buildReplayDigest(result, buildReplayAnalysis(result));
}

/** Matrice tués/perdus + création présentes pour tous les joueurs. */
function expectCombatMeasured(d: ReplayDigest) {
  expect(d.v).toBe(DIGEST_VERSION);
  expect(d.players.some((p) => p.k > 0)).toBe(true);
  for (const p of d.players) {
    expect(typeof p.ke).toBe("number");
    expect(typeof p.kb).toBe("number");
    expect(p.ke! + p.kb!).toBeLessThanOrEqual(p.k);
  }
  expect(d.players.filter((p) => typeof p.c === "number").length).toBeGreaterThan(0);
  expect(d.players.reduce((s, p) => s + (p.kb ?? 0), 0)).toBeGreaterThan(0);
}

describe("canonicalUnitId", () => {
  it("asset-<hash>/<chemin> → WarSelection/<chemin>, le reste inchangé", () => {
    expect(canonicalUnitId("asset-0HnJbwQzvLc/3/ew/barracks_armory_imp")).toBe(
      "WarSelection/3/ew/barracks_armory_imp",
    );
    expect(canonicalUnitId("asset-x/animals/deer")).toBe("WarSelection/animals/deer");
    expect(canonicalUnitId("WarSelection/1/barracks")).toBe("WarSelection/1/barracks");
    expect(canonicalUnitId("asset-sans-chemin")).toBe("asset-sans-chemin");
    expect(canonicalUnitId("")).toBe("");
  });
});

describe("parser — cause B : ids asset-… (jeu 297, replay réel KFeVYkDQaBf)", () => {
  const fx = load("KFeVYkDQaBf");
  it.skipIf(!fx || !context)("la section 7 porte bien des ids asset-", () => {
    const map = JSON.parse(fx!.data.extraData["7"] ?? "{}") as Record<string, string>;
    expect(Object.values(map).every((v) => v.startsWith("asset-"))).toBe(true);
  });
  it.skipIf(!fx || !context)("tués/perdus, création, ke/kb/el extraits", () => {
    const d = digestOf(fx, "KFeVYkDQaBf");
    expectCombatMeasured(d);
    // Valeurs de référence (mesurées au diagnostic, 10/12/2026).
    const p = d.players.find((x) => x.n === "强者wc")!;
    expect(p).toMatchObject({ k: 130, l: 112, c: 132, b: 51, ke: 109, kb: 17 });
  });
});

describe("parser — cause A : replay sans section 7 (KK3TCWCuTx7, juin 2026)", () => {
  const fx = load("KK3TCWCuTx7");
  it.skipIf(!fx || !context)("sans mapping legacy : aucune unité (comportement d'avant)", () => {
    expect(fx!.data.extraData["7"]).toBeUndefined();
    const d = digestOf(fx, "KK3TCWCuTx7");
    expect(d.players.every((p) => p.k === 0 && p.l === 0 && p.c === undefined)).toBe(true);
  });
  it.skipIf(!fx || !context)("avec public/legacy-ids.json : matrice et création extraites", () => {
    const d = digestOf(fx, "KK3TCWCuTx7", legacy);
    expectCombatMeasured(d);
    expect(d.players.find((p) => p.n === "CUTTER\"")).toMatchObject({ k: 47, l: 18, c: 88, b: 31, ke: 38, kb: 7, el: 100 });
  });
});

describe("parser — non-régression : section 7 classique (jxXISVZ90rk)", () => {
  const fx = load("jxXISVZ90rk");
  it.skipIf(!fx || !context)("réécrire la section 7 en ids asset- ne change rien au digest", () => {
    const base = digestOf(fx, "jxXISVZ90rk");
    expectCombatMeasured(base);
    const map = JSON.parse(fx!.data.extraData["7"] ?? "{}") as Record<string, string>;
    const assetMap = Object.fromEntries(
      Object.entries(map).map(([i, id], n) => [i, id.replace(/^WarSelection\//, `asset-h${n}/`)]),
    );
    const clone = structuredClone(fx!);
    clone.data.extraData["7"] = JSON.stringify(assetMap);
    expect(digestOf(clone, "jxXISVZ90rk")).toEqual(base);
  });
});

/** Contrats d'API (T1) — le package doit être importable sans adapter,
 *  en Node (vitest) comme dans un futur bundle client/Worker : zéro
 *  dépendance runtime, aucune exportation non déclarée, types stables. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as api from "@ws/sim";

describe("contrat d'API @ws/sim (T1)", () => {
  it("surface publique minimale et stable", () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        "ACTIVE_RULES_VERSION",
        "ARMOR_FLOOR_PCT",
        "CHARGE_K",
        "DATASET_SNAPSHOT",
        "DATASET_SNAPSHOT_V5",
        "GAME_VERSION_V5",
        "DISPERSION_MAX",
        "DISPERSION_MIN",
        "DAILY_PILOT_AGE_V1",
        "DAILY_PILOT_AGE_V2",
        "DAILY_PILOT_AGE_V3",
        "DAILY_PILOT_AGE_V4",
        "DAILY_PILOT_AGE_V5",
        "FRONT_LIMIT",
        "INITIAL_GAP",
        "LEGACY_RULES_VERSION",
        "MAX_BUDGET",
        "MAX_COUNT_PER_STACK",
        "MAX_ROUNDS",
        "MAX_STACKS_PER_ARMY",
        "MAX_TOTAL_UNITS",
        "RANGED_THRESHOLD",
        "ROLE_TARGETS",
        "ROUND_SECONDS",
        "RULES_VERSION_V1",
        "RULES_VERSION_V2",
        "RULES_VERSION_V3",
        "RULES_V3",
        "RULES_VERSION_V4",
        "RULES_VERSION_V4_0",
        "RULES_V4",
        "RULES_V4_2",
        "RULES_VERSION_V5",
        "RULES_V5",
        "SCALE",
        "SUPPORTED_RULES_VERSIONS",
        "STRONG_COUNTER_RATIO",
        "SimError",
        "dailyChallenge",
        "dailyChallengeV1",
        "dailyChallengeV2",
        "dailyChallengeV3",
        "dailyChallengeV4",
        "dailyChallengeV5",
        "fnv1a32",
        "getUnit",
        "getUnitV5",
        "idsOfAge",
        "mulberry32",
        "roster",
        "rosterAges",
        "rosterMeta",
        "rosterV5",
        "rosterV5Meta",
        "simulate",
        "simulateV1",
        "simulateV2",
        "simulateV3",
        "rangeBandV3",
        "simulateV4",
        // vague 2 (sim-form-v2) : formations + positions initiales libres
        "FORMATIONS",
        "DEFAULT_FORMATION",
        "NO_MANS_LAND",
        "formationFamilyOf",
        "defaultFormationOf",
        "formationsOf",
        "resolveFormation",
        "relativeFormationEffects",
        "atypicalKindOf",
        "openingGapV4",
        "campBoundsV4",
        "rangeBandV4",
        "hitChanceV4",
        "simulateV5",
        "rangeBandV5",
        "rawDamageV5",
        "hitDamageV5",
        "victimsV5",
        "cycleMsV5",
        "shotTimesV5",
        // limits-v3 : doublons d'unités + seuils durs v4
        "MAX_STACKS_PER_ARMY_V4",
        "STACK_ID_SEP",
        "stackIdsOf",
        "unitIdOf",
        "stackOrdinalOf",
        "validateArmy",
        "validateBudget",
        "validateRulesVersion",
        // roster-v3 : extension du roster (toutes les unités terrestres)
        "allIdsOfAge",
        "gameAgeOf",
        "rosterExtMeta",
        "DATASET_SNAPSHOT_EXT",
      ].sort(),
    );
  });

  it("versions de règles : v1 gelée + v2 active + v3/v4/v5 supportées, dispatch unique", () => {
    expect(api.RULES_VERSION_V1).toBe("1");
    expect(api.RULES_VERSION_V2).toBe("2");
    expect(api.RULES_VERSION_V3).toBe("3");
    expect(api.RULES_VERSION_V4).toBe("4.2");
    expect(api.RULES_VERSION_V4_0).toBe("4");
    expect(api.RULES_VERSION_V5).toBe("5");
    expect(api.ACTIVE_RULES_VERSION).toBe("2");
    expect(api.SUPPORTED_RULES_VERSIONS).toEqual(["1", "2", "3", "4", "4.2", "5"]);
    // Snapshot du dataset : détecteur de divergence (8 hex).
    expect(api.DATASET_SNAPSHOT).toMatch(/^[0-9a-f]{8}$/);
    expect(api.DATASET_SNAPSHOT_V5).toMatch(/^[0-9a-f]{8}$/);
  });

  it("zéro dépendance runtime (package.json sans dependencies)", () => {
    const pkg = JSON.parse(
      readFileSync(
        path.join(
          fileURLToPath(new URL(".", import.meta.url)),
          "../../packages/ws-sim/package.json",
        ),
        "utf8",
      ),
    );
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.private).toBe(true);
  });

  it("le moteur tourne hors vitest : import Node nu (re-simulation A2)", () => {
    // Contract runtime : le même code s'exécute en Node pur (le Worker
    // exécutera le même bundle) — preuve par sous-processus.
    const script = `
      import { simulate, RULES_VERSION_V1 as RULES_VERSION } from ${JSON.stringify(
        path.join(
          fileURLToPath(new URL(".", import.meta.url)),
          "../../packages/ws-sim/src/index.ts",
        ),
      )};
      const log = simulate({
        seed: 42,
        armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
        armyB: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
        rulesVersion: RULES_VERSION,
      });
      process.stdout.write(JSON.stringify({ winner: log.result.winner, rounds: log.stats.rounds, killsA: log.stats.killsA }));
    `;
    const out = execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--input-type=module", "-e", script],
      { encoding: "utf8" },
    ).trim();
    expect(JSON.parse(out)).toEqual({ winner: "A", rounds: 6, killsA: 30 });
  });

  it("re-simulation d'un duel court < 10 ms (gate R1)", () => {
    const start = process.hrtime.bigint();
    for (let i = 0; i < 100; i++) {
      api.simulate({
        seed: i,
        armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
        armyB: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
        rulesVersion: api.ACTIVE_RULES_VERSION,
      });
    }
    const perCallMs = Number(process.hrtime.bigint() - start) / 1e6 / 100;
    expect(perCallMs).toBeLessThan(10);
  });
});

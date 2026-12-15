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
        "ARMOR_FLOOR_PCT",
        "DISPERSION_MAX",
        "DISPERSION_MIN",
        "DAILY_PILOT_AGE",
        "INITIAL_GAP",
        "MAX_BUDGET",
        "MAX_COUNT_PER_STACK",
        "MAX_ROUNDS",
        "MAX_STACKS_PER_ARMY",
        "MAX_TOTAL_UNITS",
        "RANGED_THRESHOLD",
        "ROUND_SECONDS",
        "RULES_VERSION",
        "SCALE",
        "SimError",
        "dailyChallenge",
        "fnv1a32",
        "getUnit",
        "idsOfAge",
        "mulberry32",
        "roster",
        "rosterAges",
        "rosterMeta",
        "simulate",
        "validateArmy",
        "validateBudget",
        "validateRulesVersion",
      ].sort(),
    );
  });

  it("RULES_VERSION = \"1\" (T3)", () => {
    expect(api.RULES_VERSION).toBe("1");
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
      import { simulate, RULES_VERSION } from ${JSON.stringify(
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
        rulesVersion: api.RULES_VERSION,
      });
    }
    const perCallMs = Number(process.hrtime.bigint() - start) / 1e6 / 100;
    expect(perCallMs).toBeLessThan(10);
  });
});

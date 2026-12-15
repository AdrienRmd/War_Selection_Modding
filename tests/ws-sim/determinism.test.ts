/** Propriétés de déterminisme et de pureté arithmétique (T2/T4) :
 *  - idempotence octet près (2 exécutions → même JSON) ;
 *  - seed différent → bataille différente ;
 *  - TOUTES les valeurs numériques du log sont des entiers (virgule fixe) ;
 *  - le moteur ne contient ni Math.random, ni parseFloat, ni Date.now,
 *    ni opérateur flottant sur le chemin de simulation. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { roster, RULES_VERSION_V1 as RULES_VERSION, simulate, type SimLog } from "@ws/sim";

const duel = (
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
) =>
  simulate({
    seed,
    armyA: { units: A.map(([id, count]) => ({ id, count })) },
    armyB: { units: B.map(([id, count]) => ({ id, count })) },
    rulesVersion: RULES_VERSION,
  });

describe("déterminisme", () => {
  const inputs = [
    [42, [["WarSelection/2/e/swordman", 30]], [["WarSelection/2/e/archer", 30]]],
    [7, [["WarSelection/3/ew/pikeman", 20]], [["WarSelection/2/e/horseman", 10]]],
    [
      2024,
      [
        ["WarSelection/2/e/swordman", 15],
        ["WarSelection/2/e/archer", 15],
      ],
      [
        ["WarSelection/2/e/axeman", 20],
        ["WarSelection/2/e/lance_knight", 10],
      ],
    ],
  ] as const;

  it("idempotence octet près (simulate ×2 → JSON identique)", () => {
    for (const [seed, A, B] of inputs) {
      const l1 = duel(seed, A, B);
      const l2 = duel(seed, A, B);
      expect(JSON.stringify(l1)).toBe(JSON.stringify(l2));
    }
  });

  it("même duel, ordre d'appel déplacé → même résultat (aucun état global)", () => {
    // simulate ne tient aucun état entre appels : l'ordre des appels du
    // test ne doit pas influencer les logs.
    const a = duel(555, [["WarSelection/3/ee/ram", 10]], [["WarSelection/2/e/swordman", 30]]);
    duel(999, [["WarSelection/2/e/archer", 30]], [["WarSelection/2/e/swordman", 30]]);
    const b = duel(555, [["WarSelection/3/ee/ram", 10]], [["WarSelection/2/e/swordman", 30]]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("seed différent → log différent", () => {
    const seeds = [1, 2, 3, 4, 5];
    const logs = seeds.map((s) =>
      JSON.stringify(
        duel(s, [["WarSelection/2/e/swordman", 30]], [["WarSelection/2/e/archer", 30]]),
      ),
    );
    expect(new Set(logs).size).toBe(seeds.length);
  });
});

describe("pureté arithmétique (T2)", () => {
  it("toutes les valeurs numériques du log sont entières", () => {
    const log: SimLog = duel(
      20261215,
      [
        ["WarSelection/3/ew/pikeman", 12],
        ["WarSelection/3/ew/longbow", 12],
        ["WarSelection/3/ew/halberdier", 8],
      ],
      [
        ["WarSelection/3/ee/knight", 8],
        ["WarSelection/3/ee/crossbow", 16],
        ["WarSelection/3/ee/catapult", 4],
      ],
    );
    const assertIntegers = (value: unknown, where: string) => {
      if (typeof value === "number") {
        expect(Number.isInteger(value), `${where} = ${value} doit être entier`).toBe(true);
      } else if (Array.isArray(value)) {
        value.forEach((v, i) => assertIntegers(v, `${where}[${i}]`));
      } else if (value && typeof value === "object") {
        for (const [k, v] of Object.entries(value)) assertIntegers(v, `${where}.${k}`);
      }
    };
    assertIntegers(log, "log");
  });

  it("le moteur ne contient aucun appel Math.random(/parseFloat(/Date.now(", () => {
    const srcDir = path.join(
      fileURLToPath(new URL(".", import.meta.url)),
      "../../packages/ws-sim/src",
    );
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p2 = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...walk(p2));
        else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) out.push(p2);
      }
      return out;
    };
    const files = walk(srcDir);
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      // Appels interdits — la parenthèse distingue l'appel de la mention
      // documentaire (le contrat "jamais Math.random" est écrit en commentaire).
      expect(src.includes("Math.random("), `${f} : Math.random interdit`).toBe(false);
      expect(src.includes("parseFloat("), `${f} : parseFloat interdit`).toBe(false);
      expect(src.includes("Date.now("), `${f} : Date.now interdit`).toBe(false);
      expect(src.includes("performance.now("), `${f} : performance.now interdit`).toBe(false);
    }
  });

  it("le roster embarqué ne contient que des entiers (module importé)", () => {
    const assertIntegers = (value: unknown, where: string) => {
      if (typeof value === "number") {
        expect(Number.isInteger(value), `${where} = ${value}`).toBe(true);
      } else if (Array.isArray(value)) {
        value.forEach((v, i) => assertIntegers(v, `${where}[${i}]`));
      } else if (value && typeof value === "object") {
        for (const [k, v] of Object.entries(value)) assertIntegers(v, `${where}.${k}`);
      }
    };
    for (const unit of roster) assertIntegers(unit, "unit");
    expect(roster.length).toBeGreaterThanOrEqual(100);
  });
});

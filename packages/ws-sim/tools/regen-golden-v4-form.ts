/** Régénération EXPLICITE des golden v4 « vague 2 » (T4) : positions
 *  initiales libres (x, mètres) et formations par troupe. Même découplage
 *  que regen-golden-v4.ts (outcomeHash stable / logHash sensible).
 *  Les golden v4 historiques (golden-v4.json) ne sont PAS touchées : elles
 *  prouvent la rétrocompatibilité bit-à-bit sans x ni formation.
 *  Usage : npx tsx tools/regen-golden-v4-form.ts */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DATASET_SNAPSHOT, simulate, RULES_VERSION_V4_0, type SimulateInput } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const W = (s: string) => `WarSelection/${s}`;
/** Golden des formations : v4 d'ORIGINE (« 4 », gelée). */
const v = RULES_VERSION_V4_0;

export const CASES_V4_FORM: Array<{ name: string; input: SimulateInput }> = [
  {
    name: "pos-archers-a-10m-du-front-vs-chevaliers",
    input: {
      seed: 42,
      armyA: {
        units: [
          { id: W("3/ew/pikeman"), count: 12, x: 100 },
          { id: W("3/ew/longbow"), count: 12, x: 90 },
        ],
      },
      armyB: { units: [{ id: W("3/ee/knight"), count: 8 }] },
      rulesVersion: v,
    },
  },
  {
    name: "pos-archers-a-50m-du-front-vs-chevaliers",
    input: {
      seed: 42,
      armyA: {
        units: [
          { id: W("3/ew/pikeman"), count: 12, x: 100 },
          { id: W("3/ew/longbow"), count: 12, x: 50 },
        ],
      },
      armyB: { units: [{ id: W("3/ee/knight"), count: 8 }] },
      rulesVersion: v,
    },
  },
  {
    name: "pos-bornes-de-camp-inclusives",
    input: {
      seed: 7,
      armyA: { units: [{ id: W("2/e/swordman"), count: 30, x: 68 }] },
      armyB: { units: [{ id: W("2/e/archer"), count: 30, x: 78 }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-carre-vs-cuirassiers-charge-tenue",
    input: {
      seed: 1815,
      armyA: { units: [{ id: W("3/ew/musketeer"), count: 30, formation: "square" }] },
      armyB: { units: [{ id: W("3/ee/cuirassier"), count: 15 }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-ligne-de-feu-vs-cuirassiers-temoin",
    input: {
      seed: 1815,
      armyA: { units: [{ id: W("3/ew/musketeer"), count: 30, formation: "fire_line" }] },
      armyB: { units: [{ id: W("3/ee/cuirassier"), count: 15 }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-piquiers-colonne-surpris-par-chevaliers",
    input: {
      seed: 8,
      armyA: { units: [{ id: W("3/ee/knight"), count: 12 }] },
      armyB: { units: [{ id: W("3/ew/pikeman"), count: 24, formation: "column" }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-herisson-vs-chevaliers",
    input: {
      seed: 8,
      armyA: { units: [{ id: W("3/ee/knight"), count: 12 }] },
      armyB: { units: [{ id: W("3/ew/pikeman"), count: 24, formation: "hedgehog" }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-tortue-vs-archers",
    input: {
      seed: 53,
      armyA: { units: [{ id: W("2/e/legioneer"), count: 30, formation: "testudo" }] },
      armyB: { units: [{ id: W("2/e/archer"), count: 30 }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-coin-vs-mur-de-boucliers",
    input: {
      seed: 1066,
      armyA: { units: [{ id: W("2/e/axeman"), count: 30, formation: "wedge" }] },
      armyB: { units: [{ id: W("2/e/swordman"), count: 30, formation: "shield_wall" }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-arbaletriers-rangs-serres-vs-longbows-ligne-espacee",
    input: {
      seed: 1346,
      armyA: { units: [{ id: W("3/ee/crossbow"), count: 30, formation: "deep_ranks" }] },
      armyB: { units: [{ id: W("3/ew/longbow"), count: 30, formation: "loose_line" }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-batterie-dispersee-vs-batterie-groupee",
    input: {
      seed: 1807,
      armyA: { units: [{ id: W("3/ee/cannon/elevation"), count: 8, formation: "battery_spread" }] },
      armyB: { units: [{ id: W("3/ew/cannon/elevation"), count: 8 }] },
      rulesVersion: v,
    },
  },
  {
    name: "form-cavalerie-ligne-vs-colonne",
    input: {
      seed: 1805,
      armyA: { units: [{ id: W("3/ee/cuirassier"), count: 15, formation: "cavalry_line" }] },
      armyB: { units: [{ id: W("3/ew/cuirassier"), count: 15, formation: "column" }] },
      rulesVersion: v,
    },
  },
  {
    name: "mixte-positions-et-formations-age3",
    input: {
      seed: 314159,
      armyA: {
        units: [
          { id: W("3/ew/pikeman"), count: 12, formation: "hedgehog", x: 95 },
          { id: W("3/ew/longbow"), count: 12, formation: "deep_ranks", x: 60 },
          { id: W("3/ew/halberdier"), count: 8, x: 80 },
        ],
      },
      armyB: {
        units: [
          { id: W("3/ee/knight"), count: 8, formation: "cavalry_line", x: 200 },
          { id: W("3/ee/crossbow"), count: 16, x: 150 },
          { id: W("3/ee/catapult"), count: 4, formation: "battery_spread" },
        ],
      },
      rulesVersion: v,
    },
  },
];

async function main() {
  const golden = {
    rulesVersion: RULES_VERSION_V4_0,
    dataset: DATASET_SNAPSHOT,
    generatedAt: new Date().toISOString(),
    cases: [] as unknown[],
  };
  for (const c of CASES_V4_FORM) {
    const log = simulate(c.input);
    const outcome = {
      rulesVersion: log.rulesVersion,
      dataset: (log as { dataset?: string }).dataset,
      result: log.result,
      outcome: log.outcome,
      stats: log.stats,
    };
    golden.cases.push({
      name: c.name,
      input: c.input,
      outcomeHash: createHash("sha256").update(JSON.stringify(outcome)).digest("hex"),
      logHash: createHash("sha256").update(JSON.stringify(log)).digest("hex"),
      summary: {
        winner: log.result.winner,
        reason: log.result.reason,
        rounds: log.stats.rounds,
        killsA: log.stats.killsA,
        killsB: log.stats.killsB,
      },
    });
    console.log(
      `${c.name}: ${log.result.winner} en ${log.stats.rounds} rounds — ${log.stats.killsA}/${log.stats.killsB}`,
    );
  }
  await writeFile(
    path.join(ROOT, "src", "data", "golden-v4-form.json"),
    JSON.stringify(golden, null, 2) + "\n",
  );
  console.log(`golden-v4-form.json régénéré : ${CASES_V4_FORM.length} cas`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

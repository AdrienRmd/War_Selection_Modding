/** Régénération EXPLICITE des golden v4 (T4) — hash DÉCOUPLÉ :
 *  outcomeHash (vainqueur + survivants + stats, STABLE face aux changements
 *  cosmétiques du log) et logHash (rounds complets). Un changement de règles
 *  casse les DEUX ; un changement cosmétique ne casse QUE logHash — on voit
 *  immédiatement la NATURE d'une divergence au lieu de régénérer en aveugle.
 *  Chaque entrée porte le DATASET_SNAPSHOT (détecteur de divergence).
 *  Usage : npx tsx tools/regen-golden-v4.ts */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DATASET_SNAPSHOT,
  simulate,
  RULES_VERSION_V4,
  type SimulateInput,
} from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const CASES: Array<{ name: string; input: SimulateInput }> = [
  {
    name: "age2-swordmen-vs-archers",
    input: {
      seed: 42,
      armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-archers-vs-swordmen-inverse",
    input: {
      seed: 42,
      armyA: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age3-pikemen-vs-age2-horsemen-contre-cav",
    input: {
      seed: 7,
      armyA: { units: [{ id: "WarSelection/3/ew/pikeman", count: 20 }] },
      armyB: { units: [{ id: "WarSelection/2/e/horseman", count: 10 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-horsemen-vs-archers-charge",
    input: {
      seed: 13,
      armyA: { units: [{ id: "WarSelection/2/e/horseman", count: 12 }] },
      armyB: { units: [{ id: "WarSelection/2/e/archer", count: 24 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-cav-role-ciblage-tireurs",
    input: {
      seed: 100,
      armyA: { units: [{ id: "WarSelection/2/e/horseman", count: 12 }] },
      armyB: {
        units: [
          { id: "WarSelection/2/e/swordman", count: 15 },
          { id: "WarSelection/2/e/archer", count: 15 },
        ],
      },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age1-slingers-vs-warriors",
    input: {
      seed: 99,
      armyA: { units: [{ id: "WarSelection/1/slinger", count: 25 }] },
      armyB: { units: [{ id: "WarSelection/1/warrior", count: 25 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-mix-lancer-vs-axemen-knights",
    input: {
      seed: 2024,
      armyA: {
        units: [
          { id: "WarSelection/2/e/swordman", count: 15 },
          { id: "WarSelection/2/e/archer", count: 15 },
        ],
      },
      armyB: {
        units: [
          { id: "WarSelection/2/e/axeman", count: 20 },
          { id: "WarSelection/2/e/lance_knight", count: 10 },
        ],
      },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age3-ram-vs-age2-swordmen-siege-inutile",
    input: {
      seed: 555,
      armyA: { units: [{ id: "WarSelection/3/ee/ram", count: 10 }] },
      armyB: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age3-catapulte-vs-archers",
    input: {
      seed: 777,
      armyA: { units: [{ id: "WarSelection/3/ee/catapult", count: 8 }] },
      armyB: { units: [{ id: "WarSelection/3/ee/crossbow", count: 20 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-miroir-swordmen-egalite",
    input: {
      seed: 1,
      armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-masse-frontale-100-vs-front-24",
    input: {
      seed: 5,
      armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 100 }] },
      armyB: { units: [{ id: "WarSelection/2/e/swordman", count: 24 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-masse-frontale-5x20-vs-24",
    input: {
      seed: 5,
      armyA: {
        units: [
          { id: "WarSelection/2/e/legioneer", count: 20 },
          { id: "WarSelection/2/e/swordman", count: 20 },
          { id: "WarSelection/2/e/axeman", count: 20 },
          { id: "WarSelection/2/e/lance_knight", count: 20 },
          { id: "WarSelection/2/e/lance_knight_heavy", count: 20 },
        ],
      },
      armyB: { units: [{ id: "WarSelection/2/e/swordman", count: 24 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age3-mix-pikemen-longbow-halberdiers",
    input: {
      seed: 314159,
      armyA: {
        units: [
          { id: "WarSelection/3/ew/pikeman", count: 12 },
          { id: "WarSelection/3/ew/longbow", count: 12 },
          { id: "WarSelection/3/ew/halberdier", count: 8 },
        ],
      },
      armyB: {
        units: [
          { id: "WarSelection/3/ee/knight", count: 8 },
          { id: "WarSelection/3/ee/crossbow", count: 16 },
          { id: "WarSelection/3/ee/catapult", count: 4 },
        ],
      },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age2-budget-exact",
    input: {
      seed: 20261215,
      armyA: {
        units: [
          { id: "WarSelection/2/e/swordman", count: 20 },
          { id: "WarSelection/2/e/archer", count: 10 },
        ],
      },
      armyB: { units: [{ id: "WarSelection/2/a/lance_knight_heavy", count: 15 }] },
      budgetSupply: 30,
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age4-soldats-vs-artillerie",
    input: {
      seed: 1917,
      armyA: { units: [{ id: "WarSelection/4/chn/soldier", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/4/it/howitzer", count: 8 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age5-char-leger-vs-fantassins",
    input: {
      seed: 1944,
      armyA: { units: [{ id: "WarSelection/5/soldier", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/4/pl/tank_light", count: 6 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "age3-balliste-vs-cavalerie",
    input: {
      seed: 121,
      armyA: { units: [{ id: "WarSelection/3/aw/ballista", count: 10 }] },
      armyB: { units: [{ id: "WarSelection/3/aw/mamluk", count: 15 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  // ——— Cas repris de v3 (bandes de portée, première frappe, choc). ———
  {
    name: "repris-v3-duel-diorama-seed42-lanciers-archers-vs-chevaliers",
    input: {
      seed: 42,
      armyA: {
        units: [
          { id: "WarSelection/3/ew/pikeman", count: 12 },
          { id: "WarSelection/3/ew/longbow", count: 12 },
        ],
      },
      armyB: { units: [{ id: "WarSelection/3/ee/knight", count: 8 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "repris-v3-repli-frondeurs-vs-massiers",
    input: {
      seed: 11,
      armyA: { units: [{ id: "WarSelection/1/slinger", count: 60 }] },
      armyB: { units: [{ id: "WarSelection/1/maceman", count: 60 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "repris-v3-choc-tenu-chevaliers-vs-piquiers",
    input: {
      seed: 8,
      armyA: { units: [{ id: "WarSelection/3/ee/knight", count: 12 }] },
      armyB: { units: [{ id: "WarSelection/3/ew/pikeman", count: 24 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "repris-v3-zone-morte-canons-vs-cuirassiers",
    input: {
      seed: 1700,
      armyA: { units: [{ id: "WarSelection/3/ee/cannon/elevation", count: 10 }] },
      armyB: { units: [{ id: "WarSelection/3/ee/cuirassier", count: 15 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  // ——— Cas propres v4 : précision par tir, standoff, kiting. ———
  {
    name: "v4-kiting-archers-montes-vs-lanciers-rapide-fuit",
    input: {
      seed: 404,
      armyA: { units: [{ id: "WarSelection/2/a/mounted_archer", count: 20 }] },
      armyB: { units: [{ id: "WarSelection/2/e/lance_knight", count: 40 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "v4-archers-lents-rattrapes-par-chevaliers",
    input: {
      seed: 405,
      armyA: { units: [{ id: "WarSelection/3/ew/longbow", count: 24 }] },
      armyB: { units: [{ id: "WarSelection/3/ee/knight", count: 8 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
  {
    name: "v4-duel-de-tireurs-standoff",
    input: {
      seed: 406,
      armyA: { units: [{ id: "WarSelection/3/ew/longbow", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/3/ee/crossbow", count: 30 }] },
      rulesVersion: RULES_VERSION_V4,
    },
  },
];

async function main() {
  const golden = {
    rulesVersion: RULES_VERSION_V4,
    dataset: DATASET_SNAPSHOT,
    generatedAt: new Date().toISOString(),
    cases: [] as unknown[],
  };
  for (const c of CASES) {
    const log = simulate(c.input);
    // DÉCOUPLAGE : outcome (stable) vs log complet (sensible au cosmétique).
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
    path.join(ROOT, "src", "data", "golden-v4.json"),
    JSON.stringify(golden, null, 2) + "\n",
  );
  console.log(
    `golden-v4.json régénéré : ${CASES.length} cas, rules ${RULES_VERSION_V4}, dataset ${DATASET_SNAPSHOT}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/** Régénération EXPLICITE des golden v5 (T4) — hash DÉCOUPLÉ :
 *  outcomeHash (vainqueur + survivants + stats, STABLE face aux changements
 *  cosmétiques du log) et logHash (rounds complets). Un changement de règles
 *  casse les DEUX ; un changement cosmétique ne casse QUE logHash — on voit
 *  immédiatement la NATURE d'une divergence au lieu de régénérer en aveugle.
 *  Chaque entrée porte le DATASET_SNAPSHOT_V5 (roster brut) (détecteur de divergence).
 *  Usage : npx tsx tools/regen-golden-v5.ts */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DATASET_SNAPSHOT_V5,
  simulate,
  RULES_VERSION_V5,
  type SimulateInput,
} from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const W = (s: string) => `WarSelection/${s}`;
const army = (list: ReadonlyArray<readonly [string, number]>) => ({
  units: list.map(([id, count]) => ({ id: W(id), count })),
});
const c = (
  name: string,
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
  budgetSupply: number | null = null,
) => ({ name, input: { seed, armyA: army(A), armyB: army(B), rulesVersion: RULES_VERSION_V5, budgetSupply } });

/** Cas v5 : reprise des duels v4 (comparables) + cas ciblant chaque stat
 *  brute (armure zonale, armorTyped, zone, volées, tourelles, délai). */
const CASES: Array<{ name: string; input: SimulateInput }> = [
  c("age2-swordmen-vs-archers", 42, [["2/e/swordman", 30]], [["2/e/archer", 30]]),
  c("age2-archers-vs-swordmen-inverse", 42, [["2/e/archer", 30]], [["2/e/swordman", 30]]),
  c("age3-pikemen-vs-age2-horsemen-contre-cav", 7, [["3/ew/pikeman", 20]], [["2/e/horseman", 10]]),
  c("age2-horsemen-vs-archers-armortyped", 13, [["2/e/horseman", 12]], [["2/e/archer", 24]]),
  c("age2-cav-role-ciblage-tireurs", 100, [["2/e/horseman", 12]], [["2/e/swordman", 15], ["2/e/archer", 15]]),
  c("age1-slingers-vs-warriors", 99, [["1/slinger", 25]], [["1/warrior", 25]]),
  c("age1-macemen-miroir-frontal", 1, [["1/maceman", 20]], [["1/maceman", 20]]),
  c("diorama-seed42-piquiers-arcs-vs-chevaliers", 42, [["3/ew/pikeman", 12], ["3/ew/longbow", 12]], [["3/ee/knight", 8]]),
  c("v5-arcs-longs-delai-vs-arbaletes", 406, [["3/ew/longbow", 30]], [["3/ee/crossbow", 30]]),
  c("v5-canons-zone-vs-mousquetaires", 501, [["3/ee/cannon/elevation", 5]], [["3/ew/musketeer", 30]]),
  c("v5-elephants-zone-vs-piquiers", 502, [["3/aw/elephant", 5]], [["3/ew/pikeman", 30]]),
  c("v5-elephants-archers-tourelles", 503, [["3/aw/elephant_archer", 4]], [["3/ew/longbow", 24]]),
  c("v5-char-lourd-armure-vs-fusiliers", 504, [["4/fr/tank_heavy", 1]], [["5/soldier", 20]]),
  c("v5-mitrailleurs-volees-vs-cavaliers", 505, [["5/gb/machinegunner", 20]], [["5/cavalryman", 12]]),
  c("v5-belier-armortyped-vs-archers", 506, [["3/ee/ram", 2]], [["2/e/archer", 20]]),
  c("v5-budget-mixte-age3", 507, [["3/ew/pikeman", 30], ["3/ew/musketeer", 20], ["3/ew/cuirassier", 10]], [["3/ee/halberdier", 30], ["3/ee/strelets", 20], ["3/ee/cossack", 10]], 120),
];

async function main() {
  const golden = {
    rulesVersion: RULES_VERSION_V5,
    dataset: DATASET_SNAPSHOT_V5,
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
    path.join(ROOT, "src", "data", "golden-v5.json"),
    JSON.stringify(golden, null, 2) + "\n",
  );
  console.log(
    `golden-v5.json régénéré : ${CASES.length} cas, rules ${RULES_VERSION_V5}, dataset ${DATASET_SNAPSHOT_V5}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

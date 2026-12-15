/** Régénère le log du diorama (diorama/data/duel.json) — duel seed 42,
 *  A : 12 lanciers + 12 archers longs, B : 8 chevaliers, règles v3 (bandes
 *  de portée, première frappe, choc). Lu par diorama3d/build.mjs.
 *  Usage : npx tsx tools/regen-duel-diorama.ts */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_VERSION_V3, simulateV3 } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const log = simulateV3({
  seed: 42,
  armyA: {
    units: [
      { id: "WarSelection/3/ew/pikeman", count: 12 },
      { id: "WarSelection/3/ew/longbow", count: 12 },
    ],
  },
  armyB: { units: [{ id: "WarSelection/3/ee/knight", count: 8 }] },
  rulesVersion: RULES_VERSION_V3,
});
const out = path.join(ROOT, "diorama", "data", "duel.json");
await writeFile(out, JSON.stringify(log));
console.log(`${out} : v${log.rulesVersion}, ${log.result.winner} en ${log.stats.rounds} rounds`);
for (const r of log.rounds) {
  console.log(
    `r${r.r} dist ${r.dist / 1000} ${r.phase} ` +
      r.acts
        .map(
          (a) =>
            `${a.side}:${a.src.split("/").pop()}→${a.tgt.split("/").pop()} ${a.cause} ${a.dmg}`,
        )
        .join(" | ") +
      ` pertes ${JSON.stringify(r.losses).replace(/WarSelection\/3\/\w+\//g, "")}`,
  );
}

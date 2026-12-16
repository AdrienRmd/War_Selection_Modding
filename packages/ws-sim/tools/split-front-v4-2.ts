/** Banc d'arbitrage intégration vague 3 (16/12/2026) — « scinder une troupe
 *  multiplie-t-il ses frappeurs ? » (point ouvert limits-v3 × balance-v3).
 *  Même effectif total, découpé en 1 / 2 / 5 / 10 / 20 troupes (doublons),
 *  contre un adversaire fixe d'une seule troupe ; règles « 4 » et « 4.2 ».
 *  Usage : npx tsx packages/ws-sim/tools/split-front-v4-2.ts
 *  Sortie : tableau markdown (victoires A / 16 seeds, rounds et pertes moyens). */
import { simulateV4 } from "../src/v4/combat.ts";
import { RULES_VERSION_V4, RULES_VERSION_V4_0 } from "../src/v4/rules.ts";
import type { StackInput } from "../src/types.ts";

const P = "WarSelection/3/";
function split(id: string, total: number, n: number): StackInput[] {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => ({ id: P + id, count: base + (i < total - base * n ? 1 : 0) }));
}

const CASES: Array<[string, string, number, string, number]> = [
  ["100 piquiers vs 60 lansquenets", "ee/pikeman", 100, "ew/landsknecht", 60],
  ["60 hallebardiers vs 60 hallebardiers", "ee/halberdier", 60, "ew/halberdier", 60],
  ["40 chevaliers vs 60 piquiers", "ee/knight", 40, "ew/pikeman", 60],
  ["100 azaps vs 40 samouraïs", "aw/azap", 100, "ae/samurai", 40],
];
const SPLITS = [1, 2, 5, 10, 20];
const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

console.log("| Cas | Règles | " + SPLITS.map((s) => `${s} troupe${s > 1 ? "s" : ""}`).join(" | ") + " |");
console.log("|---|---|" + SPLITS.map(() => "---").join("|") + "|");
for (const [name, a, na, b, nb] of CASES) {
  for (const rv of [RULES_VERSION_V4_0, RULES_VERSION_V4]) {
    const cells = SPLITS.map((s) => {
      let wins = 0;
      let rounds = 0;
      let lostA = 0;
      let lostB = 0;
      for (const seed of SEEDS) {
        const log = simulateV4({
          seed,
          rulesVersion: rv,
          budgetSupply: null,
          armyA: { units: split(a, na, s) },
          armyB: { units: [{ id: P + b, count: nb }] },
        });
        if (log.result.winner === "A") wins++;
        rounds += log.rounds.length;
        lostA += log.outcome.A.totalLost;
        lostB += log.outcome.B.totalLost;
      }
      const k = SEEDS.length;
      return `${wins}-${k - wins} · ${Math.round(rounds / k)} r · ${Math.round(lostA / k)}/${Math.round(lostB / k)}`;
    });
    console.log(`| ${name} | ${rv} | ${cells.join(" | ")} |`);
  }
}

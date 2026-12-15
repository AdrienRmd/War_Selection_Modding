/** Équilibrage batch v0 (T6) — HORS bundle, cycle de bump de règles :
 *  2 000 duels aléatoires DÉTERMINISTES (PRNG seedé) sur le pool
 *  bronze-fer (âges 2-3, vivier pilote du cadrage §7), budget supply
 *  fixe → matrice de contres par classe + taux de victoire.
 *  Sortie : packages/ws-sim/tools/output/balance-rules-v1.md (daté).
 *  Usage : npx tsx tools/balance.ts [nb-matchs]
 *  Aucun bump de RULES_VERSION sans ce rapport à l'appui (T6). */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getUnit,
  mulberry32,
  roster,
  RULES_VERSION_V2,
  simulate,
  type UnitClass,
} from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NB_MATCHES = Number(process.argv[2] ?? 2000);
const BUDGET = 100;
const SEED = 20261215; // fixe : le rapport est reproductible

const CLASSES: UnitClass[] = ["melee", "ranged", "siege", "cavalry"];

/** Armée aléatoire déterministe : 2-3 stacks du pool, sous budget. */
function randomArmy(
  rng: { next(): number },
  pool: string[],
): Array<{ id: string; count: number }> {
  const stackCount = 2 + (rng.next() % 2);
  const units: Array<{ id: string; count: number }> = [];
  const used = new Set<string>();
  let spent = 0;
  for (let i = 0; i < stackCount; i++) {
    let id = pool[rng.next() % pool.length];
    let guard = 0;
    while (used.has(id) && guard < pool.length) {
      id = pool[rng.next() % pool.length];
      guard++;
    }
    if (used.has(id)) break;
    used.add(id);
    const spec = getUnit(id)!;
    const maxByBudget = Math.floor((BUDGET - spent) / spec.supply);
    if (maxByBudget < 1) break;
    const count = 1 + (rng.next() % maxByBudget);
    units.push({ id, count });
    spent += spec.supply * count;
  }
  return units;
}

/** Classe dominante d'une armée (en unités). */
function dominantClass(army: Array<{ id: string; count: number }>): UnitClass {
  const tally = new Map<UnitClass, number>();
  for (const u of army) {
    const spec = getUnit(u.id)!;
    tally.set(spec.cls, (tally.get(spec.cls) ?? 0) + u.count);
  }
  let best: UnitClass = "melee";
  let bestCount = -1;
  for (const [cls, count] of tally) {
    if (count > bestCount) {
      best = cls;
      bestCount = count;
    }
  }
  return best;
}

async function main() {
  const pool = roster.filter((u) => u.age === 2 || u.age === 3).map((u) => u.id);
  const rng = mulberry32(SEED);

  // matrice[clsA][clsB] = { winA, total }
  const matrix = new Map<string, { winA: number; total: number }>();
  const key = (a: UnitClass, b: UnitClass) => `${a}|${b}`;
  const classWins = new Map<UnitClass, { wins: number; total: number }>();
  for (const c of CLASSES) classWins.set(c, { wins: 0, total: 0 });
  const unitWins = new Map<string, { wins: number; total: number }>();

  let draws = 0;
  let roundsTotal = 0;
  for (let n = 0; n < NB_MATCHES; n++) {
    const A = randomArmy(rng, pool);
    const B = randomArmy(rng, pool);
    if (A.length === 0 || B.length === 0) continue;
    const log = simulate({
      seed: rng.next(),
      armyA: { units: A },
      armyB: { units: B },
      rulesVersion: RULES_VERSION_V2,
      budgetSupply: BUDGET,
    });
    if (log.result.winner === "draw") {
      draws++;
      continue;
    }
    roundsTotal += log.stats.rounds;
    const clsA = dominantClass(A);
    const clsB = dominantClass(B);
    const cell = matrix.get(key(clsA, clsB)) ?? { winA: 0, total: 0 };
    cell.total++;
    if (log.result.winner === "A") cell.winA++;
    matrix.set(key(clsA, clsB), cell);

    const winnerClass = log.result.winner === "A" ? clsA : clsB;
    const cw = classWins.get(winnerClass)!;
    cw.wins++;
    for (const c of [clsA, clsB]) classWins.get(c)!.total++;

    for (const u of A) {
      const t = unitWins.get(u.id) ?? { wins: 0, total: 0 };
      t.total++;
      if (log.result.winner === "A") t.wins++;
      unitWins.set(u.id, t);
    }
    for (const u of B) {
      const t = unitWins.get(u.id) ?? { wins: 0, total: 0 };
      t.total++;
      if (log.result.winner === "B") t.wins++;
      unitWins.set(u.id, t);
    }
  }

  const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((100 * n) / d)} %`);
  const lines: string[] = [];
  lines.push(`# Équilibrage Battle Lab — rules v${RULES_VERSION_V2}`);
  lines.push("");
  lines.push(`- Matchs : ${NB_MATCHES} (seed ${SEED}, budget supply ${BUDGET}, pool âges 2-3 : ${pool.length} unités)`);
  lines.push(`- Égalités : ${draws} — rounds moyens : ${(roundsTotal / NB_MATCHES).toFixed(1)}`);
  lines.push(`- Généré : ${new Date().toISOString()} (npx tsx tools/balance.ts)`);
  lines.push("");
  lines.push("## Matrice de contres par classe (lignes = classe dominante de A, victoire de A)");
  lines.push("");
  lines.push("| A \\ B | " + CLASSES.map((c) => c).join(" | ") + " |");
  lines.push("|---|" + CLASSES.map(() => "---").join("|") + "|");
  for (const a of CLASSES) {
    const row = CLASSES.map((b) => {
      const cell = matrix.get(key(a, b));
      if (!cell || cell.total < 5) return "—";
      return `${pct(cell.winA, cell.total)} (${cell.total})`;
    });
    lines.push(`| **${a}** | ` + row.join(" | ") + " |");
  }
  lines.push("");
  lines.push("## Taux de victoire par classe (armée dont c'est la classe dominante)");
  lines.push("");
  lines.push("| Classe | Victoires | Matchs | Taux |");
  lines.push("|---|---|---|---|");
  for (const c of CLASSES) {
    const t = classWins.get(c)!;
    lines.push(`| ${c} | ${t.wins} | ${t.total} | ${pct(t.wins, t.total)} |`);
  }
  lines.push("");
  const ranked = [...unitWins.entries()]
    .filter(([, t]) => t.total >= 30)
    .map(([id, t]) => ({ id, ...t, rate: t.wins / t.total }))
    .sort((x, y) => y.rate - x.rate);
  lines.push("## Unités les plus présentes dans les armées gagnantes (≥ 30 apparitions)");
  lines.push("");
  lines.push("| Unité | Classe | Âge | Taux de victoire | Apparitions |");
  lines.push("|---|---|---|---|---|");
  for (const u of ranked.slice(0, 15)) {
    const spec = getUnit(u.id)!;
    lines.push(
      `| ${u.id} | ${spec.cls} | ${spec.age} | ${pct(u.wins, u.total)} | ${u.total} |`,
    );
  }
  lines.push("");
  lines.push("## Lecture / déséquilibres à surveiller");
  lines.push("");
  lines.push("- Un taux hors [35 %, 65 %] sur une paire ≥ 50 matchs = déséquilibre à justifier (T6).");
  lines.push("- Ce rapport est un artefact de bump : régénérer à chaque changement de règles.");

  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `balance-rules-v${RULES_VERSION_V2}.md`);
  await writeFile(outFile, lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

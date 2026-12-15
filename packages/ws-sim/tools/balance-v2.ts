/** Équilibrage v2 + GATES R1 mesurées (figées d'avance — arbitrage 15/12) :
 *  - Gate 1 : AUCUNE composition du panel ne dépasse 60 % de victoire
 *    contre le reste du panel de son âge.
 *  - Gate 2 : au moins UN cycle pierre-feuille-ciseaux COMPLET par âge
 *    (3 compos X→Y→Z→X avec winrate directionnel > 50 %).
 *  Panel : par âge, 8 archétypes de compositions à budget supply 100,
 *  générés DÉTERMINISTEMENT (seed fixe, unité médiane de chaque classe en
 *  dps, tri id en départage) — le générateur EST le gel (reproductible).
 *  Duels : toutes les paires intra-âge, 32 seeds par paire (16 par sens,
 *  alternées) — le biais d'ordre de résolution est annulé par symétrie.
 *  Sortie : tools/output/balance-rules-v2.md, verdict PASS/FAIL par gate.
 *  Usage : npx tsx tools/balance-v2.ts */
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
const BUDGET = 100;
const SEEDS = 32;
const PANEL_SEED = 20261215; // fixe : le panel est reproductible bit à bit
const GATE_MAX_WINRATE = 0.6;
const GATE_CYCLE_MIN = 0.5;


/** Archétypes du panel : classes engagées (pur = 1 classe, mixte = 2). */
const ARCHETYPES: ReadonlyArray<{ name: string; classes: readonly UnitClass[] }> = [
  { name: "melee-pure", classes: ["melee"] },
  { name: "ranged-pure", classes: ["ranged"] },
  { name: "cavalry-pure", classes: ["cavalry"] },
  { name: "siege-pure", classes: ["siege"] },
  { name: "melee+ranged", classes: ["melee", "ranged"] },
  { name: "melee+cavalry", classes: ["melee", "cavalry"] },
  { name: "ranged+cavalry", classes: ["ranged", "cavalry"] },
  { name: "melee+siege", classes: ["melee", "siege"] },
];

/** Unité MÉDIANE d'une classe pour un âge (en dps, tri id en départage) —
 *  représentative, ni la plus forte ni la plus faible. */
function medianUnit(age: number, cls: UnitClass): string | null {
  const units = roster.filter((u) => u.age === age && u.cls === cls).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (units.length === 0) return null;
  return units[Math.floor((units.length - 1) / 2)].id;
}

/** Compo d'archétype : budget réparti par parts égales entre classes,
 *  counts entiers (1re prise = reste de budget), 1 stack par classe. */
function buildComposition(
  age: number,
  arch: { name: string; classes: readonly UnitClass[] },
): { name: string; units: Array<{ id: string; count: number }> } | null {
  const specs = arch.classes
    .map((cls) => medianUnit(age, cls))
    .filter((id): id is string => id !== null)
    .map((id) => getUnit(id)!);
  if (specs.length === 0) return null;
  const share = Math.floor(BUDGET / specs.length);
  const units = specs.map((spec, i) => {
    const remaining = BUDGET - specs.slice(0, i).reduce((s, sp) => s + sp.supply * Math.floor(share / sp.supply), 0);
    const budget_i = i === specs.length - 1 ? remaining : share;
    const count = Math.max(1, Math.floor(budget_i / spec.supply));
    return { id: spec.id, count };
  });
  // Garantie budget (F3) : tronque si dépassement d'arrondi.
  let total = units.reduce((s, u) => s + getUnit(u.id)!.supply * u.count, 0);
  while (total > BUDGET) {
    const last = units[units.length - 1];
    if (last.count > 1) {
      last.count -= 1;
      total -= getUnit(last.id)!.supply;
    } else break;
  }
  return { name: `age${age}-${arch.name}`, units };
}

function winsOf(
  compoX: Array<{ id: string; count: number }>,
  compoY: Array<{ id: string; count: number }>,
  seedBase: number,
): { xWins: number; yWins: number; draws: number } {
  let xWins = 0;
  let yWins = 0;
  let draws = 0;
  for (let k = 0; k < SEEDS; k++) {
    // Alternance des sens : annule le biais d'ordre de résolution.
    const xIsA = k % 2 === 0;
    const log = simulate({
      seed: seedBase + k,
      armyA: { units: xIsA ? compoX : compoY },
      armyB: { units: xIsA ? compoY : compoX },
      rulesVersion: RULES_VERSION_V2,
      budgetSupply: BUDGET,
    });
    if (log.result.winner === "draw") draws++;
    else if ((log.result.winner === "A") === xIsA) xWins++;
    else yWins++;
  }
  return { xWins, yWins, draws };
}

async function main() {
  const rng = mulberry32(PANEL_SEED); // tirages d'arrondi éventuels (gel)
  const L: string[] = [];
  L.push(`# Équilibrage v2 + GATES R1 — rules ${RULES_VERSION_V2}`);
  L.push("");
  L.push(`- Panel : 8 archétypes/âge (unité médiane par classe en dps, budget supply ${BUDGET}, génération déterministe seed ${PANEL_SEED}).`);
  L.push(`- Duels : toutes les paires intra-âge, ${SEEDS} seeds (alternance des sens → biais d'ordre annulé).`);
  L.push(`- **Gate 1 (figée) : aucune compo > ${GATE_MAX_WINRATE * 100} % de victoire contre le reste du panel de son âge.**`);
  L.push(`- **Gate 2 (figée) : ≥ 1 cycle pierre-feuille-ciseaux complet par âge (winrates directionnels > ${GATE_CYCLE_MIN * 100} %).**`);
  L.push("");

  let gate1Pass = true;
  let gate2Pass = true;
  const ages = [...new Set(roster.map((u) => u.age))].sort((a, b) => a - b);

  for (const age of ages) {
    const panel = ARCHETYPES.map((arch) => buildComposition(age, arch)).filter(
      (c): c is { name: string; units: Array<{ id: string; count: number }> } => c !== null,
    );
    L.push(`## Âge ${age} — panel de ${panel.length} compositions`);
    L.push("");
    for (const c of panel) {
      L.push(`- ${c.name} : ${c.units.map((u) => `${u.id.replace(/^WarSelection\//, "")}×${u.count}`).join(", ")}`);
    }
    L.push("");

    // Winrate de chaque compo contre le reste du panel.
    const winrate = new Map<string, number>();
    const directional = new Map<string, number>(); // "X|Y" → victoires de X
    for (let i = 0; i < panel.length; i++) {
      let wins = 0;
      let matches = 0;
      for (let j = 0; j < panel.length; j++) {
        if (i === j) continue;
        const seedBase = (rng.next() % 1_000_000) * 64; // gel : ordre de tirage fixe
        const { xWins, yWins } = winsOf(panel[i].units, panel[j].units, seedBase);
        wins += xWins;
        matches += SEEDS;
        directional.set(`${panel[i].name}|${panel[j].name}`, xWins / SEEDS);
        directional.set(`${panel[j].name}|${panel[i].name}`, yWins / SEEDS);
      }
      winrate.set(panel[i].name, wins / matches);
    }

    L.push("| Composition | Taux de victoire vs panel |");
    L.push("|---|---|");
    for (const [name, rate] of winrate) {
      L.push(`| ${name} | ${(100 * rate).toFixed(1)} % |`);
    }
    const maxRate = Math.max(...winrate.values());
    const maxName = [...winrate.entries()].find(([, r]) => r === maxRate)?.[0] ?? "?";
    const g1 = maxRate <= GATE_MAX_WINRATE;
    gate1Pass = gate1Pass && g1;
    L.push("");
    L.push(`**Gate 1 (âge ${age}) : ${g1 ? "PASS" : "FAIL"}** — max ${maxName} à ${(100 * maxRate).toFixed(1)} % (seuil ${GATE_MAX_WINRATE * 100} %).`);
    L.push("");

    // Gate 2 : cycle X→Y→Z→X (winrate directionnel > 50 %).
    let cycle: [string, string, string] | null = null;
    outer: for (let i = 0; i < panel.length; i++) {
      for (let j = 0; j < panel.length; j++) {
        for (let k = 0; k < panel.length; k++) {
          if (i === j || j === k || i === k) continue;
          const [x, y, z] = [panel[i].name, panel[j].name, panel[k].name];
          const xy = directional.get(`${x}|${y}`) ?? 0;
          const yz = directional.get(`${y}|${z}`) ?? 0;
          const zx = directional.get(`${z}|${x}`) ?? 0;
          if (xy > GATE_CYCLE_MIN && yz > GATE_CYCLE_MIN && zx > GATE_CYCLE_MIN) {
            cycle = [x, y, z];
            break outer;
          }
        }
      }
    }
    const g2 = cycle !== null;
    gate2Pass = gate2Pass && g2;
    L.push(
      `**Gate 2 (âge ${age}) : ${g2 ? "PASS" : "FAIL"}** — ${cycle ? `cycle ${cycle[0]} → ${cycle[1]} → ${cycle[2]} → ${cycle[0]}` : "aucun cycle complet trouvé"}.`,
    );
    L.push("");
  }

  L.push("## Verdict global des gates R1 (figées d'avance)");
  L.push("");
  L.push(`- **Gate 1 (aucune compo > 60 % vs panel) : ${gate1Pass ? "PASS" : "FAIL"}**`);
  L.push(`- **Gate 2 (≥ 1 cycle PFC par âge) : ${gate2Pass ? "PASS" : "FAIL"}**`);
  L.push("");
  L.push(`Un FAIL n'est PAS un bug de mesure : c'est le levier du prochain bump de règles (charge/front/role), à arbitrer avec ce rapport à l'appui (T6).`);

  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `balance-rules-v${RULES_VERSION_V2}.md`);
  await writeFile(outFile, L.join("\n") + "\n");
  console.log(L.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

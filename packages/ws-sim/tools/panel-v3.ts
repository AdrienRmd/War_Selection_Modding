/** Panel synthétique v3 — MÊME générateur que balance-v2 (archétypes,
 *  unité médiane par classe, budget 100, seed 20261215), avec UNE
 *  correction documentée : DÉDOUBLONNAGE. Quand un âge n'a pas une classe
 *  (âge 1 sans cavalerie ni siège, âge 2 sans siège, âge 5 sans mêlée),
 *  plusieurs archétypes s'effondrent sur la MÊME armée (ex. âge 1 :
 *  melee+cavalry = melee+siege = melee-pure). Les doublons comptent
 *  plusieurs fois la même armée dans le taux « vs panel » (et se battent
 *  entre eux à ~50 %) — biais de mesure, pas de l'équilibrage. Le panel
 *  v3 garde la PREMIÈRE occurrence (ordre des archétypes) ; le rapport
 *  liste les doublons retirés.
 *  Duels : chaque paire NON ORDONNÉE une fois, `seeds` seeds alternant
 *  les sens (biais d'ordre annulé), seeds de paire tirés d'un PRNG par
 *  âge (PANEL_SEED + âge) — reproductible bit à bit.
 *  Le moteur est injecté (Engine) : v2, v3 figée ou variante de réglage. */
import { getUnit, mulberry32, type UnitClass } from "../src/index";
import { UNITS } from "../src/data/units";

/** Panel GELÉ sur le roster HISTORIQUE (115 unités, units.ts) : depuis
 *  roster-v3, `roster` inclut l'extension (units-ext.ts) — la lire
 *  décalerait les unités médianes, donc les gates (intégration vague 3). */
const roster = UNITS;
import type { SimulateInput } from "../src/index";

export const BUDGET = 100;
export const PANEL_SEED = 20261215;
export const GATE_MAX_WINRATE = 0.6;
export const GATE_CYCLE_MIN = 0.5;

export type Compo = { name: string; units: Array<{ id: string; count: number }> };

export const ARCHETYPES: ReadonlyArray<{ name: string; classes: readonly UnitClass[] }> = [
  { name: "melee-pure", classes: ["melee"] },
  { name: "ranged-pure", classes: ["ranged"] },
  { name: "cavalry-pure", classes: ["cavalry"] },
  { name: "siege-pure", classes: ["siege"] },
  { name: "melee+ranged", classes: ["melee", "ranged"] },
  { name: "melee+cavalry", classes: ["melee", "cavalry"] },
  { name: "ranged+cavalry", classes: ["ranged", "cavalry"] },
  { name: "melee+siege", classes: ["melee", "siege"] },
];

function medianUnit(age: number, cls: UnitClass): string | null {
  const units = roster
    .filter((u) => u.age === age && u.cls === cls)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (units.length === 0) return null;
  return units[Math.floor((units.length - 1) / 2)].id;
}

/** Identique à balance-v2.buildComposition (gel du générateur). */
function buildComposition(
  age: number,
  arch: { name: string; classes: readonly UnitClass[] },
): Compo | null {
  const specs = arch.classes
    .map((cls) => medianUnit(age, cls))
    .filter((id): id is string => id !== null)
    .map((id) => getUnit(id)!);
  if (specs.length === 0) return null;
  const share = Math.floor(BUDGET / specs.length);
  const units = specs.map((spec, i) => {
    const remaining =
      BUDGET -
      specs.slice(0, i).reduce((s, sp) => s + sp.supply * Math.floor(share / sp.supply), 0);
    const budget_i = i === specs.length - 1 ? remaining : share;
    const count = Math.max(1, Math.floor(budget_i / spec.supply));
    return { id: spec.id, count };
  });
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

export function panelOfAge(age: number): { panel: Compo[]; duplicates: Array<[string, string]> } {
  const panel: Compo[] = [];
  const duplicates: Array<[string, string]> = [];
  const keyOf = (c: Compo) => JSON.stringify([...c.units].sort((a, b) => (a.id < b.id ? -1 : 1)));
  for (const arch of ARCHETYPES) {
    const c = buildComposition(age, arch);
    if (!c) continue;
    const dup = panel.find((x) => keyOf(x) === keyOf(c));
    if (dup) duplicates.push([c.name, dup.name]);
    else panel.push(c);
  }
  return { panel, duplicates };
}

export const AGES: number[] = [...new Set(roster.map((u) => u.age))].sort((a, b) => a - b);

export interface AgeResult {
  age: number;
  panel: Compo[];
  duplicates: Array<[string, string]>;
  winrate: Map<string, number>;
  directional: Map<string, number>;
  maxName: string;
  maxRate: number;
  g1: boolean;
  cycle: [string, string, string] | null;
}

/** Moteur évalué : (entrée) → vainqueur. Permet de mesurer v2, v3 figée
 *  ou une variante paramétrée sur le MÊME panel. */
export type Engine = (input: Omit<SimulateInput, "rulesVersion">) => "A" | "B" | "draw";

export function evaluateAge(age: number, engine: Engine, seeds: number): AgeResult {
  const rng = mulberry32(PANEL_SEED + age);
  const { panel, duplicates } = panelOfAge(age);
  const winrate = new Map<string, number>();
  const directional = new Map<string, number>();
  const wins = new Map<string, number>(panel.map((c) => [c.name, 0]));
  for (let i = 0; i < panel.length; i++) {
    for (let j = i + 1; j < panel.length; j++) {
      const seedBase = (rng.next() % 1_000_000) * 64;
      let xWins = 0;
      let yWins = 0;
      for (let k = 0; k < seeds; k++) {
        const xIsA = k % 2 === 0;
        const winner = engine({
          seed: seedBase + k,
          armyA: { units: xIsA ? panel[i].units : panel[j].units },
          armyB: { units: xIsA ? panel[j].units : panel[i].units },
          budgetSupply: BUDGET,
        });
        if (winner === "draw") continue;
        if ((winner === "A") === xIsA) xWins++;
        else yWins++;
      }
      directional.set(`${panel[i].name}|${panel[j].name}`, xWins / seeds);
      directional.set(`${panel[j].name}|${panel[i].name}`, yWins / seeds);
      wins.set(panel[i].name, wins.get(panel[i].name)! + xWins);
      wins.set(panel[j].name, wins.get(panel[j].name)! + yWins);
    }
  }
  for (const c of panel) winrate.set(c.name, wins.get(c.name)! / (seeds * (panel.length - 1)));
  let maxRate = -1;
  let maxName = "?";
  for (const [n, r] of winrate)
    if (r > maxRate) {
      maxRate = r;
      maxName = n;
    }
  let cycle: [string, string, string] | null = null;
  outer: for (const x of panel)
    for (const y of panel)
      for (const z of panel) {
        if (x === y || y === z || x === z) continue;
        const d = (a: Compo, b: Compo) => directional.get(`${a.name}|${b.name}`) ?? 0;
        if (d(x, y) > GATE_CYCLE_MIN && d(y, z) > GATE_CYCLE_MIN && d(z, x) > GATE_CYCLE_MIN) {
          cycle = [x.name, y.name, z.name];
          break outer;
        }
      }
  return {
    age,
    panel,
    duplicates,
    winrate,
    directional,
    maxName,
    maxRate,
    g1: maxRate <= GATE_MAX_WINRATE,
    cycle,
  };
}

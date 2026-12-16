/** Banc ÉQUILIBRAGE MÊLÉE 4.2 (balance-v3, feedback Adrien 16/12).
 *
 *  Mesure, sur des batailles TYPES + le cas d'Adrien + les presets du labo,
 *  la décomposition des dégâts (tir / à-côté / choc / mêlée / tireur pris
 *  au contact), la FENÊTRE DE TIR GRATUITE (rounds de tir avant le premier
 *  coup de mêlée), la durée et l'issue — pour v4 d'origine ("4"), chaque
 *  levier 4.2 isolé, et 4.2 complète. Win-rates sur SEEDS seeds.
 *  Optionnel `--gates` : gates R1 du panel (tools/panel-v3.ts) v4 vs 4.2.
 *  Aucun fichier écrit : sortie Markdown sur stdout (reprise au rapport).
 *  Usage : npx tsx tools/balance-melee-v4-2.ts [--gates] [--levers] */
import { RULES_V4, RULES_V4_2, RULES_VERSION_V4, RULES_VERSION_V4_0 } from "../src/index";
import { simulateV4With } from "../src/v4/combat";
import type { ParamsV4 } from "../src/v4/rules";
import type { SimLogV4, StackInput } from "../src/types";
import { LAB_PRESETS } from "../lab/battle-lab";
import { AGES, evaluateAge, type Engine } from "./panel-v3";

const W = "WarSelection/";
const SEEDS = 16;

interface Battle {
  key: string;
  label: string;
  seed: number;
  A: StackInput[];
  B: StackInput[];
}

const u = (id: string, count: number): StackInput => ({ id: W + id, count });

export const BATTLES: Battle[] = [
  {
    key: "adrien",
    label: "(a) cas Adrien — 60 archers légers (2/a) vs 12 éléphants (3/aw)",
    seed: 18,
    A: [u("2/a/archer_light", 60)],
    B: [u("3/aw/elephant", 12)],
  },
  {
    key: "a-longbow",
    label: "(a') 60 arcs longs (3/ew) vs 12 éléphants",
    seed: 18,
    A: [u("3/ew/longbow", 60)],
    B: [u("3/aw/elephant", 12)],
  },
  {
    key: "b-cuir",
    label: "(b) charge — 15 cuirassiers (3/ew) vs ligne de 30 mousquetaires (3/ew)",
    seed: 7,
    A: [u("3/ew/cuirassier", 15)],
    B: [u("3/ew/musketeer", 30)],
  },
  {
    key: "b-knight",
    label: "(b') charge — 15 chevaliers (3/ee) vs 30 arcs longs (3/ew)",
    seed: 7,
    A: [u("3/ee/knight", 15)],
    B: [u("3/ew/longbow", 30)],
  },
  {
    key: "c-pike",
    label: "(c) 30 piquiers (3/ew) vs 30 mousquetaires (3/ew)",
    seed: 7,
    A: [u("3/ew/pikeman", 30)],
    B: [u("3/ew/musketeer", 30)],
  },
  {
    key: "c-sword",
    label: "(c') 30 épéistes (2/e) vs 30 archers (2/e) — âge 2",
    seed: 7,
    A: [u("2/e/swordman", 30)],
    B: [u("2/e/archer", 30)],
  },
  ...LAB_PRESETS.map((p) => ({
    key: "preset-" + p.key,
    label: `preset « ${p.name} »`,
    seed: p.lab.seed,
    A: p.lab.A.map((s) => ({ id: s.id, count: s.count })),
    B: p.lab.B.map((s) => ({ id: s.id, count: s.count })),
  })),
];

const RANGED_CAUSES = new Set(["tir", "tir-repli", "a-cote"]);

export interface Breakdown {
  winner: string;
  rounds: number;
  /** premier round avec un coup de CONTACT (0 = jamais) */
  firstContact: number;
  /** rounds où au moins une volée est partie AVANT le premier contact */
  freeFire: number;
  dmg: { A: Record<string, number>; B: Record<string, number> };
  lostA: number;
  lostB: number;
  engagedA: number;
  engagedB: number;
}

export function breakdown(log: SimLogV4): Breakdown {
  const dmg = { A: {} as Record<string, number>, B: {} as Record<string, number> };
  let firstContact = 0;
  let freeFire = 0;
  for (const r of log.rounds) {
    let contact = false;
    let volley = false;
    for (const a of r.acts) {
      const k = a.cause === "a-cote" ? "tir" : a.cause === "tir-repli" ? "tir" : a.cause;
      dmg[a.side][k] = (dmg[a.side][k] ?? 0) + a.dmg;
      if (RANGED_CAUSES.has(a.cause)) volley = true;
      else contact = true;
    }
    if (contact && firstContact === 0) firstContact = r.r;
    if (volley && firstContact === 0) freeFire++;
  }
  const sum = (xs: ReadonlyArray<{ count: number }>) => xs.reduce((s, x) => s + x.count, 0);
  return {
    winner: log.result.winner,
    rounds: log.stats.rounds,
    firstContact,
    freeFire,
    dmg,
    lostA: log.outcome.A.totalLost,
    lostB: log.outcome.B.totalLost,
    engagedA: sum(log.armyA),
    engagedB: sum(log.armyB),
  };
}

const run = (b: Battle, p: ParamsV4, seed: number) =>
  simulateV4With(
    {
      seed,
      rulesVersion: p === RULES_V4 ? RULES_VERSION_V4_0 : RULES_VERSION_V4,
      budgetSupply: null,
      armyA: { units: b.A },
      armyB: { units: b.B },
    },
    p,
  );

export function winRate(
  b: Battle,
  p: ParamsV4,
  seeds = SEEDS,
): { A: number; B: number; d: number; rounds: number } {
  let A = 0;
  let B = 0;
  let d = 0;
  let rounds = 0;
  for (let s = 1; s <= seeds; s++) {
    const log = run(b, p, s);
    rounds += log.stats.rounds;
    if (log.result.winner === "A") A++;
    else if (log.result.winner === "B") B++;
    else d++;
  }
  return { A, B, d, rounds: Math.round(rounds / seeds) };
}

const k = (v: number | undefined) => ((v ?? 0) / 1000).toFixed(0);
const fmtSide = (d: Record<string, number>) => {
  const tir = d["tir"] ?? 0;
  const contact = Object.entries(d)
    .filter(([c]) => c !== "tir")
    .reduce((s, [, v]) => s + v, 0);
  const parts = Object.entries(d)
    .filter(([c]) => c !== "tir")
    .map(([c, v]) => `${c} ${k(v)}`);
  return `tir ${k(tir)} / contact ${k(contact)}${parts.length ? ` (${parts.join(", ")})` : ""}`;
};

/** Ligne de tableau d'une bataille sous un jeu de paramètres. */
export function row(name: string, b: Battle, p: ParamsV4): string {
  const bd = breakdown(run(b, p, b.seed));
  const wr = winRate(b, p);
  return `| ${name} | ${bd.winner} | ${bd.rounds} (${Math.round((bd.rounds * 2 * 1000) / 1000)} s) | ${bd.firstContact || "—"} | ${bd.freeFire} | A ${fmtSide(bd.dmg.A)} | B ${fmtSide(bd.dmg.B)} | ${bd.lostA}/${bd.engagedA} | ${bd.lostB}/${bd.engagedB} | ${wr.A}-${wr.B}-${wr.d} · ${wr.rounds} r |`;
}

export const LEVERS: Array<{ name: string; over: Partial<ParamsV4> }> = [
  { name: "L1 front par profondeur", over: { FRONT_BY_DEPTH: 1 } },
  { name: "L2 armes de zone (50 %)", over: { MELEE_AOE: 1, AOE_PCT: 50 } },
  { name: "L3 choc lourd + ébranlé", over: { HEAVY_CHARGE: 1, SHAKEN_PCT: 35 } },
  { name: "L4 repli à pied 50 %", over: { FOOT_KITE_PCT: 50 } },
  { name: "L5 armorTyped tir", over: { RANGED_ARMOR_TYPED: 1 } },
  { name: "L7 sprint de charge (cav.)", over: { CHARGE_SPRINT_CAV_PCT: 187 } },
];

function header(): string[] {
  return [
    "| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
}

function summarizeGates(engine: Engine): string {
  const parts: string[] = [];
  let p1 = 0;
  let p2 = 0;
  for (const age of AGES) {
    const r = evaluateAge(age, engine, 32);
    if (r.g1) p1++;
    if (r.cycle) p2++;
    parts.push(
      `a${age} ${r.g1 ? "P" : "F"}${Math.round(100 * r.maxRate)}(${r.maxName.replace(/^age\d-/, "")})${r.cycle ? "+c" : "-c"}`,
    );
  }
  return `G1 ${p1}/${AGES.length} G2 ${p2}/${AGES.length} | ${parts.join(" ")}`;
}

const engineWith =
  (p: ParamsV4): Engine =>
  (input) =>
    simulateV4With({ ...input, rulesVersion: RULES_VERSION_V4 }, p).result.winner;

function main() {
  const levers = process.argv.includes("--levers");
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  const out: string[] = [];
  for (const b of BATTLES) {
    if (only && !b.key.includes(only)) continue;
    out.push(`### ${b.label} — seed ${b.seed}`, "", ...header());
    out.push(row(`v4 (« ${RULES_VERSION_V4_0} »)`, b, RULES_V4));
    if (levers) {
      for (const l of LEVERS) out.push(row(l.name, b, { ...RULES_V4, ...l.over } as ParamsV4));
    }
    out.push(row(`**4.2 complète**`, b, RULES_V4_2));
    out.push("");
  }
  console.log(out.join("\n"));
  if (process.argv.includes("--gates")) {
    console.log("\n### Gates R1 (panel synthétique, 32 seeds)\n");
    console.log(`- v4 « 4 » : ${summarizeGates(engineWith(RULES_V4))}`);
    if (levers) {
      for (const l of LEVERS) {
        console.log(
          `- ${l.name} : ${summarizeGates(engineWith({ ...RULES_V4, ...l.over } as ParamsV4))}`,
        );
      }
    }
    console.log(`- 4.2 : ${summarizeGates(engineWith(RULES_V4_2))}`);
  }
}

main();

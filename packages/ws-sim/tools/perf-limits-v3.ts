/** Banc perf limits-v3 (lane limits-v3, 16/12/2026) — simule des grandes
 *  batailles v4 (200v200, 400v400, doublons, 64 stacks) et mesure durée,
 *  rounds, mémoire. Usage :
 *    node --experimental-strip-types packages/ws-sim/tools/perf-limits-v3.ts
 *  Sortie : une ligne JSON par scénario. Aucun effet de bord. */
import { simulateV4 } from "../src/v4/combat.ts";
import { RULES_VERSION_V4 } from "../src/v4/rules.ts";
import type { StackInput } from "../src/types.ts";

const P = "WarSelection/3/";
/** Répartit `total` soldats sur `ids` (cycliques) en `stacks` troupes. */
function army(ids: string[], total: number, stacks: number): StackInput[] {
  const base = Math.floor(total / stacks);
  return Array.from({ length: stacks }, (_, i) => ({
    id: P + ids[i % ids.length],
    count: base + (i < total - base * stacks ? 1 : 0),
  }));
}
const EU = ["ee/pikeman", "ee/crossbow", "ew/longbow", "ee/cuirassier", "ee/catapult", "ee/grenadier"];
const AS = ["aw/janissary", "aw/azap", "aw/sarbaz", "aw/oglan", "aw/mamluk", "aw/elephant", "aw/ballista"];

const SCEN: Array<[string, number, number]> = [
  ["160v160 · 6/7 stacks (ancien plafond)", 160, 0],
  ["200v200 · 6/7 stacks", 200, 0],
  ["200v200 · 12 stacks (doublons)", 200, 12],
  ["400v400 · 6/7 stacks", 400, 0],
  ["400v400 · 16 stacks (doublons)", 400, 16],
  ["400v400 · 64 stacks (doublons, seuil dur)", 400, 64],
  ["2000v2000 · 64 stacks", 2000, 64],
  ["10000v10000 · 64 stacks (seuil dur lab)", 10000, 64],
];
const REPS = Number(process.env.REPS ?? 5);
for (const [name, n, st] of SCEN) {
  const input = {
    seed: 18,
    rulesVersion: RULES_VERSION_V4,
    budgetSupply: null,
    armyA: { units: army(EU, n, st || EU.length) },
    armyB: { units: army(AS, n, st || AS.length) },
  };
  const heap0 = process.memoryUsage().heapUsed;
  const times: number[] = [];
  let log = simulateV4(input);
  for (let r = 0; r < REPS; r++) {
    const t0 = performance.now();
    log = simulateV4(input);
    times.push(performance.now() - t0);
  }
  const bytes = JSON.stringify(log).length;
  const lost = { A: log.outcome.A.totalLost, B: log.outcome.B.totalLost };
  times.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      name,
      stacks: [input.armyA.units.length, input.armyB.units.length],
      ms_median: Math.round(times[times.length >> 1] * 10) / 10,
      ms_max: Math.round(times[times.length - 1] * 10) / 10,
      rounds: log.rounds.length,
      winner: log.result.winner,
      reason: log.result.reason,
      lost,
      logKo: Math.round(bytes / 1024),
      heapDeltaMo: Math.round(((process.memoryUsage().heapUsed - heap0) / 1048576) * 10) / 10,
    }),
  );
}

/* Stabilité mémoire : N simulations 400v400 · 16 stacks, heap après GC
   (node --expose-gc) mesuré tous les N/4 — doit rester plat. */
const gc = (globalThis as { gc?: () => void }).gc;
if (gc) {
  const N = Number(process.env.MEM_N ?? 400);
  const input = {
    seed: 7,
    rulesVersion: RULES_VERSION_V4,
    budgetSupply: null,
    armyA: { units: army(EU, 400, 16) },
    armyB: { units: army(AS, 400, 16) },
  };
  const ref = JSON.stringify(simulateV4(input));
  const heap: number[] = [];
  let same = true;
  for (let i = 1; i <= N; i++) {
    if (JSON.stringify(simulateV4(input)) !== ref) same = false;
    if (i % (N / 4) === 0) {
      gc();
      heap.push(Math.round((process.memoryUsage().heapUsed / 1048576) * 10) / 10);
    }
  }
  console.log(JSON.stringify({ name: "mémoire 400v400·16 ×" + N, heapMoAfterGc: heap, deterministic: same }));
}

/** Lane limits-v3 — troupes illimitées (avertissements, pas de blocage)
 *  + doublons d'unités : stackIds `id#n`, comptabilité distincte par
 *  stack, seuils avertissement vs durs, rétrocompatibilité des liens,
 *  grandes batailles (200v200, 400v400). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_STACKS_PER_ARMY,
  MAX_STACKS_PER_ARMY_V4,
  RULES_VERSION_V1,
  RULES_VERSION_V2,
  RULES_VERSION_V4,
  RULES_VERSION_V5,
  SimError,
  getUnit,
  roster,
  simulate,
  simulateV4,
  stackIdsOf,
  stackOrdinalOf,
  unitIdOf,
} from "@ws/sim";
import type { SimLogV4, StackInput } from "@ws/sim";
import {
  LAB_LIMITS,
  LAB_PRESETS,
  LAB_WARN,
  aliveSeries,
  checkLab,
  decodeLab,
  encodeLab,
  labWarnings,
  sameBattle,
  squadReport,
  squadReportAt,
  stackStateAt,
  toSimInput,
  type LabSetup,
} from "../../packages/ws-sim/lab/battle-lab";

const supply = (id: string) => getUnit(id)?.supply;
const hp = (id: string) => getUnit(id)?.hp;
const run = (lab: LabSetup) => simulateV4(toSimInput(lab, RULES_VERSION_V4));
const P = "WarSelection/3/";
const LB = P + "ew/longbow";
const PK = P + "ee/pikeman";
const JA = P + "aw/janissary";
const AZ = P + "aw/azap";

/** `total` soldats répartis en `stacks` troupes sur `ids` (cycliques). */
function army(ids: string[], total: number, stacks: number): StackInput[] {
  const base = Math.floor(total / stacks);
  return Array.from({ length: stacks }, (_, i) => ({
    id: P + ids[i % ids.length],
    count: base + (i < total - base * stacks ? 1 : 0),
  }));
}
const EU = ["ee/pikeman", "ee/crossbow", "ew/longbow", "ee/cuirassier", "ee/catapult", "ee/grenadier"];
const AS = ["aw/janissary", "aw/azap", "aw/sarbaz", "aw/oglan", "aw/mamluk", "aw/elephant", "aw/ballista"];
const big = (n: number, stacks: number): LabSetup => ({
  seed: 18,
  budget: null,
  A: army(EU, n, stacks || EU.length),
  B: army(AS, n, stacks || AS.length),
});

describe("stackIds (src/stacks.ts)", () => {
  it("1re occurrence = id ; suivantes = id#n ; aller-retour", () => {
    const sids = stackIdsOf([{ id: LB }, { id: PK }, { id: LB }, { id: LB }]);
    expect(sids).toEqual([LB, PK, LB + "#2", LB + "#3"]);
    expect(sids.map(unitIdOf)).toEqual([LB, PK, LB, LB]);
    expect(sids.map(stackOrdinalOf)).toEqual([1, 1, 2, 3]);
  });

  it("aucun id du roster ne contient le séparateur #", () => {
    expect(roster.some((u) => u.id.includes("#"))).toBe(false);
  });
});

describe("moteur v4 : doublons", () => {
  const lab: LabSetup = {
    seed: 42,
    budget: null,
    A: [
      { id: LB, count: 10 },
      { id: PK, count: 12 },
      { id: LB, count: 7 },
    ],
    B: [
      { id: JA, count: 15 },
      { id: JA, count: 9 },
    ],
  };
  const log = run(lab);

  it("accepte la même unité en plusieurs stacks (clés distinctes)", () => {
    expect(Object.keys(log.start).sort()).toEqual(
      ["A:" + LB, "A:" + LB + "#2", "A:" + PK, "B:" + JA, "B:" + JA + "#2"].sort(),
    );
    // écho de l'entrée : ids RÉELS, ordre d'entrée
    expect(log.armyA.map((u) => u.id)).toEqual([LB, PK, LB]);
  });

  it("stats partagées : bande du doublon = alias de celle de l'unité", () => {
    expect(log.bands[LB + "#2"]).toEqual(log.bands[LB]);
    expect(log.bands[JA + "#2"]).toEqual(log.bands[JA]);
  });

  it("le log ne porte que des stackIds connus (src, tgt, moves, losses, pos)", () => {
    const sidsA = new Set(stackIdsOf(log.armyA));
    const sidsB = new Set(stackIdsOf(log.armyB));
    const known = (side: string, id: string) => (side === "A" ? sidsA : sidsB).has(id);
    const other = (s: string) => (s === "A" ? "B" : "A");
    let actsSeen = 0;
    for (const R of log.rounds) {
      for (const a of R.acts) {
        actsSeen++;
        expect(known(a.side, a.src), a.src).toBe(true);
        expect(known(other(a.side), a.tgt), a.tgt).toBe(true);
      }
      for (const m of R.moves) expect(known(m.side, m.id), m.id).toBe(true);
      for (const k of [...Object.keys(R.losses), ...Object.keys(R.pos)])
        expect(known(k[0], k.slice(2)), k).toBe(true);
    }
    expect(actsSeen).toBeGreaterThan(0);
  });

  it("comptabilité DISTINCTE par stack : pertes du log = bilan, par clé", () => {
    const rep = squadReport(log);
    expect(rep.map((r) => r.key)).toEqual([
      "A:" + LB,
      "A:" + PK,
      "A:" + LB + "#2",
      "B:" + JA,
      "B:" + JA + "#2",
    ]);
    const second = rep.find((r) => r.key === "A:" + LB + "#2")!;
    expect(second).toMatchObject({ id: LB, stackId: LB + "#2", ordinal: 2, copies: 2, count: 7 });
    expect(rep.find((r) => r.key === "A:" + PK)).toMatchObject({ ordinal: 1, copies: 1 });
    for (const r of rep) {
      const lost = log.rounds.reduce((s, R) => s + (R.losses[r.key] ?? 0), 0);
      expect(r.lost, r.key).toBe(lost);
      expect(r.lost).toBeLessThanOrEqual(r.count);
    }
    // les survivants sont rapportés par stack (stackId)
    for (const s of [...log.outcome.A.survivors, ...log.outcome.B.survivors]) {
      expect(rep.some((r) => r.stackId === s.id)).toBe(true);
    }
    // effectifs par camp cohérents
    const al = aliveSeries(log);
    expect(al.A[0]).toBe(29);
    expect(al.B[0]).toBe(24);
  });

  it("dégâts effectifs EN DIRECT et état vivant par stack doublon", () => {
    const live = squadReportAt(log, log.rounds.length, hp);
    const total = (side: string) => live.filter((r) => r.side === side).reduce((s, r) => s + r.takenEff, 0);
    expect(total("A")).toBeGreaterThan(0);
    for (const r of live) {
      const st = stackStateAt(log, r.key, log.rounds.length, hp(r.id)!);
      expect(st.alive, r.key).toBe(r.count - r.lost);
      expect(st.hpMax).toBe(r.count * hp(r.id)!);
    }
  });

  it("déterministe ; ordre d'entrée des doublons = numérotation", () => {
    expect(JSON.stringify(run(lab))).toBe(JSON.stringify(log));
    const swapped = run({ ...lab, A: [lab.A[2], lab.A[1], lab.A[0]] });
    // la troupe de 7 devient la 1re (id), celle de 10 la 2e (id#2)
    expect(swapped.armyA.map((u) => u.count)).toEqual([7, 12, 10]);
    expect(swapped.outcome.A.survivors.every((s) => [LB, LB + "#2", PK].includes(s.id))).toBe(true);
  });

  it("sans doublon : log identique à l'historique (golden du duel embarqué)", () => {
    const DUEL = JSON.parse(
      readFileSync(new URL("../../packages/ws-sim/diorama/data/duel.json", import.meta.url), "utf8"),
    ) as SimLogV4;
    const p = LAB_PRESETS.find((x) => x.key === "grande-bataille")!;
    expect(JSON.stringify(run(p.lab))).toBe(JSON.stringify(DUEL));
    expect(Object.keys(DUEL.bands).some((k) => k.includes("#"))).toBe(false);
  });
});

describe("seuils : avertissement vs dur", () => {
  it("moteur v4 : 64 stacks par camp acceptées, 65 refusées (too-many-stacks)", () => {
    const units = (n: number) => Array.from({ length: n }, () => ({ id: LB, count: 1 }));
    const inp = (n: number) => ({
      seed: 1,
      rulesVersion: RULES_VERSION_V4,
      budgetSupply: null,
      armyA: { units: units(n) },
      armyB: { units: [{ id: JA, count: 3 }] },
    });
    expect(MAX_STACKS_PER_ARMY_V4).toBe(64);
    expect(() => simulateV4(inp(64))).not.toThrow();
    try {
      simulateV4(inp(65));
      throw new Error("aurait dû lever");
    } catch (e) {
      expect(e).toBeInstanceOf(SimError);
      expect((e as SimError).code).toBe("too-many-stacks");
    }
  });

  it("autres versions inchangées : doublon refusé, 12 stacks au plus", () => {
    for (const rv of [RULES_VERSION_V1, RULES_VERSION_V2, RULES_VERSION_V5]) {
      expect(() =>
        simulate({
          seed: 1,
          rulesVersion: rv,
          armyA: { units: [{ id: LB, count: 3 }, { id: LB, count: 2 }] },
          armyB: { units: [{ id: JA, count: 3 }] },
        }),
      ).toThrow(/double/);
    }
    expect(MAX_STACKS_PER_ARMY).toBe(12);
  });

  it("composeur : seuils durs jamais plus larges que le moteur", () => {
    expect(LAB_LIMITS.maxStacks).toBeLessThanOrEqual(MAX_STACKS_PER_ARMY_V4);
    expect(LAB_LIMITS).toMatchObject({ maxStacks: 64, maxCount: 1000, maxSoldiersPerSide: 10_000, maxBudget: 100_000 });
    // à la borne : accepté ; au-delà : refusé avec « limite technique »
    const at = Array.from({ length: 10 }, () => ({ id: LB, count: 1_000 }));
    expect(checkLab({ seed: 1, budget: null, A: at, B: [{ id: JA, count: 1 }] }, supply)).toBe(null);
    expect(
      checkLab({ seed: 1, budget: null, A: [...at, { id: PK, count: 1 }], B: [{ id: JA, count: 1 }] }, supply),
    ).toMatch(/limite technique/);
  });

  it("ancien plafond levé : 200 contre 200, 9 troupes, doublons → valide, AUCUN avertissement", () => {
    const lab = big(200, 9);
    expect(checkLab(lab, supply)).toBe(null);
    expect(labWarnings(lab)).toEqual([]);
  });

  it("avertissements non bloquants au-delà de 200 soldats / 16 troupes par camp", () => {
    expect(LAB_WARN).toEqual({ soldiersPerSide: 200, stacksPerSide: 16 });
    const lab = { ...big(400, 17), B: army(AS, 201, 7) };
    expect(checkLab(lab, supply)).toBe(null); // valide : pas de blocage
    const w = labWarnings(lab);
    expect(w.map((x) => [x.side, x.kind, x.value])).toEqual([
      ["A", "soldiers", 400],
      ["A", "stacks", 17],
      ["B", "soldiers", 201],
    ]);
    expect(w[0].msg).toBe(
      "L'armée bleue compte 400 soldats : au-delà de 200 soldats par armée, performance et lisibilité dégradées.",
    );
    expect(labWarnings({ A: army(EU, 200, 16), B: army(AS, 200, 16) })).toEqual([]);
  });

  it("budget : libre (null) ou 1–100 000", () => {
    const lab = big(200, 0);
    expect(checkLab({ ...lab, budget: 100_000 }, supply)).toBe(null);
    expect(checkLab({ ...lab, budget: 100_001 }, supply)).toMatch(/budget/);
  });
});

describe("lien de partage : doublons + rétrocompatibilité", () => {
  it("aller-retour d'un lien avec doublons (ordre et effectifs conservés)", () => {
    const lab: LabSetup = {
      seed: 7,
      budget: null,
      A: [
        { id: LB, count: 10 },
        { id: PK, count: 12 },
        { id: LB, count: 7 },
      ],
      B: [{ id: AZ, count: 4 }, { id: AZ, count: 4, formation: null, x: null }],
    };
    const h = encodeLab(lab);
    expect(h).toBe("#s=7&b=0&A=3/ew/longbow*10,3/ee/pikeman*12,3/ew/longbow*7&B=3/aw/azap*4,3/aw/azap*4");
    const r = decodeLab(h, supply);
    if (!r.ok) throw new Error(String(r.error));
    expect(r.lab.A).toEqual(lab.A);
    expect(JSON.stringify(run(r.lab))).toBe(JSON.stringify(run(lab)));
  });

  it("placement (fA/xA) aligné sur chaque doublon", () => {
    const lab: LabSetup = {
      seed: 7,
      budget: null,
      A: [
        { id: LB, count: 10, x: 20 },
        { id: LB, count: 7, formation: "deep_ranks" },
      ],
      B: [{ id: JA, count: 12 }],
    };
    const r = decodeLab(encodeLab(lab), supply);
    if (!r.ok) throw new Error(String(r.error));
    expect(r.lab.A).toEqual(lab.A);
    const log = run(r.lab);
    expect(log.start["A:" + LB]).toBe(20_000);
    expect(log.armyA[1]).toEqual({ id: LB, count: 7, formation: "deep_ranks" });
  });

  it("liens anciens (sans doublon) : hash et simulation identiques", () => {
    for (const p of LAB_PRESETS) {
      const h = encodeLab(p.lab);
      expect(h).not.toContain("#2");
      const r = decodeLab(h, supply);
      if (!r.ok) throw new Error(p.key);
      expect(r.lab).toEqual(p.lab);
      expect(sameBattle(r.lab, p.lab)).toBe(true);
      expect(JSON.stringify(run(r.lab))).toBe(JSON.stringify(run(p.lab)));
    }
    // lien historique littéral (test « aller-retour exact » d'origine)
    const old = "#s=18&b=79&A=3/ee/pikeman*23,3/ew/cannon/elevation*2&B=3/aw/janissary*21";
    const r = decodeLab(old, supply);
    expect(r.ok && encodeLab(r.lab)).toBe(old);
  });

  it("sameBattle distingue 1 troupe de 20 et 2 troupes de 10", () => {
    const one: LabSetup = { seed: 1, budget: null, A: [{ id: LB, count: 20 }], B: [{ id: JA, count: 5 }] };
    const two: LabSetup = { ...one, A: [{ id: LB, count: 10 }, { id: LB, count: 10 }] };
    expect(sameBattle(one, two)).toBe(false);
  });
});

describe("grandes batailles (perf)", () => {
  const timed = (lab: LabSetup) => {
    const t0 = performance.now();
    const log = run(lab);
    return { log, ms: performance.now() - t0 };
  };

  it("200 contre 200 : simulée vite, annihilation ou timeout cohérents", () => {
    const { log, ms } = timed(big(200, 12));
    expect(ms).toBeLessThan(2_000); // banc : ~6 ms (tools/perf-limits-v3.ts)
    const lost = log.outcome.A.totalLost + log.outcome.B.totalLost;
    expect(lost).toBeGreaterThan(0);
    const rep = squadReport(log);
    expect(rep).toHaveLength(24);
    for (const side of ["A", "B"] as const)
      expect(rep.filter((r) => r.side === side).reduce((s, r) => s + r.lost, 0)).toBe(log.outcome[side].totalLost);
    if (log.result.reason === "annihilation") {
      const w = log.result.winner === "A" ? "B" : "A";
      expect(log.outcome[w].totalLost).toBe(200);
    }
  });

  it("400 contre 400 (averti) : simulée, cohérente, déterministe", () => {
    const lab = big(400, 16);
    expect(labWarnings(lab).filter((x) => x.kind === "soldiers")).toHaveLength(2);
    const a = timed(lab),
      b = timed(lab);
    expect(a.ms).toBeLessThan(2_000); // banc : ~9 ms
    expect(JSON.stringify(a.log)).toBe(JSON.stringify(b.log));
    const al = aliveSeries(a.log);
    expect(al.A[0]).toBe(400);
    expect(al.B[0]).toBe(400);
    expect(al.A.at(-1)).toBe(400 - a.log.outcome.A.totalLost);
  });
});

/** Laboratoire de bataille (BÊTA) — briques page hors moteur :
 *  lien de partage, bilan par escouade, état vivant, presets. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES_VERSION_V4, getUnit, rangeBandV4, simulateV4 } from "@ws/sim";
import type { SimLogV4 } from "@ws/sim";
import {
  LAB_LIMITS,
  LAB_PRESETS,
  aliveSeries,
  autoPlacement,
  checkLab,
  decodeLab,
  encodeLab,
  labOfLog,
  sameBattle,
  squadReport,
  stackStateAt,
  toSimInput,
  type LabSetup,
} from "../../packages/ws-sim/lab/battle-lab";

const supply = (id: string) => getUnit(id)?.supply;
const DUEL = JSON.parse(
  readFileSync(new URL("../../packages/ws-sim/diorama/data/duel.json", import.meta.url), "utf8"),
) as SimLogV4;
const run = (lab: LabSetup) => simulateV4(toSimInput(lab, RULES_VERSION_V4));

describe("lien de partage (hash)", () => {
  const lab: LabSetup = {
    seed: 18,
    budget: 79,
    A: [
      { id: "WarSelection/3/ee/pikeman", count: 23 },
      { id: "WarSelection/3/ew/cannon/elevation", count: 2 },
    ],
    B: [{ id: "WarSelection/3/aw/janissary", count: 21 }],
  };

  it("aller-retour exact, ordre (placement) conservé", () => {
    const h = encodeLab(lab);
    expect(h).toBe("#s=18&b=79&A=3/ee/pikeman*23,3/ew/cannon/elevation*2&B=3/aw/janissary*21");
    expect(decodeLab(h, supply)).toEqual({ ok: true, lab });
  });

  it("budget absent = libre (b=0)", () => {
    const h = encodeLab({ ...lab, budget: null });
    expect(h).toContain("&b=0&");
    const r = decodeLab(h, supply);
    expect(r.ok && r.lab.budget).toBe(null);
  });

  it("hash vide ou sans composition → contenu par défaut, sans erreur", () => {
    expect(decodeLab("", supply)).toEqual({ ok: false, error: null });
    expect(decodeLab("#", supply)).toEqual({ ok: false, error: null });
    expect(decodeLab("#aide", supply)).toEqual({ ok: false, error: null });
  });

  it("refuse proprement les liens invalides", () => {
    const bad = (h: string) => {
      const r = decodeLab(h, supply);
      expect(r.ok).toBe(false);
      return r.ok ? "" : r.error;
    };
    expect(bad("#A=3/ee/pikeman*3&B=3/aw/azap*3")).toMatch(/seed/);
    expect(bad("#s=1&A=3/ee/pikeman*x&B=3/aw/azap*3")).toMatch(/illisible/);
    expect(bad("#s=1&A=3/ee/nope*3&B=3/aw/azap*3")).toMatch(/inconnue/);
    expect(bad("#s=1&A=3/ee/pikeman*3,3/ee/pikeman*2&B=3/aw/azap*3")).toMatch(/double/);
    expect(bad("#s=1&A=3/ee/pikeman*61&B=3/aw/azap*3")).toMatch(/effectif/);
    expect(bad("#s=1&A=3/ee/pikeman*3&B=")).toMatch(/aucune/);
    expect(bad("#s=1&b=10&A=3/ee/pikeman*11&B=3/aw/azap*3")).toMatch(/budget/);
    expect(bad("#s=1&A=3/ee/pikeman*3&B=3/aw/azap*3;alert(1)")).toMatch(/illisible/);
  });

  it("bornes du composeur jamais plus larges que celles du moteur", () => {
    const many = Array.from({ length: LAB_LIMITS.maxStacks + 1 }, (_, i) => ({
      id: getIdOfIndex(i),
      count: 1,
    }));
    expect(
      checkLab(
        { seed: 1, budget: null, A: many, B: [{ id: "WarSelection/3/aw/azap", count: 1 }] },
        supply,
      ),
    ).toMatch(/escouades/);
    const big = [
      { id: "WarSelection/3/ee/pikeman", count: 60 },
      { id: "WarSelection/3/ee/crossbow", count: 60 },
      { id: "WarSelection/3/ee/grenadier", count: 60 },
    ];
    expect(checkLab({ seed: 1, budget: null, A: big, B: big }, supply)).toMatch(/soldats/);
  });

  it("même lien → même bataille (rejeu identique)", () => {
    const r = decodeLab(encodeLab(lab), supply);
    if (!r.ok) throw new Error("décodage");
    expect(JSON.stringify(run(r.lab))).toBe(JSON.stringify(run(lab)));
  });
});

function getIdOfIndex(i: number): string {
  const ids = [
    "pikeman",
    "crossbow",
    "grenadier",
    "cuirassier",
    "catapult",
    "knight",
    "halberdier",
    "landsknecht",
    "militiaman",
  ];
  return "WarSelection/3/ee/" + ids[i];
}

describe("presets", () => {
  it("Grande bataille = duel.json embarqué, au caractère près", () => {
    const p = LAB_PRESETS.find((x) => x.key === "grande-bataille")!;
    expect(JSON.stringify(run(p.lab))).toBe(JSON.stringify(DUEL));
    expect(sameBattle(p.lab, labOfLog(DUEL))).toBe(true);
  });

  it("tous valides et jouables (v4 tel quel)", () => {
    for (const p of LAB_PRESETS) {
      expect(checkLab(p.lab, supply), p.key).toBe(null);
      const log = run(p.lab);
      expect(log.rulesVersion).toBe(RULES_VERSION_V4);
      expect(log.rounds.length).toBeGreaterThan(5);
    }
  });

  it("le placement ne change pas l'issue (moteur 1D, stacks triées par id)", () => {
    const p = LAB_PRESETS[0].lab;
    const shuffled = { ...p, A: [...p.A].reverse(), B: [...p.B].reverse() };
    expect(sameBattle(p, shuffled)).toBe(true);
    const a = run(p),
      b = run(shuffled);
    expect(JSON.stringify(a.rounds)).toBe(JSON.stringify(b.rounds));
    expect(a.result).toEqual(b.result);
  });

  it("placement auto : mêlée/choc au centre, siège aux ailes", () => {
    const role = (id: string) => rangeBandV4(getUnit(id)!).role;
    const order = autoPlacement(LAB_PRESETS[0].lab.A, role).map((u) => u.id.split("/").pop());
    expect(order).toEqual([
      "grenadier",
      "crossbow",
      "pikeman",
      "cuirassier",
      "longbow",
      "catapult",
    ]);
  });
});

describe("bilan de fin par escouade", () => {
  const rep = squadReport(DUEL);

  it("une ligne par stack, pertes = outcome du moteur", () => {
    expect(rep).toHaveLength(DUEL.armyA.length + DUEL.armyB.length);
    for (const side of ["A", "B"] as const) {
      const lost = rep.filter((r) => r.side === side).reduce((s, r) => s + r.lost, 0);
      expect(lost).toBe(DUEL.outcome[side].totalLost);
    }
    const cat = rep.find((r) => r.key === "A:WarSelection/3/ee/catapult")!;
    expect(cat.lost).toBe(0);
    expect(cat.wipedAt).toBe(null);
  });

  it("dégâts : infligés d'un camp = reçus de l'autre = stats du log", () => {
    const sum = (side: "A" | "B", k: "dealt" | "taken") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r[k], 0);
    expect(sum("A", "dealt")).toBe(DUEL.stats.dmgA);
    expect(sum("B", "dealt")).toBe(DUEL.stats.dmgB);
    expect(sum("A", "dealt")).toBe(sum("B", "taken"));
    expect(sum("B", "dealt")).toBe(sum("A", "taken"));
  });

  it("précision : jets / touches = stats du log ; portée tenue dans la bande", () => {
    const shots = (side: "A" | "B") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r.shots, 0);
    const hits = (side: "A" | "B") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r.hits, 0);
    expect(shots("A")).toBe(DUEL.stats.shotsA);
    expect(hits("A")).toBe(DUEL.stats.hitsA);
    expect(shots("B")).toBe(DUEL.stats.shotsB);
    expect(hits("B")).toBe(DUEL.stats.hitsB);
    for (const r of rep) {
      expect(r.hits + r.misses).toBe(r.shots);
      if (r.meanDist === null) continue;
      const band = DUEL.bands[r.id];
      expect(r.meanDist).toBeGreaterThan(band.min);
      expect(r.meanDist).toBeLessThanOrEqual(band.max);
      expect(r.minDist!).toBeLessThanOrEqual(r.meanDist);
      expect(r.maxDist!).toBeGreaterThanOrEqual(r.meanDist);
    }
    const melee = rep.find((r) => r.key === "B:WarSelection/3/aw/janissary")!;
    expect(melee.shots).toBe(0);
    expect(melee.meanDist).toBe(null);
  });

  it("effectifs par round : départ, décroissance, fin = survivants", () => {
    const s = aliveSeries(DUEL);
    expect(s.A).toHaveLength(DUEL.rounds.length + 1);
    expect(s.A[0]).toBe(67);
    expect(s.B[0]).toBe(58);
    expect(s.A.at(-1)).toBe(3);
    expect(s.B.at(-1)).toBe(0);
    for (let i = 1; i < s.A.length; i++) expect(s.A[i]).toBeLessThanOrEqual(s.A[i - 1]);
  });
});

describe("état vivant d'une stack (inspection)", () => {
  it("report des dégâts = règle du moteur : pertes recalculées = pertes du log", () => {
    for (const [side, army] of [
      ["A", DUEL.armyA],
      ["B", DUEL.armyB],
    ] as const) {
      for (const u of army) {
        const key = side + ":" + u.id;
        const hp = getUnit(u.id)!.hp;
        let prev = stackStateAt(DUEL, key, 0, hp);
        expect(prev.alive).toBe(u.count);
        expect(prev.hp).toBe(prev.hpMax);
        for (let r = 1; r <= DUEL.rounds.length; r++) {
          const st = stackStateAt(DUEL, key, r, hp);
          // PV restants cohérents avec l'effectif : (alive − 1)·hp < PV ≤ alive·hp
          expect(st.hp).toBeLessThanOrEqual(st.alive * hp);
          if (st.alive > 0) expect(st.hp).toBeGreaterThan((st.alive - 1) * hp);
          else expect(st.hp).toBe(0);
          // les PV qui disparaissent en un round = dégâts reçus ce round (hors anéantissement)
          const inc = DUEL.rounds[r - 1].acts
            .filter((a) => a.side !== side && a.tgt === u.id)
            .reduce((s, a) => s + a.dmg, 0);
          if (st.alive > 0) expect(prev.hp - st.hp).toBe(inc);
          prev = st;
        }
      }
    }
  });

  it("position, distance à l'ennemi, mouvement du round", () => {
    const key = "A:WarSelection/3/ee/catapult";
    const st0 = stackStateAt(DUEL, key, 0, getUnit("WarSelection/3/ee/catapult")!.hp);
    expect(st0.pos).toBe(DUEL.start[key]);
    expect(st0.nearest).toBe(DUEL.openingGap);
    expect(st0.move).toBe(null);
    const halt = DUEL.rounds.findIndex((R) =>
      R.moves.some((m) => m.side === "A" && m.id.endsWith("catapult") && m.kind === "halte"),
    );
    const st = stackStateAt(DUEL, key, halt + 1, 1);
    expect(st.move).toBe("halte");
    expect(st.pos).toBe(DUEL.rounds[halt].pos[key]);
  });
});

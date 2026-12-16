/** Intégration vague 3 (16/12/2026) — cohérence balance-v3 × limits-v3 ×
 *  roster-v3 × diorama-v3 :
 *  - L8 (4.2) : scinder une troupe en doublons ne multiplie plus ses
 *    frappeurs au contact (front partagé par cible) ; sans doublon, aucun
 *    effet ; coupé en « 4 » ;
 *  - le roster étendu simule en 4.2 avec doublons, 200 contre 200 ;
 *  - le labo publié porte le nom FR + nation des 44 unités de l'extension. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES_V4, RULES_V4_2, RULES_VERSION_V4, RULES_VERSION_V4_0, simulate, type StackInput } from "@ws/sim";
import { simulateV4With } from "../../packages/ws-sim/src/v4/combat.ts";
import { UNITS_EXT } from "../../packages/ws-sim/src/data/units-ext.ts";

const P = "WarSelection/3/";
const split = (id: string, total: number, n: number): StackInput[] =>
  Array.from({ length: n }, (_, i) => ({
    id: P + id,
    count: Math.floor(total / n) + (i < total - Math.floor(total / n) * n ? 1 : 0),
  }));
const run = (rv: string, a: StackInput[], b: StackInput[], seed = 7) =>
  simulate({ seed, rulesVersion: rv, budgetSupply: null, armyA: { units: a }, armyB: { units: b } });

describe("L8 — front partagé entre doublons (4.2)", () => {
  it("paramètre : coupé en « 4 », actif en 4.2", () => {
    expect(RULES_V4.DUP_FRONT_POOL).toBe(0);
    expect(RULES_V4_2.DUP_FRONT_POOL).toBe(1);
  });

  it("100 piquiers vs 60 lansquenets : même issue en 1, 5 ou 10 troupes", () => {
    const foe = [{ id: P + "ew/landsknecht", count: 60 }];
    for (const n of [1, 5, 10]) {
      for (const seed of [1, 7, 18]) {
        expect(run(RULES_VERSION_V4, split("ee/pikeman", 100, n), foe, seed).result.winner).toBe("B");
      }
    }
  });

  it("40 chevaliers vs 60 piquiers : scinder en 10 ne retourne plus la bataille", () => {
    const foe = [{ id: P + "ew/pikeman", count: 60 }];
    expect(run(RULES_VERSION_V4, split("ee/knight", 40, 10), foe).result.winner).toBe("B");
    // témoin : sans L8 (paramètres 4.2, levier coupé), l'exploit existe
    const off = simulateV4With(
      { seed: 7, rulesVersion: RULES_VERSION_V4, budgetSupply: null, armyA: { units: split("ee/knight", 40, 10) }, armyB: { units: foe } },
      { ...RULES_V4_2, DUP_FRONT_POOL: 0 },
    );
    expect(off.result.winner).toBe("A");
  });

  it("sans doublon, L8 ne change pas le log (octet près)", () => {
    const input = {
      seed: 18,
      rulesVersion: RULES_VERSION_V4,
      budgetSupply: null,
      armyA: { units: [{ id: P + "ee/pikeman", count: 40 }, { id: P + "ee/crossbow", count: 20 }, { id: P + "ee/knight", count: 10 }] },
      armyB: { units: [{ id: P + "aw/janissary", count: 40 }, { id: P + "aw/azap", count: 30 }, { id: P + "aw/elephant", count: 4 }] },
    };
    expect(JSON.stringify(simulate(input))).toBe(JSON.stringify(simulateV4With(input, { ...RULES_V4_2, DUP_FRONT_POOL: 0 })));
  });

  it("« 4 » : rejeu inchangé même avec doublons (L8 n'agit que sur le front L1)", () => {
    const input = {
      seed: 3,
      rulesVersion: RULES_VERSION_V4_0,
      budgetSupply: null,
      armyA: { units: split("ee/pikeman", 100, 5) },
      armyB: { units: [{ id: P + "ew/landsknecht", count: 60 }] },
    };
    expect(JSON.stringify(simulate(input))).toBe(JSON.stringify(simulateV4With(input, { ...RULES_V4, DUP_FRONT_POOL: 1 })));
  });
});

describe("roster étendu × doublons × 4.2", () => {
  it("200 contre 200 avec chars de l'extension en doublons : simule, entier, déterministe", () => {
    const A: StackInput[] = [
      { id: "WarSelection/5/plu/tank_medium", count: 10 },
      { id: "WarSelection/5/plu/tank_medium", count: 10 },
      { id: "WarSelection/5/motorcycle", count: 30 },
      { id: "WarSelection/5/apc", count: 150 },
    ];
    const B: StackInput[] = [
      { id: "WarSelection/5/tank_light", count: 20 },
      { id: "WarSelection/5/armored_car", count: 90 },
      { id: "WarSelection/5/armored_car", count: 90 },
    ];
    const l1 = run(RULES_VERSION_V4, A, B, 18);
    const l2 = run(RULES_VERSION_V4, A, B, 18);
    expect(JSON.stringify(l1)).toBe(JSON.stringify(l2));
    expect(l1.rulesVersion).toBe("4.2");
    expect(["A", "B", "draw"]).toContain(l1.result.winner);
    for (const r of l1.rounds) for (const a of r.acts) expect(Number.isSafeInteger(a.dmg)).toBe(true);
  });
});

describe("labo publié — CATALOG étendu (build.mjs)", () => {
  const html = readFileSync(new URL("../../public/lab/battle-table.html", import.meta.url), "utf8");
  const index = JSON.parse(readFileSync(new URL("../../lib/units-index.json", import.meta.url), "utf8"));
  const byId = new Map(index.units.map((u: { id: string }) => [u.id, u]));
  it("les 44 unités de l'extension ont leur nom FR officiel", () => {
    expect(UNITS_EXT.length).toBe(44);
    for (const u of UNITS_EXT) {
      const k = u.id.replace(/^WarSelection\//, "");
      const e = (byId.get(k) || byId.get(k.replace(/\/(elevation|wheels)$/, ""))) as { names: { fr: string } } | undefined;
      const fr = ((e && e.names.fr) || k.split("/").pop()!).trim();
      expect(fr, u.id).not.toBe(k.split("/").pop());
      expect(html, u.id).toContain(`${JSON.stringify(u.id)}:[${JSON.stringify(fr)},`);
    }
  });
});

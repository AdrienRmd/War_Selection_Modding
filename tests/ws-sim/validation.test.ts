/** Validation des entrées (F3/A3) — bornes strictes partagées client et
 *  serveur : aucune soumission invalide ne peut scorer. */
import { describe, expect, it } from "vitest";
import { RULES_VERSION_V1 as RULES_VERSION, simulate, SimError, validateArmy } from "@ws/sim";

const army = (units: Array<{ id: string; count: number }>) => ({ units });
const SW = "WarSelection/2/e/swordman";
const AR = "WarSelection/2/e/archer";

const input = (over: Partial<Parameters<typeof simulate>[0]> = {}) => ({
  seed: 42,
  armyA: army([{ id: SW, count: 30 }]),
  armyB: army([{ id: AR, count: 30 }]),
  rulesVersion: RULES_VERSION,
  ...over,
});

describe("rejets d'entrées invalides (A3)", () => {
  it("rulesVersion non supportée", () => {
    expect(() => simulate(input({ rulesVersion: "0" }))).toThrowError(SimError);
    try {
      simulate(input({ rulesVersion: "2" }));
    } catch (e) {
      expect((e as SimError).code).toBe("unsupported-rules-version");
    }
  });

  it("armée vide (0 unité)", () => {
    expect(() => simulate(input({ armyB: army([]) }))).toThrowError(/vide/);
    expect(() => simulate(input({ armyA: army([]) }))).toThrowError(SimError);
  });

  it("unité inconnue", () => {
    expect(() =>
      simulate(input({ armyB: army([{ id: "WarSelection/9/z/inconnu", count: 1 }]) })),
    ).toThrowError(SimError);
    try {
      simulate(input({ armyB: army([{ id: "WarSelection/9/z/x", count: 1 }]) }));
    } catch (e) {
      expect((e as SimError).code).toBe("unknown-unit");
    }
  });

  it("count invalide : négatif, nul, non entier, hors bornes", () => {
    for (const count of [0, -1, 2.5, 10001]) {
      expect(() =>
        simulate(input({ armyB: army([{ id: AR, count }]) })),
      ).toThrowError(SimError);
    }
  });

  it("unité en double (stacks fusionnées refusées, entrée non ambiguë)", () => {
    expect(() =>
      simulate(
        input({
          armyB: army([
            { id: AR, count: 10 },
            { id: AR, count: 20 },
          ]),
        }),
      ),
    ).toThrowError(SimError);
  });

  it("trop de stacks (borne A3)", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({
      id: i === 12 ? SW : AR,
      count: 1,
    }));
    expect(() => simulate(input({ armyB: army(many) }))).toThrowError(/12/);
  });

  it("budget supply dépassé (F3 : rejet client ET serveur)", () => {
    // Chaque armée : 30 unités × supply 1 = 30.
    expect(() => simulate(input({ budgetSupply: 29 }))).toThrowError(SimError);
    try {
      simulate(input({ budgetSupply: 29 }));
    } catch (e) {
      expect((e as SimError).code).toBe("budget-exceeded");
    }
  });

  it("budget exact accepté, budget absent = illimité", () => {
    expect(() => simulate(input({ budgetSupply: 30 }))).not.toThrow();
    expect(() => simulate(input({ budgetSupply: null }))).not.toThrow();
    expect(() => simulate(input({}))).not.toThrow();
  });

  it("budget invalide (non entier, nul, hors bornes)", () => {
    for (const budget of [0, -5, 2.5, 100001]) {
      expect(() => simulate(input({ budgetSupply: budget }))).toThrowError(SimError);
    }
  });

  it("seed invalide", () => {
    for (const seed of [-1, 2.5]) {
      expect(() => simulate(input({ seed }))).toThrowError(SimError);
    }
  });

  it("validateArmy isolé : renvoie le coût supply exact", () => {
    expect(validateArmy(army([{ id: SW, count: 30 }]), null)).toBe(30);
    expect(validateArmy(army([{ id: SW, count: 10 }]), 10)).toBe(10);
  });
});

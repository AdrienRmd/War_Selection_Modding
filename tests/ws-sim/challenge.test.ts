/** Défi quotidien déterministe (F1) — même jour → même défi pour tous,
 *  jour suivant → défi différent, tout est dérivable (pas de table D1). */
import { describe, expect, it } from "vitest";
import {
  ACTIVE_RULES_VERSION,
  dailyChallenge,
  getUnit,
  RULES_VERSION_V1,
  RULES_VERSION_V2,
} from "@ws/sim";

describe("dailyChallenge (F1)", () => {
  it("deux appels, même jour → même défi (deep equal)", () => {
    const a = dailyChallenge("2026-12-15");
    const b = dailyChallenge("2026-12-15");
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("jour suivant → défi différent (seed ou composition)", () => {
    const d14 = dailyChallenge("2026-12-14");
    const d15 = dailyChallenge("2026-12-15");
    const d16 = dailyChallenge("2026-12-16");
    expect(JSON.stringify(d14)).not.toBe(JSON.stringify(d15));
    expect(JSON.stringify(d15)).not.toBe(JSON.stringify(d16));
    expect(JSON.stringify(d14)).not.toBe(JSON.stringify(d16));
  });

  it("le défi est sous son propre budget (F3)", () => {
    for (const day of ["2026-01-01", "2026-12-15", "2027-03-08"]) {
      const ch = dailyChallenge(day);
      let spent = 0;
      for (const unit of ch.enemy) {
        const spec = getUnit(unit.id);
        expect(spec, `unité du défi inconnue : ${unit.id}`).toBeDefined();
        spent += spec!.supply * unit.count;
      }
      expect(spent).toBeLessThanOrEqual(ch.supplyBudget);
      expect(ch.enemy.length).toBeGreaterThanOrEqual(2);
      expect(ch.enemy.length).toBeLessThanOrEqual(4);
    }
  });

  it("pool = unités de combat de l'âge pilote, trié et non vide", () => {
    const ch = dailyChallenge("2026-12-15");
    expect(ch.age).toBe(2);
    expect(ch.pool.length).toBeGreaterThanOrEqual(8);
    for (const id of ch.pool) {
      const spec = getUnit(id);
      expect(spec).toBeDefined();
      expect(spec!.age).toBe(2);
    }
    expect([...ch.pool]).toEqual([...ch.pool].sort());
  });

  it("budget borné (60..120)", () => {
    for (let day = 1; day <= 30; day++) {
      const ch = dailyChallenge(`2026-12-${String(day).padStart(2, "0")}`);
      expect(ch.supplyBudget).toBeGreaterThanOrEqual(60);
      expect(ch.supplyBudget).toBeLessThanOrEqual(120);
    }
  });

  it("date ou rulesVersion invalide → erreur explicite", () => {
    expect(() => dailyChallenge("15/12/2026")).toThrowError(/dateUTC/);
    expect(() => dailyChallenge("2026-12-15", "0")).toThrowError(/rulesVersion/);
    expect(() => dailyChallenge("2026-12-15", "3")).toThrowError(/rulesVersion/);
  });

  it("porte la rulesVersion et la date (T3 : traçabilité)", () => {
    const ch = dailyChallenge("2026-12-15");
    expect(ch.rulesVersion).toBe(ACTIVE_RULES_VERSION);
    // Dispatch par version : les deux versions dérivent le même jour.
    expect(dailyChallenge("2026-12-15", RULES_VERSION_V1).rulesVersion).toBe("1");
    expect(dailyChallenge("2026-12-15", RULES_VERSION_V2).rulesVersion).toBe("2");
    expect(ch.dateUTC).toBe("2026-12-15");
  });
});

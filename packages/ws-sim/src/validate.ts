/** Validation des entrées (F3/A3) — bornes strictes, zéro dépendance.
 *  Côté serveur, `simulate` rejette tout ce que cette fonction rejette :
 *  aucune soumission invalide ne peut être scorée. */
import {
  MAX_BUDGET,
  MAX_COUNT_PER_STACK,
  MAX_STACKS_PER_ARMY,
  MAX_TOTAL_UNITS,
  RULES_VERSION,
} from "./rules.ts";
import { getUnit } from "./roster.ts";
import type { ArmyInput } from "./types.ts";
import { SimError } from "./types.ts";

export function validateRulesVersion(rulesVersion: string): void {
  if (rulesVersion !== RULES_VERSION) {
    throw new SimError(
      `rulesVersion ${rulesVersion} non supportée (active : ${RULES_VERSION})`,
      "unsupported-rules-version",
    );
  }
}

export function validateBudget(budget: number | null | undefined): number | null {
  if (budget === null || budget === undefined) return null;
  if (!Number.isInteger(budget) || budget < 1 || budget > MAX_BUDGET) {
    throw new SimError(
      `budget supply invalide (entier 1..${MAX_BUDGET})`,
      "invalid-budget",
    );
  }
  return budget;
}

/** Valide une armée : ids connus du roster, counts entiers positifs,
 *  pas de doublon, bornes de taille, budget supply respecté (F3).
 *  Retourne le coût supply total (entier). */
export function validateArmy(army: ArmyInput, budget: number | null): number {
  if (!army || !Array.isArray(army.units) || army.units.length === 0) {
    throw new SimError("armée vide ou malformée", "empty-army");
  }
  if (army.units.length > MAX_STACKS_PER_ARMY) {
    throw new SimError(
      `plus de ${MAX_STACKS_PER_ARMY} stacks`,
      "too-many-stacks",
    );
  }
  const seen = new Set<string>();
  let total = 0;
  let unitsTotal = 0;
  for (const entry of army.units) {
    const spec = getUnit(entry.id);
    if (!spec) {
      throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
    }
    if (seen.has(entry.id)) {
      throw new SimError(`unité en double : ${entry.id}`, "duplicate-unit");
    }
    seen.add(entry.id);
    if (
      !Number.isInteger(entry.count) ||
      entry.count < 1 ||
      entry.count > MAX_COUNT_PER_STACK
    ) {
      throw new SimError(
        `count invalide pour ${entry.id} (entier 1..${MAX_COUNT_PER_STACK})`,
        "invalid-count",
      );
    }
    unitsTotal += entry.count;
    total += spec.supply * entry.count;
  }
  if (unitsTotal > MAX_TOTAL_UNITS) {
    throw new SimError(
      `trop d'unités au total (> ${MAX_TOTAL_UNITS})`,
      "too-many-units",
    );
  }
  if (budget !== null && total > budget) {
    throw new SimError(
      `budget supply dépassé : ${total} > ${budget}`,
      "budget-exceeded",
    );
  }
  return total;
}

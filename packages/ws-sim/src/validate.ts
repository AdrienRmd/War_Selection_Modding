/** Validation des entrées (F3/A3) — bornes strictes, zéro dépendance,
 *  partagées par toutes les versions de règles (mêmes bornes v1/v2). */
import {
  MAX_BUDGET,
  MAX_COUNT_PER_STACK,
  MAX_STACKS_PER_ARMY,
  MAX_TOTAL_UNITS,
} from "./v2/rules.ts";
import { getUnit } from "./roster.ts";
import { isSupportedRulesVersion, SUPPORTED_RULES_VERSIONS } from "./versions.ts";
import type { ArmyInput } from "./types.ts";
import { SimError } from "./types.ts";

export function validateRulesVersion(rulesVersion: string): void {
  if (!isSupportedRulesVersion(rulesVersion)) {
    throw new SimError(
      `rulesVersion ${rulesVersion} non supportée (actives : ${SUPPORTED_RULES_VERSIONS.join(", ")})`,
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

/** Options de validation (lane limits-v3) — défaut = comportement
 *  historique (v1/v2/v3/v5 : doublon refusé, 12 stacks au plus). v4 passe
 *  `{ allowDuplicates: true, maxStacks: MAX_STACKS_PER_ARMY_V4 }`. */
export interface ValidateArmyOptions {
  readonly allowDuplicates?: boolean;
  readonly maxStacks?: number;
}

/** Valide une armée : ids connus, counts entiers positifs, pas de doublon
 *  (sauf option), bornes de taille, budget supply respecté (F3). Retourne
 *  le coût total. */
export function validateArmy(
  army: ArmyInput,
  budget: number | null,
  opts: ValidateArmyOptions = {},
): number {
  const maxStacks = opts.maxStacks ?? MAX_STACKS_PER_ARMY;
  if (!army || !Array.isArray(army.units) || army.units.length === 0) {
    throw new SimError("armée vide ou malformée", "empty-army");
  }
  if (army.units.length > maxStacks) {
    throw new SimError(
      `plus de ${maxStacks} stacks`,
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
    if (!opts.allowDuplicates && seen.has(entry.id)) {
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

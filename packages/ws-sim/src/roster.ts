/** Roster embarqué — entités générées depuis le dataset public wsunitstats
 *  (tools/gen-roster.mjs, frontière de conversion flottant→fixe ×1000).
 *  Embarqué dans le package : client et serveur chargent exactement les
 *  mêmes entiers (condition A2/T1 — re-simulation serveur identique). */
import { UNITS } from "./data/units.ts";
import { ROSTER_META } from "./data/roster-meta.ts";
import { ROSTER_V5_META, UNITS_V5 } from "./data/units-v5.ts";
import type { UnitSpec, UnitSpecV5 } from "./types.ts";

export const rosterMeta = ROSTER_META;

export const roster: readonly UnitSpec[] = UNITS as unknown as UnitSpec[];

const byId = new Map<string, UnitSpec>(roster.map((u) => [u.id, u]));

/** Fiche d'unité par gameId complet (ex. "WarSelection/2/e/swordman"). */
export function getUnit(id: string): UnitSpec | undefined {
  return byId.get(id);
}

/** Ids du pool d'un âge, triés (ordre stable pour la dérivation du défi). */
export function idsOfAge(age: number): string[] {
  return roster.filter((u) => u.age === age).map((u) => u.id).sort();
}

/** Âges représentés dans le roster, triés. */
export function rosterAges(): number[] {
  return [...new Set(roster.map((u) => u.age))].sort((a, b) => a - b);
}

/** Roster v5 « stats exactes » (champs bruts, src/data/units-v5.ts) —
 *  MÊMES unités et MÊME supply que le roster v1-v4 (budget et défi
 *  inchangés), utilisé uniquement par le moteur v5. */
export const rosterV5Meta = ROSTER_V5_META;

export const rosterV5: readonly UnitSpecV5[] = UNITS_V5 as unknown as UnitSpecV5[];

const byIdV5 = new Map<string, UnitSpecV5>(rosterV5.map((u) => [u.id, u]));

/** Fiche v5 par gameId complet. */
export function getUnitV5(id: string): UnitSpecV5 | undefined {
  return byIdV5.get(id);
}

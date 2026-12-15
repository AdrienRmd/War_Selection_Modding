/** Roster embarqué — entités générées depuis le dataset public wsunitstats
 *  (tools/gen-roster.mjs, frontière de conversion flottant→fixe ×1000).
 *  Embarqué dans le package : client et serveur chargent exactement les
 *  mêmes entiers (condition A2/T1 — re-simulation serveur identique). */
import { UNITS } from "./data/units.ts";
import { ROSTER_META } from "./data/roster-meta.ts";
import type { UnitSpec } from "./types.ts";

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

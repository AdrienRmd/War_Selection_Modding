/** Roster embarqué — entités générées depuis le dataset public wsunitstats
 *  (tools/gen-roster.mjs, frontière de conversion flottant→fixe ×1000).
 *  Embarqué dans le package : client et serveur chargent exactement les
 *  mêmes entiers (condition A2/T1 — re-simulation serveur identique). */
import { UNITS } from "./data/units.ts";
import { ROSTER_META } from "./data/roster-meta.ts";
import { ROSTER_V5_META, UNITS_V5 } from "./data/units-v5.ts";
import { ROSTER_EXT_META, UNITS_EXT, UNITS_V5_EXT } from "./data/units-ext.ts";
import { GAME_AGE_RANK } from "./data/game-age.ts";
import type { UnitSpec, UnitSpecV5 } from "./types.ts";

export const rosterMeta = ROSTER_META;

/** Roster historique (v1-v2, 115 unités) : base de DATASET_SNAPSHOT et des
 *  pools du défi quotidien — figé tant que le dataset ne change pas. */
const CORE: readonly UnitSpec[] = UNITS as unknown as UnitSpec[];

/** Extension roster-v3 : unités de combat terrestres du jeu absentes du
 *  roster historique (chars et blindés à tourelle, archers montés à
 *  tourelle, dégâts bonus seuls). Stats tirées du même dataset. */
export const rosterExtMeta = ROSTER_EXT_META;

/** Roster COMPLET simulable (historique puis extension, ordre stable). */
export const roster: readonly UnitSpec[] = [
  ...CORE,
  ...(UNITS_EXT as unknown as UnitSpec[]),
];

const byId = new Map<string, UnitSpec>(roster.map((u) => [u.id, u]));

/** Fiche d'unité par gameId complet (ex. "WarSelection/2/e/swordman"). */
export function getUnit(id: string): UnitSpec | undefined {
  return byId.get(id);
}

/** Ids du pool d'un âge, triés (ordre stable pour la dérivation du défi).
 *  POOL DU DÉFI = roster historique seulement : élargir le pool changerait
 *  le défi d'un jour déjà publié (F1, re-simulation des scores soumis). */
export function idsOfAge(age: number): string[] {
  return CORE.filter((u) => u.age === age).map((u) => u.id).sort();
}

/** Ids de TOUTES les unités simulables d'un âge (extension incluse), triés. */
export function allIdsOfAge(age: number): string[] {
  return roster.filter((u) => u.age === age).map((u) => u.id).sort();
}

/** Rang d'âge du JEU (7 âges : 0 pierre, 1 bronze, 2 fer, 3 Moyen Âge,
 *  4 Moyen Âge tardif, 5 RI 1, 6 RI 2). Le lab garde 5 buckets `age` =
 *  dossier du gameId : 1→0, 2→{1,2}, 3→{3,4} (+ 3/ee/ram → 2), 4→5,
 *  5→6. */
export function gameAgeOf(id: string): number | undefined {
  return GAME_AGE_RANK[id];
}

/** Âges représentés dans le roster, triés. */
export function rosterAges(): number[] {
  return [...new Set(roster.map((u) => u.age))].sort((a, b) => a - b);
}

/** Roster v5 « stats exactes » (champs bruts, src/data/units-v5.ts +
 *  extension units-ext.ts) — MÊMES unités et MÊME supply que le roster
 *  v1-v4, utilisé uniquement par le moteur v5. */
export const rosterV5Meta = ROSTER_V5_META;

export const rosterV5: readonly UnitSpecV5[] = [
  ...(UNITS_V5 as unknown as UnitSpecV5[]),
  ...(UNITS_V5_EXT as unknown as UnitSpecV5[]),
];

const byIdV5 = new Map<string, UnitSpecV5>(rosterV5.map((u) => [u.id, u]));

/** Fiche v5 par gameId complet. */
export function getUnitV5(id: string): UnitSpecV5 | undefined {
  return byIdV5.get(id);
}

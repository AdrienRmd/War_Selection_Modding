/** Entrée du bundle NAVIGATEUR du Laboratoire de bataille (esbuild →
 *  inliné dans public/lab/battle-table.html par diorama3d/build.mjs) :
 *  moteur v4 tel quel + roster + briques page. */
export { simulateV4, rangeBandV4, openingGapV4, campBoundsV4 } from "../src/v4/combat.ts";
export { RULES_VERSION_V4 } from "../src/v4/rules.ts";
export { roster, getUnit } from "../src/roster.ts";
export { SimError } from "../src/types.ts";
export { MAX_STACKS_PER_ARMY_V4, stackIdsOf, unitIdOf, stackOrdinalOf } from "../src/stacks.ts";
export {
  FORMATIONS as ENGINE_FORMATIONS,
  DEFAULT_FORMATION,
  NO_MANS_LAND,
  formationFamilyOf,
  defaultFormationOf,
  formationsOf,
  resolveFormation,
  atypicalKindOf,
} from "../src/formations.ts";
export * from "./battle-lab.ts";

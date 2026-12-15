/** Entrée du bundle NAVIGATEUR du Laboratoire de bataille (esbuild →
 *  inliné dans public/lab/battle-table.html par diorama3d/build.mjs) :
 *  moteur v4 tel quel + roster + briques page. */
export { simulateV4, rangeBandV4 } from "../src/v4/combat.ts";
export { RULES_VERSION_V4 } from "../src/v4/rules.ts";
export { roster, getUnit } from "../src/roster.ts";
export { SimError } from "../src/types.ts";
export * from "./battle-lab.ts";

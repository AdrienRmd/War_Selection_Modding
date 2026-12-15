/** API publique de @ws/sim (T1) — moteur pur Battle Lab.
 *  ZÉRO dépendance runtime, zéro React/DOM, zéro import serveur :
 *  importable par le client (bundle /lab) ET par le Worker (re-simulation
 *  A2). Tout le reste est interne. */
export { RULES_VERSION } from "./rules.ts";
export {
  ARMOR_FLOOR_PCT,
  DISPERSION_MAX,
  DISPERSION_MIN,
  INITIAL_GAP,
  MAX_BUDGET,
  MAX_COUNT_PER_STACK,
  MAX_ROUNDS,
  MAX_STACKS_PER_ARMY,
  MAX_TOTAL_UNITS,
  RANGED_THRESHOLD,
  ROUND_SECONDS,
  SCALE,
} from "./rules.ts";
export { simulate } from "./combat.ts";
export { dailyChallenge, DAILY_PILOT_AGE } from "./challenge.ts";
export { getUnit, roster, rosterMeta, idsOfAge, rosterAges } from "./roster.ts";
export { mulberry32, fnv1a32 } from "./rng.ts";
export {
  validateArmy,
  validateBudget,
  validateRulesVersion,
} from "./validate.ts";
export { SimError } from "./types.ts";
export type {
  ArmyInput,
  DailyChallenge,
  RoundAction,
  RoundLog,
  SideOutcome,
  SimLog,
  SimulateInput,
  UnitClass,
  UnitSpec,
} from "./types.ts";

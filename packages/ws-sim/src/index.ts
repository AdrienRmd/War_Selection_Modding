/** API publique de @ws/sim — moteur pur Battle Lab (T1).
 *  ZÉRO dépendance runtime, zéro React/DOM, zéro import serveur :
 *  importable par le client (bundle /lab) ET par le Worker (A2).
 *
 *  MULTI-VERSIONS (T3) : un SEUL point de dispatch ici — aucun
 *  `if (rulesVersion)` dispersé. v1 est GELÉE (src/v1/), v2 est la
 *  version active (src/v2/ — front limité, distance 1D, charge dérivée,
 *  ciblage par rôle). Chaque log porte sa version ; les duels sont
 *  rejouables avec leur version d'origine. */
import { ACTIVE_RULES_VERSION } from "./versions.ts";
import { simulateV1 } from "./v1/combat.ts";
import { dailyChallengeV1 } from "./v1/challenge.ts";
import { RULES_VERSION_V1 } from "./v1/rules.ts";
import { simulateV2 } from "./v2/combat.ts";
import { dailyChallengeV2 } from "./v2/challenge.ts";
import { RULES_VERSION_V2 } from "./v2/rules.ts";
import { simulateV3 } from "./v3/combat.ts";
import { dailyChallengeV3 } from "./v3/challenge.ts";
import { RULES_VERSION_V3 } from "./v3/rules.ts";
import { simulateV4 } from "./v4/combat.ts";
import { dailyChallengeV4 } from "./v4/challenge.ts";
import { RULES_VERSION_V4 } from "./v4/rules.ts";
import { SimError } from "./types.ts";
import type {
  DailyChallenge,
  SimLog,
  SimLogV2,
  SimLogV3,
  SimLogV4,
  SimulateInput,
} from "./types.ts";

export { ACTIVE_RULES_VERSION, DATASET_SNAPSHOT, LEGACY_RULES_VERSION, SUPPORTED_RULES_VERSIONS } from "./versions.ts";
export { simulateV1 } from "./v1/combat.ts";
export { dailyChallengeV1, DAILY_PILOT_AGE_V1 } from "./v1/challenge.ts";
export { RULES_VERSION_V1 } from "./v1/rules.ts";
export { simulateV2 } from "./v2/combat.ts";
export { dailyChallengeV2, DAILY_PILOT_AGE_V2 } from "./v2/challenge.ts";
export { RULES_VERSION_V2 } from "./v2/rules.ts";
export { simulateV3, rangeBandV3 } from "./v3/combat.ts";
export { dailyChallengeV3, DAILY_PILOT_AGE_V3 } from "./v3/challenge.ts";
// v3 : constantes regroupées (pas de collision avec les noms v2 exportés).
export { RULES_VERSION_V3, RULES_V3 } from "./v3/rules.ts";
export { simulateV4, rangeBandV4, hitChanceV4 } from "./v4/combat.ts";
export { dailyChallengeV4, DAILY_PILOT_AGE_V4 } from "./v4/challenge.ts";
// v4 : constantes regroupées (précision, standoff).
export { RULES_VERSION_V4, RULES_V4 } from "./v4/rules.ts";
// Constantes v1 gelées (RANGED_THRESHOLD spécifique v1) + v2 actives.
export { RANGED_THRESHOLD, SCALE } from "./v1/rules.ts";
export {
  ARMOR_FLOOR_PCT,
  CHARGE_K,
  DISPERSION_MAX,
  DISPERSION_MIN,
  FRONT_LIMIT,
  INITIAL_GAP,
  MAX_BUDGET,
  MAX_COUNT_PER_STACK,
  MAX_ROUNDS,
  MAX_STACKS_PER_ARMY,
  MAX_TOTAL_UNITS,
  ROLE_TARGETS,
  ROUND_SECONDS,
  STRONG_COUNTER_RATIO,
} from "./v2/rules.ts";
export { getUnit, roster, rosterMeta, idsOfAge, rosterAges } from "./roster.ts";
export { mulberry32, fnv1a32 } from "./rng.ts";
export {
  validateArmy,
  validateBudget,
  validateRulesVersion,
} from "./validate.ts";
export { SimError } from "./types.ts";
export type {
  ActionCauseV3,
  ActionCauseV4,
  ArmyInput,
  MoveV4,
  DailyChallenge,
  RangeBandV3,
  RangeBandV4,
  RangeRoleV3,
  RoundAction,
  RoundActionV3,
  RoundActionV4,
  RoundLog,
  RoundLogV2,
  RoundLogV3,
  RoundLogV4,
  RoundPhaseV3,
  SideOutcome,
  SimLog,
  SimLogV2,
  SimLogV3,
  SimLogV4,
  SimulateInput,
  UnitClass,
  UnitSpec,
} from "./types.ts";

/** SIMULATE — dispatch UNIQUE par version de règles (T3). */
export function simulate(input: SimulateInput): SimLog | SimLogV2 | SimLogV3 | SimLogV4 {
  switch (input.rulesVersion) {
    case RULES_VERSION_V1:
      return simulateV1(input);
    case RULES_VERSION_V2:
      return simulateV2(input);
    case RULES_VERSION_V3:
      return simulateV3(input);
    case RULES_VERSION_V4:
      return simulateV4(input);
    default:
      throw new SimError(
        `rulesVersion ${input.rulesVersion} non supportée (actives : 1, 2, 3, 4)`,
        "unsupported-rules-version",
      );
  }
}

/** DÉFI DU JOUR — dispatch par version (défaut : version ACTIVE). */
export function dailyChallenge(
  dateUTC: string,
  rulesVersion: string = ACTIVE_RULES_VERSION,
): DailyChallenge {
  switch (rulesVersion) {
    case RULES_VERSION_V1:
      return dailyChallengeV1(dateUTC);
    case RULES_VERSION_V2:
      return dailyChallengeV2(dateUTC);
    case RULES_VERSION_V3:
      return dailyChallengeV3(dateUTC);
    case RULES_VERSION_V4:
      return dailyChallengeV4(dateUTC);
    default:
      throw new Error(`rulesVersion non supportée : ${rulesVersion}`);
  }
}

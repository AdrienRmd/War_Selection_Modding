/** Défi quotidien v4 (F1) — dérivable, déterministe, même jour → même défi.
 *  Sel distinct de v1/v2 (le défi change avec les règles) ; porte la version.
 *  v0.5 : âge pilote 2 (bronze), pool = unités de combat de l'âge, bornes
 *  identiques v1 ; contraintes optionnelles et rotation viennent en R2. */
import { RULES_VERSION_V4, RULES_VERSION_V4_0 } from "./rules.ts";
import { fnv1a32, mulberry32 } from "../rng.ts";
import { getUnit, idsOfAge } from "../roster.ts";
import type { DailyChallenge } from "../types.ts";

/** Sel de dérivation v4 — tout changement = bump de rulesVersion (T3). */
const DAILY_SALT = "battle-lab/daily/v4";

/** Âge pilote v4 (bronze). */
export const DAILY_PILOT_AGE_V4 = 2;

const BUDGET_MIN = 60;
const BUDGET_MAX = 120;
const ENEMY_STACKS_MIN = 2;
const ENEMY_STACKS_MAX = 4;
const ENEMY_STACK_MAX_COUNT = 30;

function assertDateUTC(dateUTC: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateUTC)) {
    throw new Error(`dateUTC invalide (YYYY-MM-DD) : ${dateUTC}`);
  }
}

export function dailyChallengeV4(
  dateUTC: string,
  rulesVersion: string = RULES_VERSION_V4,
): DailyChallenge {
  assertDateUTC(dateUTC);
  if (rulesVersion !== RULES_VERSION_V4 && rulesVersion !== RULES_VERSION_V4_0) {
    throw new Error(`rulesVersion non supportée : ${rulesVersion}`);
  }
  const seed = fnv1a32(`${dateUTC}|${rulesVersion}|${DAILY_SALT}`);
  const rng = mulberry32(seed);

  // Ordre de consommation figé (contrat de dérivation) :
  // 1. budget, 2. nombre de stacks, 3. pour chaque stack : unité + count.
  const pool = idsOfAge(DAILY_PILOT_AGE_V4);
  const supplyBudget = BUDGET_MIN + (rng.next() % (BUDGET_MAX - BUDGET_MIN + 1));
  const stackCount = ENEMY_STACKS_MIN + (rng.next() % (ENEMY_STACKS_MAX - ENEMY_STACKS_MIN + 1));

  const enemy: Array<{ id: string; count: number }> = [];
  let spent = 0;
  const used = new Set<string>();
  for (let i = 0; i < stackCount; i++) {
    let id = pool[rng.next() % pool.length];
    let guard = 0;
    while (used.has(id) && guard < pool.length) {
      id = pool[rng.next() % pool.length];
      guard++;
    }
    if (used.has(id)) break;
    used.add(id);
    const spec = getUnit(id);
    if (!spec) break;
    const maxByBudget = Math.max(1, Math.floor((supplyBudget - spent) / spec.supply));
    const maxCount = Math.min(maxByBudget, ENEMY_STACK_MAX_COUNT);
    if (maxCount < 1) break;
    const count = 1 + (rng.next() % maxCount);
    enemy.push({ id, count });
    spent += spec.supply * count;
  }

  return {
    rulesVersion,
    dateUTC,
    seed,
    age: DAILY_PILOT_AGE_V4,
    supplyBudget,
    pool,
    enemy,
  };
}

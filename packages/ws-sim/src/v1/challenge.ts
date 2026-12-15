/** Défi quotidien déterministe (F1) — dérivable, pas de table D1 :
 *  seed = fnv1a32(dateUTC | rulesVersion | sel), tout le reste (budget,
 *  armée adverse) est tiré du PRNG du seed dans un ordre figé. Deux
 *  clients différents, même jour UTC → même défi, octet près.
 *
 *  v0 : âge pilote fixé à 2 (bronze — le vivier recommandé par le
 *  cadrage §7), pool = unités de combat de l'âge 2 toutes nations, sans
 *  contrainte optionnelle (F1 complet en R2 avec la heatmap T6 en appui). */
import { RULES_VERSION_V1 } from "./rules.ts";
import { fnv1a32, mulberry32 } from "../rng.ts";
import { getUnit, idsOfAge } from "../roster.ts";
import type { DailyChallenge } from "../types.ts";

/** Sel de dérivation — tout changement = bump de rulesVersion (T3). */
const DAILY_SALT = "battle-lab/daily/v1";

/** Âge pilote v0 (bronze). */
export const DAILY_PILOT_AGE_V1 = 2;

/** Bornes du budget supply du défi (entiers). */
const BUDGET_MIN = 60;
const BUDGET_MAX = 120;

/** Nombre de stacks de l'armée adverse (2 à 4). */
const ENEMY_STACKS_MIN = 2;
const ENEMY_STACKS_MAX = 4;

/** Nombre max d'unités par stack adverse. */
const ENEMY_STACK_MAX_COUNT = 30;

function assertDateUTC(dateUTC: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateUTC)) {
    throw new Error(`dateUTC invalide (YYYY-MM-DD) : ${dateUTC}`);
  }
}

/** Défi du jour — dérivable client comme serveur avec le même code (A2). */
export function dailyChallengeV1(
  dateUTC: string,
  rulesVersion: string = RULES_VERSION_V1,
): DailyChallenge {
  assertDateUTC(dateUTC);
  if (rulesVersion !== RULES_VERSION_V1) {
    throw new Error(`rulesVersion non supportée : ${rulesVersion}`);
  }
  const seed = fnv1a32(`${dateUTC}|${rulesVersion}|${DAILY_SALT}`);
  const rng = mulberry32(seed);

  // Ordre de consommation figé (contrat de dérivation) :
  // 1. budget, 2. nombre de stacks, 3. pour chaque stack : unité + count.
  const pool = idsOfAge(DAILY_PILOT_AGE_V1);
  const supplyBudget = BUDGET_MIN + (rng.next() % (BUDGET_MAX - BUDGET_MIN + 1));
  const stackCount =
    ENEMY_STACKS_MIN + (rng.next() % (ENEMY_STACKS_MAX - ENEMY_STACKS_MIN + 1));

  const enemy: Array<{ id: string; count: number }> = [];
  let spent = 0;
  const used = new Set<string>();
  for (let i = 0; i < stackCount; i++) {
    // Unité non encore prise (sinon on avance déterministement).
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
    const maxByBudget = Math.max(
      1,
      Math.floor((supplyBudget - spent) / spec.supply),
    );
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
    age: DAILY_PILOT_AGE_V1,
    supplyBudget,
    pool,
    enemy,
  };
}

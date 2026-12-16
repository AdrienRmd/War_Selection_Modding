/** Structuration des stacks (lane limits-v3, 16/12/2026) — DOUBLONS et
 *  seuils techniques DURS du moteur v4.
 *
 *  DOUBLONS (v4 uniquement) : une même unité peut figurer dans plusieurs
 *  stacks d'un camp. Chaque stack reçoit un IDENTIFIANT DE STACK unique
 *  dans son camp, dérivé de l'ordre d'entrée :
 *    1re occurrence  → `id`        (inchangé : un log sans doublon est
 *                                   identique octet près à l'historique)
 *    n-ième (n ≥ 2)  → `id#n`      (ex. « WarSelection/3/ew/longbow#2 »)
 *  La clé de stack du log est `${side}:${stackId}` (pos, start, losses) ;
 *  `src` / `tgt` / `moves.id` / `survivors.id` portent le stackId. Les
 *  stats (fiche roster, bande) sont PARTAGÉES : `bands[stackId]` est un
 *  alias de `bands[id]`. L'écho `armyA` / `armyB` garde l'id réel : un
 *  consommateur retrouve les stackIds par `stackIdsOf(log.armyA)`.
 *
 *  Le `#` n'apparaît dans aucun id du roster (vérifié par test) : un
 *  stackId se ramène sans ambiguïté à son unité par `unitIdOf`. */

/** Seuils DURS v4 (protection perf / entiers) — au-delà : SimError.
 *  - 64 stacks par camp (v1–v3/v5 : 12, inchangé) ;
 *  - 10 000 soldats par stack, 20 000 soldats par armée (bornes A3
 *    historiques, conservées : dmg = dps × frappeurs × secondes reste
 *    ≪ 2^53 et le coût de la simulation dépend du NOMBRE DE STACKS, pas
 *    des effectifs — le moteur agrège par stack) ;
 *  - budget : null = illimité, sinon entier 1..100 000 (MAX_BUDGET). */
export const MAX_STACKS_PER_ARMY_V4 = 64;

/** Séparateur stackId — absent des ids du roster. */
export const STACK_ID_SEP = "#";

/** stackIds d'une liste de stacks, dans l'ordre d'entrée (cf. en-tête). */
export function stackIdsOf(units: ReadonlyArray<{ readonly id: string }>): string[] {
  const seen = new Map<string, number>();
  return units.map((u) => {
    const n = (seen.get(u.id) ?? 0) + 1;
    seen.set(u.id, n);
    return n === 1 ? u.id : u.id + STACK_ID_SEP + n;
  });
}

/** Unité d'un stackId (`id#2` → `id`). */
export function unitIdOf(stackId: string): string {
  const i = stackId.lastIndexOf(STACK_ID_SEP);
  return i < 0 ? stackId : stackId.slice(0, i);
}

/** Rang d'occurrence d'un stackId (1 pour `id`, n pour `id#n`). */
export function stackOrdinalOf(stackId: string): number {
  const i = stackId.lastIndexOf(STACK_ID_SEP);
  if (i < 0) return 1;
  const n = Number(stackId.slice(i + 1));
  return Number.isInteger(n) && n >= 2 ? n : 1;
}

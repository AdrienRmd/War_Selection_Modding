/** Moteur v2 — STRUCTUREL (revue Claude 15/12 : front limité, distance 1D,
 *  charge dérivée, ciblage par rôle). Arithmétique entière, résolution
 *  SIMULTANÉE (tous les dégâts d'un round calculés sur l'état de début de
 *  round, appliqués ensemble — jamais stack par stack).
 *
 *  Round v2 :
 *  1. AVANCE : chaque camp calcule sa distance cible (min des cibles de
 *     ses vivantes : contact pour la mêlée, portée max pour un tireur) et
 *     avance de sa vitesse de fermeture (l'unité vivante la plus rapide
 *     qui veut encore réduire la distance), sans dépasser sa cible. La
 *     distance partagée décroît de la somme des deux avances.
 *  2. ACTIONS : un tireur agit si distance ≤ portée max ; une mêlée agit
 *     si distance ≤ portée de contact. CHARGE au premier contact : dégâts
 *     × (1000 + floor(speed / CHARGE_K)) / 1000.
 *  3. CIBLAGE PAR RÔLE : classe prioritaire (contre réel fort > rôle),
 *     puis meilleur score dps·count/(hp·count) dans la priorité ;
 *     égalité exacte → départage PRNG (1 tirage).
 *  4. FRONT LIMITÉ : dégâts de mêlée avec count effectif
 *     min(count, FRONT_LIMIT) (idem réduction d'armure) ; tireurs non
 *     plafonnés.
 *  5. DISPERSION ±15 % : 1 tirage PRNG par stack attaquante et par round.
 *  6. Pertes appliquées en fin de round (simultané), dégâts résiduels
 *     reportés ; conservation testée.
 *
 *  Ordre PRNG (contrat rng.ts) : par round, stacks A puis B triées par id :
 *  1 tirage dispersion chacune, + 1 départage si égalité exacte. */
import {
  ARMOR_FLOOR_PCT,
  CHARGE_K,
  DISPERSION_MAX,
  DISPERSION_MIN,
  FRONT_LIMIT,
  MAX_ROUNDS,
  ROLE_TARGETS,
  ROUND_SECONDS,
  SCALE,
  STRONG_COUNTER_RATIO,
} from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import { getUnit } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import { DATASET_SNAPSHOT } from "../versions.ts";
import type {
  ArmyInput,
  RoundAction,
  RoundLogV2,
  SimLog,
  SimLogV2,
  SimulateInput,
  UnitSpec,
} from "../types.ts";
import { SimError } from "../types.ts";

interface Stack {
  readonly spec: UnitSpec;
  count: number;
  engaged: number;
  carried: number;
  /** La stack a-t-elle déjà chargé (premier round de contact consommé) ? */
  charged: boolean;
}

/** Distance cible d'une unité : contact (portée) pour la mêlée, portée max
 *  de tir sinon — l'unité ne veut pas être plus près que sa portée utile. */
function targetDistance(spec: UnitSpec): number {
  return spec.range;
}

/** Le camp avance-t-il ? Distance cible du camp = min des cibles vivantes. */
function campTarget(stacks: Stack[]): number | null {
  let target: number | null = null;
  for (const s of stacks) {
    if (s.count <= 0) continue;
    const t = targetDistance(s.spec);
    if (target === null || t < target) target = t;
  }
  return target;
}

/** Vitesse de fermeture du camp : l'unité vivante la plus rapide (en fixe).
 *  (Abstraction : l'armée suit son unité de tête — documenté.) */
function campSpeed(stacks: Stack[]): number {
  let speed = 0;
  for (const s of stacks) {
    if (s.count > 0 && s.spec.speed > speed) speed = s.spec.speed;
  }
  return speed;
}

/** dps effectif (fixe) d'un attaquant contre une cible : meilleur contre
 *  par tag porté (dpsByTag inclut base + bonus), sinon base. */
function dpsAgainst(attacker: UnitSpec, target: UnitSpec): number {
  let best = attacker.dps;
  if (attacker.dpsByTag) {
    for (const tag of target.tags) {
      const v = attacker.dpsByTag[String(tag)];
      if (v !== undefined && v > best) best = v;
    }
  }
  return best;
}

/** Contre réel FORT de l'attaquant contre cette cible (prime sur le rôle) ? */
function strongCounter(attacker: UnitSpec, target: UnitSpec): boolean {
  if (!attacker.dpsByTag) return false;
  for (const tag of target.tags) {
    const v = attacker.dpsByTag[String(tag)];
    if (v !== undefined && v >= attacker.dps * STRONG_COUNTER_RATIO) return true;
  }
  return false;
}

/** Score de ciblage (entier, échelle 1e6) — dégâts/round rapportés à la
 *  taille de la stack cible. Bornes vérifiées : dps max 250000 × count
 *  10000 × 1e6 = 2.5e15 < 2^53 (test overflow dédié). */
function targetScore(dps: number, count: number, target: Stack): number {
  return Math.floor((dps * count * 1_000_000) / (target.spec.hp * target.count));
}

function buildStacks(army: ArmyInput): Stack[] {
  return army.units
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const spec = getUnit(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      return { spec, count: entry.count, engaged: entry.count, carried: 0, charged: false };
    });
}

function armyAlive(stacks: Stack[]): boolean {
  return stacks.some((s) => s.count > 0);
}

function roundDamage(
  attacker: Stack,
  target: Stack,
  dispersion: number,
  chargePct: number,
): number {
  // FRONT LIMITÉ : seules min(count, FRONT_LIMIT) unités de MÊLÉE
  // s'engagent (dégâts et armure au même count effectif) ; les tireurs
  // ne sont pas plafonnés.
  const isMelee = attacker.spec.cls === "melee" || attacker.spec.cls === "cavalry";
  const effectiveCount = isMelee ? Math.min(attacker.count, FRONT_LIMIT) : attacker.count;
  const dps = dpsAgainst(attacker.spec, target.spec);
  let dmg = dps * effectiveCount * ROUND_SECONDS;
  const reduction = effectiveCount * target.spec.armor * ROUND_SECONDS;
  if (reduction > 0) {
    dmg = Math.max(Math.floor((dmg * ARMOR_FLOOR_PCT) / 100), dmg - reduction);
  }
  if (chargePct > 1000) {
    dmg = Math.floor((dmg * chargePct) / 1000);
  }
  return Math.floor((dmg * dispersion) / SCALE);
}

function outcomeOf(stacks: Stack[]): SimLog["outcome"]["A"] {
  const survivors = stacks
    .filter((s) => s.count > 0)
    .map((s) => ({ id: s.spec.id, count: s.count, lost: s.engaged - s.count }));
  const totalLost = stacks.reduce((sum, s) => sum + (s.engaged - s.count), 0);
  return { survivors, totalLost };
}

/** SIMULATE v2 — déterministe octet près (golden hash outcome + log). */
export function simulateV2(input: SimulateInput): SimLogV2 {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  validateArmy(input.armyA, budget);
  validateArmy(input.armyB, budget);

  const rngState = mulberry32(input.seed);
  const stacksA = buildStacks(input.armyA);
  const stacksB = buildStacks(input.armyB);
  let distance = 120_000; // INITIAL_GAP

  const rounds: RoundLogV2[] = [];
  let dmgA = 0;
  let dmgB = 0;
  let winner: "A" | "B" | "draw" = "draw";
  let reason: "annihilation" | "timeout" = "timeout";

  for (let r = 1; r <= MAX_ROUNDS; r++) {
    // 1. AVANCE : chaque camp vers sa cible, à sa vitesse de fermeture.
    const targetA = campTarget(stacksA);
    const targetB = campTarget(stacksB);
    let advanceA = 0;
    let advanceB = 0;
    if (targetA !== null && distance > targetA) {
      advanceA = Math.min(distance - targetA, campSpeed(stacksA));
    }
    if (targetB !== null && distance > targetB) {
      advanceB = Math.min(distance - targetB, campSpeed(stacksB));
    }
    distance = Math.max(0, distance - advanceA - advanceB);

    // 2-5. Actions calculées sur l'état de DÉBUT de round (simultané) :
    // une stack tuée ce round inflige quand même ses dégâts.
    const acts: RoundAction[] = [];
    const incoming = new Map<Stack, number>();

    const resolveSide = (attackers: Stack[], defenders: Stack[], side: "A" | "B"): number => {
      let sideDmg = 0;
      const liveDefenders = defenders.filter((s) => s.count > 0);
      if (liveDefenders.length === 0) return 0;
      for (const atk of attackers) {
        if (atk.count <= 0) continue;
        const range = atk.spec.range;
        if (distance > range) continue; // hors de portée ce round
        const isMelee = atk.spec.cls === "melee" || atk.spec.cls === "cavalry";
        // CHARGE : premier round de contact → facteur dérivé de la vitesse.
        let chargePct = 1000;
        if (isMelee && !atk.charged) {
          atk.charged = true;
          chargePct = 1000 + Math.floor(atk.spec.speed / CHARGE_K);
        }
        const dispersion =
          DISPERSION_MIN + (rngState.next() % (DISPERSION_MAX - DISPERSION_MIN + 1));
        // CIBLAGE PAR RÔLE : contre réel fort > rôle, puis score max.
        let candidates: Stack[] = liveDefenders.filter((d) => strongCounter(atk.spec, d.spec));
        if (candidates.length === 0) {
          const order = ROLE_TARGETS[atk.spec.cls] ?? ["melee", "ranged", "siege", "cavalry"];
          for (const cls of order) {
            candidates = liveDefenders.filter((d) => d.spec.cls === cls);
            if (candidates.length > 0) break;
          }
        }
        if (candidates.length === 0) candidates = liveDefenders;
        let bestScore = -1;
        let bestTargets: Stack[] = [];
        for (const def of candidates) {
          const dps = dpsAgainst(atk.spec, def.spec);
          const score = targetScore(dps, atk.count, def);
          if (score > bestScore) {
            bestScore = score;
            bestTargets = [def];
          } else if (score === bestScore) {
            bestTargets.push(def);
          }
        }
        if (bestTargets.length === 0) continue;
        let target = bestTargets[0];
        if (bestTargets.length > 1) {
          target = bestTargets[rngState.next() % bestTargets.length];
        }
        const dmg = roundDamage(atk, target, dispersion, chargePct);
        if (dmg <= 0) continue;
        incoming.set(target, (incoming.get(target) ?? 0) + dmg);
        sideDmg += dmg;
        acts.push({ side, src: atk.spec.id, tgt: target.spec.id, dmg });
      }
      return sideDmg;
    };

    dmgA += resolveSide(stacksA, stacksB, "A");
    dmgB += resolveSide(stacksB, stacksA, "B");

    // 6. Application SIMULTANÉE des pertes (conservation : kills ≤ count).
    const losses: Record<string, number> = {};
    for (const stack of [...stacksA, ...stacksB]) {
      const inc = incoming.get(stack);
      if (!inc || inc <= 0) continue;
      const total = stack.carried + inc;
      const kills = Math.min(Math.floor(total / stack.spec.hp), stack.count);
      if (kills > 0) {
        stack.count -= kills;
        losses[stack.spec.id] = kills;
      }
      stack.carried = stack.count > 0 ? total - kills * stack.spec.hp : 0;
    }

    rounds.push({ r, dist: distance, acts, losses });

    const aliveA = armyAlive(stacksA);
    const aliveB = armyAlive(stacksB);
    if (!aliveA && !aliveB) {
      winner = "draw";
      reason = "annihilation";
      break;
    }
    if (!aliveB) {
      winner = "A";
      reason = "annihilation";
      break;
    }
    if (!aliveA) {
      winner = "B";
      reason = "annihilation";
      break;
    }
  }

  return {
    rulesVersion: input.rulesVersion,
    dataset: DATASET_SNAPSHOT,
    seed: input.seed,
    armyA: input.armyA.units.map((u) => ({ id: u.id, count: u.count })),
    armyB: input.armyB.units.map((u) => ({ id: u.id, count: u.count })),
    budgetSupply: budget,
    rounds,
    result: { winner, reason },
    outcome: {
      A: outcomeOf(stacksA),
      B: outcomeOf(stacksB),
    },
    stats: {
      rounds: rounds.length,
      dmgA,
      dmgB,
      killsA: stacksB.reduce((s, x) => s + (x.engaged - x.count), 0),
      killsB: stacksA.reduce((s, x) => s + (x.engaged - x.count), 0),
    },
  };
}

/** Moteur de bataille par rounds (F2) — arithmétique ENTIÈRE uniquement.
 *
 *  Modèle v0 (documenté dans README.md, assumé tant que non calibré — T5) :
 *  - ROUNDS SIMULTANÉS : tous les dégâts d'un round sont calculés sur
 *    l'état de début de round puis appliqués ensemble (pas d'ordre de
 *    tir décisif — plus proche d'un RTS, moins sensible à l'ordre).
 *  - ENGAGEMENT : une unité de mêlée/siège de mêlée ferme la distance
 *    INITIALE_GAP à sa vitesse : rounds de fermeture = ceil(gap / speed),
 *    elle attaque à partir du round suivant. Les unités à distance
 *    (portée ≥ RANGED_THRESHOLD) tirent dès le round 1. La cavalerie
 *    (rapide) engage donc avant l'infanterie — la charge est réelle.
 *  - DPS : le roster précalcule les dps (fixe) par arme principale,
 *    recharge incluse ; les CONTRES RÉELS sont les bonus de dégâts du
 *    dataset par tag de cible (dpsByTag, ex. lancier +dps vs tag 25
 *    « Cavalier ») — le ciblage maximise dps/hp, donc les contres
 *    s'appliquent d'eux-mêmes.
 *  - ARMURE : réduit les dégâts du round de count×armor×ROUND_SECONDS
 *    (armure effective = espérance de la distribution zonale, précalculée
 *    en fixe) ; plancher ARMOR_FLOOR_PCT pour éviter l'invulnérabilité.
 *  - DISPERSION : ±15 % par stack et par round, tirée du PRNG du seed
 *    (bruit de bataille borné — jamais Math.random).
 *  - PERTES : dégâts résiduels reportés (carried) — pas de perte d'arrondi
 *    de masse ; pertes simultanées en fin de round ; conservation testée
 *    (T4) : unités détruites ≤ unités engagées.
 *
 *  Ordre de consommation du PRNG (contrat, cf. rng.ts) : par round,
 *  stacks vivantes camp A puis camp B, triées par id : 1 tirage dispersion
 *  chacune, + 1 tirage de départage si égalité exacte de score de ciblage. */
import {
  ARMOR_FLOOR_PCT,
  DISPERSION_MAX,
  DISPERSION_MIN,
  INITIAL_GAP,
  MAX_ROUNDS,
  RANGED_THRESHOLD,
  ROUND_SECONDS,
  SCALE,
} from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import { getUnit } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import type {
  ArmyInput,
  RoundAction,
  RoundLog,
  SideOutcome,
  SimLog,
  SimulateInput,
  UnitSpec,
} from "../types.ts";
import { SimError } from "../types.ts";

interface Stack {
  readonly spec: UnitSpec;
  count: number;
  engaged: number; // count en début de bataille (conservation T4)
  carried: number; // dégâts (fixe) non encore convertis en pertes
  /** Round à partir duquel la stack attaque (1 = dès le premier round). */
  readonly attackFrom: number;
}

/** Rounds de fermeture d'une mêlée : ceil(gap/speed) → attaque au suivant.
 *  Speed ≤ 0 (ne devrait pas exister dans le roster) : jamais. */
function attackFromRound(spec: UnitSpec): number {
  if (spec.range >= RANGED_THRESHOLD) return 1;
  if (spec.speed <= 0) return MAX_ROUNDS + 1;
  return Math.ceil(INITIAL_GAP / spec.speed) + 1;
}

/** dps effectif (fixe) d'un attaquant contre une cible : le meilleur
 *  contre porté par la cible (dpsByTag inclut base + bonus), sinon base. */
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

/** Score de ciblage (entier, échelle 1e6) : dps·count / (hp·count) —
 *  dégâts infligés par round rapportés à la taille de la stack cible :
 *  minimiser le temps de tuer. Bornes de dépassement vérifiées (max
 *  dps 250000 × count 10000 × 1e6 = 2.5e15 < 2^53). */
function targetScore(attacker: Stack, target: Stack): number {
  const dps = dpsAgainst(attacker.spec, target.spec);
  return Math.floor((dps * attacker.count * 1_000_000) / (target.spec.hp * target.count));
}

interface BattleState {
  rngState: { next(): number };
  stacksA: Stack[];
  stacksB: Stack[];
}

function buildStacks(army: ArmyInput): Stack[] {
  return army.units
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const spec = getUnit(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      return {
        spec,
        count: entry.count,
        engaged: entry.count,
        carried: 0,
        attackFrom: attackFromRound(spec),
      };
    });
}

/** Dégâts (fixe) infligés ce round par une stack à sa cible — entiers
 *  uniquement : dispersion, armure, plancher. */
function roundDamage(attacker: Stack, target: Stack, dispersion: number): number {
  const dps = dpsAgainst(attacker.spec, target.spec);
  let dmg = dps * attacker.count * ROUND_SECONDS;
  // Armure : par attaquante et par seconde de round.
  const reduction = attacker.count * target.spec.armor * ROUND_SECONDS;
  if (reduction > 0) {
    dmg = Math.max(
      Math.floor((dmg * ARMOR_FLOOR_PCT) / 100),
      dmg - reduction,
    );
  }
  // Dispersion bornée (pour-mille), entière.
  return Math.floor((dmg * dispersion) / SCALE);
}

function armyAlive(stacks: Stack[]): boolean {
  return stacks.some((s) => s.count > 0);
}

function outcomeOf(stacks: Stack[]): SideOutcome {
  const survivors = stacks
    .filter((s) => s.count > 0)
    .map((s) => ({ id: s.spec.id, count: s.count, lost: s.engaged - s.count }));
  const totalLost = stacks.reduce((sum, s) => sum + (s.engaged - s.count), 0);
  return { survivors, totalLost };
}

/** SIMULATE — API publique (T1). Déterministe octet près : même seed +
 *  mêmes entrées + même rulesVersion → même log, sur Node comme dans le
 *  bundle client (golden tests T4). */
export function simulateV1(input: SimulateInput): SimLog {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  validateArmy(input.armyA, budget);
  validateArmy(input.armyB, budget);

  const state: BattleState = {
    rngState: mulberry32(input.seed),
    stacksA: buildStacks(input.armyA),
    stacksB: buildStacks(input.armyB),
  };

  const rounds: RoundLog[] = [];
  let dmgA = 0;
  let dmgB = 0;
  let winner: "A" | "B" | "draw" = "draw";
  let reason: "annihilation" | "timeout" = "timeout";

  for (let r = 1; r <= MAX_ROUNDS; r++) {
    // Début de round : dégâts calculés sur l'état courant (simultané).
    const acts: RoundAction[] = [];
    const incoming = new Map<Stack, number>();

    const resolveSide = (
      attackers: Stack[],
      defenders: Stack[],
      side: "A" | "B",
    ): number => {
      let sideDmg = 0;
      const liveDefenders = defenders.filter((s) => s.count > 0);
      if (liveDefenders.length === 0) return 0;
      for (const atk of attackers) {
        if (atk.count <= 0 || r < atk.attackFrom) continue;
        // 1 tirage dispersion par stack attaquante (contrat rng.ts).
        const dispersion =
          DISPERSION_MIN + (state.rngState.next() % (DISPERSION_MAX - DISPERSION_MIN + 1));
        // Cible : score maximal ; départage PRNG si égalité exacte.
        let bestScore = -1;
        let bestTargets: Stack[] = [];
        for (const def of liveDefenders) {
          const score = targetScore(atk, def);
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
          const pick = state.rngState.next() % bestTargets.length;
          target = bestTargets[pick];
        }
        const dmg = roundDamage(atk, target, dispersion);
        if (dmg <= 0) continue;
        incoming.set(target, (incoming.get(target) ?? 0) + dmg);
        sideDmg += dmg;
        acts.push({ side, src: atk.spec.id, tgt: target.spec.id, dmg });
      }
      return sideDmg;
    };

    dmgA += resolveSide(state.stacksA, state.stacksB, "A");
    dmgB += resolveSide(state.stacksB, state.stacksA, "B");

    // Application simultanée des pertes (conservation : kills ≤ count).
    const losses: Record<string, number> = {};
    for (const stack of [...state.stacksA, ...state.stacksB]) {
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

    rounds.push({ r, acts, losses });

    const aliveA = armyAlive(state.stacksA);
    const aliveB = armyAlive(state.stacksB);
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
    seed: input.seed,
    armyA: input.armyA.units.map((u) => ({ id: u.id, count: u.count })),
    armyB: input.armyB.units.map((u) => ({ id: u.id, count: u.count })),
    budgetSupply: budget,
    rounds,
    result: { winner, reason },
    outcome: {
      A: outcomeOf(state.stacksA),
      B: outcomeOf(state.stacksB),
    },
    stats: {
      rounds: rounds.length,
      dmgA,
      dmgB,
      killsA: state.stacksB.reduce((s, x) => s + (x.engaged - x.count), 0),
      killsB: state.stacksA.reduce((s, x) => s + (x.engaged - x.count), 0),
    },
  };
}

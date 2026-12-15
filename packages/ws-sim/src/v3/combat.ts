/** Moteur v3 — BANDES DE PORTÉE, PREMIÈRE FRAPPE, CHOC DE CAVALERIE.
 *  Arithmétique entière, résolution SIMULTANÉE (dégâts d'un round
 *  calculés sur l'état de début de round, appliqués ensemble).
 *
 *  Round v3 :
 *  1. AVANCE : chaque camp vise la plus courte distance utile de ses
 *     stacks vivantes (allonge pour la mêlée, portée max pour un tireur)
 *     et marche au pas de sa stack de TÊTE (vitesse × ROUND_SECONDS ×
 *     MARCH_PCT %), sans dépasser sa cible. REPLI : un camp de tireurs
 *     purs recule (pas × KITE_STEP_PCT %, profondeur RETREAT_DEPTH) pour
 *     rester à portée ; l'avance adverse poursuit ce repli. La distance
 *     partagée ne descend jamais sous la plus petite des deux cibles.
 *  2. PHASE (déduite des actes) : « approche » (aucun acte), « tir »
 *     (seuls des tirs à distance — première frappe), « contact » (au
 *     moins un coup de mêlée, de choc ou un tireur pris au contact).
 *  3. ACTIONS (cause portée par chaque événement) :
 *     - tireur, min < d ≤ max → « tir » (dps plein, non plafonné) ;
 *     - tireur au contact → « melee-tireur » (dps × SHOOTER_MELEE_PCT %,
 *       siège × SIEGE_MELEE_PCT %, front limité) ; zone morte du siège
 *       (contact < d < min siège) → aucun acte ;
 *     - mêlée, d ≤ allonge → « melee » (front limité) ;
 *     - cavalerie de choc, premier round où elle frappe → « choc » (bonus
 *       dérivé de la vitesse : plein contre tireurs/siège, partiel contre
 *       mêlée) ou « choc-tenu » (cible arc-boutée : aucun bonus).
 *  4. CIBLAGE PAR RÔLE (identique v2) : contre réel fort > rôle, puis
 *     meilleur score dps·count/(hp·count) ; égalité exacte → PRNG.
 *  5. DISPERSION ±15 % : 1 tirage PRNG par stack AGISSANTE et par round.
 *  6. Pertes appliquées en fin de round (simultané), dégâts résiduels
 *     reportés ; conservation testée.
 *
 *  Ordre PRNG (contrat rng.ts) : par round, stacks A puis B triées par id ;
 *  une stack qui n'agit pas (hors bande) ne consomme AUCUN tirage. */
import { RULES_V3, ROLE_TARGETS, SCALE, type ParamsV3 } from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import { getUnit } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import { DATASET_SNAPSHOT } from "../versions.ts";
import type {
  ActionCauseV3,
  ArmyInput,
  RangeBandV3,
  RoundActionV3,
  RoundLogV3,
  RoundPhaseV3,
  SideOutcome,
  SimLogV3,
  SimulateInput,
  UnitSpec,
} from "../types.ts";
import { SimError } from "../types.ts";

interface Stack {
  readonly spec: UnitSpec;
  readonly band: RangeBandV3;
  count: number;
  engaged: number;
  carried: number;
  /** Cavalerie de choc : a-t-elle déjà chargé (premier contact consommé) ? */
  charged: boolean;
}

/** BANDE DE PORTÉE d'une unité — dérivée du dataset (portée, classe). */
export function rangeBandV3(spec: UnitSpec, p: ParamsV3 = RULES_V3): RangeBandV3 {
  if (spec.range <= p.CONTACT_BAND) {
    return { role: spec.cls === "cavalry" ? "shock" : "melee", min: 0, max: spec.range };
  }
  if (spec.cls === "siege") {
    const min = Math.max(p.CONTACT_BAND, Math.floor((spec.range * p.SIEGE_MIN_RANGE_PCT) / 100));
    return { role: "siege", min, max: spec.range };
  }
  return { role: "shooter", min: p.CONTACT_BAND, max: spec.range };
}

/** Pas de marche (fixe) d'une unité pour un round. */
export function marchStepV3(spec: UnitSpec, p: ParamsV3 = RULES_V3): number {
  return Math.floor((spec.speed * p.ROUND_SECONDS * p.MARCH_PCT) / 100);
}

/** Largeur de front (unités engagées au contact) : emplacements / supply. */
export function frontWidthV3(spec: UnitSpec, p: ParamsV3 = RULES_V3): number {
  return Math.max(1, Math.floor(p.FRONT_LIMIT / Math.max(1, spec.supply)));
}

/** Camp de TIRAILLEURS (repli possible) : uniquement des tireurs vivants. */
function isSkirmisherCamp(stacks: Stack[]): boolean {
  let any = false;
  for (const s of stacks) {
    if (s.count <= 0) continue;
    if (s.band.role !== "shooter") return false;
    any = true;
  }
  return any;
}

/** Bonus de choc (pour-mille) d'une cavalerie de choc — dérivé vitesse. */
export function shockBonusV3(spec: UnitSpec, p: ParamsV3 = RULES_V3): number {
  return Math.floor((spec.speed * SCALE) / p.SHOCK_SPEED_REF);
}

/** Mêlée arc-boutée : contre FORT du dataset contre le tag cavalerie. */
export function isBracedV3(spec: UnitSpec, p: ParamsV3 = RULES_V3): boolean {
  const v = spec.dpsByTag[String(p.CAVALRY_TAG)];
  return v !== undefined && v >= spec.dps * p.STRONG_COUNTER_RATIO;
}

/** Le camp : cible (plus courte distance utile) et pas de la tête. */
function campMarch(stacks: Stack[], p: ParamsV3): { target: number; step: number } | null {
  let target: number | null = null;
  let step = 0;
  for (const s of stacks) {
    if (s.count <= 0) continue;
    const t = s.band.max;
    const st = marchStepV3(s.spec, p);
    if (target === null || t < target) {
      target = t;
      step = st;
    } else if (t === target && st < step) {
      step = st;
    }
  }
  return target === null ? null : { target, step };
}

function dpsAgainst(attacker: UnitSpec, target: UnitSpec): number {
  let best = attacker.dps;
  for (const tag of target.tags) {
    const v = attacker.dpsByTag[String(tag)];
    if (v !== undefined && v > best) best = v;
  }
  return best;
}

function strongCounter(attacker: UnitSpec, target: UnitSpec, p: ParamsV3): boolean {
  for (const tag of target.tags) {
    const v = attacker.dpsByTag[String(tag)];
    if (v !== undefined && v >= attacker.dps * p.STRONG_COUNTER_RATIO) return true;
  }
  return false;
}

/** Score de ciblage (entier, échelle 1e6) — bornes identiques v2. */
function targetScore(dps: number, count: number, target: Stack): number {
  return Math.floor((dps * count * 1_000_000) / (target.spec.hp * target.count));
}

function buildStacks(army: ArmyInput, p: ParamsV3): Stack[] {
  return army.units
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const spec = getUnit(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      return {
        spec,
        band: rangeBandV3(spec, p),
        count: entry.count,
        engaged: entry.count,
        carried: 0,
        charged: false,
      };
    });
}

function armyAlive(stacks: Stack[]): boolean {
  return stacks.some((s) => s.count > 0);
}

/** Mode d'action d'une stack à la distance d (null = n'agit pas). */
function actionMode(
  s: Stack,
  distance: number,
  p: ParamsV3,
): { cause: ActionCauseV3; front: boolean; dpsPct: number } | null {
  const { role, min, max } = s.band;
  if (role === "melee" || role === "shock") {
    return distance <= max ? { cause: "melee", front: true, dpsPct: 100 } : null;
  }
  if (distance <= p.CONTACT_BAND) {
    return {
      cause: "melee-tireur",
      front: true,
      dpsPct: role === "siege" ? p.SIEGE_MELEE_PCT : p.SHOOTER_MELEE_PCT,
    };
  }
  if (distance > min && distance <= max) return { cause: "tir", front: false, dpsPct: 100 };
  return null; // hors de portée, ou zone morte du siège
}

function roundDamage(
  attacker: Stack,
  target: Stack,
  front: boolean,
  dpsPct: number,
  dispersion: number,
  shockPct: number,
  p: ParamsV3,
): number {
  const effectiveCount = front
    ? Math.min(attacker.count, frontWidthV3(attacker.spec, p))
    : attacker.count;
  const dps = dpsAgainst(attacker.spec, target.spec);
  let dmg = dps * effectiveCount * p.ROUND_SECONDS;
  const reduction = effectiveCount * target.spec.armor * p.ROUND_SECONDS;
  if (reduction > 0) {
    dmg = Math.max(Math.floor((dmg * p.ARMOR_FLOOR_PCT) / 100), dmg - reduction);
  }
  // Cadence réduite (tireur au contact, tir en retraite) : moins de coups,
  // chacun garde sa pénétration — le % s'applique APRÈS l'armure.
  if (dpsPct < 100) dmg = Math.floor((dmg * dpsPct) / 100);
  if (shockPct > SCALE) dmg = Math.floor((dmg * shockPct) / SCALE);
  return Math.floor((dmg * dispersion) / SCALE);
}

function outcomeOf(stacks: Stack[]): SideOutcome {
  const survivors = stacks
    .filter((s) => s.count > 0)
    .map((s) => ({ id: s.spec.id, count: s.count, lost: s.engaged - s.count }));
  const totalLost = stacks.reduce((sum, s) => sum + (s.engaged - s.count), 0);
  return { survivors, totalLost };
}

/** SIMULATE v3 — déterministe octet près (golden hash outcome + log). */
export function simulateV3(input: SimulateInput): SimLogV3 {
  return simulateV3With(input, RULES_V3);
}

/** Variante paramétrée — OUTILLAGE D'ÉQUILIBRAGE UNIQUEMENT (tools/,
 *  non exportée par l'API publique) : la règle v3 figée est RULES_V3. */
export function simulateV3With(input: SimulateInput, p: ParamsV3): SimLogV3 {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  validateArmy(input.armyA, budget);
  validateArmy(input.armyB, budget);

  const rngState = mulberry32(input.seed);
  const stacksA = buildStacks(input.armyA, p);
  const stacksB = buildStacks(input.armyB, p);

  // OUVERTURE hors de portée : plus longue portée engagée + marge
  let longest = 0;
  for (const s of [...stacksA, ...stacksB]) if (s.band.max > longest) longest = s.band.max;
  // + les pas de marche des deux têtes : le round 1 est TOUJOURS une
  // approche hors de portée (première frappe lisible), même cavalerie
  // contre cavalerie.
  const lead = (stacks: Stack[]) => campMarch(stacks, p)?.step ?? 0;
  const openingGap = longest + lead(stacksA) + lead(stacksB) + p.OPENING_MARGIN;
  let distance = openingGap;
  let retreatLeftA = p.RETREAT_DEPTH;
  let retreatLeftB = p.RETREAT_DEPTH;

  const bands: Record<string, RangeBandV3> = {};
  for (const s of [...stacksA, ...stacksB]) bands[s.spec.id] = s.band;

  const rounds: RoundLogV3[] = [];
  let dmgA = 0;
  let dmgB = 0;
  let winner: "A" | "B" | "draw" = "draw";
  let reason: "annihilation" | "timeout" = "timeout";

  for (let r = 1; r <= p.MAX_ROUNDS; r++) {
    // 1. AVANCE au pas de la tête, bornée par les cibles.
    const mA = campMarch(stacksA, p);
    const mB = campMarch(stacksB, p);
    let advA = 0;
    let advB = 0;
    let floor = 0;
    let kitingA = false;
    let kitingB = false;
    if (mA && mB) {
      floor = Math.min(mA.target, mB.target);
      const clampAdv = (m: { target: number; step: number }, slack: number) =>
        distance + slack > m.target ? Math.min(distance + slack - m.target, m.step) : 0;
      // REPLI : un camp de tirailleurs recule (pas réduit) pour rester à
      // sa portée quand l'ennemi avance dans sa bande — profondeur bornée.
      const retreat = (m: { target: number; step: number }, enemyAdv: number, left: number) => {
        const after = distance - enemyAdv;
        if (enemyAdv <= 0 || after >= m.target || left <= 0) return 0;
        return Math.min(Math.floor((m.step * p.KITE_STEP_PCT) / 100), left, m.target - after);
      };
      const rA = isSkirmisherCamp(stacksA) ? retreat(mA, clampAdv(mB, 0), retreatLeftA) : 0;
      const rB = isSkirmisherCamp(stacksB) ? retreat(mB, clampAdv(mA, 0), retreatLeftB) : 0;
      // L'avance poursuit le repli adverse (cible atteinte APRÈS repli).
      advA = clampAdv(mA, rB);
      advB = clampAdv(mB, rA);
      retreatLeftA -= rA;
      retreatLeftB -= rB;
      kitingA = rA > 0;
      kitingB = rB > 0;
      distance = Math.max(floor, distance - advA - advB + rA + rB);
    }

    // 2-5. Actions sur l'état de DÉBUT de round (simultané).
    const acts: RoundActionV3[] = [];
    const incoming = new Map<Stack, number>();

    const resolveSide = (
      attackers: Stack[],
      defenders: Stack[],
      side: "A" | "B",
      kiting: boolean,
    ): number => {
      let sideDmg = 0;
      const liveDefenders = defenders.filter((s) => s.count > 0);
      if (liveDefenders.length === 0) return 0;
      for (const atk of attackers) {
        if (atk.count <= 0) continue;
        const mode = actionMode(atk, distance, p);
        if (!mode) continue;
        // Tir en retraite : malus de cadence pendant un round de repli.
        const dpsPct =
          kiting && mode.cause === "tir"
            ? Math.floor((mode.dpsPct * p.KITE_FIRE_PCT) / 100)
            : mode.dpsPct;
        const dispersion =
          p.DISPERSION_MIN + (rngState.next() % (p.DISPERSION_MAX - p.DISPERSION_MIN + 1));
        let candidates: Stack[] = liveDefenders.filter((d) => strongCounter(atk.spec, d.spec, p));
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
          const score = targetScore(dpsAgainst(atk.spec, def.spec), atk.count, def);
          if (score > bestScore) {
            bestScore = score;
            bestTargets = [def];
          } else if (score === bestScore) {
            bestTargets.push(def);
          }
        }
        let target = bestTargets[0];
        if (bestTargets.length > 1) target = bestTargets[rngState.next() % bestTargets.length];

        // CHOC : premier round où la cavalerie de choc frappe.
        let cause = mode.cause;
        let shockPct = SCALE;
        if (atk.band.role === "shock" && !atk.charged) {
          atk.charged = true;
          if (target.band.role === "melee" && isBracedV3(target.spec, p)) {
            cause = "choc-tenu";
          } else {
            const bonus = shockBonusV3(atk.spec, p);
            const part =
              target.band.role === "melee" || target.band.role === "shock"
                ? Math.floor((bonus * p.SHOCK_VS_MELEE_PCT) / 100)
                : bonus;
            shockPct = SCALE + part;
            cause = "choc";
          }
        }
        const dmg = roundDamage(atk, target, mode.front, dpsPct, dispersion, shockPct, p);
        if (dmg <= 0) continue;
        incoming.set(target, (incoming.get(target) ?? 0) + dmg);
        sideDmg += dmg;
        acts.push({ side, src: atk.spec.id, tgt: target.spec.id, dmg, cause });
      }
      return sideDmg;
    };

    dmgA += resolveSide(stacksA, stacksB, "A", kitingA);
    dmgB += resolveSide(stacksB, stacksA, "B", kitingB);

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

    // Phase déduite des actes : aucun → approche ; que des tirs → tir ;
    // au moins un coup au contact (mêlée, choc, tireur pris) → contact.
    const phase: RoundPhaseV3 =
      acts.length === 0 ? "approche" : acts.every((a) => a.cause === "tir") ? "tir" : "contact";
    rounds.push({ r, dist: distance, phase, acts, losses });

    const aliveA = armyAlive(stacksA);
    const aliveB = armyAlive(stacksB);
    if (!aliveA || !aliveB) {
      winner = !aliveA && !aliveB ? "draw" : aliveA ? "A" : "B";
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
    openingGap,
    contactBand: p.CONTACT_BAND,
    bands,
    rounds,
    result: { winner, reason },
    outcome: { A: outcomeOf(stacksA), B: outcomeOf(stacksB) },
    stats: {
      rounds: rounds.length,
      dmgA,
      dmgB,
      killsA: stacksB.reduce((s, x) => s + (x.engaged - x.count), 0),
      killsB: stacksA.reduce((s, x) => s + (x.engaged - x.count), 0),
    },
  };
}

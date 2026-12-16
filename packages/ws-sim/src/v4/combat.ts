/** Moteur v4 — PRÉCISION PAR TIR, TIRAILLEURS À DISTANCE DE FIABILITÉ.
 *  Arithmétique entière, résolution SIMULTANÉE (dégâts calculés sur les
 *  positions d'après mouvement et les effectifs de début de round,
 *  appliqués ensemble).
 *
 *  Round v4 :
 *  1. OBJECTIFS (état de début de round, sans PRNG) : chaque stack choisit
 *     un objectif — contre réel fort > rôle (ROLE_TARGETS) > meilleur score
 *     dps·count/(hp·count) > plus proche > ordre (camp, id).
 *  2. MOUVEMENT DES TIREURS ET DU SIÈGE (positions de début de round) :
 *     - tireur MENACÉ (une mêlée/cavalerie de choc ennemie NON accrochée
 *       entrera dans sa distance de maintien ce round : d − pas < hold) → REPLI
 *       (pas × KITE_STEP_PCT %), borné par le bord du champ (« accule ») ;
 *     - sinon avance vers l'ennemi le plus proche SANS JAMAIS passer sous
 *       sa distance de maintien (« halte » quand il l'atteint) ;
 *     - siège : avance jusqu'à sa distance de maintien, ne recule jamais.
 *  3. MOUVEMENT DE LA MÊLÉE ET DU CHOC (positions des tireurs à jour) :
 *     - ACCROCHÉE si une mêlée/choc ennemie est dans son allonge : ne bouge
 *       pas ;
 *     - sinon marche vers son objectif jusqu'à son allonge (pas de marche).
 *       Deux mêlées qui se visent mutuellement se partagent l'écart (la
 *       plus longue allonge frappe la première).
 *  4. ACTIONS (positions d'après mouvement) :
 *     - mêlée/choc : objectif s'il est dans l'allonge, sinon la meilleure
 *       stack dans l'allonge (front limité) ; premier coup de la
 *       cavalerie de choc = « choc » / « choc-tenu » (v3) ;
 *     - tireur/siège au contact → « melee-tireur » (malus v3) ; sinon
 *       VOLÉE sur la meilleure cible dans (min, max] : un jet par tireur
 *       vivant (rng % 1000 < pHit) → « tir » / « tir-repli » / « a-cote » ;
 *       v4.1 : une cible mêlée/choc qui n'a aucun ennemi dans son allonge
 *       ne prend que MARCH_SHIELD_PCT % des dégâts (bouclier de marche).
 *  5. Pertes appliquées en fin de round (simultané), report des dégâts
 *     résiduels ; conservation testée.
 *
 *  ORDRE PRNG (contrat) : par round, stacks A puis B triées par id ; une
 *  stack AGISSANTE consomme 1 tirage de dispersion, puis (volée) un
 *  tirage par tireur vivant, dans l'ordre. Aucun autre tirage. */
import {
  AGE_REFS,
  RULES_V4,
  ROLE_TARGETS,
  SCALE,
  type ParamsV4,
} from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import { getUnit } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import { DATASET_SNAPSHOT } from "../versions.ts";
import type {
  ActionCauseV4,
  ArmyInput,
  MoveV4,
  RangeBandV4,
  RoundActionV4,
  RoundLogV4,
  RoundPhaseV3,
  SideOutcome,
  SimLogV4,
  SimulateInput,
  UnitSpec,
} from "../types.ts";
import { SimError } from "../types.ts";

interface Stack {
  readonly side: "A" | "B";
  readonly key: string;
  readonly spec: UnitSpec;
  readonly band: RangeBandV4;
  count: number;
  engaged: number;
  carried: number;
  x: number;
  charged: boolean;
  /** tireur : a déjà annoncé sa halte (évite de re-logguer à chaque round) */
  holding: boolean;
}

const isCloser = (s: Stack) => s.band.role === "melee" || s.band.role === "shock";

/** Courbe de DISTANCE (‰) d'une bande — plateau puis décroissance. */
function curveParams(role: string, p: ParamsV4): { pMax: number; pEdge: number } {
  return role === "siege"
    ? { pMax: p.P_MAX_SIEGE, pEdge: p.P_EDGE_SIEGE }
    : { pMax: p.P_MAX_RANGED, pEdge: p.P_EDGE_RANGED };
}

/** BANDE v4 d'une unité : rôle et portées v3 + zone de fiabilité. */
export function rangeBandV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): RangeBandV4 {
  if (spec.range <= p.CONTACT_BAND) {
    const role = spec.cls === "cavalry" ? "shock" : "melee";
    return { role, min: 0, max: spec.range, relLo: 0, relHi: spec.range, hold: spec.range };
  }
  const role = spec.cls === "siege" ? "siege" : "shooter";
  const min =
    role === "siege"
      ? Math.max(p.CONTACT_BAND, Math.floor((spec.range * p.SIEGE_MIN_RANGE_PCT) / 100))
      : p.CONTACT_BAND;
  const max = spec.range;
  const opt = min + Math.floor(((max - min) * p.OPT_PCT) / 100);
  const { pMax, pEdge } = curveParams(role, p);
  const pRel = Math.floor((pMax * p.REL_PCT) / 100);
  // distance où la courbe retombe à pRel (linéaire entre opt et max)
  const relHi =
    pRel <= pEdge ? max : opt + Math.floor(((max - opt) * (pMax - pRel)) / (pMax - pEdge));
  return { role, min, max, relLo: opt, relHi, hold: relHi };
}

/** Courbe de distance seule (‰) : P_MAX jusqu'à la mi-portée, puis
 *  linéaire jusqu'à P_EDGE à la portée max. Hors bande : 0. */
export function distanceCurveV4(band: RangeBandV4, d: number, p: ParamsV4 = RULES_V4): number {
  if (band.role !== "shooter" && band.role !== "siege") return 0;
  if (d <= band.min || d > band.max) return 0;
  const { pMax, pEdge } = curveParams(band.role, p);
  if (d <= band.relLo) return pMax;
  return pMax - Math.floor(((pMax - pEdge) * (d - band.relLo)) / (band.max - band.relLo));
}

/** Facteur d'ESQUIVE (‰) d'une cible selon sa vitesse — réf. de l'âge. */
export function evasionFactorV4(shooter: UnitSpec, target: UnitSpec, p: ParamsV4 = RULES_V4): number {
  const ref = (AGE_REFS[String(shooter.age)] ?? { speed: target.speed }).speed;
  return Math.floor((SCALE * (p.EVADE_K + 1) * ref) / (p.EVADE_K * ref + target.speed));
}

/** Facteur de GABARIT (‰) d'une cible selon son supply — réf. de l'âge. */
export function sizeFactorV4(shooter: UnitSpec, target: UnitSpec, p: ParamsV4 = RULES_V4): number {
  const ref = (AGE_REFS[String(shooter.age)] ?? { supply: 1 }).supply;
  return Math.floor((SCALE * (p.SIZE_K + Math.max(1, target.supply))) / (p.SIZE_K + ref));
}

/** pHit EFFECTIVE (‰) d'un tir : distance × esquive × gabarit × repli. */
export function hitChanceV4(
  shooter: UnitSpec,
  band: RangeBandV4,
  target: UnitSpec,
  d: number,
  moving: boolean,
  p: ParamsV4 = RULES_V4,
): number {
  const curve = distanceCurveV4(band, d, p);
  if (curve === 0) return 0;
  let ph = Math.floor((curve * evasionFactorV4(shooter, target, p)) / SCALE);
  ph = Math.floor((ph * sizeFactorV4(shooter, target, p)) / SCALE);
  if (moving) ph = Math.floor((ph * p.KITE_ACC_PCT) / 100);
  return Math.min(p.P_CAP, Math.max(p.P_FLOOR, ph));
}

/** Pas de marche (fixe) d'une unité pour un round. */
export function marchStepV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  return Math.floor((spec.speed * p.ROUND_SECONDS * p.MARCH_PCT) / 100);
}

/** Pas de repli (fixe) d'un tireur qui recule en tirant. */
export function kiteStepV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  return Math.floor((marchStepV4(spec, p) * p.KITE_STEP_PCT) / 100);
}

/** Largeur de front (unités engagées au contact) : emplacements / supply. */
export function frontWidthV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  return Math.max(1, Math.floor(p.FRONT_LIMIT / Math.max(1, spec.supply)));
}

/** Bonus de choc (‰) dérivé de la vitesse (v3). */
export function shockBonusV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  return Math.floor((spec.speed * SCALE) / p.SHOCK_SPEED_REF);
}

/** Mêlée arc-boutée : contre fort du dataset contre le tag cavalerie. */
export function isBracedV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): boolean {
  const v = spec.dpsByTag[String(p.CAVALRY_TAG)];
  return v !== undefined && v >= spec.dps * p.STRONG_COUNTER_RATIO;
}

function dpsAgainst(attacker: UnitSpec, target: UnitSpec): number {
  let best = attacker.dps;
  for (const tag of target.tags) {
    const v = attacker.dpsByTag[String(tag)];
    if (v !== undefined && v > best) best = v;
  }
  return best;
}

function strongCounter(attacker: UnitSpec, target: UnitSpec, p: ParamsV4): boolean {
  for (const tag of target.tags) {
    const v = attacker.dpsByTag[String(tag)];
    if (v !== undefined && v >= attacker.dps * p.STRONG_COUNTER_RATIO) return true;
  }
  return false;
}

const dist = (a: Stack, b: Stack) => Math.abs(a.x - b.x);

/** Meilleure cible parmi `pool` (déterministe, SANS PRNG). */
function pickTarget(atk: Stack, pool: Stack[], p: ParamsV4): Stack | null {
  if (pool.length === 0) return null;
  let candidates = pool.filter((d) => strongCounter(atk.spec, d.spec, p));
  if (candidates.length === 0) {
    const order = ROLE_TARGETS[atk.spec.cls] ?? ["melee", "ranged", "siege", "cavalry"];
    for (const cls of order) {
      candidates = pool.filter((d) => d.spec.cls === cls);
      if (candidates.length > 0) break;
    }
  }
  if (candidates.length === 0) candidates = pool;
  let best: Stack | null = null;
  let bestScore = -1;
  for (const def of candidates) {
    const score = Math.floor(
      (dpsAgainst(atk.spec, def.spec) * atk.count * 1_000_000) / (def.spec.hp * def.count),
    );
    if (
      best === null ||
      score > bestScore ||
      (score === bestScore && dist(atk, def) < dist(atk, best))
    ) {
      best = def;
      bestScore = score;
    }
  }
  return best;
}

function buildStacks(army: ArmyInput, side: "A" | "B", x0: number, p: ParamsV4): Stack[] {
  return army.units
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const spec = getUnit(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      return {
        side,
        key: `${side}:${spec.id}`,
        spec,
        band: rangeBandV4(spec, p),
        count: entry.count,
        engaged: entry.count,
        carried: 0,
        x: x0,
        charged: false,
        holding: false,
      };
    });
}

/** Rapproche `s` de la position `tx` jusqu'à la distance `stop` (pas max). */
function approach(s: Stack, tx: number, stop: number, step: number): number {
  const d = Math.abs(tx - s.x);
  const move = Math.min(step, Math.max(0, d - stop));
  return tx >= s.x ? s.x + move : s.x - move;
}

function roundDamage(
  attacker: Stack,
  target: Stack,
  strikers: number,
  perHitDps: number,
  dpsPct: number,
  dispersion: number,
  shockPct: number,
  p: ParamsV4,
): number {
  let dmg = perHitDps * strikers * p.ROUND_SECONDS;
  const reduction = strikers * target.spec.armor * p.ROUND_SECONDS;
  if (reduction > 0) {
    dmg = Math.max(Math.floor((dmg * p.ARMOR_FLOOR_PCT) / 100), dmg - reduction);
  }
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

/** SIMULATE v4 — déterministe octet près (golden hash outcome + log). */
export function simulateV4(input: SimulateInput): SimLogV4 {
  return simulateV4With(input, RULES_V4);
}

/** Variante paramétrée — OUTILLAGE D'ÉQUILIBRAGE UNIQUEMENT (tools/). */
export function simulateV4With(input: SimulateInput, p: ParamsV4): SimLogV4 {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  validateArmy(input.armyA, budget);
  validateArmy(input.armyB, budget);

  const rng = mulberry32(input.seed);
  const pre = [
    ...buildStacks(input.armyA, "A", 0, p),
    ...buildStacks(input.armyB, "B", 0, p),
  ];
  // OUVERTURE hors de portée : plus longue portée + 2 plus grands pas + marge.
  let longest = 0;
  let stepA = 0;
  let stepB = 0;
  for (const s of pre) {
    if (s.band.max > longest) longest = s.band.max;
    const st = marchStepV4(s.spec, p);
    if (s.side === "A" && st > stepA) stepA = st;
    if (s.side === "B" && st > stepB) stepB = st;
  }
  const openingGap = longest + stepA + stepB + p.OPENING_MARGIN;
  const stacksA = pre.filter((s) => s.side === "A");
  const stacksB = pre.filter((s) => s.side === "B");
  for (const s of stacksB) s.x = openingGap;
  const all = [...stacksA, ...stacksB];
  const field = { min: -p.FIELD_DEPTH, max: openingGap + p.FIELD_DEPTH };
  const enemiesOf = (s: Stack) => (s.side === "A" ? stacksB : stacksA).filter((e) => e.count > 0);

  const bands: Record<string, RangeBandV4> = {};
  const start: Record<string, number> = {};
  for (const s of all) {
    bands[s.spec.id] = s.band;
    start[s.key] = s.x;
  }

  const rounds: RoundLogV4[] = [];
  let dmgA = 0;
  let dmgB = 0;
  const shots = { A: 0, B: 0 };
  const hits = { A: 0, B: 0 };
  let winner: "A" | "B" | "draw" = "draw";
  let reason: "annihilation" | "timeout" = "timeout";

  for (let r = 1; r <= p.MAX_ROUNDS; r++) {
    const live = all.filter((s) => s.count > 0);
    const moves: MoveV4[] = [];
    const kiting = new Set<Stack>();

    // 1. OBJECTIFS sur l'état de début de round.
    const goal = new Map<Stack, Stack>();
    for (const s of live) {
      const g = pickTarget(s, enemiesOf(s), p);
      if (g) goal.set(s, g);
    }
    const x0 = new Map<Stack, number>(live.map((s) => [s, s.x]));
    const d0 = (a: Stack, b: Stack) => Math.abs(x0.get(a)! - x0.get(b)!);

    // Mêlée ACCROCHÉE : une mêlée/choc ennemie dans son allonge.
    const pinned = (s: Stack) =>
      enemiesOf(s).some((e) => isCloser(e) && d0(s, e) <= s.band.max);

    // 2. TIREURS ET SIÈGE (positions de début de round).
    for (const s of live) {
      if (isCloser(s)) continue;
      const enemies = enemiesOf(s);
      let nearest: Stack | null = null;
      for (const e of enemies) if (!nearest || d0(s, e) < d0(s, nearest)) nearest = e;
      if (!nearest) continue;
      const from = s.x;
      let threat: Stack | null = null;
      if (s.band.role === "shooter") {
        for (const e of enemies) {
          // une mêlée accrochée par la nôtre n'est pas une menace
          if (!isCloser(e) || pinned(e)) continue;
          if (d0(s, e) - marchStepV4(e.spec, p) < s.band.hold) {
            if (!threat || d0(s, e) < d0(s, threat)) threat = e;
          }
        }
      }
      if (threat) {
        // REPLI : s'éloigner de la menace, borné par le champ.
        const dir = x0.get(threat)! > from ? -1 : x0.get(threat)! < from ? 1 : s.side === "A" ? -1 : 1;
        const target = from + dir * kiteStepV4(s.spec, p);
        s.x = Math.min(field.max, Math.max(field.min, target));
        if (s.x !== from) {
          kiting.add(s);
          moves.push({ side: s.side, id: s.spec.id, kind: "repli", from, to: s.x });
        } else {
          moves.push({ side: s.side, id: s.spec.id, kind: "accule", from, to: s.x });
        }
        s.holding = false;
        continue;
      }
      const d = d0(s, nearest);
      if (d > s.band.hold) {
        s.x = approach(s, x0.get(nearest)!, s.band.hold, marchStepV4(s.spec, p));
        const reached = Math.abs(x0.get(nearest)! - s.x) <= s.band.hold;
        moves.push({
          side: s.side,
          id: s.spec.id,
          kind: reached && !s.holding ? "halte" : "avance",
          from,
          to: s.x,
        });
        s.holding = reached;
      } else if (!s.holding) {
        moves.push({ side: s.side, id: s.spec.id, kind: "halte", from, to: s.x });
        s.holding = true;
      }
    }

    // 3. MÊLÉE ET CHOC (tireurs à jour ; mêlées adverses en début de round).
    const newX = new Map<Stack, number>();
    for (const s of live) {
      if (!isCloser(s)) continue;
      const g = goal.get(s);
      if (!g || pinned(s)) continue;
      const step = marchStepV4(s.spec, p);
      const gx = isCloser(g) ? x0.get(g)! : g.x;
      const mutual = isCloser(g) && goal.get(g) === s && !pinned(g);
      if (!mutual) {
        newX.set(s, approach(s, gx, s.band.max, step));
        continue;
      }
      // Approche mutuelle : partage de l'écart jusqu'à la PLUS LONGUE
      // allonge (premier coup à l'allonge la plus longue), canonique A/B.
      const [a, b] = s.side === "A" ? [s, g] : [g, s];
      const stop = Math.max(a.band.max, b.band.max);
      const need = Math.max(0, d0(a, b) - stop);
      const sa = marchStepV4(a.spec, p);
      const sb = marchStepV4(b.spec, p);
      let ma = Math.min(sa, Math.floor((need + 1) / 2));
      const mb = Math.min(sb, need - ma);
      ma = Math.min(sa, need - mb);
      const mine = s === a ? ma : mb;
      const dir = gx >= s.x ? 1 : -1;
      newX.set(s, s.x + dir * mine);
    }
    for (const [s, nx] of newX) {
      if (nx !== s.x) moves.push({ side: s.side, id: s.spec.id, kind: "avance", from: s.x, to: nx });
      s.x = nx;
    }

    // 4. ACTIONS sur les positions d'après mouvement (effectifs de début).
    const acts: RoundActionV4[] = [];
    const incoming = new Map<Stack, number>();
    for (const atk of live) {
      const enemies = enemiesOf(atk);
      if (enemies.length === 0) continue;
      const role = atk.band.role;
      let target: Stack | null = null;
      let cause: ActionCauseV4 = "melee";
      let front = true;
      let dpsPct = 100;
      let volley = false;
      if (role === "melee" || role === "shock") {
        const g = goal.get(atk);
        if (g && g.count > 0 && dist(atk, g) <= atk.band.max) target = g;
        else target = pickTarget(atk, enemies.filter((e) => dist(atk, e) <= atk.band.max), p);
      } else {
        const close = enemies.filter((e) => dist(atk, e) <= p.CONTACT_BAND);
        if (close.length > 0) {
          target = pickTarget(atk, close, p);
          cause = "melee-tireur";
          dpsPct = role === "siege" ? p.SIEGE_MELEE_PCT : p.SHOOTER_MELEE_PCT;
        } else {
          target = pickTarget(
            atk,
            enemies.filter((e) => dist(atk, e) > atk.band.min && dist(atk, e) <= atk.band.max),
            p,
          );
          volley = true;
          front = false;
        }
      }
      if (!target) continue;

      const dispersion =
        p.DISPERSION_MIN + (rng.next() % (p.DISPERSION_MAX - p.DISPERSION_MIN + 1));
      const dps = dpsAgainst(atk.spec, target.spec);

      if (volley) {
        const d = dist(atk, target);
        const moving = kiting.has(atk);
        const pHit = hitChanceV4(atk.spec, atk.band, target.spec, d, moving, p);
        let h = 0;
        for (let i = 0; i < atk.count; i++) if (rng.next() % SCALE < pHit) h++;
        shots[atk.side] += atk.count;
        hits[atk.side] += h;
        const { pMax } = curveParams(role, p);
        const perHit = Math.floor((dps * SCALE) / pMax);
        let dmg = h > 0 ? roundDamage(atk, target, h, perHit, 100, dispersion, SCALE, p) : 0;
        // BOUCLIER DE MARCHE (v4.1) : mêlée/choc sans ennemi dans son allonge.
        if (
          dmg > 0 &&
          p.MARCH_SHIELD_PCT < 100 &&
          isCloser(target) &&
          !enemiesOf(target).some((e) => dist(target, e) <= target.band.max)
        ) {
          dmg = Math.floor((dmg * p.MARCH_SHIELD_PCT) / 100);
        }
        if (dmg > 0) incoming.set(target, (incoming.get(target) ?? 0) + dmg);
        if (atk.side === "A") dmgA += dmg;
        else dmgB += dmg;
        acts.push({
          side: atk.side,
          src: atk.spec.id,
          tgt: target.spec.id,
          dmg,
          cause: h === 0 ? "a-cote" : moving ? "tir-repli" : "tir",
          dist: d,
          pHit,
          shots: atk.count,
          hits: h,
          misses: atk.count - h,
          repli: moving,
        });
        continue;
      }

      // Contact : choc au premier coup de la cavalerie de choc.
      let shockPct = SCALE;
      if (role === "shock" && !atk.charged) {
        atk.charged = true;
        if (target.band.role === "melee" && isBracedV4(target.spec, p)) {
          cause = "choc-tenu";
        } else {
          const bonus = shockBonusV4(atk.spec, p);
          const part =
            target.band.role === "melee" || target.band.role === "shock"
              ? Math.floor((bonus * p.SHOCK_VS_MELEE_PCT) / 100)
              : bonus;
          shockPct = SCALE + part;
          cause = "choc";
        }
      }
      const strikers = front ? Math.min(atk.count, frontWidthV4(atk.spec, p)) : atk.count;
      const dmg = roundDamage(atk, target, strikers, dps, dpsPct, dispersion, shockPct, p);
      if (dmg <= 0) continue;
      incoming.set(target, (incoming.get(target) ?? 0) + dmg);
      if (atk.side === "A") dmgA += dmg;
      else dmgB += dmg;
      acts.push({ side: atk.side, src: atk.spec.id, tgt: target.spec.id, dmg, cause });
    }

    // 5. Application SIMULTANÉE des pertes (conservation : kills ≤ count).
    const losses: Record<string, number> = {};
    for (const stack of all) {
      const inc = incoming.get(stack);
      if (!inc || inc <= 0) continue;
      const total = stack.carried + inc;
      const kills = Math.min(Math.floor(total / stack.spec.hp), stack.count);
      if (kills > 0) {
        stack.count -= kills;
        losses[stack.key] = kills;
      }
      stack.carried = stack.count > 0 ? total - kills * stack.spec.hp : 0;
    }

    let minDist = -1;
    for (const a of stacksA)
      for (const b of stacksB) {
        if (!live.includes(a) || !live.includes(b)) continue;
        if (minDist < 0 || dist(a, b) < minDist) minDist = dist(a, b);
      }
    const pos: Record<string, number> = {};
    for (const s of all) pos[s.key] = s.x;
    const phase: RoundPhaseV3 =
      acts.length === 0
        ? "approche"
        : acts.every((a) => a.shots !== undefined)
          ? "tir"
          : "contact";
    rounds.push({ r, dist: Math.max(0, minDist), phase, pos, moves, acts, losses });

    const aliveA = stacksA.some((s) => s.count > 0);
    const aliveB = stacksB.some((s) => s.count > 0);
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
    field,
    bands,
    start,
    rounds,
    result: { winner, reason },
    outcome: { A: outcomeOf(stacksA), B: outcomeOf(stacksB) },
    stats: {
      rounds: rounds.length,
      dmgA,
      dmgB,
      killsA: stacksB.reduce((s, x) => s + (x.engaged - x.count), 0),
      killsB: stacksA.reduce((s, x) => s + (x.engaged - x.count), 0),
      shotsA: shots.A,
      hitsA: hits.A,
      shotsB: shots.B,
      hitsB: hits.B,
    },
  };
}

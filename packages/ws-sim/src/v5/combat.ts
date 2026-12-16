/** Moteur v5 — STATS EXACTES. Arithmétique entière, temps à la
 *  milliseconde, armure zonale tirée coup par coup (cf. rules.ts pour la
 *  table champ → usage et les hypothèses H-*).
 *
 *  Round v5 (ROUND_MS = 2 s de log, t0 = (r − 1) × ROUND_MS) :
 *  1. OBJECTIFS (état de début de round, sans PRNG) — doctrine v4.
 *  2. MOUVEMENT des tireurs (jusqu'à leur portée max = « halte »), puis de
 *     la mêlée (jusqu'à son allonge ; accrochée = immobile ; approche
 *     mutuelle partagée). Pas par round = moveSpeed × ROUND_MS / TICK_MS ;
 *     une stack qui a marché m ne commence une action principale qu'à
 *     t0 + ceil(m / moveSpeed) ticks (les tourelles tirent en marchant).
 *  3. ÉVÉNEMENTS dans l'ordre du temps, à la milliseconde :
 *     - DÉBUT D'ACTION d'une arme prête (ready ≤ t) avec une cible dans
 *       [min, max] : les apx tirs partent à t + delay + k × (time − delay)
 *       / (apx − 1) ; chaque tir arrive après le vol (distance /
 *       projectile.speed). Arme prête de nouveau à t + max(recharge, time).
 *     - IMPACT : frappeurs vivants × attacksPerAttack × damagesCount
 *       impacts ; chacun touche `victimes` unités (zone) ; CHAQUE coup tire
 *       sa zone d'armure (PRNG) : dégât = max(MIN, brut × typé % − épaisseur).
 *       Impacts de même milliseconde : calculés sur le même état puis
 *       appliqués ensemble (simultanéité). Impact perdu si la cible est
 *       anéantie ou au-delà de distance.stop.
 *  4. Fin de round : régénération du blessé de chaque stack, log.
 *
 *  ORDRE PRNG (contrat) : uniquement les tirages de zone d'armure, dans
 *  l'ordre des impacts (instant, puis ordre de création), et dans un impact
 *  coup par coup (impact, puis victime). Le ciblage n'utilise pas le PRNG. */
import { RULES_V5, ROLE_TARGETS, SCALE, type ParamsV5 } from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import { getUnitV5, rosterV5 } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import { DATASET_SNAPSHOT_V5, GAME_VERSION_V5 } from "../versions.ts";
import type {
  ArmyInput,
  MoveV5,
  RangeBandV5,
  RoundActionV5,
  RoundLogV5,
  RoundPhaseV3,
  SideOutcome,
  SimLogV5,
  SimulateInput,
  UnitSpecV5,
  WeaponSpecV5,
} from "../types.ts";
import { SimError } from "../types.ts";

/* ------------------------------------------------------------------ */
/* Fonctions pures (exportées pour les tests).                          */
/* ------------------------------------------------------------------ */

/** Tags portés par au moins une unité du roster (une arme qui ne vise que
 *  l'aviation, tag 14, n'a aucune cible terrestre). */
const ROSTER_TAGS: ReadonlySet<number> = new Set(rosterV5.flatMap((u) => u.tags));

/** Dégât BRUT d'un coup (milli-PV) d'une arme sur une cible : base (tag 0)
 *  + bonus de chaque tag porté par la cible (ADDITIFS), puis armorTyped (%)
 *  si l'arme a un type de dégâts que la cible module. Avant armure zonale. */
export function rawDamageV5(w: WeaponSpecV5, target: UnitSpecV5): number {
  let raw = 0;
  for (const [k, v] of Object.entries(w.damages)) {
    if (k === "0" || target.tags.includes(Number(k))) raw += v;
  }
  if (w.dmgType !== "") {
    const pct = target.armorTyped[w.dmgType];
    if (pct !== undefined) raw = Math.floor((raw * pct) / 100);
  }
  return raw;
}

/** Dégât d'UN coup après la zone d'armure tirée (H-armure). */
export function hitDamageV5(raw: number, thickness: number, p: ParamsV5 = RULES_V5): number {
  return Math.max(p.MIN_DAMAGE_PER_HIT, raw - thickness);
}

/** Espérance (milli-PV) d'un coup contre la distribution zonale — sert
 *  UNIQUEMENT au ciblage (doctrine), jamais à la résolution. */
export function expectedHitV5(raw: number, target: UnitSpecV5, p: ParamsV5 = RULES_V5): number {
  const zones = target.armorZonal;
  let w = 0;
  let sum = 0;
  for (const [th, weight] of zones) {
    w += weight;
    sum += hitDamageV5(raw, th, p) * weight;
  }
  return w > 0 ? Math.floor(sum / w) : raw;
}

/** Victimes par coup (H-zone), bornées à [1, effectif]. */
export function victimsV5(
  w: WeaponSpecV5,
  target: UnitSpecV5,
  count: number,
  p: ParamsV5 = RULES_V5,
): number {
  if (count <= 0) return 0;
  const s = Math.max(1, target.size);
  let v = 1;
  if (w.area === "area") {
    v = Math.floor((w.radius * w.radius) / (s * s));
  } else if (w.area === "frontal") {
    const sector = Math.min(w.angle, p.AOE_FRONTAL_SECTOR_DEG * SCALE);
    v = Math.floor((w.radius * w.radius * sector) / (s * s * 360 * SCALE));
  }
  return Math.min(count, Math.max(1, v));
}

/** Période d'une arme (H-cycle) : max(rechargePeriod, attackTime), ≥ 1 ms. */
export function cycleMsV5(w: WeaponSpecV5): number {
  return Math.max(1, w.recharge, w.time);
}

/** Instants (ms depuis le début de l'action) des apx tirs d'une action. */
export function shotTimesV5(w: WeaponSpecV5): number[] {
  const n = Math.max(1, w.apx);
  if (n === 1) return [w.delay];
  const span = Math.max(0, w.time - w.delay);
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(w.delay + Math.floor((span * k) / (n - 1)));
  return out;
}

/** Temps de vol (ms) d'un projectile sur d (H-projectile). */
export function flightMsV5(w: WeaponSpecV5, d: number): number {
  return w.projSpeed > 0 ? Math.floor((d * SCALE) / w.projSpeed) : 0;
}

/** Pas de marche (milli-unités) d'un round : moveSpeed par tick. */
export function stepPerRoundV5(spec: UnitSpecV5, p: ParamsV5 = RULES_V5): number {
  return spec.moveSpeed * Math.floor(p.ROUND_MS / p.TICK_MS);
}

/** Durée (ms) d'une marche de m milli-unités (ticks entiers). */
export function travelMsV5(spec: UnitSpecV5, m: number, p: ParamsV5 = RULES_V5): number {
  if (m <= 0 || spec.moveSpeed <= 0) return 0;
  return Math.ceil(m / spec.moveSpeed) * p.TICK_MS;
}

/** Frappeurs au contact (H-front) : front × rangs, borné par l'effectif. */
export function meleeStrikersV5(
  spec: UnitSpecV5,
  w: WeaponSpecV5,
  count: number,
  p: ParamsV5 = RULES_V5,
): number {
  const body = 2 * Math.max(1, spec.size);
  const front = Math.max(1, Math.floor(p.FRONT_WIDTH / body));
  const ranks = Math.max(1, Math.floor(w.max / body));
  return Math.min(count, front * ranks);
}

/** Une arme peut-elle toucher au moins une unité du roster ? */
export function isUsableWeaponV5(w: WeaponSpecV5): boolean {
  for (const [k, v] of Object.entries(w.damages)) {
    if (v > 0 && (k === "0" || ROSTER_TAGS.has(Number(k)))) return true;
  }
  return false;
}

/** BANDE v5 : arme PRINCIPALE utilisable de plus longue portée. Rôle
 *  « shooter » dès qu'une arme principale tire à distance. */
export function rangeBandV5(spec: UnitSpecV5): RangeBandV5 {
  const mains = spec.weapons.filter((w) => w.turret < 0 && isUsableWeaponV5(w));
  const ranged = mains.filter((w) => w.kind === "range");
  const pool = ranged.length > 0 ? ranged : mains;
  let best: WeaponSpecV5 | null = null;
  for (const w of pool) if (!best || w.max > best.max) best = w;
  if (!best) return { role: "melee", min: 0, max: 0, stop: 0, hold: 0 };
  return {
    role: ranged.length > 0 ? "shooter" : "melee",
    min: best.min,
    max: best.max,
    stop: best.stop,
    hold: best.max,
  };
}

/* ------------------------------------------------------------------ */
/* Simulation.                                                          */
/* ------------------------------------------------------------------ */

interface Stack {
  readonly side: "A" | "B";
  readonly key: string;
  readonly spec: UnitSpecV5;
  readonly band: RangeBandV5;
  /** indices (dans spec.weapons) des armes principales utilisables */
  readonly mains: readonly number[];
  /** indices des armes de tourelle utilisables */
  readonly turrets: readonly number[];
  /** cumul des poids de zone (tirage) */
  readonly zoneCum: readonly number[];
  readonly zoneTotal: number;
  count: number;
  readonly engaged: number;
  /** dégâts portés par le blessé (milli-PV, < health) */
  wound: number;
  x: number;
  /** prochain début d'action possible : arme principale / chaque tourelle */
  mainReady: number;
  readonly turretReady: number[];
  /** fin de la marche du round (ms absolues) */
  busyUntil: number;
  holding: boolean;
}

interface Impact {
  readonly at: number;
  readonly seq: number;
  readonly src: Stack;
  readonly w: number;
  readonly tgt: Stack;
  readonly strikers: number;
}

const isCloser = (s: Stack) => s.band.role === "melee";
const dist = (a: Stack, b: Stack) => Math.abs(a.x - b.x);
const inBand = (w: WeaponSpecV5, d: number) => d >= w.min && d <= w.max;

/** Taux de dégâts espéré (milli-PV/s) d'une arme sur une stack — ciblage. */
function rateOf(atk: Stack, w: WeaponSpecV5, def: Stack, p: ParamsV5): number {
  const raw = rawDamageV5(w, def.spec);
  if (raw <= 0) return 0;
  const perHit = expectedHitV5(raw, def.spec, p);
  const hitsPerAction =
    Math.max(1, w.apx) * Math.max(1, w.apa) * Math.max(1, w.dcount) *
    victimsV5(w, def.spec, def.count, p);
  return Math.floor((perHit * hitsPerAction * SCALE) / cycleMsV5(w));
}

function bestRate(atk: Stack, def: Stack, p: ParamsV5): number {
  let best = 0;
  for (const i of [...atk.mains, ...atk.turrets]) {
    const r = rateOf(atk, atk.spec.weapons[i], def, p);
    if (r > best) best = r;
  }
  return best;
}

function strongCounter(atk: Stack, def: Stack, p: ParamsV5): boolean {
  for (const i of atk.mains) {
    const w = atk.spec.weapons[i];
    const base = w.damages["0"] ?? 0;
    if (base <= 0) continue;
    let raw = 0;
    for (const [k, v] of Object.entries(w.damages)) {
      if (k === "0" || def.spec.tags.includes(Number(k))) raw += v;
    }
    if (raw >= base * p.STRONG_COUNTER_RATIO) return true;
  }
  return false;
}

/** Meilleure cible parmi `pool` (déterministe, SANS PRNG) — doctrine v4. */
function pickTarget(atk: Stack, pool: Stack[], p: ParamsV5): Stack | null {
  if (pool.length === 0) return null;
  let candidates = pool.filter((d) => strongCounter(atk, d, p));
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
    // morts/s ×1000 par attaquant, × attaquants / défenseurs (entier sûr)
    const perUnit = Math.floor((bestRate(atk, def, p) * SCALE) / def.spec.health);
    const score = Math.floor((perUnit * atk.count) / def.count);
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

function buildStacks(army: ArmyInput, side: "A" | "B"): Stack[] {
  return army.units
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => {
      const spec = getUnitV5(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      const mains: number[] = [];
      const turrets: number[] = [];
      spec.weapons.forEach((w, i) => {
        if (!isUsableWeaponV5(w)) return;
        (w.turret < 0 ? mains : turrets).push(i);
      });
      const zoneCum: number[] = [];
      let total = 0;
      for (const [, weight] of spec.armorZonal) {
        total += Math.max(0, weight);
        zoneCum.push(total);
      }
      return {
        side,
        key: `${side}:${spec.id}`,
        spec,
        band: rangeBandV5(spec),
        mains,
        turrets,
        zoneCum,
        zoneTotal: total,
        count: entry.count,
        engaged: entry.count,
        wound: 0,
        x: 0,
        mainReady: 0,
        turretReady: spec.weapons.map(() => 0),
        busyUntil: 0,
        holding: false,
      };
    });
}

/** Rapproche `s` de `tx` jusqu'à la distance `stop` (pas max). */
function approach(s: Stack, tx: number, stop: number, step: number): number {
  const d = Math.abs(tx - s.x);
  const move = Math.min(step, Math.max(0, d - stop));
  return tx >= s.x ? s.x + move : s.x - move;
}

function outcomeOf(stacks: Stack[]): SideOutcome {
  const survivors = stacks
    .filter((s) => s.count > 0)
    .map((s) => ({ id: s.spec.id, count: s.count, lost: s.engaged - s.count }));
  const totalLost = stacks.reduce((sum, s) => sum + (s.engaged - s.count), 0);
  return { survivors, totalLost };
}

/** SIMULATE v5 — déterministe octet près (golden v5). */
export function simulateV5(input: SimulateInput): SimLogV5 {
  return simulateV5With(input, RULES_V5);
}

/** Variante paramétrée — OUTILLAGE UNIQUEMENT (tools/, tests). */
export function simulateV5With(input: SimulateInput, p: ParamsV5): SimLogV5 {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  validateArmy(input.armyA, budget);
  validateArmy(input.armyB, budget);

  const rng = mulberry32(input.seed);
  const stacksA = buildStacks(input.armyA, "A");
  const stacksB = buildStacks(input.armyB, "B");
  const all = [...stacksA, ...stacksB];

  // OUVERTURE hors de portée : plus longue portée + 2 plus grands pas + marge.
  let longest = 0;
  let stepA = 0;
  let stepB = 0;
  for (const s of all) {
    for (const i of [...s.mains, ...s.turrets]) {
      if (s.spec.weapons[i].max > longest) longest = s.spec.weapons[i].max;
    }
    const st = stepPerRoundV5(s.spec, p);
    if (s.side === "A" && st > stepA) stepA = st;
    if (s.side === "B" && st > stepB) stepB = st;
  }
  const openingGap = longest + stepA + stepB + p.OPENING_MARGIN;
  for (const s of stacksB) s.x = openingGap;
  const enemiesOf = (s: Stack) => (s.side === "A" ? stacksB : stacksA).filter((e) => e.count > 0);

  const bands: Record<string, RangeBandV5> = {};
  const start: Record<string, number> = {};
  for (const s of all) {
    bands[s.spec.id] = s.band;
    start[s.key] = s.x;
  }

  const rounds: RoundLogV5[] = [];
  const tot = { dmgA: 0, dmgB: 0, rawA: 0, rawB: 0, hitsA: 0, hitsB: 0 };
  let queue: Impact[] = [];
  let seq = 0;
  let winner: "A" | "B" | "draw" = "draw";
  let reason: "annihilation" | "timeout" = "timeout";

  for (let r = 1; r <= p.MAX_ROUNDS; r++) {
    const t0 = (r - 1) * p.ROUND_MS;
    const t1 = t0 + p.ROUND_MS;
    const live = all.filter((s) => s.count > 0);
    const moves: MoveV5[] = [];

    // 1. OBJECTIFS sur l'état de début de round.
    const goal = new Map<Stack, Stack>();
    for (const s of live) {
      const g = pickTarget(s, enemiesOf(s), p);
      if (g) goal.set(s, g);
    }
    const x0 = new Map<Stack, number>(live.map((s) => [s, s.x]));
    const d0 = (a: Stack, b: Stack) => Math.abs(x0.get(a)! - x0.get(b)!);
    const pinned = (s: Stack) =>
      enemiesOf(s).some((e) => isCloser(e) && d0(s, e) <= s.band.max);
    for (const s of live) s.busyUntil = t0;
    const record = (s: Stack, from: number, kind: "avance" | "halte") => {
      const ms = travelMsV5(s.spec, Math.abs(s.x - from), p);
      s.busyUntil = t0 + ms;
      moves.push({ side: s.side, id: s.spec.id, kind, from, to: s.x, ms });
    };

    // 2a. TIREURS : avancent vers l'ennemi le plus proche jusqu'à leur
    //     portée max (jamais en deçà), « halte » à l'arrivée.
    for (const s of live) {
      if (isCloser(s)) continue;
      let nearest: Stack | null = null;
      for (const e of enemiesOf(s)) if (!nearest || d0(s, e) < d0(s, nearest)) nearest = e;
      if (!nearest) continue;
      const from = s.x;
      if (d0(s, nearest) > s.band.hold) {
        s.x = approach(s, x0.get(nearest)!, s.band.hold, stepPerRoundV5(s.spec, p));
        const reached = Math.abs(x0.get(nearest)! - s.x) <= s.band.hold;
        record(s, from, reached && !s.holding ? "halte" : "avance");
        s.holding = reached;
      } else if (!s.holding) {
        record(s, from, "halte");
        s.holding = true;
      }
    }

    // 2b. MÊLÉE (tireurs à jour ; mêlées adverses en début de round).
    const newX = new Map<Stack, number>();
    for (const s of live) {
      if (!isCloser(s)) continue;
      const g = goal.get(s);
      if (!g || pinned(s)) continue;
      const step = stepPerRoundV5(s.spec, p);
      const gx = isCloser(g) ? x0.get(g)! : g.x;
      const mutual = isCloser(g) && goal.get(g) === s && !pinned(g);
      if (!mutual) {
        newX.set(s, approach(s, gx, s.band.max, step));
        continue;
      }
      const [a, b] = s.side === "A" ? [s, g] : [g, s];
      const stop = Math.max(a.band.max, b.band.max);
      const need = Math.max(0, d0(a, b) - stop);
      const sa = stepPerRoundV5(a.spec, p);
      const sb = stepPerRoundV5(b.spec, p);
      let ma = Math.min(sa, Math.floor((need + 1) / 2));
      const mb = Math.min(sb, need - ma);
      ma = Math.min(sa, need - mb);
      const mine = s === a ? ma : mb;
      newX.set(s, s.x + (gx >= s.x ? 1 : -1) * mine);
    }
    for (const [s, nx] of newX) {
      if (nx === s.x) continue;
      const from = s.x;
      s.x = nx;
      record(s, from, "avance");
    }

    // 3. ÉVÉNEMENTS à la milliseconde.
    const acts = new Map<string, {
      side: "A" | "B"; src: string; wid: string; tgt: string; cause: "tir" | "melee";
      t: number; dist: number; impacts: number; hits: number; raw: number; dmg: number;
      zones: number[];
    }>();
    const losses: Record<string, number> = {};
    const lost = { A: 0, B: 0 };

    /** Prochain début d'action : arme principale (après la marche) puis
     *  chaque tourelle (tire en marchant). Infinity = inactif ce round. */
    const idle = new Set<string>();
    const nextStart = (s: Stack, slot: number): number => {
      if (s.count <= 0 || idle.has(`${s.key}#${slot}`)) return Infinity;
      return slot < 0
        ? s.mains.length > 0 ? Math.max(s.mainReady, s.busyUntil) : Infinity
        : Math.max(s.turretReady[slot], t0);
    };
    const slotsOf = (s: Stack): number[] => [-1, ...s.turrets];

    const startAction = (s: Stack, slot: number, t: number): void => {
      const enemies = enemiesOf(s);
      let target: Stack | null = null;
      let wi = -1;
      if (slot < 0) {
        const reach = (e: Stack) =>
          s.mains.filter((i) => inBand(s.spec.weapons[i], dist(s, e)) &&
            rawDamageV5(s.spec.weapons[i], e.spec) > 0);
        const g = goal.get(s);
        if (isCloser(s) && g && g.count > 0 && reach(g).length > 0) target = g;
        else target = pickTarget(s, enemies.filter((e) => reach(e).length > 0), p);
        if (target) {
          let bestRateW = -1;
          for (const i of reach(target)) {
            const rw = rateOf(s, s.spec.weapons[i], target, p);
            if (rw > bestRateW) {
              bestRateW = rw;
              wi = i;
            }
          }
        }
      } else {
        const w = s.spec.weapons[slot];
        target = pickTarget(
          s,
          enemies.filter((e) => inBand(w, dist(s, e)) && rawDamageV5(w, e.spec) > 0),
          p,
        );
        wi = slot;
      }
      if (!target || wi < 0) {
        idle.add(`${s.key}#${slot}`); // positions figées : rien d'autre ce round
        return;
      }
      const w = s.spec.weapons[wi];
      const d = dist(s, target);
      const strikers =
        w.kind === "melee" && w.turret < 0 ? meleeStrikersV5(s.spec, w, s.count, p) : s.count;
      const flight = flightMsV5(w, d);
      for (const st of shotTimesV5(w)) {
        queue.push({ at: t + st + flight, seq: seq++, src: s, w: wi, tgt: target, strikers });
      }
      const next = t + cycleMsV5(w);
      if (slot < 0) s.mainReady = next;
      else s.turretReady[slot] = next;
    };

    for (;;) {
      let tStart = Infinity;
      for (const s of all) for (const slot of slotsOf(s)) {
        const n = nextStart(s, slot);
        if (n < tStart) tStart = n;
      }
      let tImp = Infinity;
      for (const im of queue) if (im.at < tImp) tImp = im.at;
      const T = Math.min(tStart, tImp);
      if (T >= t1) break;

      if (tImp === T) {
        // Lot d'impacts de la même milliseconde : calculés sur le même état.
        const batch = queue.filter((im) => im.at === T).sort((a, b) => a.seq - b.seq);
        queue = queue.filter((im) => im.at !== T);
        const incoming = new Map<Stack, number>();
        for (const im of batch) {
          const s = im.src;
          const w = s.spec.weapons[im.w];
          const strikers = Math.min(im.strikers, s.count);
          if (strikers <= 0) continue;
          const impacts = strikers * Math.max(1, w.apa) * Math.max(1, w.dcount);
          const d = dist(s, im.tgt);
          if (im.tgt.count <= 0 || d > w.stop) {
            lost[s.side] += impacts;
            continue;
          }
          const tgt = im.tgt;
          const raw = rawDamageV5(w, tgt.spec);
          const v = victimsV5(w, tgt.spec, tgt.count, p);
          const hits = impacts * v;
          const zones = tgt.spec.armorZonal.map(() => 0);
          let dmg = 0;
          for (let h = 0; h < hits; h++) {
            let z = 0;
            if (tgt.zoneTotal > 0) {
              const roll = rng.next() % tgt.zoneTotal;
              while (roll >= tgt.zoneCum[z]) z++;
              zones[z]++;
              dmg += hitDamageV5(raw, tgt.spec.armorZonal[z][0], p);
            } else {
              dmg += hitDamageV5(raw, 0, p);
            }
          }
          if (dmg > 0) incoming.set(tgt, (incoming.get(tgt) ?? 0) + dmg);
          if (s.side === "A") {
            tot.dmgA += dmg;
            tot.rawA += raw * hits;
            tot.hitsA += hits;
          } else {
            tot.dmgB += dmg;
            tot.rawB += raw * hits;
            tot.hitsB += hits;
          }
          const k = `${s.key}|${w.wid}|${tgt.key}`;
          const a = acts.get(k);
          if (a) {
            a.impacts += impacts;
            a.hits += hits;
            a.raw += raw * hits;
            a.dmg += dmg;
            zones.forEach((n, i) => (a.zones[i] += n));
          } else {
            acts.set(k, {
              side: s.side,
              src: s.spec.id,
              wid: w.wid,
              tgt: tgt.spec.id,
              cause: w.kind === "melee" ? "melee" : "tir",
              t: T - t0,
              dist: d,
              impacts,
              hits,
              raw: raw * hits,
              dmg,
              zones,
            });
          }
        }
        // Application SIMULTANÉE du lot (H-cumul : report du reste).
        for (const s of all) {
          const inc = incoming.get(s);
          if (!inc) continue;
          const total = s.wound + inc;
          const kills = Math.min(Math.floor(total / s.spec.health), s.count);
          if (kills > 0) {
            s.count -= kills;
            losses[s.key] = (losses[s.key] ?? 0) + kills;
          }
          s.wound = s.count > 0 ? total - kills * s.spec.health : 0;
        }
        continue;
      }

      // Débuts d'action à T (camp A puis B, ids triés ; principale puis tourelles).
      for (const s of all) for (const slot of slotsOf(s)) {
        if (nextStart(s, slot) === T) startAction(s, slot, T);
      }
    }

    // 4. Régénération (H-régén) du blessé de chaque stack vivante.
    const regen: Record<string, number> = {};
    for (const s of all) {
      if (s.count <= 0 || s.wound <= 0 || s.spec.regen <= 0) continue;
      const heal = Math.min(s.wound, Math.floor((s.spec.regen * p.ROUND_MS) / SCALE));
      s.wound -= heal;
      regen[s.key] = heal;
    }

    let minDist = -1;
    for (const a of stacksA)
      for (const b of stacksB) {
        if (!live.includes(a) || !live.includes(b)) continue;
        if (minDist < 0 || dist(a, b) < minDist) minDist = dist(a, b);
      }
    const pos: Record<string, number> = {};
    for (const s of all) pos[s.key] = s.x;
    const actList: RoundActionV5[] = [...acts.values()];
    const phase: RoundPhaseV3 =
      actList.length === 0
        ? "approche"
        : actList.every((a) => a.cause === "tir")
          ? "tir"
          : "contact";
    rounds.push({ r, dist: Math.max(0, minDist), phase, pos, moves, acts: actList, losses, regen, lost });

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
    dataset: DATASET_SNAPSHOT_V5,
    gameVersion: GAME_VERSION_V5,
    seed: input.seed,
    armyA: input.armyA.units.map((u) => ({ id: u.id, count: u.count })),
    armyB: input.armyB.units.map((u) => ({ id: u.id, count: u.count })),
    budgetSupply: budget,
    roundMs: p.ROUND_MS,
    openingGap,
    bands,
    start,
    rounds,
    result: { winner, reason },
    outcome: { A: outcomeOf(stacksA), B: outcomeOf(stacksB) },
    stats: {
      rounds: rounds.length,
      dmgA: tot.dmgA,
      dmgB: tot.dmgB,
      killsA: stacksB.reduce((s, x) => s + (x.engaged - x.count), 0),
      killsB: stacksA.reduce((s, x) => s + (x.engaged - x.count), 0),
      hitsA: tot.hitsA,
      hitsB: tot.hitsB,
      rawA: tot.rawA,
      rawB: tot.rawB,
    },
  };
}

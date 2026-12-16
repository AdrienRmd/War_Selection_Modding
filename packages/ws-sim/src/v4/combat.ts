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
 *       vivant (rng % 1000 < pHit) → « tir » / « tir-repli » / « a-cote ».
 *  5. Pertes appliquées en fin de round (simultané), report des dégâts
 *     résiduels ; conservation testée.
 *
 *  ORDRE PRNG (contrat) : par round, stacks A puis B triées par id ; une
 *  stack AGISSANTE consomme 1 tirage de dispersion, puis (volée) un
 *  tirage par tireur TIRANT (= tireurs vivants × fraction de tir de la
 *  formation ; formation par défaut = tous les vivants), dans l'ordre.
 *  Aucun autre tirage.
 *
 *  VAGUE 2 (sim-form-v2, 16/12) — entrées OPTIONNELLES par stack, sans
 *  bump de version (rétrocompatibilité bit-à-bit prouvée par les golden) :
 *  - POSITION INITIALE `x` (m) : remplace le placement auto de CETTE stack
 *    (validée dans [0, g] et dans son camp — SimError invalid-position) ;
 *  - FORMATION (src/formations.ts) : effets RELATIFS au défaut de rôle,
 *    entiers ‰, bornés [250 ; 4000] (produit compris) :
 *      speed → pas de marche et de repli ; width → frappeurs au contact ;
 *      atk → dégâts de contact infligés ; def → dégâts de contact subis
 *      de FACE ; flank → subis de FLANC (2e attaquant de contact et
 *      suivants du même round, dans l'ordre de résolution ; en 360° le
 *      flanc est une face : intake 1/def) ; impact / brace → bonus de choc donné / reçu (charge TENUE
 *      si la formation non par défaut a un brace absolu ≥ 2,0 — carré,
 *      hérisson — ou si l'unité arc-boutée garde un brace ≥ défaut) ;
 *      missile / art → dégâts de volée subis des tireurs / du siège ;
 *      fire → fraction des tireurs qui tirent ; accuracy → pHit ; focus
 *      → dégâts de volée du siège.
 *    Formation par défaut : tous les facteurs valent exactement 1000 et
 *    AUCUNE arithmétique n'est ajoutée au chemin de calcul. */
import {
  AGE_REFS,
  paramsOfV4,
  RULES_V4,
  ROLE_TARGETS,
  SCALE,
  V4_EXTRAS,
  type ParamsV4,
} from "./rules.ts";
import { mulberry32 } from "../rng.ts";
import {
  clampFactor,
  FORMATIONS,
  HOLD_BRACE_MIN,
  NO_MANS_LAND,
  relativeFormationEffects,
  resolveFormation,
  type FormationEffects,
} from "../formations.ts";
import { getUnit } from "../roster.ts";
import { validateArmy, validateBudget, validateRulesVersion } from "../validate.ts";
import { MAX_STACKS_PER_ARMY_V4, stackIdsOf } from "../stacks.ts";
import { DATASET_SNAPSHOT } from "../versions.ts";
import type {
  ActionCauseV4,
  ArmyInput,
  MoveV4,
  StackInput,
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
  /** identifiant de stack (`id`, ou `id#n` pour la n-ième occurrence —
   *  src/stacks.ts) : c'est lui que porte le log (src, tgt, moves, clés) */
  readonly sid: string;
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
  /** effets RELATIFS de la formation (défaut de rôle → neutre) */
  readonly fx: FormationEffects;
  /** pas de marche / de repli effectifs (formation comprise) */
  readonly step: number;
  readonly kite: number;
  /** position initiale demandée (fixe, mm) — null = placement auto */
  readonly xIn: number | null;
  /** volées tirées (L6 munitions) */
  volleys: number;
  /** distance de sprint de charge restante (L7, fixe) ; 0 = épuisée */
  sprint: number;
  /** a déjà frappé au contact (fin du sprint) */
  contacted: boolean;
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

/** L1 — profondeur (rangs) de la ligne serrée ordinaire d'une unité. */
export function depthOfV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  if (spec.cls === "siege") return p.DEPTH_SIEGE;
  if (spec.cls === "cavalry") return p.DEPTH_CAVALRY;
  if (spec.cls === "ranged") return p.DEPTH_SHOOTER;
  return spec.supply >= p.HEAVY_SUPPLY ? p.DEPTH_HEAVY : p.DEPTH_INFANTRY;
}

/** Largeur d'une file (fixe) = diamètre de collision du dataset. */
function fileWidthV4(spec: UnitSpec): number {
  return 2 * Math.max(1, (V4_EXTRAS[spec.id] ?? { size: 2500 }).size);
}

/** L1 — files présentées au contact (largeur de formation comprise). */
export function filesV4(spec: UnitSpec, count: number, widthFx: number, p: ParamsV4 = RULES_V4): number {
  const depth = Math.max(1, depthOfV4(spec, p));
  return Math.max(1, scaleBy(Math.ceil(count / depth), widthFx));
}

/** L1 — rangs qui frappent : ⌊allonge / (2 × size)⌋, borné [1, profondeur]. */
export function strikeRanksV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): number {
  // tireur / engin pris au contact : son allonge n'est pas une arme d'hast
  if (spec.range > p.CONTACT_BAND) return 1;
  return Math.min(Math.max(1, depthOfV4(spec, p)), Math.max(1, Math.floor(spec.range / fileWidthV4(spec))));
}

/** L1 — frappeurs au contact : files de l'attaquant, bornées par le front
 *  adverse (converti en files de l'attaquant) + enveloppement, × rangs qui
 *  frappent ; jamais moins que le front v4 (plancher). */
export function contactStrikersV4(
  atk: UnitSpec,
  atkCount: number,
  atkWidth: number,
  tgt: UnitSpec,
  tgtCount: number,
  tgtWidth: number,
  p: ParamsV4 = RULES_V4,
): number {
  const own = filesV4(atk, atkCount, atkWidth, p);
  const frontage = filesV4(tgt, tgtCount, tgtWidth, p) * fileWidthV4(tgt);
  const cap = Math.ceil(frontage / fileWidthV4(atk)) + p.FRONT_WRAP;
  const deep = Math.min(own, cap) * strikeRanksV4(atk, p);
  const floor = scaleBy(frontWidthV4(atk, p), atkWidth);
  return Math.min(atkCount, Math.max(1, floor, deep));
}

/** L2 — victimes par coup d'une arme de mêlée de zone (dataset), en 1D :
 *  ⌊rayon / size cible⌋, × angle/180° si arc frontal < 180°, [1, count]. */
export function meleeVictimsV4(atk: UnitSpec, tgt: UnitSpec, count: number): number {
  const aoe = (V4_EXTRAS[atk.id] ?? { aoe: null }).aoe;
  if (!aoe || count <= 1) return 1;
  const size = Math.max(1, (V4_EXTRAS[tgt.id] ?? { size: 2500 }).size);
  let v = Math.floor(aoe.radius / size);
  if (aoe.area === "frontal" && aoe.angle > 0 && aoe.angle < 180 * SCALE) {
    v = Math.floor((v * aoe.angle) / (180 * SCALE));
  }
  return Math.min(count, Math.max(1, v));
}

/** Charge TENUE par la cible ? Unité arc-boutée du dataset dont la
 *  formation tient au moins comme le défaut, OU formation tenue (carré,
 *  hérisson). L3b : une cible ÉBRANLÉE (pertes ≥ SHAKEN_PCT % de son
 *  effectif engagé) ne tient plus (v6 §3.5). */
export function chargeHeldV4(
  target: {
    readonly spec: UnitSpec;
    readonly band: RangeBandV4;
    readonly fx: FormationEffects;
    readonly engaged: number;
    readonly count: number;
  },
  p: ParamsV4 = RULES_V4,
): boolean {
  if (p.SHAKEN_PCT > 0 && (target.engaged - target.count) * 100 >= p.SHAKEN_PCT * target.engaged) {
    return false;
  }
  const tfx = target.fx;
  const datasetHeld = target.band.role === "melee" && isBracedV4(target.spec, p) && tfx.brace >= SCALE;
  const formationHeld = !tfx.neutral && FORMATIONS[tfx.family][tfx.formation].brace >= HOLD_BRACE_MIN;
  return datasetHeld || formationHeld;
}

/** Gros gabarit de mêlée (éléphants) — L1/L3. */
export function isHeavyV4(spec: UnitSpec, p: ParamsV4 = RULES_V4): boolean {
  return spec.cls === "melee" && spec.supply >= p.HEAVY_SUPPLY;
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

/** Applique un facteur ‰ (entier) — identité exacte à 1000. */
const scaleBy = (v: number, f: number) => (f === SCALE ? v : Math.floor((v * f) / SCALE));

/** Produit borné de facteurs ‰ (borne v6/v7 : [250 ; 4000]). */
function factorProduct(...fs: number[]): number {
  let f = SCALE;
  for (const x of fs) if (x !== SCALE) f = Math.floor((f * x) / SCALE);
  return f === SCALE ? SCALE : clampFactor(f);
}

/** Position d'entrée (m) → fixe (mm). null/absent = placement auto. */
function inputX(entry: StackInput): number | null {
  if (entry.x === null || entry.x === undefined) return null;
  if (typeof entry.x !== "number" || !Number.isFinite(entry.x)) {
    throw new SimError(`position x invalide pour ${entry.id} (mètres, nombre fini)`, "invalid-position");
  }
  return Math.round(entry.x * SCALE);
}

function buildStacks(army: ArmyInput, side: "A" | "B", x0: number, p: ParamsV4): Stack[] {
  // stackIds dans l'ordre d'ENTRÉE, puis tri STABLE par id (les doublons
  // d'une même unité restent dans l'ordre d'entrée : id, id#2, id#3…).
  const sids = stackIdsOf(army.units);
  return army.units
    .map((entry, i) => ({ entry, sid: sids[i] }))
    .sort((a, b) => (a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0))
    .map(({ entry, sid }) => {
      const spec = getUnit(entry.id);
      if (!spec) throw new SimError(`unité inconnue : ${entry.id}`, "unknown-unit");
      const formation = resolveFormation(spec, entry.formation);
      if (formation === null) {
        throw new SimError(
          `formation invalide pour ${entry.id} : ${String(entry.formation)}`,
          "invalid-formation",
        );
      }
      const fx = relativeFormationEffects(spec, formation);
      const step = scaleBy(marchStepV4(spec, p), fx.speed);
      return {
        side,
        sid,
        key: `${side}:${sid}`,
        spec,
        band: rangeBandV4(spec, p),
        count: entry.count,
        engaged: entry.count,
        carried: 0,
        x: x0,
        charged: false,
        holding: false,
        fx,
        step,
        kite: Math.floor(
          (step * (p.FOOT_KITE_PCT > 0 && spec.cls === "ranged" ? p.FOOT_KITE_PCT : p.KITE_STEP_PCT)) / 100,
        ),
        xIn: inputX(entry),
        volleys: 0,
        sprint:
          spec.range <= p.CONTACT_BAND &&
          (spec.cls === "cavalry" || spec.supply >= p.HEAVY_SUPPLY
            ? p.CHARGE_SPRINT_CAV_PCT
            : p.CHARGE_SPRINT_INF_PCT) > 0
            ? p.CHARGE_DIST
            : 0,
        contacted: false,
      };
    });
}

/** OUVERTURE g (fixe) : plus longue portée + plus grand pas de chaque camp
 *  + marge — pas de BASE (la formation ne change pas g). */
function openingGapOf(specs: ReadonlyArray<{ side: "A" | "B"; spec: UnitSpec }>, p: ParamsV4): number {
  let longest = 0;
  let stepA = 0;
  let stepB = 0;
  for (const { side, spec } of specs) {
    const band = rangeBandV4(spec, p);
    if (band.max > longest) longest = band.max;
    const st = marchStepV4(spec, p);
    if (side === "A" && st > stepA) stepA = st;
    if (side === "B" && st > stepB) stepB = st;
  }
  return longest + stepA + stepB + p.OPENING_MARGIN;
}

/** Ouverture g (fixe, mm) d'un couple d'armées — pour l'UI (bornes du
 *  placement libre). Lève SimError sur unité inconnue. */
export function openingGapV4(armyA: ArmyInput, armyB: ArmyInput, p: ParamsV4 = RULES_V4): number {
  const specs: Array<{ side: "A" | "B"; spec: UnitSpec }> = [];
  for (const [side, army] of [["A", armyA], ["B", armyB]] as const) {
    for (const u of army.units) {
      const spec = getUnit(u.id);
      if (!spec) throw new SimError(`unité inconnue : ${u.id}`, "unknown-unit");
      specs.push({ side, spec });
    }
  }
  return openingGapOf(specs, p);
}

/** Bornes de placement (fixe, mm, inclusives) de chaque camp pour une
 *  ouverture g : A ∈ [0, ⌊(g − 10 m)/2⌋], B ∈ [⌈(g + 10 m)/2⌉, g]. */
export function campBoundsV4(g: number): { A: { min: number; max: number }; B: { min: number; max: number } } {
  return {
    A: { min: 0, max: Math.floor((g - NO_MANS_LAND) / 2) },
    B: { min: Math.ceil((g + NO_MANS_LAND) / 2), max: g },
  };
}

/** Facteur ‰ des dégâts de CONTACT subis par `target` (face / flanc). */
function contactIntake(target: Stack, flank: boolean): number {
  if (target.fx.neutral) return SCALE;
  if (flank) return target.fx.flank;
  return clampFactor(Math.floor((SCALE * SCALE) / target.fx.def));
}

/** L7 — pas de marche du round, sprint de charge compris : actif si la
 *  stack n'a jamais frappé au contact, qu'il lui reste du budget et que sa
 *  cible est à ≤ CHARGE_DIST + pas sprinté. */
function chargeStep(s: Stack, d: number, p: ParamsV4): number {
  if (s.sprint <= 0 || s.contacted) return s.step;
  const pct =
    s.spec.cls === "cavalry" || s.spec.supply >= p.HEAVY_SUPPLY
      ? p.CHARGE_SPRINT_CAV_PCT
      : p.CHARGE_SPRINT_INF_PCT;
  const fast = Math.floor((s.step * pct) / 100);
  if (d - s.band.max > p.CHARGE_DIST + fast) return s.step;
  return Math.max(s.step, Math.min(fast, s.step + s.sprint));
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
    .map((s) => ({ id: s.sid, count: s.count, lost: s.engaged - s.count }));
  const totalLost = stacks.reduce((sum, s) => sum + (s.engaged - s.count), 0);
  return { survivors, totalLost };
}

/** Écho d'une stack d'entrée dans le log : `formation`/`x` seulement s'ils
 *  sont fournis non nuls (log sans option = log historique, octet près). */
function echoStack(u: StackInput): { id: string; count: number; formation?: string; x?: number } {
  const out: { id: string; count: number; formation?: string; x?: number } = { id: u.id, count: u.count };
  if (u.formation !== null && u.formation !== undefined) out.formation = u.formation;
  if (u.x !== null && u.x !== undefined) out.x = u.x;
  return out;
}

/** SIMULATE v4 — déterministe octet près (golden hash outcome + log). */
export function simulateV4(input: SimulateInput): SimLogV4 {
  return simulateV4With(input, paramsOfV4(input.rulesVersion) ?? RULES_V4);
}

/** Variante paramétrée — OUTILLAGE D'ÉQUILIBRAGE UNIQUEMENT (tools/). */
export function simulateV4With(input: SimulateInput, p: ParamsV4): SimLogV4 {
  validateRulesVersion(input.rulesVersion);
  if (!Number.isInteger(input.seed) || input.seed < 0) {
    throw new SimError("seed invalide (entier ≥ 0)", "invalid-count");
  }
  const budget = validateBudget(input.budgetSupply);
  // Doublons admis + 64 stacks/camp (seuils durs : src/stacks.ts).
  const armyOpts = { allowDuplicates: true, maxStacks: MAX_STACKS_PER_ARMY_V4 };
  validateArmy(input.armyA, budget, armyOpts);
  validateArmy(input.armyB, budget, armyOpts);

  const rng = mulberry32(input.seed);
  const pre = [
    ...buildStacks(input.armyA, "A", 0, p),
    ...buildStacks(input.armyB, "B", 0, p),
  ];
  // OUVERTURE hors de portée : plus longue portée + 2 plus grands pas + marge.
  const openingGap = openingGapOf(pre, p);
  const stacksA = pre.filter((s) => s.side === "A");
  const stacksB = pre.filter((s) => s.side === "B");
  for (const s of stacksB) s.x = openingGap;
  // POSITIONS INITIALES LIBRES (vague 2) : validées, jamais clampées.
  const camps = campBoundsV4(openingGap);
  for (const s of pre) {
    if (s.xIn === null) continue;
    const c = camps[s.side];
    if (s.xIn < 0 || s.xIn > openingGap) {
      throw new SimError(
        `position x hors du champ pour ${s.key} : ${s.xIn} mm ∉ [0, ${openingGap}]`,
        "invalid-position",
      );
    }
    if (s.xIn < c.min || s.xIn > c.max) {
      throw new SimError(
        `position x hors du camp ${s.side} pour ${s.key} : ${s.xIn} mm ∉ [${c.min}, ${c.max}] (no man's land ${NO_MANS_LAND} mm)`,
        "invalid-position",
      );
    }
    s.x = s.xIn;
  }
  const all = [...stacksA, ...stacksB];
  const field = { min: -p.FIELD_DEPTH, max: openingGap + p.FIELD_DEPTH };
  const enemiesOf = (s: Stack) => (s.side === "A" ? stacksB : stacksA).filter((e) => e.count > 0);

  const bands: Record<string, RangeBandV4> = {};
  const start: Record<string, number> = {};
  for (const s of all) {
    bands[s.spec.id] = s.band;
    // stats PARTAGÉES : alias de bande pour une stack en double (id#n)
    if (s.sid !== s.spec.id) bands[s.sid] = s.band;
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
          const estep = e.sprint > 0 ? chargeStep(e, d0(s, e), p) : e.step;
          if (d0(s, e) - estep < s.band.hold) {
            if (!threat || d0(s, e) < d0(s, threat)) threat = e;
          }
        }
      }
      if (threat) {
        // REPLI : s'éloigner de la menace, borné par le champ.
        const dir = x0.get(threat)! > from ? -1 : x0.get(threat)! < from ? 1 : s.side === "A" ? -1 : 1;
        const target = from + dir * s.kite;
        s.x = Math.min(field.max, Math.max(field.min, target));
        if (s.x !== from) {
          kiting.add(s);
          moves.push({ side: s.side, id: s.sid, kind: "repli", from, to: s.x });
        } else {
          moves.push({ side: s.side, id: s.sid, kind: "accule", from, to: s.x });
        }
        s.holding = false;
        continue;
      }
      const d = d0(s, nearest);
      if (d > s.band.hold) {
        s.x = approach(s, x0.get(nearest)!, s.band.hold, s.step);
        const reached = Math.abs(x0.get(nearest)! - s.x) <= s.band.hold;
        moves.push({
          side: s.side,
          id: s.sid,
          kind: reached && !s.holding ? "halte" : "avance",
          from,
          to: s.x,
        });
        s.holding = reached;
      } else if (!s.holding) {
        moves.push({ side: s.side, id: s.sid, kind: "halte", from, to: s.x });
        s.holding = true;
      }
    }

    // 3. MÊLÉE ET CHOC (tireurs à jour ; mêlées adverses en début de round).
    const newX = new Map<Stack, number>();
    for (const s of live) {
      if (!isCloser(s)) continue;
      const g = goal.get(s);
      if (!g || pinned(s)) continue;
      const gx = isCloser(g) ? x0.get(g)! : g.x;
      const step = s.sprint > 0 ? chargeStep(s, Math.abs(gx - s.x), p) : s.step;
      const mutual = isCloser(g) && goal.get(g) === s && !pinned(g);
      if (!mutual) {
        const nx = approach(s, gx, s.band.max, step);
        if (step > s.step) s.sprint = Math.max(0, s.sprint - Math.abs(nx - s.x));
        newX.set(s, nx);
        continue;
      }
      // Approche mutuelle : partage de l'écart jusqu'à la PLUS LONGUE
      // allonge (premier coup à l'allonge la plus longue), canonique A/B.
      const [a, b] = s.side === "A" ? [s, g] : [g, s];
      const stop = Math.max(a.band.max, b.band.max);
      const need = Math.max(0, d0(a, b) - stop);
      const sa = a.sprint > 0 ? chargeStep(a, d0(a, b), p) : a.step;
      const sb = b.sprint > 0 ? chargeStep(b, d0(a, b), p) : b.step;
      let ma = Math.min(sa, Math.floor((need + 1) / 2));
      const mb = Math.min(sb, need - ma);
      ma = Math.min(sa, need - mb);
      const mine = s === a ? ma : mb;
      if (mine > s.step) s.sprint = Math.max(0, s.sprint - mine);
      const dir = gx >= s.x ? 1 : -1;
      newX.set(s, s.x + dir * mine);
    }
    for (const [s, nx] of newX) {
      if (nx !== s.x) moves.push({ side: s.side, id: s.sid, kind: "avance", from: s.x, to: nx });
      s.x = nx;
    }

    // 4. ACTIONS sur les positions d'après mouvement (effectifs de début).
    const acts: RoundActionV4[] = [];
    const incoming = new Map<Stack, number>();
    // Attaquants de CONTACT déjà reçus ce round (le 1er = face, puis flanc).
    const contactHits = new Map<Stack, number>();
    // L8 : budget de frappeurs partagé par les copies d'une même unité
    // (clé camp|unité|cible) + nth de flanc de la 1re copie.
    const dupCount = new Map<string, number>();
    const dupMulti = new Set<string>();
    if (p.DUP_FRONT_POOL > 0) {
      for (const s of live) {
        const k = s.side + "|" + s.spec.id;
        if (dupCount.has(k)) dupMulti.add(k);
        dupCount.set(k, (dupCount.get(k) ?? 0) + s.count);
      }
    }
    const dupUsed = new Map<string, number>();
    const dupNth = new Map<string, number>();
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
        } else if (p.AMMO_VOLLEYS > 0 && atk.volleys >= p.AMMO_VOLLEYS) {
          // L6 : carquois / giberne vides — plus de volée.
          continue;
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
        let pHit = hitChanceV4(atk.spec, atk.band, target.spec, d, moving, p);
        if (atk.fx.accuracy !== SCALE) {
          pHit = Math.min(p.P_CAP, Math.max(p.P_FLOOR, scaleBy(pHit, atk.fx.accuracy)));
        }
        // Tireurs TIRANT (fraction de tir de la formation), ≥ 1.
        const firing = atk.fx.fire === SCALE ? atk.count : Math.max(1, scaleBy(atk.count, atk.fx.fire));
        let h = 0;
        for (let i = 0; i < firing; i++) if (rng.next() % SCALE < pHit) h++;
        shots[atk.side] += firing;
        hits[atk.side] += h;
        const { pMax } = curveParams(role, p);
        const perHit = Math.floor((dps * SCALE) / pMax);
        atk.volleys++;
        let dmg = h > 0 ? roundDamage(atk, target, h, perHit, 100, dispersion, SCALE, p) : 0;
        if (dmg > 0 && p.RANGED_ARMOR_TYPED && role === "shooter") {
          // L5 : armorTyped « ranged » du dataset (cavalerie, éléphants…).
          const ex = V4_EXTRAS[atk.spec.id];
          const pct = (V4_EXTRAS[target.spec.id] ?? { rangedTypedPct: 100 }).rangedTypedPct;
          if (ex && ex.rangedDmgType === "ranged" && pct !== 100) dmg = Math.floor((dmg * pct) / 100);
        }
        if (dmg > 0) {
          const intake = role === "siege" ? target.fx.art : target.fx.missile;
          dmg = scaleBy(dmg, factorProduct(role === "siege" ? atk.fx.focus : SCALE, intake));
        }
        if (dmg > 0) incoming.set(target, (incoming.get(target) ?? 0) + dmg);
        if (atk.side === "A") dmgA += dmg;
        else dmgB += dmg;
        acts.push({
          side: atk.side,
          src: atk.sid,
          tgt: target.sid,
          dmg,
          cause: h === 0 ? "a-cote" : moving ? "tir-repli" : "tir",
          dist: d,
          pHit,
          shots: firing,
          hits: h,
          misses: firing - h,
          repli: moving,
        });
        continue;
      }

      // Contact : choc au premier coup de la cavalerie de choc.
      let shockPct = SCALE;
      const charger = role === "shock" || (p.HEAVY_CHARGE > 0 && isHeavyV4(atk.spec, p));
      if (charger && !atk.charged && dpsPct === 100) {
        atk.charged = true;
        const tfx = target.fx;
        if (chargeHeldV4(target, p)) {
          cause = "choc-tenu";
        } else {
          const bonus = shockBonusV4(atk.spec, p);
          let part =
            target.band.role === "melee" || target.band.role === "shock"
              ? Math.floor((bonus * p.SHOCK_VS_MELEE_PCT) / 100)
              : bonus;
          if (!atk.fx.neutral || !tfx.neutral) {
            const brace = clampFactor(Math.floor((SCALE * SCALE) / tfx.brace));
            part = scaleBy(part, factorProduct(atk.fx.impact, brace));
          }
          shockPct = SCALE + part;
          cause = "choc";
        }
      }
      atk.contacted = true;
      let strikers: number;
      let poolKey: string | null = null;
      if (p.FRONT_BY_DEPTH > 0 && (role === "melee" || role === "shock")) {
        // L1 : fronts de MÊLÉE seulement (un tireur pris au contact garde
        // le front v4 — il se bat mal, SHOOTER_MELEE_PCT).
        strikers = contactStrikersV4(
          atk.spec, atk.count, atk.fx.width, target.spec, target.count, target.fx.width, p,
        );
        const dk = atk.side + "|" + atk.spec.id;
        if (dupMulti.has(dk)) {
          // L8 : copies d'une même unité sur la même cible = une troupe.
          poolKey = dk + "|" + target.key;
          const pool = contactStrikersV4(
            atk.spec, dupCount.get(dk) ?? atk.count, atk.fx.width, target.spec, target.count, target.fx.width, p,
          );
          const used = dupUsed.get(poolKey) ?? 0;
          strikers = Math.max(0, Math.min(strikers, pool - used));
          dupUsed.set(poolKey, used + strikers);
        }
      } else {
        const width = scaleBy(frontWidthV4(atk.spec, p), atk.fx.width);
        strikers = front ? Math.min(atk.count, Math.max(1, width)) : atk.count;
      }
      let dmg = roundDamage(atk, target, strikers, dps, dpsPct, dispersion, shockPct, p);
      if (p.MELEE_AOE > 0 && dpsPct === 100 && dmg > 0) {
        // L2 : arme de zone du dataset — victimes supplémentaires par coup.
        const v = meleeVictimsV4(atk.spec, target.spec, target.count);
        if (v > 1) dmg += Math.floor((dmg * (v - 1) * p.AOE_PCT) / 100);
      }
      let nth: number;
      const firstNth = poolKey !== null ? dupNth.get(poolKey) : undefined;
      if (firstNth !== undefined) nth = firstNth;
      else {
        nth = contactHits.get(target) ?? 0;
        contactHits.set(target, nth + 1);
        if (poolKey !== null) dupNth.set(poolKey, nth);
      }
      if (!atk.fx.neutral || !target.fx.neutral) {
        dmg = scaleBy(dmg, factorProduct(atk.fx.atk, contactIntake(target, nth > 0)));
      }
      if (dmg <= 0) continue;
      incoming.set(target, (incoming.get(target) ?? 0) + dmg);
      if (atk.side === "A") dmgA += dmg;
      else dmgB += dmg;
      acts.push({ side: atk.side, src: atk.sid, tgt: target.sid, dmg, cause });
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
    armyA: input.armyA.units.map(echoStack),
    armyB: input.armyB.units.map(echoStack),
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

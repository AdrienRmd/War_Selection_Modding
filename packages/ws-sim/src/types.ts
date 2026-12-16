/** Types publics — v1 (gelé) + v2 (structurel).
 *  Le log de sortie est JSON-sérialisable, ENTIERS uniquement (testé),
 *  c'est le replay (F2) — rejouable à l'identique avec le même seed et le
 *  même rulesVersion, client comme serveur (A2). */

/** Une composition d'armée : unités réelles du roster (id, count).
 *  Champs OPTIONNELS (CONTRAT inter-lanes sim-form-v2 / compose-v2, v4
 *  uniquement — les autres versions les refusent s'ils sont non nuls) :
 *  - `formation` : clé de formation de la famille de l'unité (cf.
 *    src/formations.ts) ; null/absent = formation par défaut du rôle ;
 *  - `x` : position initiale du CENTRE de la troupe, en MÈTRES, absolue
 *    sur l'axe A→B (0 = bord A), dans [0, g] (g = ouverture v4) ; camp A
 *    x ≤ g/2 − 5, camp B x ≥ g/2 + 5 ; null/absent = placement auto. */
export interface ArmyInput {
  readonly units: ReadonlyArray<StackInput>;
}

/** Une stack d'entrée (cf. ArmyInput). */
export interface StackInput {
  readonly id: string;
  readonly count: number;
  readonly formation?: string | null;
  readonly x?: number | null;
}

/** Entrée de simulation. Le client n'envoie QUE ça au serveur (A1). */
export interface SimulateInput {
  readonly seed: number;
  readonly armyA: ArmyInput;
  readonly armyB: ArmyInput;
  /** "1" (gelée), "2" (active), "3" (bandes de portée), "4" (précision) ou "5" (stats exactes) — sinon SimError (T3 : les duels sont
   *  épinglés à leur version, rejoués à l'identique). */
  readonly rulesVersion: string;
  /** Budget supply commun aux deux armées (F3) — null/absent = illimité. */
  readonly budgetSupply?: number | null;
}

/** Classe d'unité (v0/v2 : duels terrestres). */
export type UnitClass = "melee" | "ranged" | "siege" | "cavalry";

/** Fiche de roster (virgule fixe ×1000, entiers). */
export interface UnitSpec {
  readonly id: string;
  readonly age: number;
  readonly nation: number;
  readonly cls: UnitClass;
  readonly tags: readonly number[];
  readonly hp: number;
  readonly armor: number;
  readonly supply: number;
  readonly speed: number;
  readonly range: number;
  readonly dps: number;
  /** Contres réels du dataset : dps (fixe) contre un porteur du tag. */
  readonly dpsByTag: Readonly<Record<string, number>>;
}

/** Une action du round : dégâts infligés (fixe) par la stack src à tgt. */
export interface RoundAction {
  readonly side: "A" | "B";
  readonly src: string;
  readonly tgt: string;
  readonly dmg: number;
}

/** Un round v1 : actions résolues simultanément + pertes. */
export interface RoundLog {
  readonly r: number;
  readonly acts: readonly RoundAction[];
  readonly losses: Readonly<Record<string, number>>;
}

/** Un round v2 : + distance 1D entre les armées (après avances du round). */
export interface RoundLogV2 extends RoundLog {
  readonly dist: number;
}

export interface SideOutcome {
  readonly survivors: ReadonlyArray<{
    readonly id: string;
    readonly count: number;
    readonly lost: number;
  }>;
  readonly totalLost: number;
}

/** Log v1 (gelé). Entiers uniquement, ordre des clés stable. */
export interface SimLog {
  readonly rulesVersion: string;
  readonly seed: number;
  /** écho de l'entrée — `formation`/`x` présents seulement s'ils sont
   *  fournis non nuls (v4) */
  readonly armyA: ReadonlyArray<{ id: string; count: number; formation?: string; x?: number }>;
  readonly armyB: ReadonlyArray<{ id: string; count: number; formation?: string; x?: number }>;
  readonly budgetSupply: number | null;
  readonly rounds: readonly RoundLog[];
  readonly result: {
    readonly winner: "A" | "B" | "draw";
    readonly reason: "annihilation" | "timeout";
  };
  readonly outcome: { A: SideOutcome; B: SideOutcome };
  readonly stats: {
    readonly rounds: number;
    readonly dmgA: number;
    readonly dmgB: number;
    readonly killsA: number;
    readonly killsB: number;
  };
}

/** Log v2 : porte le SNAPSHOT du dataset (détecteur de divergence — un
 *  changement de dataset casse les golden et force un bump) et la
 *  distance 1D par round. */
export interface SimLogV2 extends SimLog {
  readonly dataset: string;
  readonly rounds: readonly RoundLogV2[];
}

/** v3 — cause d'un événement (chaque action du log porte la sienne). */
export type ActionCauseV3 =
  /** tir à distance (tireur dans sa bande min < d ≤ max) */
  | "tir"
  /** charge de cavalerie, bonus plein ou partiel (premier contact) */
  | "choc"
  /** charge brisée sur une mêlée arc-boutée : AUCUN bonus */
  | "choc-tenu"
  /** mêlée ordinaire au contact */
  | "melee"
  /** tireur ou engin pris au contact : mêlée à malus */
  | "melee-tireur";

/** Phase d'un round v3 : hors de portée / tir de harcèlement / contact. */
export type RoundPhaseV3 = "approche" | "tir" | "contact";

/** Rôle de portée d'une unité v3 (dérivé du dataset). */
export type RangeRoleV3 = "melee" | "shock" | "shooter" | "siege";

/** Bande de portée d'une unité v3 (fixe ×1000). */
export interface RangeBandV3 {
  readonly role: RangeRoleV3;
  /** distance minimale d'attaque (0 pour la mêlée) */
  readonly min: number;
  /** distance maximale d'attaque (allonge ou portée de tir) */
  readonly max: number;
}

export interface RoundActionV3 extends RoundAction {
  readonly cause: ActionCauseV3;
}

export interface RoundLogV3 {
  readonly r: number;
  readonly dist: number;
  readonly phase: RoundPhaseV3;
  readonly acts: readonly RoundActionV3[];
  readonly losses: Readonly<Record<string, number>>;
}

/** Log v3 : + phase et cause par événement, bandes de portée des stacks
 *  engagées, distance d'ouverture. */
export interface SimLogV3 extends Omit<SimLog, "rounds"> {
  readonly dataset: string;
  readonly openingGap: number;
  readonly contactBand: number;
  readonly bands: Readonly<Record<string, RangeBandV3>>;
  readonly rounds: readonly RoundLogV3[];
}

/** v4 — cause d'un événement. Tirs : « tir » (harcèlement, ≥ 1 touche),
 *  « tir-repli » (tir en reculant, ≥ 1 touche), « a-cote » (volée sans
 *  aucune touche). Contact : identiques v3. */
export type ActionCauseV4 = "tir" | "tir-repli" | "a-cote" | ActionCauseV3;

/** Bande v4 : + zone de fiabilité [relLo, relHi] (fixe) et distance de
 *  maintien `hold` (allonge pour la mêlée, relHi pour tireurs et siège). */
export interface RangeBandV4 extends RangeBandV3 {
  readonly relLo: number;
  readonly relHi: number;
  readonly hold: number;
}

/** Action v4. Les champs de tir ne sont présents QUE sur les tirs. */
export interface RoundActionV4 {
  readonly side: "A" | "B";
  readonly src: string;
  readonly tgt: string;
  readonly dmg: number;
  readonly cause: ActionCauseV4;
  /** distance tireur → cible (fixe) */
  readonly dist?: number;
  /** pHit effective (‰) du jet */
  readonly pHit?: number;
  /** jets (un par tireur vivant), touches, à-côtés */
  readonly shots?: number;
  readonly hits?: number;
  readonly misses?: number;
  /** le tireur reculait en tirant (malus de précision appliqué) */
  readonly repli?: boolean;
}

/** Mouvement d'une stack pendant un round (positions fixe ×1000). */
export interface MoveV4 {
  readonly side: "A" | "B";
  readonly id: string;
  /** avance : marche vers l'ennemi ; halte : un tireur atteint sa distance
   *  de fiabilité ; repli : recule en tirant ; accule : voudrait reculer
   *  mais bute sur le bord du champ. */
  readonly kind: "avance" | "halte" | "repli" | "accule";
  readonly from: number;
  readonly to: number;
}

export interface RoundLogV4 {
  readonly r: number;
  /** plus courte distance entre deux stacks vivantes adverses */
  readonly dist: number;
  readonly phase: RoundPhaseV3;
  /** positions APRÈS mouvement, clé « A:id » / « B:id » */
  readonly pos: Readonly<Record<string, number>>;
  readonly moves: readonly MoveV4[];
  readonly acts: readonly RoundActionV4[];
  readonly losses: Readonly<Record<string, number>>;
}

/** Log v4 : positions par stack, bandes avec fiabilité, tirs détaillés. */
export interface SimLogV4 extends Omit<SimLog, "rounds" | "stats"> {
  readonly dataset: string;
  readonly openingGap: number;
  readonly contactBand: number;
  /** bornes du champ (fixe) : [A − FIELD_DEPTH, ouverture + FIELD_DEPTH] */
  readonly field: { readonly min: number; readonly max: number };
  readonly bands: Readonly<Record<string, RangeBandV4>>;
  /** positions initiales, clé « A:id » / « B:id » */
  readonly start: Readonly<Record<string, number>>;
  readonly rounds: readonly RoundLogV4[];
  readonly stats: SimLog["stats"] & {
    readonly shotsA: number;
    readonly hitsA: number;
    readonly shotsB: number;
    readonly hitsB: number;
  };
}

/* ------------------------------------------------------------------ */
/* v5 « stats exactes » — roster brut + log à la milliseconde.          */
/* ------------------------------------------------------------------ */

/** Arme v5 : champs BRUTS du dataset (×1000 ; temps en ms). */
export interface WeaponSpecV5 {
  /** « W0 » (arme) ou « T1W0 » (arme de la tourelle 1) */
  readonly wid: string;
  /** −1 = arme principale ; ≥ 0 = id de tourelle (tir indépendant) */
  readonly turret: number;
  readonly kind: "melee" | "range";
  /** distance.min / max / stop */
  readonly min: number;
  readonly max: number;
  readonly stop: number;
  /** rechargePeriod, attackDelay, attackTime (ms) */
  readonly recharge: number;
  readonly delay: number;
  readonly time: number;
  /** attacksPerAttack, attacksPerAction, damage.damagesCount */
  readonly apa: number;
  readonly apx: number;
  readonly dcount: number;
  /** damage.areaType / radius / angle (degrés ×1000) */
  readonly area: "single" | "area" | "frontal";
  readonly radius: number;
  readonly angle: number;
  /** damage.damageType : "ranged" | "fire" | "" */
  readonly dmgType: string;
  /** spread (% ×1000) — conservé, non appliqué (H-dispersion) */
  readonly spread: number;
  /** projectile.speed (milli-unités/s) ; 0 = impact immédiat */
  readonly projSpeed: number;
  /** dégâts par tag cible ("0" = base, porté par toutes les unités) */
  readonly damages: Readonly<Record<string, number>>;
}

/** Fiche v5 : champs bruts du dataset (×1000). */
export interface UnitSpecV5 {
  readonly id: string;
  readonly age: number;
  readonly nation: number;
  readonly cls: UnitClass;
  readonly tags: readonly number[];
  readonly health: number;
  /** regenerationSpeed (milli-PV/s) */
  readonly regen: number;
  /** movement.speed ×1000 (affichage du site) */
  readonly speed: number;
  /** entier moteur = movement.speed × 16 (milli-unités / tick, H-vitesse) */
  readonly moveSpeed: number;
  readonly supply: number;
  readonly viewRange: number;
  readonly size: number;
  /** armorZonal : [épaisseur ×1000, poids] — distribution COMPLÈTE */
  readonly armorZonal: ReadonlyArray<readonly [number, number]>;
  /** armorTyped : type de dégâts → multiplicateur (%) */
  readonly armorTyped: Readonly<Record<string, number>>;
  readonly weapons: readonly WeaponSpecV5[];
}

/** Bande v5 d'une unité : rôle + bande de son arme principale de plus
 *  longue portée ; hold = distance d'arrêt (= max). */
export interface RangeBandV5 {
  readonly role: "melee" | "shooter";
  readonly min: number;
  readonly max: number;
  readonly stop: number;
  readonly hold: number;
}

/** Action v5 : agrégat, sur un round, des impacts d'UNE arme d'une stack
 *  sur UNE cible. Chaque coup a tiré sa zone d'armure (zones = décompte
 *  par zone, dans l'ordre de armorZonal de la cible). */
export interface RoundActionV5 {
  readonly side: "A" | "B";
  readonly src: string;
  readonly wid: string;
  readonly tgt: string;
  readonly cause: "tir" | "melee";
  /** ms (depuis le début du round) du premier impact */
  readonly t: number;
  /** distance tireur → cible au premier impact */
  readonly dist: number;
  /** impacts (tirs × attacksPerAttack × damagesCount × frappeurs) */
  readonly impacts: number;
  /** coups résolus (impacts × victimes) — un tirage d'armure chacun */
  readonly hits: number;
  /** dégâts avant armure zonale (après armorTyped), après armure */
  readonly raw: number;
  readonly dmg: number;
  readonly zones: readonly number[];
}

export interface MoveV5 {
  readonly side: "A" | "B";
  readonly id: string;
  readonly kind: "avance" | "halte";
  readonly from: number;
  readonly to: number;
  /** ms de marche (le tir principal ne commence qu'après) */
  readonly ms: number;
}

export interface RoundLogV5 {
  readonly r: number;
  readonly dist: number;
  readonly phase: RoundPhaseV3;
  readonly pos: Readonly<Record<string, number>>;
  readonly moves: readonly MoveV5[];
  readonly acts: readonly RoundActionV5[];
  readonly losses: Readonly<Record<string, number>>;
  /** PV rendus par la régénération (milli-PV), clé « A:id » */
  readonly regen: Readonly<Record<string, number>>;
  /** impacts perdus (cible anéantie ou au-delà de stop), par camp */
  readonly lost: { readonly A: number; readonly B: number };
}

/** Log v5 : temps à la milliseconde, armure tirée par coup. */
export interface SimLogV5 extends Omit<SimLog, "rounds" | "stats"> {
  readonly dataset: string;
  readonly gameVersion: string;
  readonly roundMs: number;
  readonly openingGap: number;
  readonly bands: Readonly<Record<string, RangeBandV5>>;
  readonly start: Readonly<Record<string, number>>;
  readonly rounds: readonly RoundLogV5[];
  readonly stats: SimLog["stats"] & {
    readonly hitsA: number;
    readonly hitsB: number;
    readonly rawA: number;
    readonly rawB: number;
  };
}

/** Défi quotidien dérivable (F1). */
export interface DailyChallenge {
  readonly rulesVersion: string;
  readonly dateUTC: string;
  readonly seed: number;
  readonly age: number;
  readonly supplyBudget: number;
  readonly pool: readonly string[];
  readonly enemy: ReadonlyArray<{ id: string; count: number }>;
}

export type SimErrorCode =
  | "unsupported-rules-version"
  | "unknown-unit"
  | "invalid-count"
  | "duplicate-unit"
  | "too-many-stacks"
  | "too-many-units"
  | "empty-army"
  | "budget-exceeded"
  | "invalid-budget"
  /** formation inconnue ou hors de la famille de l'unité (v4) */
  | "invalid-formation"
  /** position initiale x hors [0, g] ou hors du camp (v4) */
  | "invalid-position"
  /** formation / x fournis à une version de règles qui ne les gère pas */
  | "unsupported-option";

/** Erreur de validation — bornes strictes côté serveur (A3). */
export class SimError extends Error {
  readonly code: SimErrorCode;

  constructor(message: string, code: SimErrorCode) {
    super(message);
    this.name = "SimError";
    this.code = code;
  }
}

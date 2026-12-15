/** Types publics — v1 (gelé) + v2 (structurel).
 *  Le log de sortie est JSON-sérialisable, ENTIERS uniquement (testé),
 *  c'est le replay (F2) — rejouable à l'identique avec le même seed et le
 *  même rulesVersion, client comme serveur (A2). */

/** Une composition d'armée : unités réelles du roster (id, count). */
export interface ArmyInput {
  readonly units: ReadonlyArray<{
    readonly id: string;
    readonly count: number;
  }>;
}

/** Entrée de simulation. Le client n'envoie QUE ça au serveur (A1). */
export interface SimulateInput {
  readonly seed: number;
  readonly armyA: ArmyInput;
  readonly armyB: ArmyInput;
  /** "1" (gelée), "2" (active), "3" (bandes de portée) ou "4" (précision) — sinon SimError (T3 : les duels sont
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
  readonly armyA: ReadonlyArray<{ id: string; count: number }>;
  readonly armyB: ReadonlyArray<{ id: string; count: number }>;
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
  | "invalid-budget";

/** Erreur de validation — bornes strictes côté serveur (A3). */
export class SimError extends Error {
  readonly code: SimErrorCode;

  constructor(message: string, code: SimErrorCode) {
    super(message);
    this.name = "SimError";
    this.code = code;
  }
}

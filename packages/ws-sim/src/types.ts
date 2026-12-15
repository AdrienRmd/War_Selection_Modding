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
  /** "1" (gelée) ou "2" (active) — sinon SimError (T3 : les duels sont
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

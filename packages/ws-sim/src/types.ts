/** Types publics du moteur — contrats d'entrée/sortie de `simulate`.
 *  Le log de sortie est JSON-sérialisable et ne contient QUE des entiers
 *  (testé : purity.test.ts) — c'est le replay (F2), rejouable à l'identique
 *  avec le même seed et le même rulesVersion, client comme serveur (A2). */

/** Une composition d'armée : unités réelles du roster (id, count).
 *  Le budget supply est validé par `simulate` quand il est fourni (F3). */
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
  /** Doit être exactement `RULES_VERSION` — T3 : les anciens duels se
   *  rejouent avec leur version enregistrée (support multi-versions à
   *  venir avec le premier bump ; v0 = "1" uniquement). */
  readonly rulesVersion: string;
  /** Budget supply commun aux deux armées (F3) — null/absent = illimité
   *  (simulation locale d'entraînement) ; fourni par le défi quotidien. */
  readonly budgetSupply?: number | null;
}

/** Classe d'unité (v0 : duels terrestres — marine/aviation hors moteur). */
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
  /** Contres réels du dataset : dps (fixe) contre un porteur du tag.
   *  La valeur inclut déjà base + bonus (précalcul de la frontière). */
  readonly dpsByTag: Readonly<Record<string, number>>;
}

/** Une action de tir/charge du round : dégâts infligés (fixe) par la
 *  stack `src` à la stack `tgt`. */
export interface RoundAction {
  readonly side: "A" | "B";
  readonly src: string;
  readonly tgt: string;
  readonly dmg: number;
}

/** Un round du log : actions résolues simultanément + état des comptes. */
export interface RoundLog {
  readonly r: number;
  readonly acts: readonly RoundAction[];
  /** Pertes du round par stack, camp A puis camp B (id → unités perdues). */
  readonly losses: Readonly<Record<string, number>>;
}

export interface SideOutcome {
  readonly survivors: ReadonlyArray<{
    readonly id: string;
    readonly count: number;
    readonly lost: number;
  }>;
  readonly totalLost: number;
}

/** Log de bataille = LE replay (F2). Entiers uniquement, ordre des clés
 *  stable → sérialisation déterministe octet près. */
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

/** Défi quotidien dérivable (F1) : recalculable par le même code client
 *  et serveur, sans table D1. */
export interface DailyChallenge {
  readonly rulesVersion: string;
  readonly dateUTC: string;
  readonly seed: number;
  readonly age: number;
  readonly supplyBudget: number;
  readonly pool: readonly string[];
  /** Armée adverse (composante par composante, sous budget). */
  readonly enemy: ReadonlyArray<{ id: string; count: number }>;
}

/** Erreur de validation — bornes strictes côté serveur (A3). */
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

export class SimError extends Error {
  readonly code: SimErrorCode;

  constructor(message: string, code: SimErrorCode) {
    super(message);
    this.name = "SimError";
    this.code = code;
  }
}

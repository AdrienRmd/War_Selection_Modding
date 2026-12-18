import type { UnitIndexEntry } from "./units";
import { unitCombat, type CombatWeapon } from "./unit-combat";
import unitSupplyTable from "./replay/unit-supply.json";

// m34-compare (18/12/2026) — comparateur d'unités de /units : logique pure
// (sélection 2-3 unités, valeurs par ligne, meilleure valeur directionnelle,
// différentiel). Tout est client et en lecture seule : aucune route, aucun
// stockage serveur ; la sélection vit dans le localStorage de l'appareil.
//
// Population : coût supply de l'unité. public/unit-catalog.json (11 Mo, ids
// numériques root.unitType[N] sans clé de jointure vers les ids « 1/worker »)
// n'est pas chargé côté client ; on lit lib/replay/unit-supply.json, extrait
// du même champ du même dataset et indexé par id d'unité — l'égalité avec la
// colonne `population` du catalogue est vérifiée par tests/unit-compare.test.ts.

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 3;
export const COMPARE_STORAGE_KEY = "ws-atlas:units-compare:v1";

/** Sens « meilleur » d'une ligne ; null = direction inconnue (aucune surbrillance). */
export type CompareDirection = "higher" | "lower" | null;

export type CompareMetricKey =
  | "health"
  | "speed"
  | "view"
  | "population"
  | "threat"
  | "damage"
  | "reload"
  | "dps"
  | "range";

export interface CompareMetric {
  key: CompareMetricKey;
  direction: CompareDirection;
  /** Unité d'affichage : durée (s) ou nombre brut. */
  format: "number" | "duration";
}

/** Lignes du comparateur, dans l'ordre d'affichage (caractéristiques puis combat). */
export const COMPARE_METRICS: readonly CompareMetric[] = [
  { key: "health", direction: "higher", format: "number" },
  { key: "speed", direction: "higher", format: "number" },
  { key: "view", direction: "higher", format: "number" },
  { key: "population", direction: "lower", format: "number" },
  // Menace : grandeur de l'IA du jeu, ni « mieux » ni « pire » → sans surbrillance.
  { key: "threat", direction: null, format: "number" },
  { key: "damage", direction: "higher", format: "number" },
  { key: "reload", direction: "lower", format: "duration" },
  { key: "dps", direction: "higher", format: "number" },
  { key: "range", direction: "higher", format: "number" },
];

const SUPPLY: Readonly<Record<string, number>> = unitSupplyTable.units;

/** Coût de population (supply) ; undefined si le dataset n'en donne pas. */
export function unitPopulation(unitId: string): number | undefined {
  const key = `WarSelection/${unitId}`;
  return Object.hasOwn(SUPPLY, key) ? SUPPLY[key] : undefined;
}

/** Dégâts par seconde d'une arme (dégâts de base × tirs ÷ rechargement). */
export function weaponDps(weapon: CombatWeapon): number | undefined {
  if (!(weapon.reload !== undefined && weapon.reload > 0)) return undefined;
  return (weapon.damage * (weapon.shots ?? 1)) / weapon.reload;
}

/**
 * Arme principale : parmi les armes actives, celle au plus fort DPS (la
 * première en cas d'égalité ou si aucun DPS n'est calculable). Undefined
 * si l'unité n'a aucune arme active.
 */
export function primaryWeapon(unitId: string): CombatWeapon | undefined {
  const weapons = (unitCombat(unitId)?.weapons ?? []).filter((w) => !w.disabled);
  let best: CombatWeapon | undefined;
  let bestDps = -Infinity;
  for (const weapon of weapons) {
    const dps = weaponDps(weapon) ?? -Infinity;
    if (best === undefined || dps > bestDps) {
      best = weapon;
      bestDps = dps;
    }
  }
  return best;
}

/** Valeurs chiffrées d'une unité pour chaque ligne (undefined = « — »). */
export function compareValues(unit: UnitIndexEntry): Record<CompareMetricKey, number | undefined> {
  const s = unit.s;
  const weapon = primaryWeapon(unit.id);
  return {
    health: s?.health,
    speed: unitCombat(unit.id)?.speed,
    view: s?.viewRange,
    population: unitPopulation(unit.id),
    threat: s?.threat,
    damage: weapon?.damage,
    reload: weapon?.reload,
    dps: weapon ? weaponDps(weapon) : undefined,
    range: weapon?.max,
  };
}

/**
 * Indices des meilleures valeurs d'une ligne. Vide si la direction est
 * inconnue, si moins de deux valeurs existent ou si toutes sont égales
 * (rien à départager).
 */
export function bestIndexes(
  values: readonly (number | undefined)[],
  direction: CompareDirection,
): number[] {
  if (direction === null) return [];
  const defined = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (defined.length < 2) return [];
  const target = direction === "higher" ? Math.max(...defined) : Math.min(...defined);
  if (defined.every((v) => v === target)) return [];
  return values.flatMap((v, i) => (v === target ? [i] : []));
}

export type CompareDiff = { kind: "ratio"; value: number } | { kind: "delta"; value: number };

/**
 * Différentiel de la meilleure valeur sur la suivante : rapport « ×1,8 » si
 * l'écart atteint ×1,5 (sens « plus haut ») ; sinon écart absolu signé
 * (« +12 », « −1 »). Undefined si rien à départager.
 */
export function bestDiff(
  values: readonly (number | undefined)[],
  direction: CompareDirection,
): CompareDiff | undefined {
  const best = bestIndexes(values, direction);
  if (best.length === 0) return undefined;
  const top = values[best[0]] as number;
  const others = values.filter(
    (v): v is number => v !== undefined && Number.isFinite(v) && v !== top,
  );
  const runnerUp = direction === "higher" ? Math.max(...others) : Math.min(...others);
  if (direction === "higher" && runnerUp > 0 && top / runnerUp >= 1.5) {
    return { kind: "ratio", value: Math.round((top / runnerUp) * 10) / 10 };
  }
  return { kind: "delta", value: Math.round((top - runnerUp) * 100) / 100 };
}

/** Ajoute ou retire une unité ; inchangé si la sélection est pleine. */
export function toggleCompare(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  if (ids.length >= COMPARE_MAX) return [...ids];
  return [...ids, id];
}

/** Relit la sélection stockée : ids connus, sans doublon, au plus COMPARE_MAX. */
export function parseStoredCompare(raw: string | null, isKnown: (id: string) => boolean): string[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: string[] = [];
  for (const id of parsed) {
    if (typeof id === "string" && isKnown(id) && !out.includes(id)) out.push(id);
    if (out.length >= COMPARE_MAX) break;
  }
  return out;
}

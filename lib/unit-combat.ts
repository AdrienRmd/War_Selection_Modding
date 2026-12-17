import rawCombat from "./unit-combat-stats.json";

// Stats de combat des fiches /units (m33-unitsstats) : dégâts, rechargement,
// précision (dispersion), portée, zone, vitesse. Données générées par
// scripts/gen-unit-combat-stats.mjs depuis l'export officiel du jeu (même
// dataset que lib/units-index.json) ; chaque unité porte sa provenance
// (`src`) : "dataset" ou { fandom: "<Page>" } (wiki, CC BY-SA → lien Source).

export type CombatSource = "dataset" | { fandom: string };

export interface CombatWeapon {
  /** Tourelle porteuse (turretId) ; absent = arme du corps de l'unité. */
  turret?: number;
  type?: string;
  /** Dégâts de base par coup (damageTypeBase ; 0 si seuls des bonus existent). */
  damage: number;
  /** Dégâts supplémentaires par tag de cible : [clé de tag, valeur]. */
  bonus?: [string, number][];
  /** Temps de rechargement en secondes (rechargePeriod). */
  reload?: number;
  /** Dispersion du tir en % (plus bas = plus précis) ; absente = aucune. */
  spread?: number;
  min?: number;
  max?: number;
  area?: "area" | "frontal";
  radius?: number;
  /** Tirs par attaque (> 1 seulement). */
  shots?: number;
  charges?: number;
  disabled?: boolean;
}

export interface UnitCombat {
  src: CombatSource;
  /** Vitesse de déplacement (movement.speed). */
  speed?: number;
  weapons?: CombatWeapon[];
}

export interface UnitCombatStats {
  datasetId: string;
  gameVersion: string;
  wiki: {
    base: string;
    license: string;
    status: "ok" | "blocked";
    checkedAt: string;
    note?: string;
  };
  /** Unités dont une arme n'a aucun dégât chiffré (à compléter). */
  incomplete: string[];
  units: Record<string, UnitCombat>;
}

// JSON importé : les tuples [tag, valeur] sont inférés en tableaux, d'où le passage par unknown.
export const unitCombatStats = rawCombat as unknown as UnitCombatStats;

export const unitCombat = (id: string): UnitCombat | undefined =>
  Object.hasOwn(unitCombatStats.units, id) ? unitCombatStats.units[id] : undefined;

/** Lien « Source » d'une unité : page wiki (attribution CC BY-SA) ou fiche JSON du dataset. */
export function combatSourceLink(
  id: string,
  src: CombatSource,
): { kind: "fandom"; href: string; license: string } | { kind: "dataset"; href: string } {
  if (typeof src === "object") {
    return {
      kind: "fandom",
      href: `${unitCombatStats.wiki.base}${encodeURIComponent(src.fandom.replace(/ /g, "_"))}`,
      license: unitCombatStats.wiki.license,
    };
  }
  return { kind: "dataset", href: `/wus-data/content/units/WarSelection/${id}.json` };
}

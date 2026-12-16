/** Versions de règles (T3) — UN SEUL point de dispatch, zéro if dispersé.
 *
 *  v1 ("1") : GELÉE — moteur d'origine (src/v1/), plus jamais modifiée.
 *  v2 ("2") : moteur structurel R0.5 — front de mêlée limité, distance 1D,
 *  charge dérivée de la vitesse, ciblage par rôle (revue Claude 15/12).
 *  v3 ("3") : bandes de portée, première frappe, choc de cavalerie
 *  asymétrique (src/v3/) — SUPPORTÉE, pas encore active (promotion =
 *  décision d'orchestration : défi du jour et soumissions basculeraient).
 *  v4 ("4") : précision par tir (jet touché/à-côté), tirailleurs à
 *  distance de fiabilité, positions 1D par stack (src/v4/) — SUPPORTÉE,
 *  pas active (même règle de promotion que v3).
 *  v5 ("5") : stats EXACTES du dataset (roster brut units-v5.ts, cycle
 *  d'attaque réel, armure zonale tirée par coup, régénération) (src/v5/)
 *  — SUPPORTÉE, pas active (même règle de promotion).
 *  Les défis/duels sont ÉPINGLÉS à leur version : un duel v1 rejoué après
 *  le bump v2 donne le résultat d'origine (aucune divergence silencieuse).
 *
 *  SNAPSHOT DU DATASET : chaque log v2 porte le hash (fnv1a32) du roster
 *  embarqué — si le dataset du jeu change (patch), le hash change et tout
 *  recalcul v2 diverge de façon DÉTECTABLE → bump de version obligatoire.
 *  Le hash est un détecteur de divergence, pas une sécurité. */
import { fnv1a32 } from "./rng.ts";
import { UNITS } from "./data/units.ts";
import { ROSTER_V5_META, UNITS_V5 } from "./data/units-v5.ts";
import { UNITS_EXT, UNITS_V5_EXT } from "./data/units-ext.ts";
import { RULES_VERSION_V1 } from "./v1/rules.ts";
import { RULES_VERSION_V2 } from "./v2/rules.ts";
import { RULES_VERSION_V3 } from "./v3/rules.ts";
import { RULES_VERSION_V4, RULES_VERSION_V4_0 } from "./v4/rules.ts";
import { RULES_VERSION_V5 } from "./v5/rules.ts";

/** Versions actives (les N dernières — bornées). */
export const SUPPORTED_RULES_VERSIONS: readonly string[] = [
  RULES_VERSION_V1,
  RULES_VERSION_V2,
  RULES_VERSION_V3,
  RULES_VERSION_V4_0,
  RULES_VERSION_V4,
  RULES_VERSION_V5,
];

/** Version ACTIVE (défaut des nouvelles soumissions, défi du jour). */
export const ACTIVE_RULES_VERSION = RULES_VERSION_V2;

/** Version gelée d'origine ( rejouable à l'identique). */
export const LEGACY_RULES_VERSION = RULES_VERSION_V1;

/** Snapshot du dataset embarqué (hash fnv1a32 du roster, hex 8). */
export const DATASET_SNAPSHOT: string = fnv1a32(JSON.stringify(UNITS))
  .toString(16)
  .padStart(8, "0");

/** Snapshot du roster v5 (hash fnv1a32 du roster BRUT, hex 8) — porté par
 *  les logs v5 : un patch du jeu change le hash → divergence détectable. */
export const DATASET_SNAPSHOT_V5: string = fnv1a32(JSON.stringify(UNITS_V5))
  .toString(16)
  .padStart(8, "0");

/** Snapshot de l'extension roster-v3 (aplati + brut, hex 8). NON porté par
 *  les logs existants (DATASET_SNAPSHOT/_V5 couvrent le roster historique,
 *  inchangé) : à intégrer au prochain bump de rulesVersion. */
export const DATASET_SNAPSHOT_EXT: string = fnv1a32(
  JSON.stringify([UNITS_EXT, UNITS_V5_EXT]),
)
  .toString(16)
  .padStart(8, "0");

/** Version du jeu du dataset dont est tiré le roster v5. */
export const GAME_VERSION_V5: string = ROSTER_V5_META.gameVersion;

export function isSupportedRulesVersion(version: string): boolean {
  return SUPPORTED_RULES_VERSIONS.includes(version);
}

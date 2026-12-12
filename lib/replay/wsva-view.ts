/** Aides de rendu « façon wsva » pour la page résultat et le profil joueur.
 *
 *  Sources de vérité (aucune valeur codée en dur non documentée) :
 *  - lib/researches-index.json : noms localisés (en/fr/cn) et icônes
 *    (upgrade/<gameId>.png) des recherches — y compris les transitions d'âge,
 *    qui fournissent les libellés exacts « Iron Age of Europe » et les icônes
 *    d'âge (ids 1, 3, 5, 15, 59, 93 — mêmes ids que wsva).
 *  - lib/units-index.json : noms localisés des unités (id de fiche = gameId
 *    privé du préfixe « WarSelection/ », correspondance 453/453 vérifiée).
 *  - /wus-data/content/images/ : icônes officielles du jeu (unit/, upgrade/).
 *  - Âges des unités : les 7 âges du jeu (rangs 0-6 de lib/replay/age-nation.ts).
 *    Dossiers 1 (pierre), 4 (Industriel I) et 5 (Industriel II) du gameId ;
 *    les dossiers 2 et 3 mêlent bronze + fer et Moyen Âge + Moyen Âge tardif :
 *    leur âge vient de lib/replay/unit-age.json, généré depuis le graphe de
 *    prérequis du dataset (scripts/gen-unit-age.mjs). */
import type { Locale } from "@/lib/i18n";
import {
  localizedResearchName,
  researchesIndex,
  type ResearchEntry,
} from "@/lib/researches";
import { unitsIndex, localizedUnitName, type UnitIndexEntry } from "@/lib/units";
import unitAgeTable from "./unit-age.json";

const researches: ResearchEntry[] = researchesIndex.researches ?? [];
const researchById = new Map<number, ResearchEntry>(researches.map((r) => [r.gameId, r]));

const unitsByFicheId = new Map<string, UnitIndexEntry>(
  unitsIndex.units.map((u) => [u.id, u]),
);

/* ------------------------------------------------------------------ */
/* Jeu de données des images                                           */
/* ------------------------------------------------------------------ */

export const WUS_IMAGES = "/wus-data/content/images";

/** Icône d'une unité du jeu (gameId complet « WarSelection/3/ew/knight »). */
export function unitIconUrl(gameId: string): string {
  return `${WUS_IMAGES}/unit/${gameId}.png`;
}

/** Icône d'une recherche / transition d'âge (id numérique). */
export function researchIconUrl(researchId: number): string {
  const entry = researchById.get(researchId);
  return entry?.image ? `${WUS_IMAGES}/${entry.image}` : "";
}

/** Nom localisé d'une unité du jeu par gameId complet. */
export function unitDisplayName(gameId: string, locale: Locale): string {
  const entry = unitsByFicheId.get(gameId.replace(/^WarSelection\//, ""));
  if (!entry) {
    const slug = gameId.split("/").pop() ?? gameId;
    return slug.replace(/[_-]+/g, " ");
  }
  return localizedUnitName(entry, locale);
}

/** Nom localisé d'une recherche (transition d'âge, pays IR…). */
export function researchDisplayName(researchId: number, locale: Locale): string {
  const entry = researchById.get(researchId);
  return entry ? localizedResearchName(entry, locale) : "";
}

/* ------------------------------------------------------------------ */
/* Âges                                                                */
/* ------------------------------------------------------------------ */

/** Ids de recherche des transitions d'âge (icônes façon wsva). */
export const AGE_TRANSITION_ICONS = {
  stone: 0,
  bronze: 3,
  iron: 1,
  earlyMedieval: 5,
  lateMedieval: 15,
  industrial1: 59,
  industrial2: 93,
} as const;

/** Buckets d'âge des UNITES — les 7 âges du jeu, dans l'ordre (rang =
 *  premier élément de getAgeNation, lib/replay/age-nation.ts). */
export type UnitAgeBucket =
  | "stone"
  | "bronze"
  | "iron"
  | "medieval"
  | "lateMedieval"
  | "industrial1"
  | "industrial2";

export const UNIT_AGE_BUCKETS: Array<{ key: UnitAgeBucket; rank: number; researchIcon: number }> =
  [
    { key: "stone", rank: 0, researchIcon: 0 },
    { key: "bronze", rank: 1, researchIcon: AGE_TRANSITION_ICONS.bronze },
    { key: "iron", rank: 2, researchIcon: AGE_TRANSITION_ICONS.iron },
    { key: "medieval", rank: 3, researchIcon: AGE_TRANSITION_ICONS.earlyMedieval },
    { key: "lateMedieval", rank: 4, researchIcon: AGE_TRANSITION_ICONS.lateMedieval },
    { key: "industrial1", rank: 5, researchIcon: AGE_TRANSITION_ICONS.industrial1 },
    { key: "industrial2", rank: 6, researchIcon: AGE_TRANSITION_ICONS.industrial2 },
  ];

/** Rang d'âge (1-4) des unités des dossiers 2 et 3 (généré, cf. en-tête). */
const UNIT_AGE_RANK: Readonly<Record<string, number>> = unitAgeTable;
/** Repli pour une unité absente du dataset : rang minimal du dossier. */
const FOLDER_DEFAULT_RANK: Readonly<Record<string, number>> = { "2": 1, "3": 3 };
const FOLDER_BUCKET: Readonly<Record<string, UnitAgeBucket>> = {
  "1": "stone",
  "4": "industrial1",
  "5": "industrial2",
};

/** Bucket d'âge d'une unité depuis son gameId (« WarSelection/3/ew/knight »). */
export function unitAgeBucket(gameId: string): UnitAgeBucket | null {
  const folder = gameId.split("/")[1];
  if (folder === undefined) return null;
  const fixed = FOLDER_BUCKET[folder];
  if (fixed) return fixed;
  const fallback = FOLDER_DEFAULT_RANK[folder];
  if (fallback === undefined) return null;
  const rank = UNIT_AGE_RANK[gameId] ?? fallback;
  return UNIT_AGE_BUCKETS.find((b) => b.rank === rank)?.key ?? null;
}

/** Icône d'un bucket d'âge (0 = pierre : pas d'icône dédiée, gemme du roi). */
export function unitAgeBucketIcon(bucket: UnitAgeBucket): string {
  const meta = UNIT_AGE_BUCKETS.find((b) => b.key === bucket)!;
  if (bucket === "stone") return unitIconUrl("WarSelection/1/king");
  return researchIconUrl(meta.researchIcon);
}

/* ------------------------------------------------------------------ */
/* Formateurs                                                          */
/* ------------------------------------------------------------------ */

/** Format compact façon wsva : 30 400 → « 30k », 1 100 → « 1.1k ». */
export function compactNumber(value: number, locale: Locale): string {
  const fmt = new Intl.NumberFormat(locale === "zh" ? "zh-CN" : locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  return fmt.format(Math.max(0, Math.round(value)));
}

/** Horloge de replay « m:ss » (ou « h:mm:ss » au-delà d'une heure). */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

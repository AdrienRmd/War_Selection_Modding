/** Brouillon auto-sauvegardé du formulaire de soumission de CARTE
 *  (17/12/2026, mission m15b) — même mécanisme et même UX que le brouillon
 *  du formulaire mod (lib/mod-draft.ts, mission m15) :
 *
 *  - stockage LOCAL uniquement (localStorage de l'appareil), clé dédiée,
 *    AUCUN envoi serveur ;
 *  - contenu : champs texte de l'assistant, étape courante, horodatage. Les
 *    fichiers (paquet, couverture) et la case d'autorisation ne sont jamais
 *    stockés : à re-sélectionner / re-confirmer à la reprise ;
 *  - lecture défensive : JSON invalide, version inconnue, brouillon expiré
 *    ou vide → ignoré (et purgé), jamais d'exception vers l'interface.
 *
 *  Fonctions pures + accès Storage injecté (testables sans navigateur). */

import { TEAM_FORMAT_MAX_LENGTH } from "@/lib/team-format";
import { POPULATION_MAX_LENGTH } from "@/lib/map-population";

export const MAP_DRAFT_KEY = "ws-atlas:map-draft:v1";
export const MAP_DRAFT_DEBOUNCE_MS = 1000;
/** Un brouillon plus vieux est ignoré et purgé (30 jours). */
export const MAP_DRAFT_TTL_MS = 30 * 24 * 3600 * 1000;
/** Plafond de taille sérialisée (au-delà des maxLength cumulés). */
export const MAP_DRAFT_MAX_CHARS = 64 * 1024;

/** Champs texte du formulaire carte (noms = attributs `name` du <form>). */
export type MapDraftFields = {
  title: string;
  author: string;
  players: string;
  team_format: string;
  category: string;
  summary: string;
  description: string;
  mods: string;
  map_code: string;
  /** 0036 (m25) — population libre courte, étape 04 à côté du code. */
  population: string;
};

/** Valeurs par défaut (formulaire vierge) — un brouillon identique n'est pas
 *  proposé. L'auteur prérempli depuis le compte est passé par l'appelant. */
export const emptyMapDraft: MapDraftFields = {
  title: "",
  author: "",
  players: "30",
  team_format: "",
  category: "历史战役",
  summary: "",
  description: "",
  mods: "",
  map_code: "",
  population: "",
};

const LIMITS: Record<keyof MapDraftFields, number> = {
  title: 60,
  author: 40,
  players: 4,
  team_format: TEAM_FORMAT_MAX_LENGTH,
  category: 20,
  summary: 180,
  description: 6000,
  mods: 4000,
  map_code: 150,
  population: POPULATION_MAX_LENGTH,
};
const fieldKeys = Object.keys(emptyMapDraft) as (keyof MapDraftFields)[];
const CATEGORIES = ["历史战役", "团队对抗", "生存合作", "自定义玩法"];

export type MapDraft = { v: 1; savedAt: number; step: number; data: MapDraftFields };
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Ne garde que les clés connues, en chaînes bornées ; catégorie hors liste
 *  → défaut. */
export function cleanMapDraftFields(value: unknown): MapDraftFields {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const data = { ...emptyMapDraft };
  for (const key of fieldKeys)
    if (typeof source[key] === "string") data[key] = (source[key] as string).slice(0, LIMITS[key]);
  if (!CATEGORIES.includes(data.category)) data.category = emptyMapDraft.category;
  return data;
}

/** Vrai si rien n'a été saisi (valeurs par défaut, auteur prérempli compris). */
export function isMapDraftEmpty(data: MapDraftFields, initialAuthor = ""): boolean {
  return fieldKeys.every((key) =>
    key === "author"
      ? data.author.trim() === "" || data.author.trim() === initialAuthor.trim()
      : data[key].trim() === emptyMapDraft[key].trim(),
  );
}

export function serializeMapDraft(data: MapDraftFields, step: number, now = Date.now()): string {
  const draft: MapDraft = {
    v: 1,
    savedAt: now,
    step: Math.max(0, Math.floor(step) || 0),
    data: cleanMapDraftFields(data),
  };
  return JSON.stringify(draft);
}

/** Brouillon valide, ou null (absent, corrompu, expiré, vide, trop gros). */
export function parseMapDraft(
  raw: string | null,
  now = Date.now(),
  initialAuthor = "",
): MapDraft | null {
  if (!raw || raw.length > MAP_DRAFT_MAX_CHARS) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1 || typeof v.savedAt !== "number" || !Number.isFinite(v.savedAt)) return null;
  if (now - v.savedAt > MAP_DRAFT_TTL_MS || v.savedAt - now > 60_000) return null;
  const draft: MapDraft = {
    v: 1,
    savedAt: v.savedAt,
    step:
      typeof v.step === "number" && Number.isFinite(v.step) ? Math.max(0, Math.floor(v.step)) : 0,
    data: cleanMapDraftFields(v.data),
  };
  return isMapDraftEmpty(draft.data, initialAuthor) ? null : draft;
}

/** Lecture tolérante : storage indisponible → null ; contenu illisible ou
 *  expiré purgé au passage. */
export function loadMapDraft(
  storage: DraftStorage | null | undefined,
  now = Date.now(),
  initialAuthor = "",
): MapDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(MAP_DRAFT_KEY);
    const draft = parseMapDraft(raw, now, initialAuthor);
    if (raw !== null && !draft) storage.removeItem(MAP_DRAFT_KEY);
    return draft;
  } catch {
    return null;
  }
}

/** Écrit le brouillon ; un formulaire vide efface la clé. false si le
 *  stockage a échoué (quota, mode privé). */
export function saveMapDraft(
  storage: DraftStorage | null | undefined,
  data: MapDraftFields,
  step: number,
  now = Date.now(),
  initialAuthor = "",
): boolean {
  if (!storage) return false;
  try {
    if (isMapDraftEmpty(data, initialAuthor)) storage.removeItem(MAP_DRAFT_KEY);
    else storage.setItem(MAP_DRAFT_KEY, serializeMapDraft(data, step, now));
    return true;
  } catch {
    return false;
  }
}

export function clearMapDraft(storage: DraftStorage | null | undefined): void {
  try {
    storage?.removeItem(MAP_DRAFT_KEY);
  } catch {
    /* stockage indisponible : rien à purger */
  }
}

/** localStorage du navigateur, ou null (SSR, accès refusé). */
export function browserMapDraftStorage(): DraftStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

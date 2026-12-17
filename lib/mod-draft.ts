/** Brouillon auto-sauvegardé du formulaire de soumission de MOD (17/12/2026,
 *  mission m15) — nouvelles soumissions uniquement (assistant /submit/mod).
 *
 *  - stockage LOCAL uniquement (localStorage de l'appareil), clé dédiée,
 *    AUCUN envoi serveur ;
 *  - contenu : champs texte du formulaire (ModBody), type libre, étape
 *    courante, horodatage. Les fichiers (couverture, fichier du mod) et la
 *    case d'autorisation ne sont jamais stockés : à re-sélectionner /
 *    re-confirmer à la reprise ;
 *  - lecture défensive : JSON invalide, version inconnue, brouillon expiré
 *    ou vide → ignoré (et purgé), jamais d'exception vers l'interface.
 *
 *  Fonctions pures + accès Storage injecté (testables sans navigateur). */
import { emptyMod, type ModBody } from "@/lib/mod-types";

/** Clé dédiée (une par appareil / navigateur). */
export const MOD_DRAFT_KEY = "ws-atlas:mod-draft:v1";
/** Débounce de la sauvegarde pendant la saisie. */
export const MOD_DRAFT_DEBOUNCE_MS = 1000;
/** Un brouillon plus vieux est ignoré et purgé (30 jours). */
export const MOD_DRAFT_TTL_MS = 30 * 24 * 3600 * 1000;
/** Plafond de taille sérialisée (bien au-delà des maxLength cumulés). */
export const MOD_DRAFT_MAX_CHARS = 64 * 1024;

export type ModDraft = {
  v: 1;
  savedAt: number;
  step: number;
  data: ModBody;
  kindCustom: string;
};

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const bodyKeys = Object.keys(emptyMod) as (keyof ModBody)[];

/** Ne garde que les clés connues de ModBody, en chaînes bornées. */
function cleanData(value: unknown): ModBody {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const data = { ...emptyMod };
  for (const key of bodyKeys)
    if (typeof source[key] === "string") data[key] = (source[key] as string).slice(0, 20000);
  return data;
}

/** Vrai si le brouillon ne contient aucune saisie de l'auteur (valeurs par
 *  défaut uniquement) : rien à proposer de reprendre. */
export function isDraftEmpty(draft: Pick<ModDraft, "data" | "kindCustom">): boolean {
  if (draft.kindCustom.trim()) return false;
  return bodyKeys.every((key) => draft.data[key].trim() === emptyMod[key].trim());
}

export function serializeDraft(
  data: ModBody,
  kindCustom: string,
  step: number,
  now = Date.now(),
): string {
  const draft: ModDraft = {
    v: 1,
    savedAt: now,
    step: Math.max(0, Math.floor(step) || 0),
    data: cleanData(data),
    kindCustom: kindCustom.slice(0, 200),
  };
  return JSON.stringify(draft);
}

/** Brouillon valide, ou null (absent, corrompu, expiré, vide, trop gros). */
export function parseDraft(raw: string | null, now = Date.now()): ModDraft | null {
  if (!raw || raw.length > MOD_DRAFT_MAX_CHARS) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1 || typeof v.savedAt !== "number" || !Number.isFinite(v.savedAt)) return null;
  if (now - v.savedAt > MOD_DRAFT_TTL_MS || v.savedAt - now > 60_000) return null;
  const draft: ModDraft = {
    v: 1,
    savedAt: v.savedAt,
    step:
      typeof v.step === "number" && Number.isFinite(v.step) ? Math.max(0, Math.floor(v.step)) : 0,
    data: cleanData(v.data),
    kindCustom: typeof v.kindCustom === "string" ? v.kindCustom.slice(0, 200) : "",
  };
  return isDraftEmpty(draft) ? null : draft;
}

/** Lecture tolérante : storage indisponible (mode privé, quota, SSR) → null.
 *  Un contenu illisible ou expiré est purgé au passage. */
export function loadModDraft(storage: DraftStorage | null | undefined, now = Date.now()): ModDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(MOD_DRAFT_KEY);
    const draft = parseDraft(raw, now);
    if (raw !== null && !draft) storage.removeItem(MOD_DRAFT_KEY);
    return draft;
  } catch {
    return null;
  }
}

/** Écrit le brouillon ; un formulaire vide efface la clé (rien à reprendre).
 *  Retourne false si le stockage a échoué (quota, mode privé). */
export function saveModDraft(
  storage: DraftStorage | null | undefined,
  data: ModBody,
  kindCustom: string,
  step: number,
  now = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    if (isDraftEmpty({ data, kindCustom })) storage.removeItem(MOD_DRAFT_KEY);
    else storage.setItem(MOD_DRAFT_KEY, serializeDraft(data, kindCustom, step, now));
    return true;
  } catch {
    return false;
  }
}

export function clearModDraft(storage: DraftStorage | null | undefined): void {
  try {
    storage?.removeItem(MOD_DRAFT_KEY);
  } catch {
    /* stockage indisponible : rien à purger */
  }
}

/** localStorage du navigateur, ou null (SSR, accès refusé). */
export function browserDraftStorage(): DraftStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

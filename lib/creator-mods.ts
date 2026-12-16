/* Carte de MOD du profil créateur (/createurs/<id>, vague UI-v3 16/12/2026).
 *
 * Module PUR (ni "use client", ni hook) : consommé par lib/creators-server.ts
 * (extraction depuis la ligne community_mods) et par la page serveur
 * (présentation localisée) — leçon RSC 85ae695.
 *
 * Données réellement disponibles sur un mod (cf. lib/mod-types.ts ModBody +
 * colonnes community_mods) : titre zh/en/fr, résumé zh/en/fr, type (kind +
 * kind_custom), version du jeu (game_version, texte libre), dates
 * created_at/updated_at. AUCUN champ image : la carte affiche toujours le
 * visuel par défaut (components/mod-placeholder-art.tsx). */
import { pickContent, resolveBilingual } from "@/lib/bilingual";
import { kindLabels } from "@/lib/mod-types";
import type { Locale } from "@/lib/i18n";

export interface CreatorModRef {
  id: string;
  /** Titre d'origine (tel que saisi, ≤ 80 car.) — nom accessible du vote. */
  title: string;
  titleEn: string;
  titleFr: string;
  summary: string;
  summaryEn: string;
  summaryFr: string;
  kind: string;
  kindCustom: string;
  gameVersion: string;
  /** Dernière mise à jour publiée (ISO) ; "" si inconnue. */
  updatedAt: string;
}

const TITLE_MAX = 80;
const SUMMARY_MAX = 240;
const VERSION_MAX = 24;
const KIND_CUSTOM_MAX = 60;

function str(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const clean = value.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean); // ne coupe jamais un caractère multi-octet
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : clean;
}

/** Référence de carte depuis une ligne mod (body JSON + colonnes). Body
 *  illisible → titre = id, autres champs vides (jamais d'exception). */
export function creatorModRef(row: {
  id: string;
  body: string;
  kind_custom?: string | null;
  updated_at?: string | null;
}): CreatorModRef {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(row.body);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    /* body corrompu : repli sur l'id */
  }
  const kind = str(body.kind, 40);
  return {
    id: row.id,
    title: str(body.title, TITLE_MAX) || row.id,
    titleEn: str(body.title_en, TITLE_MAX),
    titleFr: str(body.title_fr, TITLE_MAX),
    summary: str(body.summary, SUMMARY_MAX),
    summaryEn: str(body.summary_en, SUMMARY_MAX),
    summaryFr: str(body.summary_fr, SUMMARY_MAX),
    kind,
    kindCustom: kind === "other" ? str(row.kind_custom, KIND_CUSTOM_MAX) : "",
    gameVersion: str(body.game_version, VERSION_MAX),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
  };
}

/** Texte d'auteur localisé (même règle que ContentText : FR explicite
 *  prioritaire en français, puis pickContent, sinon l'origine). */
function content(original: string, en: string, fr: string, locale: Locale): string {
  if (locale === "fr" && fr) return fr;
  return pickContent(original, en || undefined, locale) ?? original;
}

export function creatorModTitle(m: CreatorModRef, locale: Locale): string {
  return content(m.title, m.titleEn, m.titleFr, locale) || m.id;
}

export function creatorModSummary(m: CreatorModRef, locale: Locale): string {
  return content(m.summary, m.summaryEn, m.summaryFr, locale);
}

/** Libellé du type : type libre tel quel (non traduit), type connu traduit,
 *  sinon "" (le gabarit affiche alors le libellé générique « Mod »). */
export function creatorModKind(m: CreatorModRef, locale: Locale): string {
  if (m.kind === "other" && m.kindCustom) return m.kindCustom;
  if (Object.hasOwn(kindLabels, m.kind)) {
    const [zh, en] = kindLabels[m.kind];
    return resolveBilingual(zh, en, locale);
  }
  return "";
}

/** Date courte localisée (jour mois année, UTC) — ISO invalide → "". */
export function formatModDate(iso: string, locale: Locale): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

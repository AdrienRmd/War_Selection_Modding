import type { Locale } from "./i18n";

// Refonte M4 (05/12/2026, plan §2 « i18n EN par défaut ») : l'anglais est
// la langue par défaut du site (auparavant fr, décision D2). Sans cookie
// atlas_locale, la locale affichée se négocie depuis l'en-tête
// Accept-Language du navigateur : première langue soutenue dans l'ordre des
// q-values (fr* → fr, en* → en, zh*/cn → zh, ru* → ru), sinon en. Un visiteur
// francophone (fr-* dans Accept-Language) garde donc le français.
export const DEFAULT_LOCALE: Locale = "en";

/** Langues d'affichage soutenues (m20 : + ru, 4e langue). Source unique pour
 *  les gardes cookie / préférence de compte / sélecteurs. */
export const SUPPORTED_LOCALES = ["zh", "en", "fr", "ru"] as const satisfies readonly Locale[];

/** Garde de type : valeur (cookie, colonne users.locale…) = locale soutenue. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/** Mappe un tag de langue (« fr-CA », « zh-Hant-TW », « cn ») à une locale. */
export function tagToLocale(tag: string): Locale | undefined {
  const primary = tag.trim().toLowerCase().split(/[-_]/)[0];
  if (primary === "fr") return "fr";
  if (primary === "en") return "en";
  if (primary === "ru") return "ru";
  if (primary === "zh" || primary === "cn") return "zh";
  return undefined;
}

interface LanguageEntry {
  tag: string;
  quality: number;
}

/** Découpe « fr-CH, fr;q=0.9, en;q=0.8 » en entrées triées par q décroissante. */
function parseAcceptLanguage(header: string): LanguageEntry[] {
  return header
    .split(",")
    .map((part) => {
      const [rawTag, ...params] = part.trim().split(";");
      let quality = 1;
      for (const param of params) {
        const match = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(param);
        if (match) {
          const parsed = Number.parseFloat(match[1]);
          quality = Number.isFinite(parsed) ? parsed : 0;
        }
      }
      return { tag: (rawTag ?? "").trim(), quality };
    })
    .filter((entry) => entry.tag !== "" && entry.tag !== "*" && entry.quality > 0)
    .sort((a, b) => b.quality - a.quality);
}

/**
 * Négocie la locale d'affichage depuis l'en-tête Accept-Language.
 * Première langue soutenue (par ordre de préférence q) gagne ; aucune
 * correspondance (en-tête absent, « * », langues non soutenues comme de-DE)
 * → en, langue par défaut du site (refonte M4).
 */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  for (const { tag } of parseAcceptLanguage(header)) {
    const locale = tagToLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/**
 * Locale d'affichage d'une requête (SB2) — priorités :
 *   1. cookie device atlas_locale (choix explicite de CET appareil, posé par
 *      LocaleProvider dès le premier rendu) : il prime toujours, la
 *      négociation P3-final n'est pas cassée ;
 *   2. préférence du compte connecté (si session ET préférence définie) :
 *      c'est le cas « nouvel appareil » — elle s'applique puis devient le
 *      cookie de l'appareil au premier rendu client ;
 *   3. Accept-Language (fr → fr, en → en, zh/cn → zh, ru → ru) ;
 *   4. en (défaut, refonte M4 — fr auparavant).
 */
export function resolveDisplayLocale(input: {
  cookie?: string | null;
  accountLocale?: string | null;
  acceptLanguage?: string | null;
}): Locale {
  if (isLocale(input.cookie)) return input.cookie;
  if (isLocale(input.accountLocale)) return input.accountLocale;
  return negotiateLocale(input.acceptLanguage);
}

/** Formateurs Intl mis en cache au niveau module (revue M8 P1).
 *  Construire un Intl.NumberFormat / DateTimeFormat coûte cher (~0,1–1 ms
 *  à CPU ×4) : /players en construisait 6 par ligne et par composant
 *  (useFormatters) plus 2 par frame d'animation (Counter). Les instances
 *  sont immuables et sans état : partage sûr entre rendus et composants. */

export const LOCALE_TAG = { en: "en-US", fr: "fr-FR", zh: "zh-CN", ru: "ru-RU" } as const;
export type LocaleKey = keyof typeof LOCALE_TAG;

const numberCache = new Map<string, Intl.NumberFormat>();

/** Intl.NumberFormat à `decimals` décimales fixes, une instance par
 *  (locale, décimales). */
export function fixedNumberFormat(locale: LocaleKey, decimals: number): Intl.NumberFormat {
  const key = `${locale}|${decimals}`;
  let f = numberCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE_TAG[locale], {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numberCache.set(key, f);
  }
  return f;
}

export interface Formatters {
  int: (n: number) => string;
  one: (n: number) => string;
  pct: (ratio: number) => string;
  day: (iso: string) => string;
  dayShort: (iso: string) => string;
  /** « 2026-11 » → « novembre 2026 ». */
  season: (season: string) => string;
  duration: (ms: number) => string;
}

function buildFormatters(locale: LocaleKey): Formatters {
  const tag = LOCALE_TAG[locale];
  const int = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 });
  const one = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pct = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  // UTC fixe : rendu serveur et client identiques (pas d'écart d'hydratation).
  const day = new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const dayShort = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" });
  const safe = (f: Intl.DateTimeFormat, iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : f.format(d);
  };
  return {
    int: (n) => int.format(n),
    one: (n) => one.format(n),
    pct: (ratio) => pct.format(ratio),
    day: (iso) => safe(day, iso),
    dayShort: (iso) => safe(dayShort, iso),
    season: (season) =>
      /^\d{4}-\d{2}$/.test(season) ? safe(month, `${season}-01T00:00:00Z`) : season,
    duration: (ms) => {
      const s = Math.round(ms / 1000);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    },
  };
}

const formattersCache = new Map<LocaleKey, Formatters>();

/** Jeu de formateurs partagé classement / profil, une instance par locale
 *  (identité stable : utilisable en dépendance de mémo). */
export function formattersFor(locale: LocaleKey): Formatters {
  let f = formattersCache.get(locale);
  if (!f) {
    f = buildFormatters(locale);
    formattersCache.set(locale, f);
  }
  return f;
}

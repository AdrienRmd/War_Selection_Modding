/** Formateurs d'affichage de replay-v2 (purs, locale explicite). */
import type { BenchmarkMetric } from "@/lib/replay/rating";
import type { CatalogLocale } from "@/lib/i18n/catalog";
import { replayHref } from "@/lib/replay-url";

export const LOCALE_TAG: Record<CatalogLocale, string> = { en: "en-US", fr: "fr-FR", zh: "zh-CN", ru: "ru-RU" };

// Instances Intl mises en cache par (locale, variante) : la fiche formate
// des centaines de valeurs par rendu (revue M8 P1, même motif que /players).
const nfCache = new Map<string, Intl.NumberFormat>();
function nf(locale: CatalogLocale, variant: string, opts: Intl.NumberFormatOptions) {
  const key = `${locale}|${variant}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE_TAG[locale], opts);
    nfCache.set(key, f);
  }
  return f;
}

export function fmtInt(n: number, locale: CatalogLocale): string {
  return nf(locale, "int", { maximumFractionDigits: 0 }).format(Math.round(n));
}

export function fmtDec(n: number, locale: CatalogLocale, digits = 1): string {
  return nf(locale, `dec${digits}`, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtCompact(n: number, locale: CatalogLocale): string {
  return nf(locale, "compact", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** Horloge de partie m:ss (h:mm:ss au-delà d'une heure), en secondes. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Valeur d'une métrique benchmarkée, dans son unité naturelle. */
export function fmtMetric(
  metric: BenchmarkMetric,
  value: number | null,
  locale: CatalogLocale,
): string {
  if (value === null || !Number.isFinite(value)) return "—";
  switch (metric) {
    case "kd":
      return fmtDec(value, locale, 2);
    case "bronze_ms":
      return fmtClock(value / 1000);
    case "rating":
      return fmtDec(value / 10, locale, 1);
    default:
      return fmtInt(value, locale);
  }
}

/** Note 0–10 à une décimale (« 7,4 » en fr). */
export const fmtScore = (score: number, locale: CatalogLocale) => fmtDec(score, locale, 1);

/** URL partageable d'une fiche joueur : /replay/<code>[?p=…] (SEO 16/12,
 *  lib/replay-url.ts) ; une saisie non normalisée garde /replay?code=…. */
export function sheetHref(code: string, player?: string | null): string {
  return replayHref(code, player);
}

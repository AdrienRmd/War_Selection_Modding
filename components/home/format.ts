/** Formatage pur de l'accueil (refonte M4) — testé (tests/home-live.test.ts). */
import type { CatalogKey } from "@/lib/i18n/catalog";

export type HomeLocale = "en" | "fr" | "zh" | "ru";
export const LOCALE_TAG: Record<HomeLocale, string> = { en: "en-US", fr: "fr-FR", zh: "zh-CN", ru: "ru-RU" };

/** « il y a 12 min » à partir d'un horodatage serveur figé (déterministe). */
export function relativeTime(iso: string, now: number, locale: HomeLocale): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const diffS = Math.round((then - now) / 1000);
  const abs = Math.abs(diffS);
  const rtf = new Intl.RelativeTimeFormat(LOCALE_TAG[locale], { numeric: "auto", style: "short" });
  if (abs < 60) return rtf.format(diffS, "second");
  if (abs < 3600) return rtf.format(Math.round(diffS / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffS / 3600), "hour");
  return rtf.format(Math.round(diffS / 86400), "day");
}

/** Durée de partie « 43:25 » ou « 1:02:10 ». */
export function formatDuration(totalS: number | null): string {
  if (totalS === null || !Number.isFinite(totalS) || totalS < 0) return "—";
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Région de récolte → clé du catalogue. */
export function regionKey(region: string | null): CatalogKey {
  if (region === "europe") return "home.regions.europe";
  if (region === "europe-2") return "home.regions.europe2";
  if (region === "asia") return "home.regions.asia";
  return "home.regions.unknown";
}

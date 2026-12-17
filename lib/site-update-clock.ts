// Chronomètre « Dernière mise à jour du site » (FAQ de l'accueil, m16a).
// Logique PURE, testée (tests/site-update-clock.test.ts) : lecture défensive
// de /version.json (même endpoint que le bandeau de mise à jour,
// lib/version-check.ts) et formatage de la durée écoulée depuis builtAt.
// Nouveau build servi → nouveau builtAt → le chronomètre repart de 0 de
// lui-même (écoulé = now − builtAt).

/** Rythme de re-lecture de /version.json par la carte (≈ 60 s). */
export const CLOCK_REFRESH_MS = 60 * 1000;

export interface SiteBuildInfo {
  buildId: string;
  /** Numéro public « vNNN » (absent hors dépôt git). */
  version: number | null;
  commit: string | null;
  /** Instant de build, ms epoch. */
  builtAt: number;
  builtAtIso: string;
}

/** Extrait les champs utiles d'une réponse /version.json ; null si
 *  inexploitable (buildId ou builtAt absents/invalides). */
export function readBuildInfo(payload: unknown): SiteBuildInfo | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const buildId = typeof p.buildId === "string" && p.buildId.trim() !== "" ? p.buildId : null;
  const iso = typeof p.builtAt === "string" ? p.builtAt : null;
  const builtAt = iso ? Date.parse(iso) : NaN;
  if (!buildId || !iso || !Number.isFinite(builtAt)) return null;
  const version =
    typeof p.version === "number" && Number.isInteger(p.version) && p.version > 0
      ? p.version
      : null;
  const commit =
    typeof p.commit === "string" && /^[0-9a-f]{4,40}$/i.test(p.commit) ? p.commit : null;
  return { buildId, version, commit, builtAt, builtAtIso: iso };
}

/** Libellé de version : « v409 », à défaut le commit court, à défaut null. */
export function versionLabel(info: Pick<SiteBuildInfo, "version" | "commit">): string | null {
  if (info.version !== null) return `v${info.version}`;
  if (info.commit) return info.commit.slice(0, 7);
  return null;
}

export interface ElapsedParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Décompose une durée (ms) ; négatif (horloge client en retard) → 0. */
export function splitElapsed(ms: number): ElapsedParts {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export type ClockLocale = "fr" | "en" | "zh" | "ru";

const UNITS: Record<ClockLocale, { d: string; h: string; m: string; s: string; sep: string }> = {
  fr: { d: " j", h: " h", m: " min", s: " s", sep: " " },
  en: { d: "d", h: "h", m: "m", s: "s", sep: " " },
  zh: { d: " 天", h: " 小时", m: " 分", s: " 秒", sep: " " },
  ru: { d: " д", h: " ч", m: " мин", s: " с", sep: " " },
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * « 3 j 04 h 12 min 30 s » (fr) / « 3d 04h 12m 30s » (en) / « 3 天 04 小时 12 分 30 秒 » (zh).
 * Les jours n'apparaissent que s'ils sont > 0 ; withSeconds=false (mouvement
 * réduit, rafraîchi à la minute) retire les secondes.
 */
export function formatElapsed(ms: number, locale: ClockLocale, withSeconds = true): string {
  const u = UNITS[locale] ?? UNITS.fr;
  const e = splitElapsed(ms);
  const parts: string[] = [];
  if (e.days > 0) parts.push(`${e.days}${u.d}`);
  parts.push(`${e.days > 0 ? pad(e.hours) : e.hours}${u.h}`);
  parts.push(`${pad(e.minutes)}${u.m}`);
  if (withSeconds) parts.push(`${pad(e.seconds)}${u.s}`);
  return parts.join(u.sep);
}

/** Durée ISO 8601 (attribut datetime d'un <time> de durée) : « P3DT4H12M30S ». */
export function isoDuration(ms: number): string {
  const e = splitElapsed(ms);
  return `P${e.days}DT${e.hours}H${e.minutes}M${e.seconds}S`;
}

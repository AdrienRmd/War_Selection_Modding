/** Bloc SEO de l'accueil (mission SEO on-page 12/12/2026) — module PUR.
 *  Cible unique de la requête « war selection stat(s) » = la home : texte
 *  factuel crawlable + FAQ courte + JSON-LD Dataset/FAQPage, tous nourris
 *  par des chiffres RÉELS de la D1 (lib/home-seo-server.ts). Ici : types,
 *  sélection des unités de combat, construction du JSON-LD (testés dans
 *  tests/home-seo.test.ts). Aucun accès réseau/D1. */
import type { CatalogKey, CatalogVars } from "@/lib/i18n/catalog";

/** Libellés d'une unité dans les trois locales (dataset officiel). */
export interface SeoUnitNames {
  en: string;
  fr: string;
  zh: string;
}

export interface SeoTopUnit {
  /** Id dataset (« 4/chn/militia »). */
  id: string;
  names: SeoUnitNames;
  /** Exemplaires produits sur la fenêtre (somme des digests). */
  count: number;
}

export interface HomeSeoFacts {
  /** Replays publiés (tout-venant). */
  replays: number;
  /** Participations joueur × partie (tout-venant). */
  playerGames: number;
  /** Joueurs distincts (tout-venant). */
  players: number;
  /** Joueurs distincts ayant au moins une partie sur les 30 derniers jours. */
  activePlayers30d: number;
  /** Joueurs distincts ayant au moins PLAYER_SITEMAP_MIN_GAMES parties. */
  regularPlayers: number;
  /** Première partie archivée (ISO) — début de couverture. */
  firstGameAt: string | null;
  /** Dernier replay publié (ISO) — « mis à jour le ». */
  updatedAt: string | null;
  /** Unités de combat les plus produites sur 30 jours (≤ 3). */
  topUnits: SeoTopUnit[];
}

/** Fenêtre « récente » de la FAQ (jours). */
export const SEO_RECENT_DAYS = 30;
/** Catégories du dataset comptées comme unités de COMBAT (ouvriers,
 *  bâtiments, hôtel de ville et « autres » exclus). */
export const COMBAT_CATEGORIES: ReadonlySet<string> = new Set([
  "unitCategoryLand",
  "unitCategoryFleet",
  "unitCategoryAir",
]);

export interface UnitLookupEntry {
  category: string | undefined;
  names: SeoUnitNames;
}

/** Agrégat brut (« WarSelection/<id> », total) → top `limit` unités de
 *  combat connues du dataset, triées par total décroissant puis id. Les
 *  lignes invalides ou inconnues sont ignorées (jamais de throw). */
export function pickTopCombatUnits(
  rows: ReadonlyArray<{ unit?: unknown; total?: unknown }>,
  lookup: (id: string) => UnitLookupEntry | undefined,
  limit = 3,
): SeoTopUnit[] {
  const out: SeoTopUnit[] = [];
  for (const row of rows) {
    if (typeof row.unit !== "string" || !row.unit.startsWith("WarSelection/")) continue;
    const count = Number(row.total);
    if (!Number.isFinite(count) || count <= 0) continue;
    const id = row.unit.slice("WarSelection/".length);
    const entry = lookup(id);
    if (!entry || !entry.category || !COMBAT_CATEGORIES.has(entry.category)) continue;
    out.push({ id, names: entry.names, count: Math.round(count) });
  }
  out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  return out.slice(0, limit);
}

/** Jour ISO (aaaa-mm-jj) d'un horodatage, ou null. */
export function isoDay(iso: string | null | undefined): string | null {
  return iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
}

/** Une question/réponse déjà traduite (texte brut, sans HTML). */
export interface FaqEntry {
  q: string;
  a: string;
}

/** Échappe le JSON-LD pour un <script> inline (pas de « </script> »). */
export function jsonLdScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** JSON-LD schema.org Dataset (archive de replays) — seulement des champs
 *  vérifiables ; pas de licence inventée. */
export function datasetJsonLd(
  facts: HomeSeoFacts,
  opts: { origin: string; inLanguage: string; name: string; description: string },
): Record<string, unknown> {
  const from = isoDay(facts.firstGameAt);
  const to = isoDay(facts.updatedAt);
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: opts.name,
    description: opts.description,
    url: `${opts.origin}/`,
    inLanguage: opts.inLanguage,
    isAccessibleForFree: true,
    keywords: [
      "War Selection",
      "War Selection stats",
      "War Selection statistics",
      "replay analysis",
      "leaderboard",
      "RTS",
    ],
    creator: { "@type": "Organization", name: "WS ATLAS", url: `${opts.origin}/` },
    ...(to ? { dateModified: to } : {}),
    ...(from && to ? { temporalCoverage: `${from}/${to}` } : {}),
    measurementTechnique: "Parsing of published War Selection replay files",
    variableMeasured: [
      { "@type": "PropertyValue", name: "Published replays", value: facts.replays },
      { "@type": "PropertyValue", name: "Player-games", value: facts.playerGames },
      { "@type": "PropertyValue", name: "Distinct players", value: facts.players },
      {
        "@type": "PropertyValue",
        name: `Players active in the last ${SEO_RECENT_DAYS} days`,
        value: facts.activePlayers30d,
      },
    ],
  };
}

/** JSON-LD FAQPage — miroir EXACT des questions visibles. */
export function faqJsonLd(
  entries: readonly FaqEntry[],
  inLanguage: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage,
    mainEntity: entries.map((e) => ({
      "@type": "Question",
      name: e.q,
      acceptedAnswer: { "@type": "Answer", text: e.a },
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Textes (FAQ + couverture) — source UNIQUE du HTML visible et du      */
/* JSON-LD FAQPage : les deux ne peuvent pas diverger.                  */
/* ------------------------------------------------------------------ */

export type SeoLocale = "en" | "fr" | "zh" | "ru";
const SEO_LOCALE_TAG: Record<SeoLocale, string> = { en: "en-US", fr: "fr-FR", zh: "zh-CN", ru: "ru-RU" };

type Translate = (key: CatalogKey, vars?: CatalogVars) => string;

export function seoNumber(value: number, locale: SeoLocale): string {
  return new Intl.NumberFormat(SEO_LOCALE_TAG[locale]).format(value);
}

/** Date longue en UTC (identique serveur/hydratation, quel que soit le
 *  fuseau du navigateur). Chaîne vide si l'ISO est illisible. */
export function seoDate(iso: string | null, locale: SeoLocale): string {
  const t = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat(SEO_LOCALE_TAG[locale], {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(t);
}

/** Phrase de couverture de l'archive (null sans chiffres). */
export function coverageText(
  t: Translate,
  facts: HomeSeoFacts | null,
  locale: SeoLocale,
): string | null {
  if (!facts || facts.replays <= 0) return null;
  return t("home.about.coverage", {
    replays: seoNumber(facts.replays, locale),
    playerGames: seoNumber(facts.playerGames, locale),
    players: seoNumber(facts.players, locale),
    since: seoDate(facts.firstGameAt, locale) || "—",
  });
}

/** Questions/réponses de l'accueil. Sans chiffres (D1 en panne) : seules
 *  les questions indépendantes des données sont posées — jamais de « 0 ». */
export function homeFaqEntries(
  t: Translate,
  facts: HomeSeoFacts | null,
  locale: SeoLocale,
): FaqEntry[] {
  const out: FaqEntry[] = [];
  if (facts && facts.players > 0) {
    out.push({
      q: t("home.about.faq.playersQ"),
      a: t("home.about.faq.playersA", {
        players: seoNumber(facts.players, locale),
        active: seoNumber(facts.activePlayers30d, locale),
        regulars: seoNumber(facts.regularPlayers, locale),
      }),
    });
  }
  const units = facts?.topUnits ?? [];
  if (units.length > 0) {
    // Les données du jeu n'ont pas de noms russes : ru → nom officiel anglais.
    const name = (i: number) =>
      (locale === "ru" ? undefined : units[i]!.names[locale]) || units[i]!.names.en;
    const count = (i: number) => seoNumber(units[i]!.count, locale);
    out.push({
      q: t("home.about.faq.unitQ"),
      a:
        units.length >= 3
          ? t("home.about.faq.unitA3", {
              unit1: name(0),
              n1: count(0),
              unit2: name(1),
              n2: count(1),
              unit3: name(2),
              n3: count(2),
            })
          : t("home.about.faq.unitA1", { unit1: name(0), n1: count(0) }),
    });
  }
  out.push(
    { q: t("home.about.faq.rankQ"), a: t("home.about.faq.rankA") },
    { q: t("home.about.faq.replayQ"), a: t("home.about.faq.replayA") },
    { q: t("home.about.faq.sourceQ"), a: t("home.about.faq.sourceA") },
  );
  return out;
}

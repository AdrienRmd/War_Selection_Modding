/** Sitemap dynamique des profils joueurs (/player/<nom>) — 02/12/2026.
 *
 *  /sitemap.xml est un <sitemapindex> (rewrite next.config → /api/sitemap) :
 *    - /sitemap-static.xml : pages statiques (scripts/generate-sitemap.ts) ;
 *    - /sitemap-content.xml, /sitemap-replays-<n>.xml : fiches créateurs,
 *      cartes, mods et replays publiés (lib/content-sitemap.ts, 16/12/2026) ;
 *    - /sitemap-players-<n>.xml (rewrite → /api/sitemap/players/<n>) : profils
 *      paginés par PLAYER_SITEMAP_PAGE_SIZE (≤ 50 000 URL, limite du protocole).
 *
 *  Critère d'inclusion : noms qui se résolvent tels quels (pas d'espace de
 *  bord, ≤ 40 unités UTF-16, pas de caractère interdit en XML, ni « . »/« .. »
 *  que les clients normalisent) ET au moins PLAYER_SITEMAP_MIN_GAMES parties
 *  publiées (mission SEO 12/12/2026 : les profils à 1–4 parties sont des
 *  pages minces — elles restent servies et indexables, mais ne sont plus
 *  poussées au crawl ; ≈ 16 k profils sur 36 k au 12/12).
 *
 *  lastmod = MAX(started_at) des parties du joueur (dernière activité),
 *  ramené au jour et borné à aujourd'hui (jamais de date future).
 *  Ordre stable : première apparition puis nom — un nouveau joueur s'ajoute
 *  en fin de liste, les profils existants ne changent pas de fichier.
 *
 *  Lecture seule (un SELECT agrégé), mémoïsée PLAYER_SITEMAP_TTL_MS par
 *  isolate : un crawl des N fichiers ne coûte qu'un scan par fenêtre. */
import { bindings } from "@/lib/atlas-server";
import staticMeta from "@/lib/sitemap-static.json";

export const SITE_ORIGIN = "https://stats.warselection.fr";
export const PLAYER_SITEMAP_PAGE_SIZE = 50_000;
/** Seuil de parties publiées pour qu'un profil figure au sitemap. */
export const PLAYER_SITEMAP_MIN_GAMES = 5;
export const PLAYER_SITEMAP_TTL_MS = 15 * 60_000;
/** Revalidation HTTP des fichiers sitemap (index + chunks). */
export const SITEMAP_CACHE_CONTROL = "public, max-age=3600";

export interface PlayerSitemapEntry {
  name: string;
  lastmod: string | undefined;
}

export interface D1Like {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { all: <T>() => Promise<{ results: T[] }> };
  };
}

export const XML_INVALID = /[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/u;

/** Un nom n'est déclaré que si /player/<encodeURIComponent(nom)> rend le
 *  profil indexable (même normalisation que lib/player-profile.ts). */
export function isIndexablePlayerName(name: string): boolean {
  if (!name || name !== name.trim() || name.length > 40) return false;
  if (name === "." || name === "..") return false;
  return !XML_INVALID.test(name);
}

/** Jour ISO (aaaa-mm-jj) de la dernière activité, borné à `today`. */
export function activityDay(iso: string | null | undefined, today: string): string | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return undefined;
  const d = iso.slice(0, 10);
  return d > today ? today : d;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const playerUrl = (name: string) => `${SITE_ORIGIN}/player/${encodeURIComponent(name)}`;

export function pageCount(total: number, size = PLAYER_SITEMAP_PAGE_SIZE): number {
  return Math.ceil(total / size);
}

/** Numéro de page canonique (« 1 », « 2 »…) ou null (→ 404). */
export function parsePageParam(raw: string, pages: number): number | null {
  if (!/^[1-9]\d{0,8}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= pages ? n : null;
}

export function pageSlice<T>(entries: T[], n: number, size = PLAYER_SITEMAP_PAGE_SIZE): T[] {
  return entries.slice((n - 1) * size, n * size);
}

export const maxDay = (days: (string | undefined)[]) =>
  days.reduce<string | undefined>((m, d) => (d && (!m || d > m) ? d : m), undefined);

export type ChangeFreq = "daily" | "weekly" | "monthly" | "yearly";
export interface UrlsetItem {
  loc: string;
  lastmod: string | undefined;
  changefreq: ChangeFreq;
  priority: string;
}

/** <urlset> générique (profils, replays, contenu) — loc échappée XML. */
export function renderUrlset(items: UrlsetItem[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...items.map((e) =>
      [
        "  <url>",
        `    <loc>${escapeXml(e.loc)}</loc>`,
        ...(e.lastmod ? [`    <lastmod>${e.lastmod}</lastmod>`] : []),
        `    <changefreq>${e.changefreq}</changefreq>`,
        `    <priority>${e.priority}</priority>`,
        "  </url>",
      ].join("\n"),
    ),
    "</urlset>",
    "",
  ].join("\n");
}

export function renderPlayersUrlset(entries: PlayerSitemapEntry[]): string {
  return renderUrlset(
    entries.map((e) => ({
      loc: playerUrl(e.name),
      lastmod: e.lastmod,
      changefreq: "weekly",
      priority: "0.4",
    })),
  );
}

/** Contenu de l'index /sitemap.xml. Ordre STABLE des fichiers (SEO 16/12) :
 *  static, content, replays-1..n, players-1..n. Une partie vide (ou D1
 *  indisponible) n'apparaît pas — son fichier répondrait 404. */
export interface SitemapIndexParts {
  staticLastmod: string | undefined;
  content?: { lastmod: string | undefined }[];
  replays?: { lastmod: string | undefined }[];
  players?: { lastmod: string | undefined }[];
}

export function renderSitemapIndex(
  parts: SitemapIndexParts,
  size = PLAYER_SITEMAP_PAGE_SIZE,
): string {
  const items: { loc: string; lastmod: string | undefined }[] = [
    { loc: `${SITE_ORIGIN}/sitemap-static.xml`, lastmod: parts.staticLastmod },
  ];
  const content = parts.content ?? [];
  if (content.length) {
    items.push({
      loc: `${SITE_ORIGIN}/sitemap-content.xml`,
      lastmod: maxDay(content.map((e) => e.lastmod)),
    });
  }
  const paged = (prefix: string, entries: { lastmod: string | undefined }[]) => {
    for (let n = 1; n <= pageCount(entries.length, size); n++) {
      items.push({
        loc: `${SITE_ORIGIN}/${prefix}-${n}.xml`,
        lastmod: maxDay(pageSlice(entries, n, size).map((e) => e.lastmod)),
      });
    }
  };
  paged("sitemap-replays", parts.replays ?? []);
  paged("sitemap-players", parts.players ?? []);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...items.map((i) =>
      [
        "  <sitemap>",
        `    <loc>${i.loc}</loc>`,
        ...(i.lastmod ? [`    <lastmod>${i.lastmod}</lastmod>`] : []),
        "  </sitemap>",
      ].join("\n"),
    ),
    "</sitemapindex>",
    "",
  ].join("\n");
}

/** lastmod de /sitemap-static.xml (écrit par scripts/generate-sitemap.ts). */
export const staticSitemapLastmod: string | undefined = (staticMeta as { lastmod?: string })
  .lastmod;

let cache: { at: number; entries: PlayerSitemapEntry[] } | null = null;

/** Réinitialise le cache — réservé aux tests. */
export function resetPlayerSitemapCacheForTests(): void {
  cache = null;
}

export async function playerSitemapEntries(now = new Date()): Promise<PlayerSitemapEntry[]> {
  if (cache && now.getTime() - cache.at < PLAYER_SITEMAP_TTL_MS) return cache.entries;
  const db = bindings().DB as unknown as D1Like;
  const { results } = await db
    .prepare(
      "SELECT player_name, MAX(started_at) AS last_played FROM replay_player_games " +
        "GROUP BY player_name HAVING COUNT(*) >= ? ORDER BY MIN(started_at), player_name",
    )
    .bind(PLAYER_SITEMAP_MIN_GAMES)
    .all<{ player_name: string; last_played: string | null }>();
  const today = now.toISOString().slice(0, 10);
  const entries = (results ?? [])
    .filter((r) => typeof r.player_name === "string" && isIndexablePlayerName(r.player_name))
    .map((r) => ({ name: r.player_name, lastmod: activityDay(r.last_played, today) }));
  cache = { at: now.getTime(), entries };
  return entries;
}

export function xmlResponse(body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": SITEMAP_CACHE_CONTROL,
      "X-Robots-Tag": "noindex",
    },
  });
}

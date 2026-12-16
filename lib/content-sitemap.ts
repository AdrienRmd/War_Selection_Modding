/** Sitemaps dynamiques du contenu publié (SEO 16/12/2026) — même modèle que
 *  lib/player-sitemap.ts (D1 en LECTURE SEULE, mémoïsation par isolate,
 *  pagination ≤ 50 000 URL, lastmod au jour ISO borné à aujourd'hui).
 *
 *  - /sitemap-replays-<n>.xml (rewrite → /api/sitemap/replays/<n>) : replays
 *    `status = 'published'`, loc /replay/<code> (URL propre, cf.
 *    lib/replay-url.ts), lastmod = created_at. Seuls les codes canoniques
 *    ([A-Za-z0-9]{11}) — ceux que /replay/<code> résout — sont déclarés.
 *    Ordre stable : created_at puis code (un nouveau replay s'ajoute en fin,
 *    les anciens ne changent pas de fichier).
 *  - /sitemap-content.xml (rewrite → /api/sitemap/content) : fiches créateurs
 *    publiées (/createurs/<id>), cartes communautaires (/maps/<id>) et mods
 *    communautaires (/mods/<id>) approuvés ET publics (lib/visibility.ts
 *    PUBLIC_SQL — une création approuvée mais privée répond 404, elle n'a
 *    rien à faire au sitemap).
 *
 *  Pas de doublon avec /sitemap-static.xml : le générateur statique ne liste
 *  plus aucune fiche de contenu D1 (scripts/generate-sitemap.ts). */
import { bindings } from "@/lib/atlas-server";
import { PUBLIC_SQL } from "@/lib/visibility";
import { replayCanonicalUrl, isCanonicalReplayCode } from "@/lib/replay-url";
import {
  activityDay,
  maxDay,
  PLAYER_SITEMAP_PAGE_SIZE,
  PLAYER_SITEMAP_TTL_MS,
  renderUrlset,
  SITE_ORIGIN,
  XML_INVALID,
  type D1Like,
  type UrlsetItem,
} from "@/lib/player-sitemap";

export const REPLAY_SITEMAP_PAGE_SIZE = PLAYER_SITEMAP_PAGE_SIZE;
export const CONTENT_SITEMAP_TTL_MS = PLAYER_SITEMAP_TTL_MS;

export interface ReplaySitemapEntry {
  code: string;
  lastmod: string | undefined;
}

export type ContentKind = "creator" | "map" | "mod";
export interface ContentSitemapEntry {
  kind: ContentKind;
  id: string;
  lastmod: string | undefined;
}

const db = () => bindings().DB as unknown as D1Like;
const todayOf = (now: Date) => now.toISOString().slice(0, 10);

/** Identifiant utilisable tel quel dans /<section>/<encodeURIComponent(id)>. */
export const isIndexableId = (id: unknown): id is string =>
  typeof id === "string" &&
  id.length > 0 &&
  id.length <= 200 &&
  id === id.trim() &&
  id !== "." &&
  id !== ".." &&
  !XML_INVALID.test(id);

/** Mémoïsation par isolate (une lecture D1 par fenêtre, comme les profils). */
function memo<T>(load: (now: Date) => Promise<T>) {
  let cache: { at: number; value: T } | null = null;
  return {
    async get(now = new Date()): Promise<T> {
      if (cache && now.getTime() - cache.at < CONTENT_SITEMAP_TTL_MS) return cache.value;
      const value = await load(now);
      cache = { at: now.getTime(), value };
      return value;
    },
    reset() {
      cache = null;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Replays                                                             */
/* ------------------------------------------------------------------ */

export const REPLAY_SITEMAP_SQL =
  "SELECT code, created_at FROM replays WHERE status = 'published' ORDER BY created_at, code";

const replays = memo(async (now) => {
  const { results } = await db()
    .prepare(REPLAY_SITEMAP_SQL)
    .bind()
    .all<{ code: string; created_at: string | null }>();
  const today = todayOf(now);
  const seen = new Set<string>();
  const out: ReplaySitemapEntry[] = [];
  for (const r of results ?? []) {
    if (!isCanonicalReplayCode(r.code) || seen.has(r.code)) continue;
    seen.add(r.code);
    out.push({ code: r.code, lastmod: activityDay(r.created_at, today) });
  }
  return out;
});

export const replaySitemapEntries = (now?: Date) => replays.get(now);

export function renderReplaysUrlset(entries: ReplaySitemapEntry[]): string {
  return renderUrlset(
    entries.map((e) => ({
      loc: replayCanonicalUrl(e.code),
      lastmod: e.lastmod,
      changefreq: "monthly",
      priority: "0.3",
    })),
  );
}

/* ------------------------------------------------------------------ */
/* Créateurs, cartes, mods                                             */
/* ------------------------------------------------------------------ */

export const CONTENT_SITEMAP_SQL = {
  creator:
    "SELECT id, COALESCE(updated_at, moderated_at, created_at) AS lastmod FROM creators " +
    "WHERE status = 'published' ORDER BY created_at, id",
  map:
    "SELECT id, created_at, reviewed_at AS updated_at FROM maps " +
    `WHERE ${PUBLIC_SQL} ORDER BY created_at, id`,
  mod:
    "SELECT id, created_at, updated_at FROM community_mods " +
    `WHERE ${PUBLIC_SQL} ORDER BY created_at, id`,
} as const;

const content = memo(async (now) => {
  const today = todayOf(now);
  const [creators, maps, mods] = await Promise.all([
    db().prepare(CONTENT_SITEMAP_SQL.creator).bind().all<{ id: string; lastmod: string | null }>(),
    db()
      .prepare(CONTENT_SITEMAP_SQL.map)
      .bind()
      .all<{ id: string; created_at: string | null; updated_at: string | null }>(),
    db()
      .prepare(CONTENT_SITEMAP_SQL.mod)
      .bind()
      .all<{ id: string; created_at: string | null; updated_at: string | null }>(),
  ]);
  const out: ContentSitemapEntry[] = [];
  for (const r of creators.results ?? []) {
    if (isIndexableId(r.id))
      out.push({ kind: "creator", id: r.id, lastmod: activityDay(r.lastmod, today) });
  }
  const created = (kind: "map" | "mod", rows: typeof maps.results) => {
    for (const r of rows ?? []) {
      if (!isIndexableId(r.id)) continue;
      out.push({
        kind,
        id: r.id,
        lastmod: maxDay([activityDay(r.created_at, today), activityDay(r.updated_at, today)]),
      });
    }
  };
  created("map", maps.results);
  created("mod", mods.results);
  return out;
});

export const contentSitemapEntries = (now?: Date) => content.get(now);

const SECTION: Record<ContentKind, { path: string; changefreq: UrlsetItem["changefreq"] }> = {
  creator: { path: "createurs", changefreq: "weekly" },
  map: { path: "maps", changefreq: "monthly" },
  mod: { path: "mods", changefreq: "monthly" },
};

export const contentUrl = (e: Pick<ContentSitemapEntry, "kind" | "id">) =>
  `${SITE_ORIGIN}/${SECTION[e.kind].path}/${encodeURIComponent(e.id)}`;

export function renderContentUrlset(entries: ContentSitemapEntry[]): string {
  return renderUrlset(
    entries.map((e) => ({
      loc: contentUrl(e),
      lastmod: e.lastmod,
      changefreq: SECTION[e.kind].changefreq,
      priority: "0.5",
    })),
  );
}

/** Réinitialise les caches — réservé aux tests. */
export function resetContentSitemapCachesForTests(): void {
  replays.reset();
  content.reset();
}

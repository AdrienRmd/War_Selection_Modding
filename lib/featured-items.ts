/* « À la une » des cartes et mods (mission 10/12/2026, migration 0026).
 *
 * Réplique le système des créateurs (creators.featured_rank, 0022 —
 * lib/creators-server.ts setCreatorFeatured) dans une table dédiée
 * featured_items(target_type, target_id, rank) : les 23 mods de base vivent
 * dans le code (seedMods) et n'ont pas de ligne en base.
 *
 * Actions admin : feature (ajout en fin de bloc, idempotent), unfeature,
 * up / down (permutation avec le voisin, rangs renumérotés 1..n).
 * Cibles éligibles à la MISE à la une : contenu public (approuvé + public,
 * même règle que les votes). Retirer reste toujours possible (ligne
 * orpheline d'une carte dépubliée). Les lectures publiques partent toujours
 * des contenus visibles : une ligne orpheline n'affiche rien.
 *
 * Indépendant de l'ancien featured_maps (fiche éditoriale Stalingrad,
 * lib/featured-server.ts) : aucune table existante n'est modifiée. */
import { bindings, HttpError } from "@/lib/atlas-server";
import { rawMod } from "@/lib/mod-server";
import { PUBLIC_SQL, isPublicCreation } from "@/lib/visibility";

export const FEATURED_KINDS = ["map", "mod"] as const;
export type FeaturedKind = (typeof FEATURED_KINDS)[number];
export type FeaturedItemAction = "feature" | "unfeature" | "up" | "down";
export const FEATURED_ITEM_ACTIONS: readonly FeaturedItemAction[] = [
  "feature",
  "unfeature",
  "up",
  "down",
];

export function isFeaturedKind(value: unknown): value is FeaturedKind {
  return typeof value === "string" && (FEATURED_KINDS as readonly string[]).includes(value);
}

/** Identifiants : UUID (cartes), slugs/ids de mods (« ground-balance »,
 *  « local_seed_… ») — même grammaire que les votes. */
const ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export function isFeaturedItemId(value: unknown): value is string {
  return typeof value === "string" && ITEM_ID.test(value);
}

/** Rangs « À la une » d'un type, ordre d'affichage (1 = premier). */
export async function featuredItemRanks(
  kind: FeaturedKind,
): Promise<Array<{ id: string; rank: number }>> {
  const r = await bindings()
    .DB.prepare(
      "SELECT target_id AS id, rank FROM featured_items WHERE target_type = ? ORDER BY rank ASC, featured_at ASC, target_id ASC",
    )
    .bind(kind)
    .all<{ id: string; rank: number }>();
  return r.results.map((row) => ({ id: row.id, rank: Number(row.rank) }));
}

/** Rangs sous forme de Map, tolérant aux pannes (table absente avant 0026,
 *  base indisponible) : une liste publique ne casse jamais pour la une. */
export async function featuredItemRankMap(kind: FeaturedKind): Promise<Map<string, number>> {
  try {
    return new Map((await featuredItemRanks(kind)).map((f) => [f.id, f.rank]));
  } catch {
    return new Map();
  }
}

/** Tri stable : contenus à la une d'abord (rang croissant), puis l'ordre
 *  d'origine inchangé. Pur (testable sans base). */
export function orderFeaturedFirst<T extends { id: string }>(
  items: readonly T[],
  ranks: ReadonlyMap<string, number>,
): T[] {
  return items
    .map((item, index) => ({ item, index, rank: ranks.get(item.id) }))
    .sort((a, b) => {
      if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank || a.index - b.index;
      if (a.rank !== undefined) return -1;
      if (b.rank !== undefined) return 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

/** Ajoute `featured_rank` (null = pas à la une) à chaque élément. */
export function withFeaturedRank<T extends { id: string }>(
  items: readonly T[],
  ranks: ReadonlyMap<string, number>,
): Array<T & { featured_rank: number | null }> {
  return items.map((item) => ({ ...item, featured_rank: ranks.get(item.id) ?? null }));
}

async function isPublicTarget(kind: FeaturedKind, id: string): Promise<boolean> {
  if (kind === "map") {
    const row = await bindings()
      .DB.prepare(`SELECT 1 AS ok FROM maps WHERE id = ? AND ${PUBLIC_SQL}`)
      .bind(id)
      .first<{ ok: number }>();
    return !!row;
  }
  return isPublicCreation(await rawMod(id));
}

export async function setItemFeatured(
  kind: FeaturedKind,
  id: string,
  action: FeaturedItemAction,
  adminId: string | null,
): Promise<Array<{ id: string; rank: number }>> {
  const db = bindings().DB;
  const current = await db
    .prepare("SELECT rank FROM featured_items WHERE target_type = ? AND target_id = ?")
    .bind(kind, id)
    .first<{ rank: number }>();
  if (action === "feature") {
    if (!current) {
      if (!(await isPublicTarget(kind, id)))
        throw new HttpError(404, "内容不存在或未公开。 / Content not found or not public.");
      await db
        .prepare(
          "INSERT INTO featured_items (target_type, target_id, rank, featured_at, featured_by) VALUES (?, ?, (SELECT COALESCE(MAX(rank), 0) + 1 FROM featured_items WHERE target_type = ?), ?, ?) ON CONFLICT(target_type, target_id) DO NOTHING",
        )
        .bind(kind, id, kind, new Date().toISOString(), adminId)
        .run();
    }
  } else if (action === "unfeature") {
    await db
      .prepare("DELETE FROM featured_items WHERE target_type = ? AND target_id = ?")
      .bind(kind, id)
      .run();
  } else {
    if (!current) throw new HttpError(400, "该内容未置顶。 / This item is not featured.");
    const ranks = await featuredItemRanks(kind);
    const index = ranks.findIndex((r) => r.id === id);
    const j = action === "up" ? index - 1 : index + 1;
    if (index >= 0 && ranks[j]) {
      // Renumérotation 1..n puis permutation : tolère doublons et trous.
      const order = ranks.map((r) => r.id);
      [order[index], order[j]] = [order[j], order[index]];
      await db.batch(
        order.map((tid, i) =>
          db
            .prepare("UPDATE featured_items SET rank = ? WHERE target_type = ? AND target_id = ?")
            .bind(i + 1, kind, tid),
        ),
      );
    }
  }
  return featuredItemRanks(kind);
}

/* ------------------------------------------------------------------ */
/* Vitrine publique (mission 12/12/2026)                               */

/** Entrée de la vitrine « À la une » de /maps : contenu mis en avant par
 *  l'admin (carte ou mod), prêt au rendu (titre/résumé bilingues, couverture
 *  pour les cartes). Le libellé localisé se fait au rendu (pickContent +
 *  translate) : cette structure reste sérialisable et sans dépendance. */
export interface FeaturedShowcaseEntry {
  kind: FeaturedKind;
  id: string;
  rank: number;
  title: string;
  titleEn: string | null;
  summary: string;
  summaryEn: string | null;
  /** Couverture servie par /api/atlas/files/<id>?type=cover (cartes). */
  hasCover: boolean;
  /** Créateur affiché (cartes : maps.author ; mods : body.author) — texte
   *  d'auteur brut, jamais traduit ; "" si absent (ligne masquée au rendu). */
  author: string;
  /** Badge « créateur vérifié » (cartes : maps.author_verified ; les mods
   *  n'ont pas de vérification → toujours false). */
  authorVerified: boolean;
}

/** Vitrine « À la une — Sélection de l'équipe du site » (bloc /maps) :
 *  items mis en avant via FeaturedControl, LIGNES ORPHINES IGNORÉES (contenu
 *  devenu privé, retiré ou supprimé — la vitrine part toujours du visible).
 *  Ordre admin : le rang 0026 est défini PAR TYPE ; la vitrine groupe donc
 *  les cartes puis les mods, chacune strictement dans l'ordre de ses rangs.
 *  Tolérant aux pannes (table absente avant 0026, D1 indisponible) : liste
 *  vide — la page reste servie, la section disparaît (repli propre). */
export async function featuredShowcase(): Promise<FeaturedShowcaseEntry[]> {
  try {
    const DB = bindings().DB;
    const [mapRanks, modRanks] = await Promise.all([
      featuredItemRanks("map"),
      featuredItemRanks("mod"),
    ]);
    const out: FeaturedShowcaseEntry[] = [];
    // Cartes : UNE requête bornée (IN découpé) sur le contenu public —
    // jamais une requête par item.
    if (mapRanks.length) {
      const ids = mapRanks.map((r) => r.id);
      type MapRow = {
        id: string;
        title: string;
        summary: string;
        cover_key: string | null;
        author: string | null;
        author_verified: number | null;
      };
      const rows = new Map<string, MapRow>();
      for (let i = 0; i < ids.length; i += 90) {
        const chunk = ids.slice(i, i + 90);
        const r = await DB.prepare(
          `SELECT id, title, summary, cover_key, author, author_verified FROM maps WHERE ${PUBLIC_SQL} AND id IN (${chunk.map(() => "?").join(",")})`,
        )
          .bind(...chunk)
          .all<MapRow>();
        for (const row of r.results ?? []) rows.set(row.id, row);
      }
      for (const { id, rank } of mapRanks) {
        const row = rows.get(id);
        if (!row) continue; // ligne orpheline : ignorée
        out.push({
          kind: "map",
          id,
          rank,
          title: row.title,
          titleEn: null,
          summary: row.summary,
          summaryEn: null,
          hasCover: !!row.cover_key,
          author: typeof row.author === "string" ? row.author.trim() : "",
          authorVerified: !!row.author_verified,
        });
      }
    }
    // Mods (seeds du code + community_mods) : lecture un à un (faible
    // volumétrie admin-curée), même garde de visibilité que les votes.
    for (const { id, rank } of modRanks) {
      const mod = await rawMod(id);
      if (!mod || !isPublicCreation(mod)) continue; // ligne orpheline : ignorée
      const body = JSON.parse(mod.body) as {
        title?: string;
        title_en?: string;
        summary?: string;
        summary_en?: string;
        author?: string;
      };
      out.push({
        kind: "mod",
        id,
        rank,
        title: typeof body.title === "string" ? body.title : id,
        titleEn: typeof body.title_en === "string" ? body.title_en : null,
        summary: typeof body.summary === "string" ? body.summary : "",
        summaryEn: typeof body.summary_en === "string" ? body.summary_en : null,
        hasCover: false,
        // Auteur des mods : champ du corps JSON (pas de colonne dédiée).
        author: typeof body.author === "string" ? body.author.trim() : "",
        authorVerified: false,
      });
    }
    return out;
  } catch {
    return [];
  }
}

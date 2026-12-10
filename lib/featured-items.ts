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

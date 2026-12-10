/* Votes communautaires (mission 09/12/2026, migration 0022).
 *
 * Un vote = (target_type, target_id, user_id) — UNIQUE en base, donc
 * l'idempotence est portée par la contrainte : PUT = INSERT … ON CONFLICT DO
 * NOTHING, DELETE = DELETE simple ; aucun 409 sur double-clic.
 *
 * Cibles votables (revérifiées côté serveur à chaque PUT) :
 *  - creator : creators.status = 'published' ;
 *  - map     : maps.status = 'approved' ET visibility = 'public' (0024),
 *              OU carte de la collection publique du curateur (seed /
 *              featured_maps, visibility ≠ 'hidden' — mission 12/12/2026) :
 *              pas de compte propriétaire, donc jamais de refus « pour
 *              soi-même » sur ces fiches ;
 *  - mod     : rawMod(id).status = 'approved' — les 23 mods de base vivent
 *              dans le code (seedMods), une ligne community_mods masque son
 *              seed (même règle de visibilité que /mods/[id]).
 * Vote pour SOI-MÊME refusé (creators.user_id / maps.owner_id /
 * community_mods.owner_id == votant → 403).
 *
 * Agrégats : jamais une requête par cible. Une page = au plus 2 requêtes
 * (compteurs GROUP BY + état « déjà voté » du lecteur), fusionnées en JS.
 * La liste des votants n'est JAMAIS exposée : seules sortent des sommes et le
 * booléen du lecteur lui-même. Votes orphelins tolérés : les lectures partent
 * toujours des cibles visibles et ne font que consulter la Map des compteurs. */
import { bindings } from "@/lib/atlas-server";
import { rawMod } from "@/lib/mod-server";
import { PUBLIC_SQL, isPublicCreation } from "@/lib/visibility";
import { collectedMap } from "@/lib/collection-server";

export const VOTE_TARGETS = ["creator", "map", "mod"] as const;
export type VoteTarget = (typeof VOTE_TARGETS)[number];

export function isVoteTarget(value: unknown): value is VoteTarget {
  return typeof value === "string" && (VOTE_TARGETS as readonly string[]).includes(value);
}

/** Identifiants acceptés : UUID (créateurs, cartes soumises), slugs de mods
 *  (« ground-balance »), ids de seeds (« local_seed_… »). Borné à 80. */
const VOTE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export function isVoteId(value: unknown): value is string {
  return typeof value === "string" && VOTE_ID.test(value);
}

/** Rate-limit léger par compte (table auth_attempts, patron lib/deletion.ts) :
 *  30 actions (PUT/DELETE confondus, réussies ou non) par minute. */
export const VOTE_BUDGET = { limit: 30, windowMs: 60 * 1000 };
export function voteAttemptKey(userId: string): string {
  return `vote:${userId.slice(0, 64)}`;
}

/** Cible visible + propriétaire (pour le refus du vote pour soi-même).
 *  null = cible inexistante ou non visible (→ 404). */
export async function voteTarget(
  type: VoteTarget,
  id: string,
): Promise<{ ownerId: string | null } | null> {
  const DB = bindings().DB;
  if (type === "creator") {
    const row = await DB.prepare("SELECT user_id FROM creators WHERE id = ? AND status = 'published'")
      .bind(id)
      .first<{ user_id: string | null }>();
    return row ? { ownerId: row.user_id ?? null } : null;
  }
  if (type === "map") {
    const row = await DB.prepare(`SELECT owner_id FROM maps WHERE id = ? AND ${PUBLIC_SQL}`)
      .bind(id)
      .first<{ owner_id: string | null }>();
    if (row) return { ownerId: row.owner_id ?? null };
    // Collection publique (fiches « code de partage » du curateur) : sans
    // compte propriétaire — le vote y est toujours « d'autrui ». Repli
    // silencieux si la lecture de la collection échoue (cible → 404).
    const collected = await collectedMap(id).catch(() => null);
    return collected && collected.visibility !== "hidden" ? { ownerId: null } : null;
  }
  const mod = await rawMod(id);
  return isPublicCreation(mod) ? { ownerId: mod!.owner_id ?? null } : null;
}

export async function voteCount(type: VoteTarget, id: string): Promise<number> {
  const row = await bindings()
    .DB.prepare("SELECT COUNT(*) AS n FROM votes WHERE target_type = ? AND target_id = ?")
    .bind(type, id)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export async function hasVoted(type: VoteTarget, id: string, userId: string): Promise<boolean> {
  const row = await bindings()
    .DB.prepare("SELECT 1 AS ok FROM votes WHERE target_type = ? AND target_id = ? AND user_id = ?")
    .bind(type, id, userId)
    .first<{ ok: number }>();
  return !!row;
}

/** PUT idempotent : un second appel est un no-op (jamais de 409). */
export async function castVote(type: VoteTarget, id: string, userId: string): Promise<void> {
  await bindings()
    .DB.prepare(
      "INSERT INTO votes (id, target_type, target_id, user_id, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(target_type, target_id, user_id) DO NOTHING",
    )
    .bind(crypto.randomUUID(), type, id, userId, new Date().toISOString())
    .run();
}

/** DELETE idempotent : retirer un vote absent est un no-op. */
export async function removeVote(type: VoteTarget, id: string, userId: string): Promise<void> {
  await bindings()
    .DB.prepare("DELETE FROM votes WHERE target_type = ? AND target_id = ? AND user_id = ?")
    .bind(type, id, userId)
    .run();
}

export interface VoteSummary {
  counts: Map<string, number>;
  voted: Set<string>;
}

// D1 plafonne les paramètres liés par requête (100) : marge pour le type.
const IN_CHUNK = 90;

/** Agrégat d'une page : AU PLUS 2 requêtes (hors découpage IN au-delà de 90
 *  ids) — compteurs GROUP BY + ids votés par le lecteur.
 *  `ids` absent = tous les compteurs du type (annuaire /createurs, /mods) ;
 *  `ids` fourni = restreint à la page (listing paginé des cartes).
 *  Tolérant aux pannes : une erreur (table absente avant migration, D1
 *  indisponible) rend un résumé vide — la page reste servie, sans votes. */
export async function voteSummary(
  type: VoteTarget,
  viewerId: string | null | undefined,
  ids?: string[],
): Promise<VoteSummary> {
  const counts = new Map<string, number>();
  const voted = new Set<string>();
  if (ids && !ids.length) return { counts, voted };
  try {
    const DB = bindings().DB;
    const countRows = async () => {
      if (!ids) {
        const r = await DB.prepare(
          "SELECT target_id, COUNT(*) AS n FROM votes WHERE target_type = ? GROUP BY target_id",
        )
          .bind(type)
          .all<{ target_id: string; n: number }>();
        return r.results ?? [];
      }
      const out: Array<{ target_id: string; n: number }> = [];
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const chunk = ids.slice(i, i + IN_CHUNK);
        const r = await DB.prepare(
          `SELECT target_id, COUNT(*) AS n FROM votes WHERE target_type = ? AND target_id IN (${chunk.map(() => "?").join(",")}) GROUP BY target_id`,
        )
          .bind(type, ...chunk)
          .all<{ target_id: string; n: number }>();
        out.push(...(r.results ?? []));
      }
      return out;
    };
    const votedRows = async () => {
      if (!viewerId) return [];
      const r = await DB.prepare("SELECT target_id FROM votes WHERE user_id = ? AND target_type = ?")
        .bind(viewerId, type)
        .all<{ target_id: string }>();
      return r.results ?? [];
    };
    const [c, v] = await Promise.all([countRows(), votedRows()]);
    for (const row of c) counts.set(row.target_id, Number(row.n) || 0);
    for (const row of v) voted.add(row.target_id);
  } catch (e) {
    console.error("Vote summary unavailable", e instanceof Error ? e.message : "unknown");
    counts.clear();
    voted.clear();
  }
  return { counts, voted };
}

/** Fusionne un résumé dans des entrées (votes + voted du lecteur). */
export function withVotes<T extends { id: string }>(
  items: T[],
  summary: VoteSummary,
): Array<T & { votes: number; voted: boolean }> {
  return items.map((item) => ({
    ...item,
    votes: summary.counts.get(item.id) ?? 0,
    voted: summary.voted.has(item.id),
  }));
}

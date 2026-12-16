/** Favoris joueurs + liaison compte ↔ joueur — accès D1 (migration 0033).
 *  Toutes les fonctions prennent l'userId DE LA SESSION (jamais une donnée
 *  client) : un compte ne lit/modifie que ses propres lignes. Aucune
 *  fonction n'énumère les favoris ou liaisons d'autrui.
 *  Tables absentes (0033 pas encore appliquée) : lectures ⇒ vide/null,
 *  écritures ⇒ MigrationPendingError (route ⇒ 503). */
import { bindings } from "@/lib/atlas-server";
import {
  FAVORITES_MAX,
  PLAYER_SEARCH_LIMIT,
  escapeLike,
  sanitizeNames,
  type PlayerRef,
} from "@/lib/player-favorites";

export class MigrationPendingError extends Error {}

const missingTable = (e: unknown) =>
  e instanceof Error && /no such table: user_player_(links|favorites)/.test(e.message);

async function guardWrite<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (missingTable(e)) throw new MigrationPendingError("0033 not applied");
    throw e;
  }
}
async function guardRead<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (missingTable(e)) return fallback;
    throw e;
  }
}

type Row = { player_name: string; games: number | null; xp: number | null };
const toRef = (r: Row): PlayerRef => ({ name: r.player_name, games: r.games, xp: r.xp });

/** Recherche dans les 38 k joueurs du registre (player_career, une ligne
 *  par joueur) : nom exact d'abord, puis préfixe, puis parties jouées. */
export async function searchPlayers(query: string): Promise<PlayerRef[]> {
  if (!query) return [];
  const escaped = escapeLike(query);
  const r = await bindings()
    .DB.prepare(
      "SELECT player_name, games, xp FROM player_career WHERE player_name LIKE ? ESCAPE '\\' ORDER BY (player_name = ?) DESC, (player_name LIKE ? ESCAPE '\\') DESC, games DESC, player_name ASC LIMIT ?",
    )
    .bind(`%${escaped}%`, query, `${escaped}%`, PLAYER_SEARCH_LIMIT)
    .all<Row>();
  return r.results.map(toRef);
}

/** Joueur existant (égalité EXACTE du nom) ou null. */
export async function findPlayer(name: string): Promise<PlayerRef | null> {
  const r = await bindings()
    .DB.prepare("SELECT player_name, games, xp FROM player_career WHERE player_name = ?")
    .bind(name)
    .first<Row>();
  return r ? toRef(r) : null;
}

/* ---------------------------- liaison ---------------------------- */

export async function linkedPlayer(userId: string): Promise<PlayerRef | null> {
  return guardRead(async () => {
    const r = await bindings()
      .DB.prepare(
        "SELECT l.player_name AS player_name, c.games AS games, c.xp AS xp FROM user_player_links l LEFT JOIN player_career c ON c.player_name = l.player_name WHERE l.user_id = ?",
      )
      .bind(userId)
      .first<Row>();
    return r ? toRef(r) : null;
  }, null);
}

/** Lie (ou remplace la liaison de) le compte au joueur `name` (déjà validé
 *  et dont l'existence a été vérifiée par l'appelant). */
export async function setLinkedPlayer(userId: string, name: string): Promise<void> {
  await guardWrite(() =>
    bindings()
      .DB.prepare(
        "INSERT INTO user_player_links (user_id, player_name, created_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET player_name = excluded.player_name, created_at = excluded.created_at",
      )
      .bind(userId, name, Date.now())
      .run(),
  );
}

export async function unlinkPlayer(userId: string): Promise<void> {
  await guardWrite(() =>
    bindings().DB.prepare("DELETE FROM user_player_links WHERE user_id = ?").bind(userId).run(),
  );
}

/* ---------------------------- favoris ---------------------------- */

/** Favoris du compte, plus récents d'abord (compteurs publics joints). */
export async function listFavorites(userId: string): Promise<PlayerRef[]> {
  return guardRead(async () => {
    const r = await bindings()
      .DB.prepare(
        "SELECT f.player_name AS player_name, c.games AS games, c.xp AS xp FROM user_player_favorites f LEFT JOIN player_career c ON c.player_name = f.player_name WHERE f.user_id = ? ORDER BY f.created_at DESC, f.player_name ASC LIMIT ?",
      )
      .bind(userId, FAVORITES_MAX)
      .all<Row>();
    return r.results.map(toRef);
  }, []);
}

export type AddResult = "added" | "exists" | "full";

export async function addFavorite(userId: string, name: string): Promise<AddResult> {
  return guardWrite(async () => {
    const { DB } = bindings();
    const count = await DB.prepare(
      "SELECT COUNT(*) AS n, SUM(player_name = ?) AS mine FROM user_player_favorites WHERE user_id = ?",
    )
      .bind(name, userId)
      .first<{ n: number; mine: number | null }>();
    if ((count?.mine ?? 0) > 0) return "exists";
    if ((count?.n ?? 0) >= FAVORITES_MAX) return "full";
    const r = await DB.prepare(
      "INSERT OR IGNORE INTO user_player_favorites (user_id, player_name, created_at) VALUES (?, ?, ?)",
    )
      .bind(userId, name, Date.now())
      .run();
    return r.meta.changes === 1 ? "added" : "exists";
  });
}

export async function removeFavorite(userId: string, name: string): Promise<boolean> {
  return guardWrite(async () => {
    const r = await bindings()
      .DB.prepare("DELETE FROM user_player_favorites WHERE user_id = ? AND player_name = ?")
      .bind(userId, name)
      .run();
    return r.meta.changes > 0;
  });
}

/** Noms (parmi `names`) présents dans le registre — une requête IN bornée. */
async function existingPlayers(names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  const found = new Set<string>();
  // Lots de 50 paramètres (marge sous la limite D1 de 100 variables).
  for (let i = 0; i < names.length; i += 50) {
    const chunk = names.slice(i, i + 50);
    const r = await bindings()
      .DB.prepare(
        `SELECT player_name FROM player_career WHERE player_name IN (${chunk.map(() => "?").join(", ")})`,
      )
      .bind(...chunk)
      .all<{ player_name: string }>();
    for (const row of r.results) found.add(row.player_name);
  }
  return found;
}

/** Migration douce localStorage → compte : ajoute les noms inconnus du
 *  compte (existants dans le registre), sans doublon, dans la limite du
 *  plafond. Le serveur prime : rien n'est retiré. Retourne la liste finale. */
export async function importFavorites(
  userId: string,
  raw: unknown,
): Promise<{ imported: number; items: PlayerRef[] }> {
  const names = sanitizeNames(raw);
  return guardWrite(async () => {
    const { DB } = bindings();
    const current = await DB.prepare(
      "SELECT player_name FROM user_player_favorites WHERE user_id = ?",
    )
      .bind(userId)
      .all<{ player_name: string }>();
    const known = new Set(current.results.map((r) => r.player_name));
    const room = Math.max(0, FAVORITES_MAX - known.size);
    const fresh = names.filter((n) => !known.has(n));
    const existing = await existingPlayers(fresh);
    const toInsert = fresh.filter((n) => existing.has(n)).slice(0, room);
    if (toInsert.length > 0) {
      const now = Date.now();
      // Ordre local conservé (le premier de la liste locale = le plus récent).
      await DB.batch(
        toInsert.map((n, i) =>
          DB.prepare(
            "INSERT OR IGNORE INTO user_player_favorites (user_id, player_name, created_at) VALUES (?, ?, ?)",
          ).bind(userId, n, now - i),
        ),
      );
    }
    return { imported: toInsert.length, items: await listFavorites(userId) };
  });
}

/** Purge RGPD à la suppression du compte (best effort : la cascade FK
 *  couvre déjà ; tables absentes ⇒ rien à purger). */
export async function purgePlayerFavoritesOf(userId: string): Promise<void> {
  const { DB } = bindings();
  await guardRead(
    () =>
      DB.batch([
        DB.prepare("DELETE FROM user_player_links WHERE user_id = ?").bind(userId),
        DB.prepare("DELETE FROM user_player_favorites WHERE user_id = ?").bind(userId),
      ]),
    [],
  );
}

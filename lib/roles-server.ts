/** Rôles des comptes — accès D1 (migration 0031). Les décisions
 *  d'autorisation vivent dans lib/roles.ts (pures, testées) ; ce module ne
 *  fait que lire/écrire. */
import { adminEmails, bindings } from "@/lib/atlas-server";
import {
  assignableRoles,
  escapeLike,
  isEnvFounder,
  normalizeRole,
  type PlayerSort,
  type Role,
  type RoleActor,
  type RoleTarget,
} from "@/lib/roles";

export const PLAYERS_LIMIT = 200;

export type PlayerRow = {
  id: string;
  displayName: string;
  email: string;
  createdAt: number;
  /** 0038 : dernier login / dernière activité (epoch ms, NULL = inconnu ;
   *  toujours NULL tant que la migration n'est pas appliquée). Affichage :
   *  lastConnectionAt() de lib/roles.ts. */
  lastLoginAt: number | null;
  lastSeenAt: number | null;
  /** pp (users.avatar_key, 0006) présente ⇒ servie par
   *  GET /api/admin/users/<id>/avatar ; sinon initiales. */
  hasAvatar: boolean;
  /** Rôle effectif (ADMIN_EMAILS ⇒ founder). */
  role: Role;
  envFounder: boolean;
  /** Rôles attribuables par l'acteur courant (vide ⇒ non gérable). */
  assignable: Role[];
};

export class RolesUnavailableError extends Error {}

function missingRoleSchema(e: unknown): boolean {
  return (
    e instanceof Error &&
    ((/no such column/i.test(e.message) && /role/i.test(e.message)) || /no such table: user_role_events/i.test(e.message))
  );
}

type UserRoleRow = {
  id: string;
  display_name: string;
  email: string;
  created_at: number;
  role: string | null;
};
type PlayerListRow = UserRoleRow & {
  last_login_at?: number | null;
  last_seen_at?: number | null;
  avatar_key?: string | null;
};

/** Colonnes 0038 absentes (migration non appliquée) : repli sur la liste
 *  sans dernière connexion plutôt qu'une page en erreur. */
function missingLastConnection(e: unknown): boolean {
  return e instanceof Error && /no such column/i.test(e.message) && /last_(login|seen)_at/i.test(e.message);
}

/** ORDER BY de la liste. Tri « dernière connexion » : COALESCE(last_seen,
 *  last_login) — même règle que l'affichage —, comptes sans date toujours en
 *  fin de liste, pseudo puis id en départage déterministe. */
export function playersOrderBy(sort: PlayerSort, withLastConnection: boolean): string {
  if (withLastConnection && (sort === "seen_desc" || sort === "seen_asc")) {
    const seen = "COALESCE(last_seen_at, last_login_at)";
    const dir = sort === "seen_desc" ? "DESC" : "ASC";
    return `${seen} IS NULL ASC, ${seen} ${dir}, display_name COLLATE NOCASE ASC, id ASC`;
  }
  const dir = sort === "name_desc" ? "DESC" : "ASC";
  return `display_name COLLATE NOCASE ${dir}, id ${dir}`;
}

/** `raw` = valeur exacte en base : sert de condition d'écriture (une valeur
 *  hors des 4 rôles, normalisée en member, reste remplaçable). */
type StoredTarget = RoleTarget & { raw: string };

function toTarget(row: UserRoleRow, emails: readonly string[]): StoredTarget {
  const envFounder = isEnvFounder(row.email, emails);
  const stored = normalizeRole(row.role);
  return { id: row.id, role: envFounder ? "founder" : stored, envFounder, raw: row.role ?? "" };
}

/** Liste des comptes (LIMIT 200) : recherche LIKE échappée sur pseudo/email,
 *  tri par pseudo (insensible à la casse) ou par dernière connexion (0038),
 *  id en départage déterministe. */
export async function listPlayers(
  actor: RoleActor,
  { q, sort }: { q: string; sort: PlayerSort },
): Promise<{ items: PlayerRow[]; limit: number; truncated: boolean }> {
  const DB = bindings().DB;
  const emails = adminEmails();
  const where = q ? "WHERE display_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'" : "";
  const pattern = `%${escapeLike(q)}%`;
  const select = (withLast: boolean) =>
    `SELECT id, display_name, email, created_at, role, avatar_key${
      withLast ? ", last_login_at, last_seen_at" : ""
    } FROM users ${where} ORDER BY ${playersOrderBy(sort, withLast)} LIMIT ?`;
  const run = async (withLast: boolean) => {
    const stmt = DB.prepare(select(withLast));
    const bound = q ? stmt.bind(pattern, pattern, PLAYERS_LIMIT + 1) : stmt.bind(PLAYERS_LIMIT + 1);
    return (await bound.all<PlayerListRow>()).results;
  };
  let rows: PlayerListRow[];
  try {
    try {
      rows = await run(true);
    } catch (e) {
      if (!missingLastConnection(e)) throw e;
      rows = await run(false);
    }
  } catch (e) {
    if (missingRoleSchema(e)) throw new RolesUnavailableError("role column missing");
    throw e;
  }
  const truncated = rows.length > PLAYERS_LIMIT;
  return {
    truncated,
    limit: PLAYERS_LIMIT,
    items: rows.slice(0, PLAYERS_LIMIT).map((row) => {
      const target = toTarget(row, emails);
      return {
        id: row.id,
        displayName: row.display_name,
        email: row.email,
        createdAt: Number(row.created_at),
        lastLoginAt: row.last_login_at == null ? null : Number(row.last_login_at),
        lastSeenAt: row.last_seen_at == null ? null : Number(row.last_seen_at),
        hasAvatar: row.avatar_key != null,
        role: target.role,
        envFounder: target.envFounder,
        assignable: assignableRoles(actor, target),
      };
    }),
  };
}

/** Cible d'un changement de rôle (null = compte inexistant). */
export async function roleTarget(id: string): Promise<StoredTarget | null> {
  try {
    const row = await bindings()
      .DB.prepare("SELECT id, display_name, email, created_at, role FROM users WHERE id = ?")
      .bind(id)
      .first<UserRoleRow>();
    return row ? toTarget(row, adminEmails()) : null;
  } catch (e) {
    if (missingRoleSchema(e)) throw new RolesUnavailableError("role column missing");
    throw e;
  }
}

/** Écriture conditionnelle + audit, ATOMIQUES (batch D1 = transaction) :
 *  l'audit et l'UPDATE portent la même condition `role = <ancien>` — un
 *  changement concurrent (l'ancien rôle a bougé entre la lecture et
 *  l'écriture) n'écrit ni rôle ni journal ⇒ false (409 côté route). */
export async function writeRole(
  targetId: string,
  actorId: string,
  oldRaw: string,
  next: Role,
): Promise<boolean> {
  const DB = bindings().DB;
  const now = new Date().toISOString();
  try {
    const r = await DB.batch([
      DB.prepare(
        "INSERT INTO user_role_events (id, user_id, actor_id, old_role, new_role, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ? AND role = ?)",
      ).bind(crypto.randomUUID(), targetId, actorId, oldRaw, next, now, targetId, oldRaw),
      DB.prepare("UPDATE users SET role = ? WHERE id = ? AND role = ?").bind(
        next,
        targetId,
        oldRaw,
      ),
    ]);
    return r[1].meta.changes === 1;
  } catch (e) {
    if (missingRoleSchema(e)) throw new RolesUnavailableError("role schema missing");
    throw e;
  }
}

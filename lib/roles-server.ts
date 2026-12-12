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

/** `raw` = valeur exacte en base : sert de condition d'écriture (une valeur
 *  hors des 4 rôles, normalisée en member, reste remplaçable). */
type StoredTarget = RoleTarget & { raw: string };

function toTarget(row: UserRoleRow, emails: readonly string[]): StoredTarget {
  const envFounder = isEnvFounder(row.email, emails);
  const stored = normalizeRole(row.role);
  return { id: row.id, role: envFounder ? "founder" : stored, envFounder, raw: row.role ?? "" };
}

/** Liste des comptes (LIMIT 200) : recherche LIKE échappée sur pseudo/email,
 *  tri par pseudo (insensible à la casse), id en départage déterministe. */
export async function listPlayers(
  actor: RoleActor,
  { q, sort }: { q: string; sort: PlayerSort },
): Promise<{ items: PlayerRow[]; limit: number; truncated: boolean }> {
  const DB = bindings().DB;
  const emails = adminEmails();
  const dir = sort === "name_desc" ? "DESC" : "ASC";
  const where = q ? "WHERE display_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'" : "";
  const pattern = `%${escapeLike(q)}%`;
  const sql = `SELECT id, display_name, email, created_at, role FROM users ${where} ORDER BY display_name COLLATE NOCASE ${dir}, id ${dir} LIMIT ?`;
  let rows: UserRoleRow[];
  try {
    const stmt = DB.prepare(sql);
    const bound = q ? stmt.bind(pattern, pattern, PLAYERS_LIMIT + 1) : stmt.bind(PLAYERS_LIMIT + 1);
    rows = (await bound.all<UserRoleRow>()).results;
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

/** Rôles des comptes (migration 0031, 12/12/2026) — logique PURE (aucun
 *  import runtime : testable telle quelle, partagée serveur/client).
 *
 *  Hiérarchie : member < moderator < admin < founder.
 *  - Le rang fondateur est porté par ADMIN_EMAILS (variable d'environnement)
 *    OU par users.role = 'founder'. ADMIN_EMAILS PRIME toujours : aucune
 *    donnée en base ne peut retirer ce rang (rétrocompat totale avec
 *    l'ancien isAdmin = liste d'emails).
 *  - Colonne absente / valeur vide ou inconnue ⇒ member (repli sûr).
 *
 *  Toutes les décisions d'autorisation passent par les fonctions ci-dessous
 *  et sont REVÉRIFIÉES serveur à chaque appel (les options du sélecteur
 *  côté client ne sont qu'un confort d'affichage). */

export const ROLES = ["member", "moderator", "admin", "founder"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { member: 0, moderator: 1, admin: 2, founder: 3 };

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Valeur stockée → rôle ; tout ce qui n'est pas exactement un des 4 rôles
 *  (NULL, "", casse différente, valeur forgée) retombe sur member. */
export function normalizeRole(value: unknown): Role {
  return isRole(value) ? value : "member";
}

export function parseAdminEmails(raw: string | null | undefined): string[] {
  return (raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isEnvFounder(
  email: string | null | undefined,
  adminEmails: readonly string[],
): boolean {
  return !!email && adminEmails.includes(email.trim().toLowerCase());
}

/** Rôle effectif : ADMIN_EMAILS ⇒ founder, sinon la colonne role normalisée. */
export function effectiveRole(
  user: { email?: string | null; role?: string | null } | null | undefined,
  adminEmails: readonly string[],
): Role | null {
  if (!user) return null;
  if (isEnvFounder(user.email, adminEmails)) return "founder";
  return normalizeRole(user.role);
}

export function roleAtLeast(role: Role | null | undefined, min: Role): boolean {
  return !!role && RANK[role] >= RANK[min];
}

export const isFounderRole = (r: Role | null | undefined) => roleAtLeast(r, "founder");
export const isAdminRole = (r: Role | null | undefined) => roleAtLeast(r, "admin");
export const isModeratorRole = (r: Role | null | undefined) => roleAtLeast(r, "moderator");

export type RoleActor = { userId: string; role: Role };
export type RoleTarget = {
  id: string;
  /** Rôle effectif (ADMIN_EMAILS compris). */
  role: Role;
  /** Fondateur porté par ADMIN_EMAILS : rang non retirable. */
  envFounder: boolean;
};

export type RoleDecisionCode =
  | "forbidden" // l'acteur n'a pas le droit de gérer les rôles / cette cible / ce rôle
  | "self" // modification de son propre compte
  | "founder_locked"; // fondateur porté par ADMIN_EMAILS : rang non retirable

export type RoleDecision =
  { ok: true; changed: boolean } | { ok: false; status: 403 | 409; code: RoleDecisionCode };

/** Rôles qu'un acteur peut ATTRIBUER à une cible donnée (inclut le rôle
 *  actuel de la cible quand l'acteur peut la gérer). Liste vide ⇒ cible non
 *  gérable par cet acteur. Source unique pour l'UI ET la garde serveur. */
export function assignableRoles(actor: RoleActor, target: RoleTarget): Role[] {
  if (actor.userId === target.id) return [];
  if (target.envFounder) return [];
  if (actor.role === "founder") return [...ROLES];
  if (actor.role === "admin") {
    if (target.role !== "member" && target.role !== "moderator") return [];
    return ["member", "moderator"];
  }
  return [];
}

/** Garde serveur d'un changement de rôle (acteur × cible × rôle demandé).
 *  - founder : tout, sauf son propre compte et sauf un fondateur porté par
 *    ADMIN_EMAILS (rang jamais retirable, toute écriture refusée) ;
 *  - admin : uniquement member ↔ moderator, jamais une cible admin/founder,
 *    jamais son propre compte ;
 *  - moderator / member : rien (403). */
export function decideRoleChange(actor: RoleActor, target: RoleTarget, next: Role): RoleDecision {
  if (!isAdminRole(actor.role)) return { ok: false, status: 403, code: "forbidden" };
  if (actor.userId === target.id) return { ok: false, status: 403, code: "self" };
  if (target.envFounder) return { ok: false, status: 403, code: "founder_locked" };
  if (!assignableRoles(actor, target).includes(next))
    return { ok: false, status: 403, code: "forbidden" };
  return { ok: true, changed: target.role !== next };
}

/** Tri de /admin/joueurs : pseudo (défaut) ou dernière connexion (0038). */
export const PLAYER_SORTS = ["name_asc", "name_desc", "seen_desc", "seen_asc"] as const;
export type PlayerSort = (typeof PLAYER_SORTS)[number];
export function parsePlayerSort(value: unknown): PlayerSort {
  return (PLAYER_SORTS as readonly unknown[]).includes(value) ? (value as PlayerSort) : "name_asc";
}

/** Dernière connexion affichée (0038) : dernière activité vue (last_seen_at,
 *  écrite au plus toutes les 10 min) sinon dernier login (last_login_at),
 *  sinon rien (compte jamais connecté depuis 0038 et sans session au
 *  backfill). Horodatages epoch ms, comme users.created_at. */
export function lastConnectionAt(p: {
  lastSeenAt: number | null;
  lastLoginAt: number | null;
}): number | null {
  return p.lastSeenAt ?? p.lastLoginAt ?? null;
}

/** Recherche : chaîne bornée, espaces normalisés. */
export function normalizePlayerQuery(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

/** Échappe un motif LIKE (ESCAPE '\') : % _ et \ deviennent littéraux. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => "\\" + c);
}

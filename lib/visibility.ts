/** Visibilité auteur des créations (cartes + mods) — migration 0024.
 *
 *  Deux axes INDÉPENDANTS :
 *   - `status` (modération) : pending / approved / rejected / withdrawn ;
 *   - `visibility` (choix de l'auteur) : public / private.
 *
 *  Une création n'est PUBLIQUE que si elle est approuvée ET publique. Tout le
 *  reste (pending, rejected, withdrawn, private) est invisible pour l'anonyme
 *  et les tiers (404 identique), mais reste visible par son propriétaire et
 *  par un administrateur (comportement historique des `pending`).
 *
 *  Bascule : seulement sur une création `approved` (sur pending/rejected/
 *  withdrawn elle n'a pas de sens — déjà non publique → 409). Repasser en
 *  public est immédiat et sûr : TOUTE édition d'une création repasse en
 *  `pending` (app/api/editor/[id], app/api/mods PATCH), donc le contenu
 *  affiché est toujours celui qu'un administrateur a approuvé.
 *
 *  Module pur (client/serveur), sans accès base. */

export const visibilityValues = ["public", "private"] as const;
export type Visibility = (typeof visibilityValues)[number];

/** Fragment SQL du filtre public pour une requête SANS alias de table.
 *  À utiliser partout où une liste, un compteur ou un détail est public. */
export const PUBLIC_SQL = "status = 'approved' AND visibility = 'public'";

type Visible = { status: string; visibility?: string | null };
type Owned = Visible & { owner_id?: string | null };

/** Valeur normalisée : absente (graines de mods du code, lignes antérieures
 *  à 0024 côté tests) → public ; toute valeur inconnue → private (jamais de
 *  fuite par défaut sur une valeur inattendue). */
export function visibilityOf(record: { visibility?: string | null }): Visibility {
  const v = record.visibility;
  if (v === undefined || v === null || v === "public") return "public";
  return "private";
}

/** Visible par tout le monde (anonyme compris). */
export function isPublicCreation(record: Visible | null | undefined): boolean {
  return !!record && record.status === "approved" && visibilityOf(record) === "public";
}

/** Visible par ce lecteur : public, ou propriétaire, ou administrateur. */
export function canViewCreation(
  record: Owned | null | undefined,
  viewer: { userId?: string | null; admin?: boolean },
): boolean {
  if (!record) return false;
  if (isPublicCreation(record)) return true;
  if (viewer.admin) return true;
  return !!viewer.userId && !!record.owner_id && record.owner_id === viewer.userId;
}

export type VisibilityDecision =
  | { ok: true; changed: boolean }
  | { ok: false; status: 403 | 404 | 409; code: VisibilityErrorCode };

export type VisibilityErrorCode = "not_found" | "forbidden" | "not_published" | "curated";

/** Règle de bascule (revérifiée serveur à chaque appel). `record` null =
 *  inexistant. Un tiers non admin reçoit 404 (pas d'oracle d'existence pour
 *  une création non publique), comme les autres actions auteur. */
export function decideVisibilityChange(
  record: (Owned & { origin?: string }) | null,
  actor: { userId: string; admin: boolean },
  target: Visibility,
): VisibilityDecision {
  if (!record) return { ok: false, status: 404, code: "not_found" };
  const owner = !!record.owner_id && record.owner_id === actor.userId;
  if (!owner && !actor.admin) {
    return isPublicCreation(record)
      ? { ok: false, status: 403, code: "forbidden" }
      : { ok: false, status: 404, code: "not_found" };
  }
  if (record.origin !== undefined && record.origin !== "community")
    return { ok: false, status: 409, code: "curated" };
  if (record.status !== "approved") return { ok: false, status: 409, code: "not_published" };
  return { ok: true, changed: visibilityOf(record) !== target };
}

/** Actions contextuelles proposées à l'auteur dans « Mes créations ». */
export function authorActions(record: Visible & { origin?: string }) {
  const community = record.origin === undefined || record.origin === "community";
  const approved = record.status === "approved";
  return {
    edit: record.status !== "withdrawn",
    makePrivate: community && approved && visibilityOf(record) === "public",
    makePublic: community && approved && visibilityOf(record) === "private",
    withdraw: community && (record.status === "pending" || approved),
    view: approved,
  };
}

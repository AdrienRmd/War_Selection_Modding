import { bindings, HttpError } from "@/lib/atlas-server";
import {
  selectHomeAnnouncements,
  toAnnouncementView,
  HOME_ANNOUNCEMENTS_MAX,
  type AnnouncementCreate,
  type AnnouncementRow,
  type AnnouncementUpdate,
  type AnnouncementView,
} from "@/lib/announcements";

/* Annonces du site (migration 0029, 11/12/2026) — accès D1 en SQL
 * paramétré (convention du dépôt : drizzle ne sert qu'aux migrations).
 * Écritures réservées à l'admin (garde identity() dans la route API). */

/** ID court : 12 hex (48 bits). */
export function newAnnouncementId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

export const ANNOUNCEMENT_NOT_FOUND = "公告不存在。 / Announcement not found.";

/** Liste admin : toutes les annonces, récentes d'abord (100 max). */
export async function listAnnouncements(): Promise<AnnouncementView[]> {
  const rows = await bindings()
    .DB.prepare("SELECT * FROM announcements ORDER BY created_at DESC, id ASC LIMIT 100")
    .all<AnnouncementRow>();
  return (rows.results ?? []).map(toAnnouncementView);
}

/** Accueil : annonces publiées sélectionnées. TOLÉRANT : table absente
 *  (0029 pas encore appliquée) ou D1 en panne → [] (repli bloc REPLAY,
 *  l'accueil ne casse jamais). */
export async function homeAnnouncements(): Promise<AnnouncementView[]> {
  try {
    const rows = await bindings()
      .DB.prepare(
        "SELECT * FROM announcements WHERE published = 1 ORDER BY (level = 'important') DESC, created_at DESC, id ASC LIMIT ?",
      )
      .bind(HOME_ANNOUNCEMENTS_MAX)
      .all<AnnouncementRow>();
    return selectHomeAnnouncements((rows.results ?? []).map(toAnnouncementView));
  } catch {
    return [];
  }
}

export async function getAnnouncement(id: string): Promise<AnnouncementView | null> {
  const row = await bindings()
    .DB.prepare("SELECT * FROM announcements WHERE id = ?")
    .bind(id)
    .first<AnnouncementRow>();
  return row ? toAnnouncementView(row) : null;
}

export async function createAnnouncement(
  input: AnnouncementCreate,
  authorId: string,
): Promise<AnnouncementView> {
  const id = newAnnouncementId();
  const now = new Date().toISOString();
  await bindings()
    .DB.prepare(
      "INSERT INTO announcements (id, title, body, level, published, created_at, updated_at, author_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, input.title, input.body, input.level, input.published ? 1 : 0, now, now, authorId)
    .run();
  const view = await getAnnouncement(id);
  if (!view) throw new HttpError(503, "暂时无法保存公告。 / Announcement could not be saved.");
  return view;
}

/** Édition partielle : seuls les champs fournis changent, updated_at
 *  toujours rafraîchi. null si l'ID est inconnu. */
export async function updateAnnouncement(
  id: string,
  patch: AnnouncementUpdate,
): Promise<AnnouncementView | null> {
  const sets: string[] = [];
  const args: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push("title = ?");
    args.push(patch.title);
  }
  if (patch.body !== undefined) {
    sets.push("body = ?");
    args.push(patch.body);
  }
  if (patch.level !== undefined) {
    sets.push("level = ?");
    args.push(patch.level);
  }
  if (patch.published !== undefined) {
    sets.push("published = ?");
    args.push(patch.published ? 1 : 0);
  }
  sets.push("updated_at = ?");
  args.push(new Date().toISOString());
  const changed = await bindings()
    .DB.prepare(`UPDATE announcements SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...args, id)
    .run();
  if (changed.meta.changes !== 1) return null;
  return getAnnouncement(id);
}

export async function deleteAnnouncement(id: string): Promise<{ deleted: true }> {
  const changed = await bindings()
    .DB.prepare("DELETE FROM announcements WHERE id = ?")
    .bind(id)
    .run();
  if (changed.meta.changes !== 1) throw new HttpError(404, ANNOUNCEMENT_NOT_FOUND);
  return { deleted: true };
}

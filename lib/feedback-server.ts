import { z } from "zod";
import { bindings, HttpError } from "@/lib/atlas-server";
import { clientIp } from "@/lib/auth-server";
import { inspectImage } from "@/lib/profile";

/* ================================================================== */
/* Feedback des visiteurs (migration 0027, 10/12/2026) — « proposer une
 *  amélioration / poser une question » depuis n'importe quelle page, sans
 *  compte : nom libre + texte + captures PNG/JPEG. Réponse admin visible
 *  par le visiteur sur /feedback/<id> (l'ID court non devinable est la
 *  seule capability d'accès — aucun listing public).
 *
 *  Réutilise les pipelines existants :
 *   - images : même sniff magique que map-captures/creators (PNG/JPEG
 *     uniquement ici, la spec visiteur parle de captures d'écran), R2 put
 *     + rollback si l'écriture D1 ou une lecture échoue ;
 *   - anti-abus anonyme : quotas verrouillés DANS l'INSERT (patron
 *     map-captures/replays) par ip_hash SHA-256 — 60 s entre deux envois,
 *     5 par 24 h par IP — le Retry-After est dérivé de la fenêtre ;
 *   - honeypot : champ « website » traité par la route (succès simulé,
 *     aucune écriture) — aucun stockage.
 *  Aucun captcha (point ouvert du brief : à ajouter si abuse avéré). */

export const FEEDBACK_MAX_IMAGES = 5;
export const FEEDBACK_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Fenêtre anti-abus par IP (SHA-256, jamais affichée). */
export const FEEDBACK_MIN_INTERVAL_MS = 60 * 1000;
export const FEEDBACK_DAILY = 5;
export const FEEDBACK_WINDOW_MS = 24 * 60 * 60 * 1000;

/** ID court : 12 hex (48 bits) — référence tapable pour le suivi. */
export function newFeedbackId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

/** SHA-256 hex (16 car. suffisants) de l'IP de provenance — anti-abus
 *  uniquement, jamais lue ni affichée ailleurs. */
export async function ipHash(req: Request): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp(req)));
  return Array.from(new Uint8Array(digest.slice(0, 8)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const feedbackSchema = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(["suggestion", "question"]),
  body: z.string().trim().min(1).max(5000),
  locale: z.enum(["fr", "en", "zh", "ru"]).default("fr"),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;

/** Sniff magique PNG/JPEG — même principe que map-captures (aucune
 *  confiance dans l'extension ni le Content-Type du client). */
export function sniffFeedbackImage(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes.length > 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v))
    return "image/png";
  if (bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  return null;
}

export interface FeedbackRow {
  id: string;
  created_at: string;
  ip_hash: string;
  author_name: string;
  kind: string;
  body: string;
  locale: string;
  image_count: number;
  status: string;
  admin_reply: string | null;
  admin_replied_at: string | null;
}

export interface FeedbackImageRow {
  feedback_id: string;
  n: number;
  storage_key: string;
  content_type: string;
}

/** Vue publique (page de suivi / réponse API) : jamais ip_hash. */
export interface FeedbackView {
  id: string;
  createdAt: string;
  authorName: string;
  kind: string;
  body: string;
  locale: string;
  imageCount: number;
  status: string;
  adminReply: string | null;
  adminRepliedAt: string | null;
}

const toView = (r: FeedbackRow): FeedbackView => ({
  id: r.id,
  createdAt: r.created_at,
  authorName: r.author_name,
  kind: r.kind,
  body: r.body,
  locale: r.locale,
  imageCount: r.image_count,
  status: r.status,
  adminReply: r.admin_reply,
  adminRepliedAt: r.admin_replied_at,
});

/** Soumission anonyme : champs validés (zod), images sniffées, INSERT
 *  atomique portant les quotas IP, puis PUT R2 avec rollback complet
 *  (ligne + images + objets déjà écrits) si le stockage échoue. */
export async function submitFeedback(
  input: FeedbackInput,
  images: Uint8Array[],
  hash: string,
): Promise<{ id: string }> {
  if (images.length > FEEDBACK_MAX_IMAGES)
    throw new HttpError(400, "最多 5 张截图。 / Up to 5 screenshots.");
  // Inspection partagée avatars/couvertures (lib/profile) : magie PNG/JPEG,
  // structure parcourable, EXIF/XMP/texte PURGÉS avant stockage — une photo
  // prise à l'appareil ne publie pas sa position GPS sur /feedback/<id>.
  const sniffed: ("image/png" | "image/jpeg")[] = [];
  const clean: Uint8Array[] = [];
  for (const bytes of images) {
    const inspected = inspectImage(bytes, FEEDBACK_IMAGE_MAX_BYTES);
    if ("error" in inspected) {
      throw new HttpError(
        400,
        inspected.error === "unsupported"
          ? "截图只接受 PNG 或 JPEG。 / Only PNG or JPEG screenshots are accepted."
          : "截图须为 5 MB 以内的有效 PNG 或 JPEG。 / Screenshots must be valid PNG or JPEG under 5 MB.",
      );
    }
    sniffed.push(inspected.type);
    clean.push(inspected.bytes);
  }

  const id = newFeedbackId();
  const now = new Date().toISOString();
  const minuteAgo = new Date(Date.now() - FEEDBACK_MIN_INTERVAL_MS).toISOString();
  const dayAgo = new Date(Date.now() - FEEDBACK_WINDOW_MS).toISOString();
  const { DB, BUCKET } = bindings();

  // Verrou atomique (patron map-captures) : un envoi par minute et 5 par 24 h
  // par IP, relus AU MOMENT de l'écriture — pas de fenêtre TOCTOU.
  const inserted = await DB.prepare(
    "INSERT INTO feedback (id, created_at, ip_hash, author_name, kind, body, locale, image_count, status) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'new' WHERE (SELECT COUNT(*) FROM feedback WHERE ip_hash = ? AND created_at > ?) = 0 AND (SELECT COUNT(*) FROM feedback WHERE ip_hash = ? AND created_at > ?) < ?",
  )
    .bind(id, now, hash, input.name, input.kind, input.body, input.locale, sniffed.length, hash, minuteAgo, hash, dayAgo, FEEDBACK_DAILY)
    .run();
  if (inserted.meta.changes !== 1) {
    // Lecture meilleure-effort pour le message + Retry-After (la limite est
    // déjà garantie atomiquement par l'INSERT refusé ci-dessus).
    const burst = await DB.prepare(
      "SELECT COUNT(*) AS n FROM feedback WHERE ip_hash = ? AND created_at > ?",
    )
      .bind(hash, minuteAgo)
      .first<{ n: number }>();
    if ((burst?.n ?? 0) > 0)
      throw new HttpError(429, "发送太频繁，请一分钟后再试。 / Please wait one minute between messages.");
    const oldest = await DB.prepare(
      "SELECT created_at FROM feedback WHERE ip_hash = ? AND created_at > ? ORDER BY created_at ASC LIMIT 1",
    )
      .bind(hash, dayAgo)
      .first<{ created_at: string }>();
    const retryAfter = oldest
      ? Math.max(1, Math.ceil((new Date(oldest.created_at).getTime() + FEEDBACK_WINDOW_MS - Date.now()) / 1000))
      : 3600;
    const e = new HttpError(429, "24 小时内最多 5 条反馈。 / Limit reached: 5 messages per 24 hours.");
    (e as HttpError & { retryAfter?: number }).retryAfter = retryAfter;
    throw e;
  }

  // Lignes images puis objets R2 (clé feedback/<id>/<n>.<ext>) ; toute
  // panne → rollback complet (ligne + images + objets déjà écrits).
  const written: string[] = [];
  try {
    for (let n = 1; n <= sniffed.length; n++) {
      const type = sniffed[n - 1]!;
      const key = feedbackImageKey(id, n, type);
      await DB.prepare(
        "INSERT INTO feedback_images (feedback_id, n, storage_key, content_type) VALUES (?, ?, ?, ?)",
      )
        .bind(id, n, key, type)
        .run();
      await BUCKET.put(key, clean[n - 1]!, { httpMetadata: { contentType: type } });
      written.push(key);
    }
  } catch {
    await rollbackFeedback(id, written).catch(() => undefined);
    throw new HttpError(503, "暂时无法保存截图，请稍后重试。 / Storage unavailable, try again soon.");
  }
  return { id };
}

/** Clé R2 dédiée d'une capture : feedback/<id>/<n>.png|jpg. */
export function feedbackImageKey(id: string, n: number, type: "image/png" | "image/jpeg"): string {
  return `feedback/${id}/${n}.${type === "image/png" ? "png" : "jpg"}`;
}

/** Format de l'ID public (12 hex minuscules) — toute autre valeur = 404
 *  sans requête D1. */
export const FEEDBACK_ID_PATTERN = /^[0-9a-f]{12}$/;

/** Rollback complet : ligne + lignes images + objets R2 déjà écrits. */
async function rollbackFeedback(id: string, writtenKeys: string[]): Promise<void> {
  const { DB, BUCKET } = bindings();
  await DB.prepare("DELETE FROM feedback_images WHERE feedback_id = ?").bind(id).run();
  await DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
  for (const key of writtenKeys) await BUCKET.delete(key).catch(() => undefined);
}

/** Détail public par ID (capability) — null si inconnu. */
export async function feedbackView(id: string): Promise<FeedbackView | null> {
  const row = await bindings()
    .DB.prepare("SELECT * FROM feedback WHERE id = ?")
    .bind(id)
    .first<FeedbackRow>();
  return row ? toView(row) : null;
}

/** File admin : toutes entrées, récentes d'abord (80 max). */
export async function feedbackQueue(): Promise<FeedbackView[]> {
  const rows = await bindings()
    .DB.prepare("SELECT * FROM feedback ORDER BY created_at DESC, id ASC LIMIT 80")
    .all<FeedbackRow>();
  return (rows.results ?? []).map(toView);
}

/** Réponse admin : enregistre admin_reply, statut answered. */
export async function replyFeedback(id: string, reply: string): Promise<FeedbackView | null> {
  const clean = reply.trim().slice(0, 5000);
  if (!clean) throw new HttpError(400, "回复内容不能为空。 / Reply cannot be empty.");
  const now = new Date().toISOString();
  const changed = await bindings()
    .DB.prepare(
      "UPDATE feedback SET admin_reply = ?, admin_replied_at = ?, status = 'answered' WHERE id = ?",
    )
    .bind(clean, now, id)
    .run();
  if (changed.meta.changes !== 1) return null;
  return feedbackView(id);
}

/** Marquage lu (admin) : new → read. Retourne le statut final. */
export async function markFeedbackRead(id: string): Promise<{ status: string } | null> {
  const changed = await bindings()
    .DB.prepare("UPDATE feedback SET status = 'read' WHERE id = ? AND status = 'new'")
    .bind(id)
    .run();
  if (changed.meta.changes !== 1) {
    // Déjà lu/répondu ou inconnu : idempotence — on renvoie l'état réel.
    const row = await bindings()
      .DB.prepare("SELECT status FROM feedback WHERE id = ?")
      .bind(id)
      .first<{ status: string }>();
    return row ?? null;
  }
  return { status: "read" };
}

/** Suppression admin HARD (décision : minimisation des données perso —
 *  nom libre + texte + captures ; l'ID non devinable n'a aucune autre
 *  dépendance publique, une fois purgé la page de suivi 404 proprement,
 *  pas de corbeille à exposer) : ligne + lignes images + TOUS les objets
 *  R2 feedback/<id>/*. */
export async function deleteFeedback(id: string): Promise<{ deleted: true }> {
  const { DB, BUCKET } = bindings();
  const row = await DB.prepare("SELECT id FROM feedback WHERE id = ?").bind(id).first<{ id: string }>();
  if (!row) throw new HttpError(404, "反馈不存在。 / Feedback not found.");
  const images = await DB.prepare("SELECT storage_key FROM feedback_images WHERE feedback_id = ?")
    .bind(id)
    .all<{ storage_key: string }>();
  await DB.prepare("DELETE FROM feedback_images WHERE feedback_id = ?").bind(id).run();
  await DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run();
  const keys = (images.results ?? []).map((r) => r.storage_key);
  // Filet : purge par préfixe au cas où des objets orphelins existeraient.
  try {
    const listed = await BUCKET.list({ prefix: `feedback/${id}/` });
    for (const obj of listed.objects ?? []) keys.push(obj.key);
  } catch {
    /* listing indisponible : les clés des lignes suffisent */
  }
  await Promise.all([...new Set(keys)].map((k) => BUCKET.delete(k).catch(() => undefined)));
  return { deleted: true };
}

/** Image publique par capability ID + rang : objet R2 + type servi. */
export async function feedbackImage(
  id: string,
  n: number,
): Promise<{ body: ReadableStream; contentType: string } | null> {
  if (!Number.isInteger(n) || n < 1 || n > FEEDBACK_MAX_IMAGES) return null;
  const row = await bindings()
    .DB.prepare("SELECT storage_key, content_type FROM feedback_images WHERE feedback_id = ? AND n = ?")
    .bind(id, n)
    .first<FeedbackImageRow>();
  if (!row) return null;
  const object = await bindings().BUCKET.get(row.storage_key);
  if (!object) return null;
  return { body: object.body, contentType: row.content_type };
}

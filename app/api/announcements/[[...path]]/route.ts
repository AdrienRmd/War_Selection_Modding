import { identity, json, sameOrigin, limitedBody, HttpError } from "@/lib/atlas-server";
import {
  ANNOUNCEMENT_NOT_FOUND,
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from "@/lib/announcements-server";
import {
  ANNOUNCEMENT_ID_PATTERN,
  announcementCreateSchema,
  announcementUpdateSchema,
} from "@/lib/announcements";

export const dynamic = "force-dynamic";

/** API Annonces (migration 0029, 11/12/2026) — ADMIN UNIQUEMENT (même
 *  garde que /api/feedback : identity() → admin, sinon 403 ; écritures
 *  sameOrigin + corps borné) :
 *  GET    /api/announcements        — liste complète (brouillons compris) ;
 *  POST   /api/announcements        — { title, body, level?, published? } ;
 *  PATCH  /api/announcements/<id>   — édition partielle / publier-dépublier ;
 *  DELETE /api/announcements/<id>   — suppression définitive.
 *  L'accueil lit directement lib/announcements-server (homeAnnouncements). */

const BODY_CAP = 16 * 1024;
const ADMIN_ONLY = "需要管理员权限。 / Admin access required.";

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, "提交内容不是有效 JSON。 / Body is not valid JSON.");
  }
}

const INVALID = `标题（1–120 字）与正文（1–4000 字）必填。 / Title (1–120 chars) and text (1–4000 chars) are required.`;

async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await ctx.params).path ?? [];
    if (path.length > 1 || (path[0] && !ANNOUNCEMENT_ID_PATTERN.test(path[0])))
      return json({ error: ANNOUNCEMENT_NOT_FOUND }, 404);
    const id = path[0];

    if (req.method === "GET" && !id) {
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, ADMIN_ONLY);
      return json({ items: await listAnnouncements() });
    }

    if (req.method === "POST" && !id) {
      const bytes = await limitedBody(req, BODY_CAP);
      sameOrigin(req);
      const { user, admin } = await identity();
      if (!admin || !user) throw new HttpError(403, ADMIN_ONLY);
      const parsed = announcementCreateSchema.safeParse(parseJson(bytes));
      if (!parsed.success) throw new HttpError(400, INVALID);
      return json(await createAnnouncement(parsed.data, user.userId), 201);
    }

    if (req.method === "PATCH" && id) {
      const bytes = await limitedBody(req, BODY_CAP);
      sameOrigin(req);
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, ADMIN_ONLY);
      const parsed = announcementUpdateSchema.safeParse(parseJson(bytes));
      if (!parsed.success) throw new HttpError(400, INVALID);
      const view = await updateAnnouncement(id, parsed.data);
      if (!view) return json({ error: ANNOUNCEMENT_NOT_FOUND }, 404);
      return json(view);
    }

    if (req.method === "DELETE" && id) {
      sameOrigin(req);
      if (req.body) await limitedBody(req, 1024);
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, ADMIN_ONLY);
      return json(await deleteAnnouncement(id));
    }

    return json({ error: "未知路径。 / Unknown path." }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("Announcements API failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "暂时无法处理公告请求。 / Announcements temporarily unavailable." }, 503);
  }
}

export const GET = route;
export const POST = route;
export const PATCH = route;
export const DELETE = route;

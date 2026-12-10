import {
  identity,
  json,
  sameOrigin,
  limitedBody,
  HttpError,
  discardUnusedBody,
} from "@/lib/atlas-server";
import {
  feedbackSchema,
  feedbackImage,
  feedbackQueue,
  feedbackView,
  ipHash,
  markFeedbackRead,
  replyFeedback,
  submitFeedback,
  deleteFeedback,
  FEEDBACK_ID_PATTERN,
  FEEDBACK_IMAGE_MAX_BYTES,
  FEEDBACK_MAX_IMAGES,
} from "@/lib/feedback-server";

export const dynamic = "force-dynamic";

/** API Feedback visiteurs (migration 0027, 10/12/2026) :
 *  POST   /api/feedback              — soumission multipart anonyme (nom,
 *         texte, PNG/JPEG ≤ 5 Mo × 5, honeypot « website », quotas IP
 *         60 s / 5·24 h verrouillés dans l'INSERT) → { id } de suivi ;
 *  GET    /api/feedback/queue        — file admin (toutes entrées) ;
 *  GET    /api/feedback/<id>         — détail public par capability ID
 *         (texte + éventuelle réponse admin) ;
 *  GET    /api/feedback/<id>/image/<n> — capture (capability ID) ;
 *  PATCH  /api/feedback/<id>         — admin : { reply } (→ answered) ou
 *         { action: "read" } ;
 *  DELETE /api/feedback/<id>         — admin : purge hard D1 + R2. */

const BODY_CAP = FEEDBACK_IMAGE_MAX_BYTES * FEEDBACK_MAX_IMAGES + 256 * 1024;

async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await ctx.params).path ?? [];
    // Toute route /<id>… exige un ID au format public (12 hex) : sinon 404
    // sans toucher D1 (« queue » est le seul segment non-ID).
    if (path[0] && path[0] !== "queue" && !FEEDBACK_ID_PATTERN.test(path[0]))
      return json({ error: "反馈不存在。 / Feedback not found." }, 404);

    if (req.method === "POST" && path.length === 0) {
      // Corps borné AVANT tout traitement (5 images + marge multipart).
      const bytes = await limitedBody(req, BODY_CAP);
      sameOrigin(req);
      const form = await new Request(req.url, {
        method: "POST",
        headers: { "content-type": req.headers.get("content-type") || "" },
        body: bytes,
      }).formData();
      // Honeypot : champ caché rempli = robot — succès simulé, aucune
      // écriture (même forme de réponse, ID plausible, page 404).
      const honeypot = form.get("website");
      if (typeof honeypot === "string" && honeypot.trim() !== "") {
        return json({ id: "000000000000" }, 201);
      }
      const parsed = feedbackSchema.safeParse({
        name: form.get("name"),
        kind: form.get("kind"),
        body: form.get("body"),
        locale: form.get("locale") ?? undefined,
      });
      if (!parsed.success)
        throw new HttpError(400, "请填写姓名（60 字以内）、类型与正文（5000 字以内）。 / Name (≤ 60 chars), type and message (≤ 5000 chars) are required.");
      const files = form.getAll("image").filter((f): f is File => f instanceof File && f.size > 0);
      const images: Uint8Array[] = [];
      for (const f of files) {
        if (images.length >= FEEDBACK_MAX_IMAGES)
          throw new HttpError(400, "最多 5 张截图。 / Up to 5 screenshots.");
        images.push(new Uint8Array(await f.arrayBuffer()));
      }
      const result = await submitFeedback(parsed.data, images, await ipHash(req));
      return json(result, 201);
    }

    if (req.method === "GET" && path[0] === "queue" && path.length === 1) {
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, "需要管理员权限。 / Admin access required.");
      return json({ items: await feedbackQueue() });
    }

    if (req.method === "GET" && path.length === 1 && path[0]) {
      const view = await feedbackView(path[0]);
      if (!view) return json({ error: "反馈不存在。 / Feedback not found." }, 404);
      return json(view);
    }

    if (req.method === "GET" && path.length === 3 && path[1] === "image" && path[0]) {
      const n = Number(path[2]);
      const file = await feedbackImage(path[0], n);
      if (!file) return json({ error: "截图不可用。 / Screenshot unavailable." }, 404);
      // Pas de cache partagé : contenu soumis par un visiteur, accessible
      // seulement via l'ID capability (comme les avatars privés).
      return new Response(file.body, {
        headers: {
          "Content-Type": file.contentType,
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    if (req.method === "PATCH" && path.length === 1 && path[0]) {
      const bytes = await limitedBody(req, 8 * 1024);
      sameOrigin(req);
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, "需要管理员权限。 / Admin access required.");
      let body: { reply?: unknown; action?: unknown };
      try {
        body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        throw new HttpError(400, "提交内容不是有效 JSON。 / Body is not valid JSON.");
      }
      if (typeof body.reply === "string") {
        const view = await replyFeedback(path[0], body.reply);
        if (!view) return json({ error: "反馈不存在。 / Feedback not found." }, 404);
        return json(view);
      }
      if (body.action === "read") {
        const status = await markFeedbackRead(path[0]);
        if (!status) return json({ error: "反馈不存在。 / Feedback not found." }, 404);
        return json(status);
      }
      throw new HttpError(400, "未知操作。 / Unknown action.");
    }

    if (req.method === "DELETE" && path.length === 1 && path[0]) {
      // Corps facultatif (fetch DELETE sans corps) : origin vérifiée, corps
      // borné seulement s'il est présent.
      sameOrigin(req);
      if (req.body) await limitedBody(req, 1024);
      const { admin } = await identity();
      if (!admin) throw new HttpError(403, "需要管理员权限。 / Admin access required.");
      return json(await deleteFeedback(path[0]));
    }

    return json({ error: "未知路径。 / Unknown path." }, 404);
  } catch (e) {
    if (e instanceof HttpError) {
      const retryAfter = (e as HttpError & { retryAfter?: number }).retryAfter;
      return json({ error: e.message }, e.status, retryAfter ? { "Retry-After": String(retryAfter) } : undefined);
    }
    console.error("Feedback API failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "暂时无法处理反馈请求。 / Feedback temporarily unavailable." }, 503);
  } finally {
    // Corps multipart rejeté (413/403/429 précoces) : drain borné pour ne pas
    // casser la connexion réutilisée (patron map-captures).
    await discardUnusedBody(req, BODY_CAP).catch(() => undefined);
  }
}

export const GET = route;
export const POST = route;
export const PATCH = route;
export const DELETE = route;

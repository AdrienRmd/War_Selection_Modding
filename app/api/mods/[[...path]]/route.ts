import { z } from "zod";
import { bindings, identity, HttpError, sameOrigin, limitedBody, json, discardUnusedBody } from "@/lib/atlas-server";
import { rawMod, listMods, publicMod, seedRecord } from "@/lib/mod-server";
import {
  usageStates,
  kindLabels,
  KIND_CUSTOM_MAX,
  MOD_CODE_LINE,
  keepOmittedModFields,
  type ModRecord,
} from "@/lib/mod-types";
import { canViewCreation, decideVisibilityChange, visibilityValues } from "@/lib/visibility";
import {
  creationDeleteAttemptKey,
  deletionRateLimited,
  deletionRetryAfterSec,
  CREATION_DELETE_BUDGET,
  modObjectKeys,
  purgeObjects,
} from "@/lib/deletion";
import { inspectImage } from "@/lib/profile";
import {
  MOD_COVER_MAX_BYTES,
  MOD_FILE_MAX_BYTES,
  modFileContentProblem,
  modFileContentType,
  modFileKind,
  storedModFileKind,
} from "@/lib/mod-files";
export const dynamic = "force-dynamic";
const fields = z.object({
  title: z.string().trim().min(3).max(100),
  title_en: z.string().trim().max(100),
  author: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(10).max(300),
  summary_en: z.string().trim().max(500),
  description: z.string().trim().min(20).max(12000),
  description_en: z.string().trim().max(18000),
  // 11/12/2026 — retirés du formulaire : facultatifs dans la requête ;
  // absents → valeur enregistrée conservée (keepOmittedModFields).
  instructions: z.string().trim().max(6000).optional(),
  instructions_en: z.string().trim().max(9000).optional(),
  compatibility: z.string().trim().max(3000).optional(),
  compatibility_en: z.string().trim().max(4500).optional(),
  // 12/12/2026 — retiré du formulaire : facultatif, absent → valeur conservée
  // (édition) ou "" (création), via MOD_FORM_OMITTED/keepOmittedModFields.
  game_version: z.string().trim().max(100).optional(),
  mod_code: z.string().trim().max(2000),
  source_url: z.string().trim().max(500),
  license: z.string().trim().max(200),
  map_slug: z.enum(["", "stalingrad"]),
  kind: z.string().refine((v) => Object.hasOwn(kindLabels, v)),
  usage_status: z.enum(usageStates),
});
const checks = ["ownership", "files", "gameplay", "description"] as const;
/** 0035 — messages bilingues (EN / ZH) des refus de couverture. */
const COVER_ERRORS = {
  missing: "A cover image is required (PNG or JPEG, up to 2 MB). / 必须上传封面图片（PNG 或 JPEG，最大 2 MB）。",
  empty: "Invalid cover image; choose another file. / 封面文件无效，请重新选择。",
  invalid: "Invalid cover image; choose another file. / 封面文件无效，请重新选择。",
  too_large: "The cover must be 2 MB or smaller. / 封面不能超过 2 MB。",
  unsupported: "The cover must be a PNG or JPEG image. / 封面仅支持 PNG 或 JPEG 图片。",
} as const;
async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const uploaded: string[] = [];
  try {
    const path = (await ctx.params).path || [],
      action = path[0];
    // 0031 — `moderator` n'ouvre QUE la revue (file ?scope=admin, PATCH
    // review, lecture fiche/fichier à vérifier) ; le reste reste admin.
    const { user, admin, moderator } = await identity();
    const { DB, BUCKET } = bindings();
    if (req.method !== "GET") sameOrigin(req);
    if (req.method === "GET" && !action)
      return json({ items: await listMods(user?.userId, admin) });
    if (req.method === "GET" && action === "submissions") {
      if (!user) throw new HttpError(401, "Please sign in. / 请先登录。");
      const adminScope = new URL(req.url).searchParams.get("scope") === "admin";
      if (adminScope && !moderator)
        throw new HttpError(403, "Admin access required. / 需要管理员权限。");
      if (adminScope) return json({ items: await listMods(user.userId, true, true) });
      // « Mes créations » = EXCLUSIVEMENT les mods dont le compte est
      // propriétaire, quel que soit le rôle (incident 10/12 : un admin y
      // voyait tout le site). La vue « gérer tout » reste ?scope=admin (/admin).
      return json({ items: await listMods(user.userId, false, true) });
    }
    if (req.method === "GET") {
      const target = action === "files" ? path[1] : action;
      if (!target) throw new HttpError(404, "Mod unavailable. / Mod 尚未公开。");
      const m = await rawMod(target);
      if (!m || !canViewCreation(m, { userId: user?.userId, admin: moderator }))
        throw new HttpError(404, "Mod unavailable. / Mod 尚未公开。");
      if (action !== "files")
        return json({ item: publicMod(m, !!user && (admin || m.owner_id === user.userId)) });
      // 0035 — couverture : servie en ligne (type enregistré PNG/JPEG),
      // mêmes en-têtes durcis que les couvertures de cartes.
      if (new URL(req.url).searchParams.get("type") === "cover") {
        if (!m.cover_key || !m.cover_type) throw new HttpError(404, "No cover image. / 没有封面。");
        const cover = await BUCKET.get(m.cover_key);
        if (!cover) throw new HttpError(404, "File not found. / 未找到文件。");
        return new Response(cover.body, {
          headers: {
            "Content-Type": m.cover_type === "image/jpeg" ? "image/jpeg" : "image/png",
            "Content-Disposition": "inline",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
          },
        });
      }
      if (!m.file_key) throw new HttpError(404, "No downloadable file. / 尚无下载文件。");
      const obj = await BUCKET.get(m.file_key);
      if (!obj) throw new HttpError(404, "File not found. / 未找到文件。");
      // m15 — type et nom de repli selon le type réel (.lua / .zip / .png).
      const kind = storedModFileKind(m.file_name, m.file_key);
      return new Response(obj.body, {
        headers: {
          "Content-Type": modFileContentType(kind),
          "Content-Disposition": `attachment; filename="mod.${kind}"; filename*=UTF-8''${encodeURIComponent(m.file_name)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }
    if (!user) throw new HttpError(401, "Please sign in. / 请先登录。");
    if (action === "review" && path[1] && req.method === "PATCH") {
      if (!moderator) throw new HttpError(403, "Admin access required. / 需要管理员权限。");
      const b = z
        .object({
          status: z.enum(["approved", "rejected"]),
          feedback: z.string().trim().min(5).max(2000),
          revision: z.number().int().min(0),
          checks: z.array(z.enum(checks)),
        })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 16000))));
      const m = await DB.prepare("SELECT * FROM community_mods WHERE id = ?")
        .bind(path[1])
        .first<ModRecord>();
      if (!m || m.status === "withdrawn")
        throw new HttpError(404, "Submission unavailable. / 稿件不存在或已撤回。");
      // R1 (revue sécu 12/12) : un MODÉRATEUR (non admin) ne valide/refuse
      // jamais sa propre soumission. Administration/fondateur : inchangé.
      if (!admin && m.owner_id === user.userId)
        throw new HttpError(403, "版主不能审核自己的投稿。 / Moderators cannot review their own submission.", "own_submission");
      if (b.status === "approved" && checks.some((c) => !b.checks.includes(c)))
        throw new HttpError(400, "Complete all four checks first. / 请先完成四项人工检查。");
      const token = crypto.randomUUID(),
        now = new Date().toISOString();
      const r = await DB.batch([
        DB.prepare(
          "UPDATE community_mods SET status=?,feedback=?,updated_at=?,revision=revision+1,review_token=? WHERE id=? AND revision=? AND status!='withdrawn'",
        ).bind(b.status, b.feedback, now, token, m.id, b.revision),
        DB.prepare(
          "INSERT INTO mod_reviews (id,mod_id,reviewer_id,action,feedback,checklist,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM community_mods WHERE id=? AND review_token=?)",
        ).bind(
          token,
          m.id,
          user.userId,
          b.status,
          b.feedback,
          JSON.stringify(b.checks),
          now,
          m.id,
          token,
        ),
      ]);
      if (r[0].meta.changes !== 1)
        throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新。");
      return json({ id: m.id, status: b.status });
    }
    if (action === "visibility" && path[1] && req.method === "PATCH") {
      // 0024 — bascule privé/public par l'AUTEUR (ou un admin) d'un mod
      // communautaire APPROUVÉ. Propriété revérifiée serveur ; sur
      // pending/rejected/withdrawn → 409 (déjà non public). Repasser en
      // public est sûr : toute édition communautaire renvoie le mod en
      // modération (PATCH ci-dessous, status='pending'). Journalisé dans
      // mod_reviews (action visibility_public / visibility_private).
      const b = z
        .object({ visibility: z.enum(visibilityValues), revision: z.number().int().min(0) })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 2048))));
      const m = await DB.prepare("SELECT * FROM community_mods WHERE id = ?")
        .bind(path[1])
        .first<ModRecord>();
      const decision = decideVisibilityChange(
        m ?? (seedRecord(path[1]) ? { ...seedRecord(path[1])!, owner_id: null } : null),
        { userId: user.userId, admin },
        b.visibility,
      );
      if (!decision.ok)
        return json(
          {
            error:
              decision.code === "not_published"
                ? "Only published mods can be made private or public. / 仅已公开的 Mod 可以切换公开或私密。"
                : decision.code === "curated"
                  ? "Curated entries are site content; use the usage status instead. / 收录资料为站内内容，请使用状态标记。"
                  : decision.code === "forbidden"
                    ? "Only the author or an administrator can change visibility. / 只有作者或管理员可以切换可见性。"
                    : "Submission unavailable. / 稿件不存在或已撤回。",
            code: decision.code,
          },
          decision.status,
        );
      if (!decision.changed) return json({ id: m!.id, visibility: b.visibility, revision: m!.revision });
      if (m!.revision !== b.revision)
        throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新。");
      const token = crypto.randomUUID(),
        now = new Date().toISOString();
      const r = await DB.batch([
        DB.prepare(
          "UPDATE community_mods SET visibility=?,revision=revision+1,review_token=? WHERE id=? AND revision=? AND status='approved' AND origin='community' AND (owner_id=? OR ?=1)",
        ).bind(b.visibility, token, m!.id, b.revision, user.userId, admin ? 1 : 0),
        DB.prepare(
          "INSERT INTO mod_reviews (id,mod_id,reviewer_id,action,feedback,checklist,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM community_mods WHERE id=? AND review_token=?)",
        ).bind(token, m!.id, user.userId, `visibility_${b.visibility}`, "", "[]", now, m!.id, token),
      ]);
      if (r[0].meta.changes !== 1)
        throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新。");
      return json({ id: m!.id, visibility: b.visibility, revision: b.revision + 1 });
    }
    if (action === "withdraw" && path[1] && req.method === "POST") {
      const b = z
        .object({ revision: z.number().int().min(0) })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 2000))));
      const m = await rawMod(path[1]);
      if (!m || (!admin && m.owner_id !== user.userId))
        throw new HttpError(404, "Submission unavailable. / 无权访问稿件。");
      if (m.origin !== "community")
        throw new HttpError(
          400,
          "Use the usage status to pause curated entries. / 已收录资料请通过编辑标记暂停或弃用。",
        );
      const r = await DB.prepare(
        "UPDATE community_mods SET status='withdrawn',revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status!='withdrawn'",
      )
        .bind(new Date().toISOString(), m.id, b.revision)
        .run();
      if (r.meta.changes !== 1)
        throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新。");
      return json({ status: "withdrawn" });
    }
    if (action === "submissions" && path[1] && req.method === "DELETE") {
      // SB4 — suppression définitive d'un de SES mods communautaires (D4 :
      // purge ligne + mod_reviews + objet R2). Propriété vérifiée serveur
      // depuis la session : tiers → 403 (IDOR impossible), admin autorisé
      // (modération). Les entrées éditoriales (origin != "community", y
      // compris les seeds hors base) sont du contenu du site : jamais
      // supprimables ici — retrait/status via l'édition, comme ailleurs.
      const retry = await deletionRetryAfterSec(
        creationDeleteAttemptKey(user.userId),
        CREATION_DELETE_BUDGET,
      );
      if (retry)
        return deletionRateLimited(retry, "Too many deletions; retry later. / 操作过于频繁，请稍后再试。");
      const b = z
        .object({ revision: z.number().int().min(0) })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 2048))));
      const row = await DB.prepare("SELECT * FROM community_mods WHERE id = ?")
        .bind(path[1])
        .first<ModRecord>();
      if (!row && seedRecord(path[1]))
        throw new HttpError(
          400,
          "Curated entries are site content; withdraw or pause them instead. / 收录资料为站内内容，请使用撤回或状态标记。",
        );
      if (!row) throw new HttpError(404, "Submission unavailable. / 稿件不存在或已删除。");
      if (row.origin !== "community")
        throw new HttpError(
          400,
          "Curated entries are site content; withdraw or pause them instead. / 收录资料为站内内容，请使用撤回或状态标记。",
        );
      if (row.owner_id !== user.userId && !admin)
        throw new HttpError(
          403,
          "Only the author or an administrator can delete this entry. / 只有作者或管理员可以删除此稿件。",
        );
      const keys = modObjectKeys(row);
      // Ordre FK : mod_reviews avant la ligne mod. Même garde-fou
      // transactionnel que les cartes (cf. /api/atlas DELETE) : révision
      // périmée → zéro écriture dans tout le lot, jamais d'historique purgé
      // pour une ligne conservée.
      const r = await DB.batch([
        DB.prepare(
          "DELETE FROM mod_reviews WHERE mod_id = ? AND (SELECT revision FROM community_mods WHERE id = ?) = ?",
        ).bind(row.id, row.id, b.revision),
        DB.prepare(
          "DELETE FROM community_mods WHERE id = ? AND revision = ? AND origin = 'community'",
        ).bind(row.id, b.revision),
      ]);
      if (r[1].meta.changes !== 1)
        throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新。");
      await purgeObjects(keys);
      return json({ id: row.id, deleted: true });
    }
    const creating = !action && req.method === "POST";
    if (!creating && !(action && path.length === 1 && req.method === "PATCH"))
      throw new HttpError(404, "Unknown endpoint.");
    const id = creating ? z.string().uuid().parse(req.headers.get("x-submission-id")) : action;
    const current = await rawMod(id);
    if (creating && current) {
      if (current.owner_id !== user.userId)
        throw new HttpError(409, "Submission ID conflict. / 投稿编号冲突。");
      return json({ item: publicMod(current, true) });
    }
    if (!creating && (!current || (!admin && current.owner_id !== user.userId)))
      throw new HttpError(404, "You cannot edit this entry. / 无权编辑此资料。");
    if (!req.headers.get("content-type")?.startsWith("multipart/form-data"))
      throw new HttpError(400, "Use the submission form. / 请使用投稿表单。");
    const bytes = await limitedBody(req, 13 * 1024 * 1024),
      form = await new Request(req.url, {
        method: "POST",
        headers: { "content-type": req.headers.get("content-type")! },
        body: bytes,
      }).formData();
    if (form.get("rights") !== "true")
      throw new HttpError(400, "Confirm attribution and upload rights. / 请确认署名与上传权限。");
    const body = keepOmittedModFields(
      fields.parse(Object.fromEntries(form.entries())),
      current?.body,
    );
    // 0028 — type libre (colonne kind_custom, hors body JSON) : conservé
    // uniquement pour kind = "other" ; vide = repli « Autre » à l'affichage.
    const kind_custom =
      body.kind === "other"
        ? z
            .string()
            .trim()
            .max(KIND_CUSTOM_MAX)
            .parse(form.get("kind_custom") ?? "")
            .replace(/[\x00-\x1f\x7f]/g, " ")
        : "";
    if (body.source_url) {
      let url: URL;
      try {
        url = new URL(body.source_url);
      } catch {
        throw new HttpError(400, "Invalid source URL. / 来源链接无效。");
      }
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
        throw new HttpError(
          400,
          "Only public HTTP(S) links are allowed. / 来源仅支持公开 HTTP(S) 链接。",
        );
    }
    if (
      body.mod_code &&
      body.mod_code
        .split(/\r?\n/)
        .filter(Boolean)
        .some((line) => !MOD_CODE_LINE.test(line))
    )
      throw new HttpError(
        400,
        "One mod-… code per line, optionally preceded by a label. / 每行填写一个 mod-… 代码，可在前面加名称。",
      );
    const revision = z.coerce
      .number()
      .int()
      .min(0)
      .parse(form.get("revision") || 0);
    if (current && current.revision !== revision)
      throw new HttpError(409, "Updated elsewhere; reload. / 记录已更新，请刷新后编辑。");
    let file_key = current?.file_key || null,
      file_name = current?.file_name || "",
      file_size = current?.file_size || 0,
      sha256 = current?.sha256 || "";
    // m15 — couverture OBLIGATOIRE : toute nouvelle soumission, et toute
    // édition communautaire par son auteur d'un mod qui n'en a pas encore
    // (la re-soumission repasse en revue). Exemptées : fiches éditoriales
    // et retouches de modération par un admin. Contrôlé AVANT tout put R2.
    const cover = form.get("cover");
    const coverRequired = creating || (current!.origin === "community" && !admin);
    if (coverRequired && !current?.cover_key && !(cover instanceof File && cover.size))
      throw new HttpError(400, COVER_ERRORS.missing, "cover_required");
    const file = form.get("file");
    if (file instanceof File && file.size) {
      // m15 (17/12/2026) — .png accepté en plus de .lua / .zip : extension
      // ET signature magique (\x89PNG…) vérifiées, stocké en image/png.
      const ext = modFileKind(file.name);
      if (!ext || file.size > MOD_FILE_MAX_BYTES)
        throw new HttpError(
          400,
          "Upload a Lua, ZIP or PNG file up to 10 MB. / 仅支持 10 MB 以内的 Lua、ZIP 或 PNG 文件。",
        );
      const data = new Uint8Array(await file.arrayBuffer());
      const problem = modFileContentProblem(ext, data);
      if (problem) throw new HttpError(400, problem);
      sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)))
        .map((n) => n.toString(16).padStart(2, "0"))
        .join("");
      file_key = `mods/${id}/${crypto.randomUUID()}/mod.${ext}`;
      uploaded.push(file_key);
      file_name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 120);
      file_size = file.size;
      await BUCKET.put(file_key, data, {
        httpMetadata: { contentType: modFileContentType(ext) },
      });
    }
    // Couverture : même norme que les cartes — magic bytes PNG/JPEG + purge
    // des métadonnées (EXIF/GPS…) AVANT le put R2.
    let cover_key = current?.cover_key || null,
      cover_type = current?.cover_type || null;
    if (cover instanceof File && cover.size) {
      const inspection = inspectImage(new Uint8Array(await cover.arrayBuffer()), MOD_COVER_MAX_BYTES);
      if ("error" in inspection) throw new HttpError(400, COVER_ERRORS[inspection.error]);
      cover_key = `mods/${id}/${crypto.randomUUID()}/cover`;
      cover_type = inspection.type;
      uploaded.push(cover_key);
      await BUCKET.put(cover_key, inspection.bytes, { httpMetadata: { contentType: cover_type } });
    }
    if (creating && !body.mod_code && !body.source_url && !file_key)
      throw new HttpError(
        400,
        "Add a Mod code, source link or file. / 请至少填写 Mod 码、来源链接或上传文件。",
      );
    const now = new Date().toISOString(),
      since = new Date(Date.now() - 86400000).toISOString(),
      curated = !!current && current.origin !== "community",
      status = curated ? "approved" : "pending";
    if (creating) {
      const r = await DB.prepare(
        "INSERT INTO community_mods (id,owner_id,origin,body,status,revision,created_at,updated_at,feedback,file_key,file_name,file_size,sha256,kind_custom,cover_key,cover_type) SELECT ?,?,'community',?,'pending',0,?,?,'',?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM community_mods WHERE owner_id=? AND status='pending')<3 AND (SELECT COUNT(*) FROM community_mods WHERE owner_id=? AND created_at>?)<5",
      )
        .bind(
          id,
          user.userId,
          JSON.stringify(body),
          now,
          now,
          file_key,
          file_name,
          file_size,
          sha256,
          kind_custom,
          cover_key,
          cover_type,
          user.userId,
          user.userId,
          since,
        )
        .run();
      if (r.meta.changes !== 1)
        throw new HttpError(
          429,
          "Limit: 3 pending submissions and 5 new submissions per day. / 最多 3 份待审核，每日最多 5 次新投稿。",
        );
    } else {
      if (curated && seedRecord(id)) {
        const seed = seedRecord(id)!;
        await DB.prepare(
          "INSERT OR IGNORE INTO community_mods (id,owner_id,origin,body,status,revision,created_at,updated_at,feedback,file_key,file_name,file_size,sha256) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        )
          .bind(
            seed.id,
            seed.owner_id,
            seed.origin,
            seed.body,
            seed.status,
            seed.revision,
            seed.created_at,
            seed.updated_at,
            "",
            null,
            "",
            0,
            "",
          )
          .run();
      }
      const r = await DB.prepare(
        "UPDATE community_mods SET body=?,status=?,feedback='',revision=revision+1,updated_at=?,review_token=NULL,file_key=?,file_name=?,file_size=?,sha256=?,kind_custom=?,cover_key=?,cover_type=? WHERE id=? AND revision=? AND (?=1 OR owner_id=?) AND (?=1 OR status='pending' OR (SELECT COUNT(*) FROM community_mods WHERE owner_id=? AND status='pending')<3)",
      )
        .bind(
          JSON.stringify(body),
          status,
          now,
          file_key,
          file_name,
          file_size,
          sha256,
          kind_custom,
          cover_key,
          cover_type,
          id,
          revision,
          admin ? 1 : 0,
          user.userId,
          curated ? 1 : 0,
          current!.owner_id,
        )
        .run();
      if (r.meta.changes !== 1)
        throw new HttpError(
          409,
          "Entry changed or pending limit reached. Reload or wait for review. / 记录已更新或待审数量已满，请刷新或等待审核。",
        );
    }
    const saved = await rawMod(id);
    // Replacement is complete. Remove only the previous, now-unreferenced object;
    // preserve it if the reference check is uncertain. Current files are never GC'd.
    const replaced = [
      current?.file_key && current.file_key !== saved?.file_key ? current.file_key : null,
      current?.cover_key && current.cover_key !== saved?.cover_key ? current.cover_key : null,
    ].filter((key): key is string => !!key);
    for (const key of uploaded.length ? replaced : []) {
      try {
        const used = await DB.prepare(
          "SELECT id FROM community_mods WHERE file_key=? OR cover_key=?",
        )
          .bind(key, key)
          .first();
        if (!used) await BUCKET.delete(key);
      } catch {
        /* Best effort only; do not turn a committed save into an error. */
      }
    }
    return json({ item: publicMod(saved!, true) }, creating ? 201 : 200);
  } catch (e) {
    for (const key of uploaded) {
      try {
        const used = await bindings()
          .DB.prepare("SELECT id FROM community_mods WHERE file_key=? OR cover_key=?")
          .bind(key, key)
          .first();
        if (!used) await bindings().BUCKET.delete(key);
      } catch {
        /* Preserve on uncertain commit; never remove a possibly referenced object. */
      }
    }
    if (e instanceof HttpError)
      return json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return json(
        {
          error:
            "Invalid fields. Check lengths, required values and formats. / 字段不完整或超出限制，请检查输入。",
        },
        400,
      );
    console.error("Mod request failed", e instanceof Error ? e.message : "Unknown");
    return json(
      {
        error:
          "Service unavailable. Your form is retained; please retry. / 服务暂时不可用，表单仍保留，请稍后重试。",
      },
      503,
    );
  } finally {
    await discardUnusedBody(req, 13 * 1024 * 1024);
  }
}
export { route as GET, route as POST, route as PATCH, route as DELETE };

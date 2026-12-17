import { z } from "zod";
import { normalizeModsText } from "@/lib/map-mods";
import {
  bindings,
  identity,
  publicMap,
  approvedMaps,
  HttpError,
  sameOrigin,
  limitedBody,
  json,
  type MapRecord,
  discardUnusedBody,
} from "@/lib/atlas-server";
import { ownMaps } from "@/lib/account-server";
import { canViewCreation, decideVisibilityChange, visibilityValues } from "@/lib/visibility";
import { inspectCover } from "@/lib/profile";
import {
  MAP_PACKAGE_MAX_BYTES,
  mapPackageContentOk,
  mapPackageContentType,
  mapPackageFallbackName,
  mapPackageKind,
  storedMapPackageKind,
} from "@/lib/map-files";
import { mapCodeLooksPlausible, mapTestStates } from "@/lib/map-code";
import { TEAM_FORMAT_MAX_LENGTH, checkTeamFormat, teamFormatServerMessages } from "@/lib/team-format";
import { POPULATION_MAX_LENGTH, checkPopulation, populationServerMessages } from "@/lib/map-population";
import {
  creationDeleteAttemptKey,
  deletionRateLimited,
  deletionRetryAfterSec,
  CREATION_DELETE_BUDGET,
  mapObjectKeys,
  purgeObjects,
} from "@/lib/deletion";
export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const fields = z.object({
  title: z.string().trim().min(2).max(60),
  author: z.string().trim().min(2).max(40),
  summary: z.string().trim().min(10).max(180),
  description: z.string().trim().min(30).max(6000),
  // Facultatif (2026-12-09) : vide → "" (colonne NOT NULL conservée, rendus sans segment).
  game_version: z.string().trim().max(60).default(""),
  players: z.coerce.number().int().min(1).max(60),
  category: z.enum(["历史战役", "团队对抗", "生存合作", "自定义玩法"]),
  // Une ligne par mod, ordre = ordre de chargement (lib/map-mods) : trim + lignes vides retirées.
  mods: z.string().max(4000).default("").transform(normalizeModsText),
  map_code: z.string().trim().max(150),
  // 0034 — format des équipes (optionnel) ; validé après parse contre
  // `players` (lib/team-format.ts : motif XvX/XvsX ou multi-équipes 2–8, X égaux, équipes × X = players).
  team_format: z.string().max(TEAM_FORMAT_MAX_LENGTH).default(""),
  // 0036 — population (optionnelle, texte libre court « 185% ») ; borne brute
  // large (espaces tolérés), la vraie règle (1–20 car. après normalisation)
  // est appliquée après parse par lib/map-population.ts (code population_*).
  population: z.string().max(POPULATION_MAX_LENGTH * 5).default(""),
  rights: z.literal("true"),
});
const checks = ["ownership", "files", "gameplay", "description"] as const;
async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  // R2 objects written for the in-flight submission; removed in the finally
  // block unless the DB row committed and references them.
  const uploaded: string[] = [];
  let committed = false;
  let submissionId = "";
  try {
    const path = (await ctx.params).path || [];
    const action = path[0];
    // 0031 — `moderator` (moderator/admin/founder) n'ouvre QUE la revue :
    // file ?scope=admin, PATCH review et lecture des fichiers à vérifier.
    // Tout le reste (édition, test-status, visibilité, suppression…) reste admin.
    const { user, admin, moderator } = await identity();
    if (req.method !== "GET") sameOrigin(req);
    if (action === "me" && req.method === "GET")
      return json({
        signedIn: !!user,
        admin,
        // Sessions never carry a fullName (always null), so this response is
        // the same for every signed-in user.
        displayName: "玩家",
        email: user?.email || null,
      });
    if (action === "maps" && req.method === "GET") {
      if (path[1]) {
        // 0024 — publique = approuvée ET publique ; une carte privée reste
        // lisible par son propriétaire et l'admin (404 identique sinon).
        const m = await bindings()
          .DB.prepare("SELECT * FROM maps WHERE id = ? AND status = 'approved'")
          .bind(path[1])
          .first<MapRecord>();
        if (!m || !canViewCreation(m, { userId: user?.userId, admin }))
          throw new HttpError(404, "地图尚未发布或已下架。");
        return json(publicMap(m));
      }
      const url = new URL(req.url);
      const offset = Math.min(10000, Math.max(0, Number(url.searchParams.get("offset")) || 0));
      return json(await approvedMaps(Math.floor(offset), user?.userId ?? null));
    }
    if (action === "files" && path[1] && req.method === "GET") {
      const { DB, BUCKET } = bindings();
      const m = await DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(path[1])
        .first<MapRecord>();
      if (!canViewCreation(m, { userId: user?.userId, admin: moderator }))
        throw new HttpError(404, "文件不可用。");
      const cover = new URL(req.url).searchParams.get("type") === "cover";
      const key = cover ? m!.cover_key : m!.file_key;
      // SB5 : les cartes publiées par code seul n'ont pas d'objet R2 — message
      // distinct de la couverture manquante (file_key = "" par défaute).
      if (!key)
        throw new HttpError(404, cover ? "没有封面。" : "该地图未提供 ZIP 包，请使用游戏内分享码。");
      const obj = await BUCKET.get(key);
      if (!obj) throw new HttpError(404, "文件未找到。");
      // m15b — paquet ZIP OU PNG : type et nom de repli déduits de la clé R2
      // (…/map.png | …/map.zip), puis du nom d'origine ; ancien = ZIP.
      const kind = storedMapPackageKind(m!.file_key, m!.file_name);
      return new Response(obj.body, {
        headers: {
          "Content-Type": cover ? m!.cover_type! : mapPackageContentType(kind),
          "Content-Disposition": cover
            ? "inline"
            : `attachment; filename="${mapPackageFallbackName(kind)}"; filename*=UTF-8''${encodeURIComponent(m!.file_name || mapPackageFallbackName(kind))}`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }
    if (!user) throw new HttpError(401, "请先使用 Discord 登录。");
    const { DB, BUCKET } = bindings();
    if (action === "submissions" && req.method === "GET") {
      const mode = new URL(req.url).searchParams.get("scope");
      if (mode === "admin" && !moderator) throw new HttpError(403, "此账号没有审核权限。");
      // Scope owner : même source que le hub /account (lib/account-server.ts),
      // les compteurs affichés et cette liste ne peuvent pas diverger.
      const r =
        mode === "admin"
          ? await DB.prepare(
              "SELECT * FROM maps WHERE status != 'withdrawn' ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 100",
            ).all<MapRecord>()
          : { results: await ownMaps(user.userId) };
      // SB5-c/D6 — file de modération : avertissements (jamais blocage) sur
      // les codes de partage : format invraisemblable vs `map-XXXXXXXX`, et
      // doublon du code sur une autre carte déjà approuvée (variantes
      // d'éditions légitimes). Une seule requête groupée bornée à 100.
      const flags = new Map<string, { code_implausible: boolean; code_duplicate: boolean }>();
      if (mode === "admin") {
        const dup = await DB.prepare(
          "SELECT a.map_code AS code FROM maps a JOIN maps b ON a.map_code = b.map_code AND a.id != b.id WHERE a.status = 'approved' AND a.visibility = 'public' AND b.status != 'withdrawn' AND a.map_code != '' GROUP BY a.map_code LIMIT 100",
        ).all<{ code: string }>();
        const duplicates = new Set(dup.results.map((row) => row.code));
        for (const m of r.results)
          if (m.map_code)
            flags.set(m.id, {
              code_implausible: !mapCodeLooksPlausible(m.map_code),
              code_duplicate: duplicates.has(m.map_code),
            });
      }
      return json({
        items: r.results.map((m) => ({
          ...publicMap(m),
          status: m.status,
          feedback: m.feedback,
          revision: m.revision,
          ...(flags.get(m.id) || {}),
        })),
        limit: 100,
      });
    }
    if (action === "submissions" && req.method === "POST") {
      const id = uuid.parse(req.headers.get("x-submission-id"));
      submissionId = id;
      const exists = await DB.prepare("SELECT id, owner_id FROM maps WHERE id = ?")
        .bind(id)
        .first<{ id: string; owner_id: string }>();
      if (exists) {
        if (exists.owner_id !== user.userId) throw new HttpError(409, "投稿编号冲突，请刷新。");
        return json({ id, status: "received" });
      }
      const since = new Date(Date.now() - 86400000).toISOString();
      const counts = await DB.prepare(
        "SELECT SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN created_at > ? THEN 1 ELSE 0 END) AS daily FROM maps WHERE owner_id = ?",
      )
        .bind(since, user.userId)
        .first<{ pending: number; daily: number }>();
      if ((counts?.pending || 0) >= 3 || (counts?.daily || 0) >= 5)
        throw new HttpError(429, "每人最多 3 份待审核稿件，24 小时内最多 5 次投稿。请等待审核。");
      if (!req.headers.get("content-type")?.startsWith("multipart/form-data"))
        throw new HttpError(400, "请使用投稿表单上传。");
      const bytes = await limitedBody(req, 13 * 1024 * 1024);
      const form = await new Request(req.url, {
        method: "POST",
        headers: { "content-type": req.headers.get("content-type")! },
        body: bytes,
      }).formData();
      const input = fields.parse(Object.fromEntries(form.entries()));
      const teamFormat = checkTeamFormat(input.team_format, input.players);
      if (!teamFormat.ok)
        throw new HttpError(400, teamFormatServerMessages[teamFormat.problem], `team_format_${teamFormat.problem}`);
      const population = checkPopulation(input.population);
      if (!population.ok)
        throw new HttpError(400, populationServerMessages[population.problem], `population_${population.problem}`);
      const file = form.get("file");
      const cover = form.get("cover");
      // SB5 : code de partage OU paquet — au moins l'un des deux (comme les
      // mods : code OU fichier). m15b : paquet ZIP OU PNG (export image de
      // carte), extension + signature magique. Le refus est serveur, donc
      // toute requête directe contournant le formulaire est couverte.
      const packageKind = file instanceof File ? mapPackageKind(file.name) : "";
      const hasFile =
        file instanceof File &&
        !!packageKind &&
        file.size >= 4 &&
        file.size <= MAP_PACKAGE_MAX_BYTES;
      if (file instanceof File && file.size > 0 && !hasFile)
        throw new HttpError(400, "地图包必须是 10 MB 以内的 ZIP 或 PNG 文件。", "map_package_invalid");
      if (!hasFile && !input.map_code)
        throw new HttpError(400, "请填写游戏内分享码，或上传地图 ZIP / PNG 文件（至少一项）。", "map_code_or_package");
      // m15b — couverture OBLIGATOIRE (au moins 1 image) pour toute nouvelle
      // soumission de carte ; contrôlée avant tout put R2.
      if (!(cover instanceof File) || cover.size === 0)
        throw new HttpError(400, "请上传地图封面图片（PNG 或 JPEG，最大 2 MB）。", "cover_required");
      let fileBytes: Uint8Array<ArrayBuffer> | null = null;
      if (hasFile) {
        fileBytes = new Uint8Array(await (file as File).arrayBuffer());
        if (!mapPackageContentOk(packageKind as "zip" | "png", fileBytes))
          throw new HttpError(
            400,
            packageKind === "png"
              ? "文件不是有效的 PNG 图片。请重新导出地图。"
              : "文件不是有效的 ZIP 格式。请重新打包。",
            "map_package_signature",
          );
      }
      // MINEUR #3 (audit V2-P4) : même norme que les avatars — magic bytes,
      // structure parcourable, et purge EXIF/métadonnées AVANT le put R2.
      // La couverture publiée ne peut plus fuiter de métadonnées (GPS…).
      const inspection = inspectCover(new Uint8Array(await cover.arrayBuffer()));
      if ("error" in inspection) throw new HttpError(400, inspection.error);
      const coverBytes: Uint8Array | null = inspection.bytes;
      const coverType: string | null = inspection.type;
      const sha = fileBytes
        ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", fileBytes)))
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
        : "";
      const attempt = crypto.randomUUID();
      const key = fileBytes
        ? `submissions/${id}/${attempt}/${mapPackageFallbackName(packageKind as "zip" | "png")}`
        : "";
      const coverKey = coverBytes ? `submissions/${id}/${attempt}/cover` : null;
      const now = new Date().toISOString();
      // Both objects are tracked so a failure between or after the puts can
      // never strand a half-uploaded pair in R2 (see finally below).
      if (fileBytes) {
        await BUCKET.put(key, fileBytes, {
          httpMetadata: { contentType: mapPackageContentType(packageKind as "zip" | "png") },
        });
        uploaded.push(key);
      }
      if (coverBytes && coverKey) {
        await BUCKET.put(coverKey, coverBytes, { httpMetadata: { contentType: coverType! } });
        uploaded.push(coverKey);
      }
      try {
        // SB7 : instantané « créateur vérifié » — match EXACT (pas de fuzzy)
        // entre l'auteur saisi et le displayName du compte propriétaire,
        // figé à l'écriture. Aucune réécriture rétroactive des lignes
        // existantes (la migration 0008 pose 0 par défaute).
        const authorVerified = input.author.trim() === user.displayName.trim() ? 1 : 0;
        const r = await DB.prepare(
          "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, map_code, status, file_name, file_key, file_size, sha256, cover_key, cover_type, created_at, author_verified, team_format, population) SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM maps WHERE owner_id = ? AND status = 'pending') < 3 AND (SELECT COUNT(*) FROM maps WHERE owner_id = ? AND created_at > ?) < 5",
        )
          .bind(
            id,
            user.userId,
            input.author,
            input.title,
            input.summary,
            input.description,
            input.game_version,
            input.players,
            input.category,
            input.mods,
            input.map_code,
            fileBytes ? (file as File).name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 120) : "",
            key,
            fileBytes ? (file as File).size : 0,
            sha,
            coverKey,
            coverType,
            now,
            authorVerified,
            teamFormat.value,
            population.value,
            user.userId,
            user.userId,
            since,
          )
          .run();
        if (r.meta.changes !== 1) throw new HttpError(429, "已达到投稿限额，请稍后再试。");
      } catch (e) {
        const saved = await DB.prepare("SELECT file_key FROM maps WHERE id = ? AND owner_id = ?")
          .bind(id, user.userId)
          .first<{ file_key: string }>();
        if (!saved || saved.file_key !== key)
          await BUCKET.delete([key, ...(coverKey ? [coverKey] : [])]);
        if (!saved) throw e;
      }
      committed = true;
      return json({ id, status: "pending" }, 201);
    }
    if (action === "review" && path[1] && req.method === "PATCH") {
      if (!moderator) throw new HttpError(403, "此账号没有审核权限。");
      const body = z
        .object({
          status: z.enum(["approved", "rejected"]),
          feedback: z.string().trim().min(5).max(2000),
          revision: z.number().int().min(0),
          checks: z.array(z.enum(["ownership", "files", "gameplay", "description"])),
        })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 12000))));
      const m = await DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(path[1])
        .first<MapRecord>();
      if (!m || m.status === "withdrawn") throw new HttpError(404, "稿件不存在或已撤回。");
      // R1 (revue sécu 12/12) : un MODÉRATEUR (non admin) ne valide/refuse
      // jamais sa propre soumission — relecture indépendante obligatoire.
      // Administration/fondateur : pouvoir complet inchangé.
      if (!admin && m.owner_id === user.userId)
        throw new HttpError(403, "版主不能审核自己的投稿。 / Moderators cannot review their own submission.", "own_submission");
      if (body.status === "approved" && checks.some((c) => !body.checks.includes(c)))
        throw new HttpError(400, "发布前必须完成全部四项人工检查。");
      if (m.revision !== body.revision)
        throw new HttpError(409, "稿件已被其他操作更新，请刷新后重试。");
      const token = crypto.randomUUID(),
        now = new Date().toISOString();
      const r = await DB.batch([
        DB.prepare(
          "UPDATE maps SET status = ?, feedback = ?, reviewed_at = ?, revision = revision + 1, review_token = ? WHERE id = ? AND revision = ? AND status != 'withdrawn'",
        ).bind(body.status, body.feedback, now, token, m.id, body.revision),
        DB.prepare(
          "INSERT INTO reviews (id,map_id,reviewer_id,action,feedback,checklist,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM maps WHERE id = ? AND review_token = ?)",
        ).bind(
          token,
          m.id,
          user.userId,
          body.status,
          body.feedback,
          JSON.stringify(body.checks),
          now,
          m.id,
          token,
        ),
      ]);
      if (r[0].meta.changes !== 1) throw new HttpError(409, "稿件状态已变化，请刷新。");
      return json({ id: m.id, status: body.status });
    }
    if (action === "test-status" && path[1] && req.method === "PATCH") {
      // SB6 — statut de test déclaré par l'auteur après publication (vocabulaire
      // collection : untested/working/issues/unavailable). Surplomb admin possible.
      // Ne repasse JAMAIS la carte en modération : seul le statut de test, ses
      // notes, sa date et la révision bougent. L'instantané test_updated_at /
      // test_set_by forme l'historique simple ; toute bascule du dernier
      // rédacteur (surplomb admin, ou écrasement par l'auteur d'un statut
      // posé par un admin) est en plus journalisée dans reviews (action
      // test_status) comme les décisions de modération.
      if (!user) throw new HttpError(401, "请先登录。");
      const body = z
        .object({
          status: z.enum(mapTestStates),
          tested_at: z.string().trim().max(10).default(""),
          game_version: z.string().trim().max(100).default(""),
          notes: z.string().trim().max(4000),
          revision: z.number().int().min(0),
        })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 12000))));
      if (
        body.tested_at &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(body.tested_at) ||
          body.tested_at > new Date().toISOString().slice(0, 10))
      )
        throw new HttpError(400, "测试日期无效或晚于今天。");
      if (body.status !== "untested" && (!body.tested_at || !body.notes))
        throw new HttpError(400, "更新实测状态前，请填写测试日期和测试记录。");
      const m = await DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(path[1])
        .first<MapRecord>();
      if (!m || m.status !== "approved") throw new HttpError(404, "仅已发布的地图可以更新测试状态。");
      if (!admin && m.owner_id !== user.userId)
        throw new HttpError(403, "只有地图作者或管理员可以更新测试状态。");
      const now = new Date().toISOString();
      const token = crypto.randomUUID();
      const statements = [
        DB.prepare(
          "UPDATE maps SET test_status = ?, test_updated_at = ?, test_set_by = ?, test_notes = ?, game_version = ?, revision = revision + 1, review_token = ? WHERE id = ? AND revision = ? AND status = 'approved'",
        ).bind(
          body.status,
          now,
          admin ? "admin" : "author",
          body.notes,
          body.game_version || m.game_version,
          token,
          m.id,
          body.revision,
        ),
      ];
      // MINEUR #4 (audit V2-P4) : traçabilité symétrique. Toute bascule du
      // dernier rédacteur est journalisée dans reviews (action test_status) :
      // surplomb admin sur une déclaration auteur, ET écrasement par l'auteur
      // d'un statut posé par un admin. La première déclaration auteur (pas
      // d'écrasement) n'est pas journalisée.
      if ((admin && m.test_set_by !== "admin") || (!admin && m.test_set_by === "admin"))
        statements.push(
          DB.prepare(
            "INSERT INTO reviews (id,map_id,reviewer_id,action,feedback,checklist,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM maps WHERE id = ? AND review_token = ?)",
          ).bind(
            token,
            m.id,
            user.userId,
            "test_status",
            `${body.status} · ${body.notes}`.slice(0, 2000),
            "[]",
            now,
            m.id,
            token,
          ),
        );
      const r = await DB.batch(statements);
      if (r[0].meta.changes !== 1) throw new HttpError(409, "档案已被更新，请刷新后重试。");
      return json({ id: m.id, test_status: body.status, test_updated_at: now, revision: body.revision + 1 });
    }
    if (action === "visibility" && path[1] && req.method === "PATCH") {
      // 0024 — bascule privé/public par l'AUTEUR (ou un admin). Propriété
      // revérifiée ici depuis la session ; seulement sur une carte approuvée
      // (pending/rejected/withdrawn : déjà non publique → 409). Repasser en
      // public est sûr : toute édition renvoie la carte en modération
      // (app/api/editor/[id]), le contenu affiché est donc toujours celui
      // approuvé. Chaque bascule est journalisée dans reviews.
      const body = z
        .object({ visibility: z.enum(visibilityValues), revision: z.number().int().min(0) })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 2048))));
      const m = await DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(path[1])
        .first<MapRecord>();
      const decision = decideVisibilityChange(m, { userId: user.userId, admin }, body.visibility);
      if (!decision.ok)
        return json(
          {
            error:
              decision.code === "not_published"
                ? "仅已发布的地图可以切换公开或私密。"
                : decision.code === "forbidden"
                  ? "只有地图作者或管理员可以切换可见性。"
                  : "稿件不存在或已撤回。",
            code: decision.code,
          },
          decision.status,
        );
      if (!decision.changed)
        return json({ id: m!.id, visibility: body.visibility, revision: m!.revision });
      if (m!.revision !== body.revision)
        throw new HttpError(409, "稿件已被其他操作更新，请刷新后重试。");
      const token = crypto.randomUUID(),
        now = new Date().toISOString();
      const r = await DB.batch([
        DB.prepare(
          "UPDATE maps SET visibility = ?, revision = revision + 1, review_token = ? WHERE id = ? AND revision = ? AND status = 'approved' AND (owner_id = ? OR ? = 1)",
        ).bind(body.visibility, token, m!.id, body.revision, user.userId, admin ? 1 : 0),
        DB.prepare(
          "INSERT INTO reviews (id,map_id,reviewer_id,action,feedback,checklist,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM maps WHERE id = ? AND review_token = ?)",
        ).bind(token, m!.id, user.userId, `visibility_${body.visibility}`, "", "[]", now, m!.id, token),
      ]);
      if (r[0].meta.changes !== 1) throw new HttpError(409, "稿件已被其他操作更新，请刷新后重试。");
      return json({ id: m!.id, visibility: body.visibility, revision: body.revision + 1 });
    }
    if (action === "withdraw" && path[1] && req.method === "POST") {
      const r = await DB.prepare(
        "UPDATE maps SET status = 'withdrawn', revision = revision + 1 WHERE id = ? AND owner_id = ? AND status != 'withdrawn'",
      )
        .bind(path[1], user.userId)
        .run();
      if (r.meta.changes !== 1) throw new HttpError(404, "稿件不存在或已撤回。");
      return json({ status: "withdrawn" });
    }
    if (action === "submissions" && path[1] && req.method === "DELETE") {
      // SB4 — suppression définitive d'une de SES cartes (D4 ADOPTÉE : purge
      // de la ligne + reviews associées + objets R2). La propriété est
      // vérifiée côté serveur depuis la session : anonyme → 401 (garde
      // commune), tiers → 403 (IDOR impossible), admin autorisé (modération,
      // même capacité que la file /admin). La révision attendue protège des
      // suppressions concurrentes (409, jamais d'écrasement aveugle).
      const retry = await deletionRetryAfterSec(
        creationDeleteAttemptKey(user.userId),
        CREATION_DELETE_BUDGET,
      );
      if (retry)
        return deletionRateLimited(retry, "操作过于频繁，请稍后再试。");
      const body = z
        .object({ revision: z.number().int().min(0) })
        .parse(JSON.parse(new TextDecoder().decode(await limitedBody(req, 2048))));
      const m = await DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(path[1])
        .first<MapRecord>();
      if (!m) throw new HttpError(404, "稿件不存在或已删除。");
      if (m.owner_id !== user.userId && !admin)
        throw new HttpError(403, "只有地图作者或管理员可以删除此稿件。");
      const keys = mapObjectKeys(m);
      // Ordre FK : reviews avant la ligne carte. Garde-fou transactionnel :
      // la purge des reviews n’a lieu QUE si la révision courante correspond —
      // un lot D1 commite les changes=0 (pas d’erreur), donc sans ce garde une
      // révision périmée purgerait l’historique en conservant la carte. Ici,
      // révision différente → ZÉRO écriture dans tout le lot.
      const r = await DB.batch([
        DB.prepare(
          "DELETE FROM reviews WHERE map_id = ? AND (SELECT revision FROM maps WHERE id = ?) = ?",
        ).bind(m.id, m.id, body.revision),
        DB.prepare("DELETE FROM maps WHERE id = ? AND revision = ?").bind(m.id, body.revision),
      ]);
      if (r[1].meta.changes !== 1)
        throw new HttpError(409, "稿件已被其他操作更新，请刷新后重试。");
      // Purge R2 post-commit : uniquement les clés plus référencées nulle part.
      const purged = await purgeObjects(keys);
      return json({ id: m.id, deleted: true, purged_objects: purged.length });
    }
    throw new HttpError(404, "接口不存在。");
  } catch (e) {
    if (e instanceof HttpError)
      return json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status);
    if (e instanceof z.ZodError)
      return json({ error: "表单字段不完整或超出限制，请检查输入。" }, 400);
    if (e instanceof SyntaxError) return json({ error: "请求格式有误。" }, 400);
    console.error("Atlas request failed", e instanceof Error ? e.message : "Unknown failure");
    return json({ error: "服务暂时不可用，输入内容仍保留。请稍后重试。" }, 503);
  } finally {
    if (!committed && uploaded.length) {
      // Conservative cleanup (pattern of app/api/editor/[id]/route.ts): drop
      // only the uploaded objects no committed row references. On any
      // uncertainty — DB error, raced insert, unknown state — keep the
      // objects rather than delete something possibly referenced.
      try {
        const { DB, BUCKET } = bindings();
        const current = submissionId
          ? await DB.prepare("SELECT file_key, cover_key FROM maps WHERE id = ?")
              .bind(submissionId)
              .first<{ file_key: string | null; cover_key: string | null }>()
          : null;
        const orphaned = uploaded.filter(
          (candidate) => candidate !== current?.file_key && candidate !== current?.cover_key,
        );
        if (orphaned.length) await BUCKET.delete(orphaned);
      } catch {
        /* Best effort only; never mask the original response. */
      }
    }
    await discardUnusedBody(req, 13 * 1024 * 1024);
  }
}
export { route as GET, route as POST, route as PATCH, route as DELETE };

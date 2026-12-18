import { z } from "zod";
import { normalizeModsText } from "@/lib/map-mods";
import {
  bindings,
  identity,
  sameOrigin,
  limitedBody,
  HttpError,
  json,
  publicMap,
  type MapRecord,
  discardUnusedBody,
} from "@/lib/atlas-server";
import { featuredRow, getFeaturedMap } from "@/lib/featured-server";
import { inspectCover } from "@/lib/profile";
import { TEAM_FORMAT_MAX_LENGTH, checkTeamFormat, teamFormatServerMessages } from "@/lib/team-format";
import { POPULATION_MAX_LENGTH, checkPopulation, populationServerMessages } from "@/lib/map-population";
export const dynamic = "force-dynamic";
const metadata = z.object({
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
  // 0034 — format des équipes (optionnel, cartes D1 uniquement) ; mêmes règles
  // que la soumission (lib/team-format.ts), validé après parse contre players.
  team_format: z.string().max(TEAM_FORMAT_MAX_LENGTH).optional(),
  // 0036 — population (optionnelle, texte libre court) ; mêmes règles que la
  // soumission (lib/map-population.ts), appliquées après parse.
  population: z.string().max(POPULATION_MAX_LENGTH * 5).optional(),
  revision: z.coerce.number().int().min(0),
  rules: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        value: z.string().trim().min(1).max(140),
      }),
    )
    .max(12)
    .optional(),
});
async function handle(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uploaded: string[] = [];
  let committed = false;
  let targetId = "";
  try {
    const { id } = await params;
    targetId = id;
    const { user, admin } = await identity();
    if (!user) throw new HttpError(401, "请先登录。");
    const featured = id === "stalingrad";
    if (featured && !admin) throw new HttpError(403, "只有管理员可以编辑斯大林格勒档案。");
    const { DB, BUCKET } = bindings();
    const row = featured
      ? null
      : await DB.prepare("SELECT * FROM maps WHERE id = ?").bind(id).first<MapRecord>();
    if (!featured && (!row || (!admin && row.owner_id !== user.userId)))
      throw new HttpError(404, "没有可编辑的地图。");
    if (req.method === "GET")
      return json(
        featured
          ? await getFeaturedMap()
          : {
              ...publicMap(row!),
              revision: row!.revision,
              status: row!.status,
              // SB5 : une carte par code seul n'a pas de ZIP (file_key "").
              has_file: !!row!.file_key,
            },
      );
    sameOrigin(req);
    const bytes = await limitedBody(req, 13 * 1024 * 1024);
    const form = await new Request(req.url, {
      method: "POST",
      headers: { "content-type": req.headers.get("content-type") || "" },
      body: bytes,
    }).formData();
    const values = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    const input = metadata.parse({
      ...values,
      rules: featured ? JSON.parse(String(form.get("rules") || "[]")) : undefined,
    });
    const old = featured ? await featuredRow() : row;
    // Champ « version testée » retiré du formulaire carte (12/12/2026, même
    // règle que les mods) : absent du formulaire → valeur existante conservée
    // (jamais effacée par une édition).
    if (!form.has("game_version")) {
      let previous: unknown = row?.game_version;
      if (featured)
        try {
          previous = (
            JSON.parse(String((old && "body" in old && old.body) || "{}")) as {
              game_version?: unknown;
            }
          ).game_version;
        } catch {
          previous = "";
        }
      input.game_version = typeof previous === "string" ? previous : "";
    }
    // 0034 — format des équipes : champ absent (client antérieur) ⇒ valeur
    // existante conservée si elle reste cohérente avec le nouveau max de
    // joueurs, sinon effacée (jamais de format incohérent écrit).
    let teamFormat: string | null = null;
    if (!featured) {
      if (input.team_format === undefined) {
        const kept = checkTeamFormat(row?.team_format ?? "", input.players);
        teamFormat = kept.ok ? kept.value : null;
      } else {
        const checked = checkTeamFormat(input.team_format, input.players);
        if (!checked.ok)
          throw new HttpError(400, teamFormatServerMessages[checked.problem], `team_format_${checked.problem}`);
        teamFormat = checked.value;
      }
    }
    // 0036 — population : champ absent (client antérieur) ⇒ valeur existante
    // conservée (assainie) ; présent ⇒ validée (vide ⇒ NULL).
    let population: string | null = null;
    if (!featured) {
      if (input.population === undefined) {
        const kept = checkPopulation(row?.population ?? "");
        population = kept.ok ? kept.value : null;
      } else {
        const checked = checkPopulation(input.population);
        if (!checked.ok)
          throw new HttpError(400, populationServerMessages[checked.problem], `population_${checked.problem}`);
        population = checked.value;
      }
    }
    if ((old?.revision || 0) !== input.revision)
      throw new HttpError(409, "这份档案已被更新，请另存当前文字后重新加载。");
    // Carte « code seul » (SB5) : file_key = "" (colonne NOT NULL) — le
    // conserver tel quel ; `|| null` cassait toute édition de ces cartes
    // (NOT NULL constraint failed: maps.file_key → 503). featured_maps
    // accepte NULL.
    let fileKey: string | null = old?.file_key ?? (featured ? null : ""),
      fileName = old?.file_name || "",
      fileSize = old?.file_size || 0,
      sha = old?.sha256 || "",
      coverKey = old?.cover_key || null,
      coverType = old?.cover_type || null;
    for (const kind of ["file", "cover"] as const) {
      const file = form.get(kind);
      if (!(file instanceof File) || file.size === 0) continue;
      const limit = kind === "file" ? 10 * 1024 * 1024 : 2 * 1024 * 1024;
      if (file.size > limit)
        throw new HttpError(
          400,
          kind === "file" ? "地图包不能超过 10 MB。" : "封面不能超过 2 MB。",
        );
      const content = new Uint8Array(await file.arrayBuffer());
      let stored: Uint8Array<ArrayBufferLike> = content;
      let mime = "application/zip";
      if (kind === "file") {
        if (
          !file.name.toLowerCase().endsWith(".zip") ||
          content[0] !== 80 ||
          content[1] !== 75 ||
          !((content[2] === 3 && content[3] === 4) || (content[2] === 5 && content[3] === 6))
        )
          throw new HttpError(400, "请选择有效 ZIP 地图包。");
      } else {
        // MINEUR #3 (audit V2-P4) : couvertures d'édition soumises à la même
        // norme que les avatars — structure parcourable + purge EXIF/texte
        // AVANT le put R2 (inspectCover, lib/profile.ts).
        const inspection = inspectCover(content);
        if ("error" in inspection) throw new HttpError(400, inspection.error);
        stored = inspection.bytes;
        mime = inspection.type;
      }
      const key = `edits/${id}/${crypto.randomUUID()}/${kind}`;
      await BUCKET.put(key, stored, { httpMetadata: { contentType: mime } });
      uploaded.push(key);
      if (kind === "file") {
        fileKey = key;
        fileName = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 120);
        fileSize = file.size;
        sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", content)))
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("");
      } else {
        coverKey = key;
        coverType = mime;
      }
    }
    const now = new Date().toISOString();
    const { revision, ...body } = input;
    // SB7 : l'instantané « créateur vérifié » suit chaque écriture de la
    // ligne (match exact auteur ↔ displayName du compte). Un changement de
    // pseudo ou d'auteur éteint le badge au prochain enregistrement — mais
    // les publications existantes ne sont JAMAIS réécrites en tâche de fond.
    const authorVerified = input.author.trim() === user.displayName.trim() ? 1 : 0;
    const result = featured
      ? await DB.prepare(
          "INSERT INTO featured_maps (id,body,revision,updated_at,updated_by,file_key,file_name,file_size,sha256,cover_key,cover_type) VALUES (?,?,1,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, revision=featured_maps.revision+1, updated_at=excluded.updated_at, updated_by=excluded.updated_by, file_key=excluded.file_key, file_name=excluded.file_name, file_size=excluded.file_size, sha256=excluded.sha256, cover_key=excluded.cover_key, cover_type=excluded.cover_type WHERE featured_maps.revision = ?",
        )
          .bind(
            id,
            JSON.stringify(body),
            now,
            user.userId,
            fileKey,
            fileName,
            fileSize,
            sha,
            coverKey,
            coverType,
            revision,
          )
          .run()
      : await DB.prepare(
          "UPDATE maps SET title=?,author=?,summary=?,description=?,game_version=?,players=?,category=?,mods=?,map_code=?,file_key=?,file_name=?,file_size=?,sha256=?,cover_key=?,cover_type=?,status='pending',feedback='',reviewed_at=NULL,review_token=NULL,author_verified=?,team_format=?,population=?,revision=revision+1 WHERE id=? AND revision=? AND (status=\'pending\' OR (SELECT COUNT(*) FROM maps AS queue WHERE queue.owner_id=maps.owner_id AND queue.status=\'pending\')<3)",
        )
          .bind(
            input.title,
            input.author,
            input.summary,
            input.description,
            input.game_version,
            input.players,
            input.category,
            input.mods,
            input.map_code,
            fileKey,
            fileName,
            fileSize,
            sha,
            coverKey,
            coverType,
            authorVerified,
            teamFormat,
            population,
            id,
            revision,
          )
          .run();
    if (result.meta.changes !== 1)
      throw new HttpError(409, "档案已被更新，或已有 3 份待审核稿件；本次修改未保存。");
    committed = true;
    return json({ id, revision: revision + 1, status: featured ? "editorial" : "pending" });
  } catch (e) {
    if (e instanceof HttpError)
      return json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return json({ error: "请检查必填字段、人数范围和文字长度。" }, 400);
    console.error("Map editor failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "保存未完成，表单内容仍保留，请稍后重试。" }, 503);
  } finally {
    if (!committed && uploaded.length) {
      try {
        const { DB, BUCKET } = bindings();
        const current = await DB.prepare(
          targetId === "stalingrad"
            ? "SELECT file_key,cover_key FROM featured_maps WHERE id=?"
            : "SELECT file_key,cover_key FROM maps WHERE id=?",
        )
          .bind(targetId)
          .first<{ file_key: string | null; cover_key: string | null }>();
        const orphaned = uploaded.filter(
          (key) => key !== current?.file_key && key !== current?.cover_key,
        );
        if (orphaned.length) await BUCKET.delete(orphaned);
      } catch {
        console.error("Map editor temporary upload cleanup failed");
      }
    }
    await discardUnusedBody(req, 13 * 1024 * 1024);
  }
}
export const GET = handle;
export const PATCH = handle;

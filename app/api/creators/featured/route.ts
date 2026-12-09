import { identity, sameOrigin, limitedBody, HttpError, json } from "@/lib/atlas-server";
import { setCreatorFeatured, type FeaturedAction } from "@/lib/creators-server";

export const dynamic = "force-dynamic";

/** PATCH /api/creators/featured — admin : { id, action: feature | unfeature
 *  | up | down } sur un créateur PUBLIÉ (migration 0022, featured_rank).
 *  Réponse { featured: [{ id, rank }] } : rangs à jour du bloc « À la une »
 *  (les deux surfaces admin — modération et gestion bannière — s'y
 *  resynchronisent). */
const ACTIONS = new Set<FeaturedAction>(["feature", "unfeature", "up", "down"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(req: Request) {
  try {
    const bytes = await limitedBody(req, 1024);
    sameOrigin(req);
    const { user, admin } = await identity();
    if (!user) throw new HttpError(401, "请先登录。 / Please sign in.");
    if (!admin) throw new HttpError(403, "需要管理员权限。 / Admin access required.");
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new HttpError(400, "提交内容不是有效 JSON。 / Body is not valid JSON.");
    }
    const source = (body ?? {}) as Record<string, unknown>;
    const id = typeof source.id === "string" ? source.id : "";
    if (!UUID.test(id)) throw new HttpError(400, "创作者 ID 无效。 / Invalid creator id.");
    if (typeof source.action !== "string" || !ACTIONS.has(source.action as FeaturedAction))
      throw new HttpError(400, "动作必须是 feature、unfeature、up 或 down。 / Action must be feature, unfeature, up or down.");
    return json({ featured: await setCreatorFeatured(id, source.action as FeaturedAction) });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("Creator featured update failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "暂时无法处理，请稍后重试。 / Unavailable right now, try again later." }, 503);
  }
}

import { identity, sameOrigin, limitedBody, HttpError, json } from "@/lib/atlas-server";
import {
  FEATURED_ITEM_ACTIONS,
  featuredItemRanks,
  isFeaturedItemId,
  isFeaturedKind,
  setItemFeatured,
  type FeaturedItemAction,
} from "@/lib/featured-items";

export const dynamic = "force-dynamic";

/** « À la une » des cartes et mods (migration 0026) — patron de
 *  /api/creators/featured. Admin uniquement (identity() → getChatGPTUser,
 *  comme requireChatGPTUser côté page /admin).
 *   GET   ?type=map|mod             → { featured: [{ id, rank }] }
 *   PATCH { type, id, action }      → { featured: [{ id, rank }] } à jour
 *   (action : feature | unfeature | up | down). */
async function requireAdmin() {
  const { user, admin } = await identity();
  if (!user) throw new HttpError(401, "请先登录。 / Please sign in.");
  if (!admin) throw new HttpError(403, "需要管理员权限。 / Admin access required.");
  return user;
}

function failure(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error("Featured items failed", e instanceof Error ? e.message : "unknown");
  return json(
    { error: "暂时无法处理，请稍后重试。 / Unavailable right now, try again later." },
    503,
  );
}

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const type = new URL(req.url).searchParams.get("type");
    if (!isFeaturedKind(type))
      throw new HttpError(400, "类型必须是 map 或 mod。 / Type must be map or mod.");
    return json({ featured: await featuredItemRanks(type) });
  } catch (e) {
    return failure(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const bytes = await limitedBody(req, 1024);
    sameOrigin(req);
    const user = await requireAdmin();
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new HttpError(400, "提交内容不是有效 JSON。 / Body is not valid JSON.");
    }
    const source = (body ?? {}) as Record<string, unknown>;
    if (!isFeaturedKind(source.type))
      throw new HttpError(400, "类型必须是 map 或 mod。 / Type must be map or mod.");
    if (!isFeaturedItemId(source.id)) throw new HttpError(400, "内容 ID 无效。 / Invalid id.");
    const action = source.action;
    if (typeof action !== "string" || !FEATURED_ITEM_ACTIONS.includes(action as FeaturedItemAction))
      throw new HttpError(
        400,
        "动作必须是 feature、unfeature、up 或 down。 / Action must be feature, unfeature, up or down.",
      );
    return json({
      featured: await setItemFeatured(
        source.type,
        source.id,
        action as FeaturedItemAction,
        user.userId,
      ),
    });
  } catch (e) {
    return failure(e);
  }
}

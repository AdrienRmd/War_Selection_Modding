import { identity, json, HttpError } from "@/lib/atlas-server";
import { listPlayers, RolesUnavailableError } from "@/lib/roles-server";
import { normalizePlayerQuery, parsePlayerSort } from "@/lib/roles";

export const dynamic = "force-dynamic";

/** GET /api/admin/users?q=&sort=name_asc|name_desc|seen_desc|seen_asc — comptes
 *  (0031). ADMINISTRATION UNIQUEMENT (admin/founder ; modérateur ⇒ 403).
 *  La page /admin/joueurs lit la même fonction côté serveur (sans JS). */
export async function GET(req: Request) {
  try {
    const { user, role, admin } = await identity();
    if (!user || !role || !admin)
      throw new HttpError(403, "需要管理员权限。 / Admin access required.");
    const url = new URL(req.url);
    const data = await listPlayers(
      { userId: user.userId, role },
      {
        q: normalizePlayerQuery(url.searchParams.get("q")),
        sort: parsePlayerSort(url.searchParams.get("sort")),
      },
    );
    return json(data);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: "forbidden" }, e.status);
    if (e instanceof RolesUnavailableError)
      return json(
        { error: "迁移 0031 尚未应用。 / Migration 0031 not applied.", code: "unavailable" },
        503,
      );
    console.error("Players API failed", e instanceof Error ? e.message : "unknown");
    return json(
      { error: "暂时无法处理请求。 / Temporarily unavailable.", code: "unavailable" },
      503,
    );
  }
}

import { z } from "zod";
import { identity, json, sameOrigin, limitedBody, HttpError } from "@/lib/atlas-server";
import { roleTarget, writeRole, RolesUnavailableError } from "@/lib/roles-server";
import { ROLES, decideRoleChange, isAdminRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

/** PATCH /api/admin/users/<id>/role { role } — changement de rôle (0031).
 *  Gardes SERVEUR (lib/roles.ts decideRoleChange, revérifiées ici à chaque
 *  appel, indépendamment des options affichées) :
 *   - founder : tout, sauf son propre compte et un fondateur ADMIN_EMAILS ;
 *   - admin : member ↔ moderator uniquement, jamais admin/founder, jamais soi ;
 *   - moderator / member / anonyme : 403.
 *  sameOrigin + corps borné + validation stricte (role ∈ 4 valeurs, aucune
 *  autre clé). Chaque changement effectif est journalisé (user_role_events)
 *  dans la même transaction que l'écriture. */

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const bodySchema = z.object({ role: z.enum(ROLES) }).strict();

const fail = (status: number, code: string, error: string) => json({ error, code }, status);

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    sameOrigin(req);
    const { user, role, admin } = await identity();
    if (!user || !role || !admin || !isAdminRole(role))
      return fail(403, "forbidden", "需要管理员权限。 / Admin access required.");
    const { id } = await params;
    if (!ID.test(id)) return fail(404, "not_found", "账号不存在。 / Account not found.");
    let raw: unknown;
    try {
      raw = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(await limitedBody(req, 1024)),
      );
    } catch (e) {
      if (e instanceof HttpError && e.status === 413) throw e;
      return fail(400, "invalid", "请求内容无效。 / Invalid body.");
    }
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) return fail(400, "invalid", "角色无效。 / Invalid role.");
    const next = parsed.data.role;
    const target = await roleTarget(id);
    if (!target) return fail(404, "not_found", "账号不存在。 / Account not found.");
    const decision = decideRoleChange({ userId: user.userId, role }, target, next);
    if (!decision.ok)
      return fail(decision.status, decision.code, "无权进行此操作。 / Not allowed.");
    if (!decision.changed && target.raw === next) return json({ id, role: next, changed: false });
    const written = await writeRole(id, user.userId, target.raw, next);
    if (!written)
      return fail(409, "conflict", "角色已被其他操作更新，请刷新。 / Updated elsewhere; reload.");
    return json({ id, role: next, changed: true });
  } catch (e) {
    if (e instanceof HttpError)
      return fail(e.status, e.status === 403 ? "origin" : "invalid", e.message);
    if (e instanceof RolesUnavailableError)
      return fail(503, "unavailable", "迁移 0031 尚未应用。 / Migration 0031 not applied.");
    console.error("Role API failed", e instanceof Error ? e.message : "unknown");
    return fail(503, "unavailable", "暂时无法处理请求。 / Temporarily unavailable.");
  }
}

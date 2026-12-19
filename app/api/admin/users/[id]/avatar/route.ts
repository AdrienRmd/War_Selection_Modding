import { bindings, identity, json, sameOrigin, HttpError } from "@/lib/atlas-server";
import { isAdminRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

/** GET /api/admin/users/<id>/avatar — pp (avatar R2, 0006) d'un compte pour
 *  la table /admin/joueurs. ADMINISTRATION UNIQUEMENT (admin/founder ;
 *  modérateur/membre/anonyme ⇒ 403), mêmes gardes que …/role.
 *  Origine : un <img> GET même-origine n'envoie PAS d'en-tête Origin — la
 *  garde sameOrigin() stricte (mutations) refuserait toutes les images. Ici :
 *  Origin présent ⇒ sameOrigin() ; sinon Sec-Fetch-Site doit être
 *  same-origin/none (cross-site/same-site ⇒ 403).
 *  Réponse : octets de l'image SEULEMENT (jamais email/nom/rôle), cache privé
 *  60 s, nosniff + CSP sandbox comme /api/account/avatar. 404 JSON si compte
 *  inconnu ou sans avatar. */

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const fail = (status: number, code: string, error: string) => json({ error, code }, status);

function sameOriginRead(req: Request) {
  if (req.headers.get("origin") != null) return sameOrigin(req);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none")
    throw new HttpError(403, "请求来源校验失败。 / Origin check failed.");
}

export async function GET(req: Request, { params }: Ctx) {
  try {
    sameOriginRead(req);
    const { user, role, admin } = await identity();
    if (!user || !role || !admin || !isAdminRole(role))
      return fail(403, "forbidden", "需要管理员权限。 / Admin access required.");
    const { id } = await params;
    if (!ID.test(id)) return fail(404, "not_found", "账号不存在。 / Account not found.");
    const { DB, BUCKET } = bindings();
    const row = await DB.prepare("SELECT avatar_key, avatar_type FROM users WHERE id = ?")
      .bind(id)
      .first<{ avatar_key: string | null; avatar_type: string | null }>();
    if (!row?.avatar_key || !row.avatar_type)
      return fail(404, "not_found", "头像不存在。 / Avatar not found.");
    const object = await BUCKET.get(row.avatar_key);
    if (!object) return fail(404, "not_found", "头像不存在。 / Avatar not found.");
    return new Response(object.body, {
      headers: {
        "Content-Type": row.avatar_type,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=60",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, "origin", e.message);
    console.error("Admin avatar API failed", e instanceof Error ? e.message : "unknown");
    return fail(503, "unavailable", "暂时无法读取头像。 / Temporarily unavailable.");
  }
}

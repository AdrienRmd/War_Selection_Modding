import { identity, sameOrigin, limitedBody, HttpError, json } from "@/lib/atlas-server";
import { checkAndRecordFailure, RATE_LIMITS_ENABLED } from "@/lib/auth-server";
import {
  NO_PUBLISHED_PROFILE,
  cleanCreatorBio,
  myPublishedCreator,
  updateMyCreatorBio,
} from "@/lib/creators-server";

export const dynamic = "force-dynamic";

const SIGN_IN = "请先登录。 / Veuillez vous connecter. / Please sign in.";
const UNAVAILABLE =
  "暂时无法处理，请稍后重试。 / Indisponible pour le moment, réessayez plus tard. / Unavailable right now, try again later.";
/** Corps borné : bio ≤ 500 caractères (≤ 2 000 octets UTF-8 côté CJK,
 *  ×6 en échappements JSON \uXXXX) + enveloppe. */
const BODY_MAX = 4096;
/** Throttle dédié (convention site, cf. account/profile) : 10 PATCH/min par
 *  compte via auth_attempts — la 11ᵉ requête de la fenêtre reçoit 429. */
const BIO_PATCH_BUDGET = { limit: 10, windowMs: 60 * 1000 };
const TOO_MANY =
  "修改过于频繁，请 1 分钟后再试。 / Trop de modifications, réessayez dans une minute. / Too many edits, try again in a minute.";

function bioAttemptKey(userId: string): string {
  return `creator-bio:${userId.slice(0, 64)}`;
}

/** Draine un corps refusé (borné, sans le retenir) : un corps non lu peut
 *  reset une connexion HTTP/1.1 réutilisée (pattern [id]/route.ts). */
async function drainBody(req: Request) {
  if (!req.body || req.bodyUsed || req.body.locked) return;
  const reader = req.body.getReader();
  try {
    await reader.read();
    await reader.cancel();
  } catch {
    /* Client déconnecté : rien à libérer. */
  } finally {
    reader.releaseLock();
  }
}

function fail(e: unknown, what: string) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error(what, e instanceof Error ? e.message : "unknown");
  return json({ error: UNAVAILABLE }, 503);
}

/** GET /api/creators/me — profil créateur publié du compte connecté :
 *  200 { id, name, bio } ; 401 sans session ; 404 sans profil publié. */
export async function GET() {
  try {
    const { user } = await identity();
    if (!user) throw new HttpError(401, SIGN_IN);
    const mine = await myPublishedCreator(user.userId);
    if (!mine) throw new HttpError(404, NO_PUBLISHED_PROFILE);
    return json(mine);
  } catch (e) {
    return fail(e, "Creator me read failed");
  }
}

/** PATCH /api/creators/me { bio } — édition self-service de la présentation
 *  (nettoyée comme à la candidature : contrôles retirés, trim, ≤ 500).
 *  Throttle 10/min par compte (creator-bio:<userId>) → 429 + Retry-After.
 *  Toute autre clé du corps (id, user_id…) est ignorée : la cible est
 *  toujours le profil publié de la session. */
export async function PATCH(req: Request) {
  try {
    sameOrigin(req);
    const { user } = await identity();
    if (!user) throw new HttpError(401, SIGN_IN);
    if (RATE_LIMITS_ENABLED) {
      const verdict = await checkAndRecordFailure(
        bioAttemptKey(user.userId),
        BIO_PATCH_BUDGET.limit,
        BIO_PATCH_BUDGET.windowMs,
      );
      if (!verdict.allowed)
        return Response.json(
          { error: TOO_MANY },
          {
            status: 429,
            headers: {
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
              "Retry-After": String(Math.max(1, verdict.retryAfterSec)),
            },
          },
        );
    }
    const bytes = await limitedBody(req, BODY_MAX);
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new HttpError(
        400,
        "提交内容不是有效 JSON。 / Le corps n'est pas un JSON valide. / Body is not valid JSON.",
      );
    }
    const raw =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).bio
        : undefined;
    const bio = cleanCreatorBio(raw);
    if (bio === null)
      throw new HttpError(
        400,
        "缺少简介文本。 / Texte de présentation manquant. / Missing bio text.",
      );
    return json(await updateMyCreatorBio(user.userId, bio));
  } catch (e) {
    return fail(e, "Creator me update failed");
  } finally {
    // Refus précoces (401/403/413 Content-Length, 429) : corps drainé.
    await drainBody(req);
  }
}

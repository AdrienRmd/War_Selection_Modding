import { identity, sameOrigin, limitedBody, HttpError, json } from "@/lib/atlas-server";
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
 *  Toute autre clé du corps (id, user_id…) est ignorée : la cible est
 *  toujours le profil publié de la session. */
export async function PATCH(req: Request) {
  try {
    sameOrigin(req);
    const { user } = await identity();
    if (!user) throw new HttpError(401, SIGN_IN);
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
  }
}

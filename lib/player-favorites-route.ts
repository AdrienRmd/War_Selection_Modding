/** Garde commune des routes /api/favorites* et /api/me/link (0033) :
 *  corps borné et consommé AVANT tout refus, CSRF sameOrigin sur les
 *  mutations, identité EXCLUSIVEMENT tirée de la session serveur, budget
 *  d'écriture persisté (auth_attempts). Patron /api/account/profile. */
import { HttpError, json, limitedBody, sameOrigin } from "@/lib/atlas-server";
import {
  checkAndRecordFailure,
  RATE_LIMITS_ENABLED,
  readSessionToken,
  sessionUserByToken,
} from "@/lib/auth-server";
import { MigrationPendingError } from "@/lib/player-favorites-server";
import { PLAYER_FAV_BUDGET, favoritesAttemptKey } from "@/lib/player-favorites";

export const BODY_LIMIT = 32 * 1024;

export async function sessionUserOf(req: Request) {
  const user = await sessionUserByToken(readSessionToken(req));
  if (!user) throw new HttpError(401, "请先登录。", "unauthenticated");
  return user;
}

/** Mutation : corps lu (borné), origine vérifiée, session, budget. */
export async function mutationContext(req: Request): Promise<{ userId: string; body: unknown }> {
  const bytes = req.body ? await limitedBody(req, BODY_LIMIT) : new Uint8Array();
  sameOrigin(req);
  const user = await sessionUserOf(req);
  if (RATE_LIMITS_ENABLED) {
    const verdict = await checkAndRecordFailure(
      favoritesAttemptKey(user.userId),
      PLAYER_FAV_BUDGET.limit,
      PLAYER_FAV_BUDGET.windowMs,
    );
    if (!verdict.allowed) throw new RateLimited(verdict.retryAfterSec);
  }
  let body: unknown = null;
  if (bytes.length > 0) {
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new HttpError(400, "请求格式有误。", "bad_request");
    }
  }
  return { userId: user.userId, body };
}

export class RateLimited extends Error {
  constructor(public retryAfterSec: number) {
    super("rate_limited");
  }
}

export function errorResponse(e: unknown, label: string): Response {
  if (e instanceof RateLimited)
    return json({ error: "操作过于频繁，请稍后再试。", code: "rate_limited" }, 429, {
      "Retry-After": String(Math.max(1, e.retryAfterSec)),
    });
  if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
  if (e instanceof MigrationPendingError)
    return json({ error: "功能暂未开放，请稍后再试。", code: "migration_pending" }, 503);
  console.error(`${label} failed`, e instanceof Error ? e.message : "unknown");
  return json({ error: "操作未完成，请稍后重试。", code: "unavailable" }, 503);
}

/** Champ `player` d'un corps JSON (objet) ou undefined. */
export const playerField = (body: unknown): unknown =>
  body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).player
    : undefined;

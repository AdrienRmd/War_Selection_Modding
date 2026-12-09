import { identity, sameOrigin, HttpError, json, limitedBody } from "@/lib/atlas-server";
import { checkAndRecordFailure, RATE_LIMITS_ENABLED } from "@/lib/auth-server";
import {
  castVote,
  isVoteId,
  isVoteTarget,
  removeVote,
  voteAttemptKey,
  VOTE_BUDGET,
  voteCount,
  voteTarget,
  type VoteTarget,
} from "@/lib/votes";

export const dynamic = "force-dynamic";

/** PUT / DELETE /api/votes/{creator|map|mod}/{id} — vote communautaire
 *  (migration 0022). Idempotent dans les deux sens, réponse { voted, count }.
 *  Session requise (401) ; CSRF sameOrigin ; 30 actions/min/compte (429 +
 *  Retry-After) ; PUT : cible visible (404 sinon) et jamais la sienne (403). */
type Context = { params: Promise<{ type: string; id: string }> };

/** Les requêtes de vote n'ont pas de corps ; un corps parasite est drainé
 *  (borné) pour ne pas réinitialiser une connexion HTTP/1.1 réutilisée. */
async function drain(req: Request) {
  if (!req.body || req.bodyUsed) return;
  try {
    await limitedBody(req, 1024);
  } catch {
    /* corps trop gros ou client parti : rien à conserver */
  }
}

async function handle(req: Request, ctx: Context, method: "PUT" | "DELETE") {
  try {
    await drain(req);
    sameOrigin(req);
    const { type, id } = await ctx.params;
    if (!isVoteTarget(type) || !isVoteId(id))
      throw new HttpError(404, "投票对象不存在。 / Vote target not found.");
    const { user } = await identity();
    if (!user) throw new HttpError(401, "请先使用 Discord 登录。 / Please sign in.");

    if (RATE_LIMITS_ENABLED) {
      const verdict = await checkAndRecordFailure(
        voteAttemptKey(user.userId),
        VOTE_BUDGET.limit,
        VOTE_BUDGET.windowMs,
      );
      if (!verdict.allowed)
        return json({ error: "投票过于频繁，请稍后再试。 / Too many votes, try again shortly." }, 429, {
          "Retry-After": String(Math.max(1, verdict.retryAfterSec)),
        });
    }

    const target = type as VoteTarget;
    if (method === "PUT") {
      const found = await voteTarget(target, id);
      if (!found) throw new HttpError(404, "投票对象不存在。 / Vote target not found.");
      if (found.ownerId && found.ownerId === user.userId)
        throw new HttpError(403, "不能给自己的内容投票。 / You cannot vote for your own content.");
      await castVote(target, id, user.userId);
    } else {
      // Retrait toujours permis (même si la cible a disparu entre-temps).
      await removeVote(target, id, user.userId);
    }
    return json({ voted: method === "PUT", count: await voteCount(target, id) });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("Vote failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "投票未完成，请稍后重试。 / Vote failed, try again later." }, 503);
  }
}

export function PUT(req: Request, ctx: Context) {
  return handle(req, ctx, "PUT");
}

export function DELETE(req: Request, ctx: Context) {
  return handle(req, ctx, "DELETE");
}

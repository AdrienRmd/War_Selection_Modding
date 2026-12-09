import { HttpError, isAdmin, sameOrigin, isSecure } from "@/lib/atlas-server";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import {
  checkAndRecordFailure,
  clearedSessionCookie,
  clientIp,
  createSession,
  destroySession,
  RATE_LIMITS_ENABLED,
  readSessionToken,
  revokeAllSessions,
  sessionCookie,
  sessionUserByToken,
} from "@/lib/auth-server";
import { safeRelativeReturnPath } from "@/lib/safe-return-path";
import {
  authorizeUrl,
  clearedOAuthCookie,
  codeChallengeS256,
  createCodeVerifier,
  DISCORD_CALLBACK_IP_BUDGET,
  DISCORD_START_IP_BUDGET,
  discordCallbackAttemptKey,
  discordStartAttemptKey,
  oauthCookie,
  readOAuthToken,
  signinErrorPath,
  type OAuthErrorKey,
} from "@/lib/discord-auth";
import {
  accountProvider,
  consumeOAuthState,
  createOAuthState,
  exchangeDiscordCode,
  findOrCreateDiscordUser,
  GotrueError,
  serverDiscordConfig,
  syncDiscordAvatar,
} from "@/lib/discord-auth-server";

export const dynamic = "force-dynamic";

// Discord SEUL (09/12/2026) : les actions signup / signin / change-password
// (email + mot de passe) ont été retirées. Restent discord/start,
// discord/callback, me, signout, signout-all et GET / (session courante).

// Same no-store posture as the other API routes, plus the session cookie.
function jsonWithCookie(data: unknown, cookie: string, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Set-Cookie": cookie,
    },
  });
}

// Redirection navigateur (flux Discord) : Location RELATIVE — derrière le
// proxy, req.url porte l'origine interne http://127.0.0.1:8787 — sauf vers
// gotrue (URL absolue de config). Plusieurs Set-Cookie possibles.
function redirectTo(location: string, cookies: string[] = [], extra: Record<string, string> = {}) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...extra,
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

class OAuthFlowError extends Error {
  constructor(public key: OAuthErrorKey) {
    super(key);
  }
}

// R2 (post-revue 09/12) : budget épuisé sur start/callback → 302
// /signin?error=oauth_rate (+ Retry-After) au lieu d'un JSON 429 brut, ces
// routes étant des navigations plein écran. null = requête autorisée.
async function oauthRateLimited(
  key: string,
  budget: { limit: number; windowMs: number },
  cookies: string[] = [],
): Promise<Response | null> {
  if (!RATE_LIMITS_ENABLED) return null;
  const verdict = await checkAndRecordFailure(key, budget.limit, budget.windowMs);
  if (verdict.allowed) return null;
  return redirectTo(signinErrorPath("oauth_rate"), cookies, {
    "Retry-After": String(Math.max(1, verdict.retryAfterSec)),
  });
}

// GET /api/auth/discord/start?return_to=… — PKCE S256, état opaque en D1,
// cookie httpOnly atlas_oauth (10 min), 302 vers gotrue /authorize.
async function discordStart(req: Request, secure: boolean): Promise<Response> {
  try {
    const limited = await oauthRateLimited(
      discordStartAttemptKey(clientIp(req)),
      DISCORD_START_IP_BUDGET,
    );
    if (limited) return limited;
    const config = serverDiscordConfig();
    if (!config) return redirectTo(signinErrorPath("oauth_disabled"));
    const returnTo = safeRelativeReturnPath(new URL(req.url).searchParams.get("return_to") || "/");
    const verifier = createCodeVerifier();
    const token = await createOAuthState(verifier, returnTo);
    return redirectTo(authorizeUrl(config, await codeChallengeS256(verifier)), [
      oauthCookie(token, secure),
    ]);
  } catch (e) {
    console.error("Discord start failed", e instanceof Error ? e.message : "Unknown failure");
    return redirectTo(signinErrorPath("oauth_failed"));
  }
}

// GET /api/auth/discord/callback?code=… — échange PKCE contre l'identité
// gotrue (loopback) ; discord_id connu → mise à jour + session, sinon
// création d'un compte (aucune liaison par email : il n'existe plus de compte
// email). Toute erreur → /signin?error=<clé> (jamais de 500 brut) ; budget
// épuisé → oauth_rate.
async function discordCallback(req: Request, secure: boolean): Promise<Response> {
  const clearOAuth = clearedOAuthCookie(secure);
  try {
    const limited = await oauthRateLimited(
      discordCallbackAttemptKey(clientIp(req)),
      DISCORD_CALLBACK_IP_BUDGET,
      [clearOAuth],
    );
    if (limited) return limited;
    const state = await consumeOAuthState(readOAuthToken(req));
    if (!state) throw new OAuthFlowError("oauth_state");
    const config = serverDiscordConfig();
    if (!config) throw new OAuthFlowError("oauth_disabled");
    const code = new URL(req.url).searchParams.get("code");
    // Absent (refus sur Discord : gotrue renvoie ?error=…) ou malformé.
    if (!code || code.length > 512) throw new OAuthFlowError("oauth_exchange");
    const identity = await exchangeDiscordCode(config, code, state.verifier);
    if (!identity) throw new OAuthFlowError("oauth_provider");

    const account = await findOrCreateDiscordUser(identity);
    await syncDiscordAvatar(account, identity);
    // Pas de recordSuccess : le budget oauth-cb:<ip> borne aussi les succès.
    const token = await createSession(account.userId);
    return redirectTo(safeRelativeReturnPath(state.returnTo), [
      sessionCookie(token, secure),
      clearOAuth,
    ]);
  } catch (e) {
    const key: OAuthErrorKey =
      e instanceof OAuthFlowError
        ? e.key
        : e instanceof GotrueError
          ? "oauth_exchange"
          : "oauth_failed";
    if (key === "oauth_failed")
      console.error("Discord callback failed", e instanceof Error ? e.message : "Unknown failure");
    return redirectTo(signinErrorPath(key), [clearOAuth]);
  }
}

async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await ctx.params).path || [];
    const action = path[0];
    const secure = isSecure(req);
    if (req.method !== "GET") sameOrigin(req);

    if (action === "discord" && req.method === "GET" && path.length === 2) {
      if (path[1] === "start") return await discordStart(req, secure);
      if (path[1] === "callback") return await discordCallback(req, secure);
    }

    if (action === "me" && req.method === "GET") {
      // Same identity source as the server-rendered header (identity()), so
      // { user } keeps its original shape and isAdmin mirrors ADMIN_EMAILS.
      // Connexion Discord : provider ("discord") et discord_username, à plat
      // à côté de user ; null si anonyme.
      const user = await getChatGPTUser();
      const link = user ? await accountProvider(user.userId) : null;
      return Response.json(
        {
          user,
          isAdmin: isAdmin(user),
          provider: link?.provider ?? null,
          discord_username: link?.discordUsername ?? null,
        },
        {
          headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
        },
      );
    }

    if (action === "signout" && req.method === "POST") {
      const token = readSessionToken(req);
      if (token) await destroySession(token);
      return jsonWithCookie({ ok: true }, clearedSessionCookie(secure));
    }

    // "Sign out everywhere": requires a live session, revokes every session
    // of the user (all devices) and clears the cookie. The UI button is
    // wired by a separate agent against POST /api/auth/signout-all.
    if (action === "signout-all" && req.method === "POST") {
      const user = await sessionUserByToken(readSessionToken(req));
      if (!user) throw new HttpError(401, "请先登录。");
      await revokeAllSessions(user.userId);
      return jsonWithCookie({ ok: true }, clearedSessionCookie(secure));
    }

    if (!action) {
      const token = readSessionToken(req);
      const user = await sessionUserByToken(token);
      return Response.json(
        { user },
        { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
      );
    }

    throw new HttpError(404, "接口不存在。");
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    console.error("Auth request failed", e instanceof Error ? e.message : "Unknown failure");
    return Response.json({ error: "服务暂时不可用，请稍后重试。" }, { status: 503 });
  }
}

export { route as GET, route as POST };

import { z } from "zod";
import { bindings, HttpError, isAdmin, json, sameOrigin, limitedBody, isSecure } from "@/lib/atlas-server";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import {
  checkAndRecordFailure,
  clearedSessionCookie,
  clientIp,
  createSession,
  destroySession,
  DUMMY_HASH,
  emailAttemptKey,
  hashPassword,
  ipAttemptKey,
  isCommonPassword,
  RATE_LIMITS_ENABLED,
  readSessionToken,
  recordSuccess,
  revokeAllSessions,
  revokeOtherSessions,
  sessionCookie,
  sessionUserByToken,
  verifyPassword,
} from "@/lib/auth-server";
import { displayNameIssue, NICKNAME_TAKEN_CN } from "@/lib/profile";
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
  accountErrorPath,
  ACCOUNT_PATH,
  oauthCookie,
  readOAuthToken,
  signinErrorPath,
  type OAuthErrorKey,
  type OAuthMode,
} from "@/lib/discord-auth";
import {
  accountProvider,
  consumeOAuthState,
  createOAuthState,
  DiscordLinkError,
  exchangeDiscordCode,
  GotrueError,
  linkDiscordToUser,
  linkOrCreateDiscordUser,
  serverDiscordConfig,
  syncDiscordAvatar,
} from "@/lib/discord-auth-server";

export const dynamic = "force-dynamic";

const emailField = z.string().trim().max(254).email().toLowerCase();
const signupInput = z.object({
  email: emailField,
  password: z.string().min(10).max(128),
  displayName: z.string().trim().min(1).max(40),
});
const signinInput = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});
const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10).max(128),
});

// Persisted rate-limit budgets (auth_attempts table): signin is throttled per
// email and per source IP, signup per source IP. Disabled in dev — see
// RATE_LIMITS_ENABLED in lib/auth-server.ts.
const SIGNIN_EMAIL_BUDGET = { limit: 10, windowMs: 15 * 60 * 1000 };
const SIGNIN_IP_BUDGET = { limit: 30, windowMs: 15 * 60 * 1000 };
const SIGNUP_IP_BUDGET = { limit: 20, windowMs: 60 * 60 * 1000 };

// Existing i18n key (lib/english.ts / lib/french.ts both translate it).
const TOO_MANY_ATTEMPTS_CN = "尝试次数过多，请 15 分钟后再试。";
// i18n keys (lib/english.ts / lib/french.ts both translate them).
const COMMON_PASSWORD_CN = "密码过于常见，请选择更安全的密码。";
const CURRENT_PASSWORD_CN = "当前密码不正确。";
const EMAIL_TAKEN_CN = "该邮箱已注册，请直接登录。";

class RateLimitError extends HttpError {
  constructor(public retryAfterSec: number) {
    super(429, TOO_MANY_ATTEMPTS_CN);
  }
}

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

// Throws a 429 (with Retry-After) when the key's budget is exhausted.
async function enforceRateLimit(
  key: string,
  budget: { limit: number; windowMs: number },
): Promise<void> {
  if (!RATE_LIMITS_ENABLED) return;
  const verdict = await checkAndRecordFailure(key, budget.limit, budget.windowMs);
  if (!verdict.allowed) throw new RateLimitError(verdict.retryAfterSec);
}

async function readJson(req: Request): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await limitedBody(req, 4096)));
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

// GET /api/auth/discord/start?return_to=…[&mode=link] — PKCE S256, état
// opaque en D1 (mode compris), cookie httpOnly atlas_oauth (10 min), 302 vers
// gotrue /authorize. mode=link (liaison depuis /account) exige une session.
async function discordStart(req: Request, secure: boolean): Promise<Response> {
  try {
    const limited = await oauthRateLimited(
      discordStartAttemptKey(clientIp(req)),
      DISCORD_START_IP_BUDGET,
    );
    if (limited) return limited;
    const config = serverDiscordConfig();
    if (!config) return redirectTo(signinErrorPath("oauth_disabled"));
    const params = new URL(req.url).searchParams;
    const mode: OAuthMode = params.get("mode") === "link" ? "link" : "login";
    let returnTo = safeRelativeReturnPath(params.get("return_to") || "/");
    if (mode === "link") {
      const user = await sessionUserByToken(readSessionToken(req));
      if (!user) return redirectTo(`/signin?return_to=${encodeURIComponent(ACCOUNT_PATH)}`);
      if ((await accountProvider(user.userId)).provider === "discord")
        return redirectTo(accountErrorPath("discord_already_linked"));
      returnTo = ACCOUNT_PATH;
    }
    const verifier = createCodeVerifier();
    const token = await createOAuthState(verifier, returnTo, mode);
    return redirectTo(authorizeUrl(config, await codeChallengeS256(verifier)), [
      oauthCookie(token, secure),
    ]);
  } catch (e) {
    console.error("Discord start failed", e instanceof Error ? e.message : "Unknown failure");
    return redirectTo(signinErrorPath("oauth_failed"));
  }
}

// GET /api/auth/discord/callback?code=… — échange PKCE contre l'identité
// gotrue (loopback), puis selon le mode de l'état :
//   login → session existante (discord_id connu) ou création ; email vérifié
//           déjà pris → /signin?error=email_conflict (R1, rien n'est créé) ;
//   link  → session atlas_session OBLIGATOIRE (sinon /signin?error=oauth_state),
//           discord_id attaché à l'utilisateur courant, session conservée,
//           302 /account (erreurs → /account?error=<clé>).
// Toute erreur → redirection avec clé (jamais de 500 brut) ; budget → oauth_rate.
async function discordCallback(req: Request, secure: boolean): Promise<Response> {
  const clearOAuth = clearedOAuthCookie(secure);
  let mode: OAuthMode = "login";
  try {
    const limited = await oauthRateLimited(
      discordCallbackAttemptKey(clientIp(req)),
      DISCORD_CALLBACK_IP_BUDGET,
      [clearOAuth],
    );
    if (limited) return limited;
    const state = await consumeOAuthState(readOAuthToken(req));
    if (!state) throw new OAuthFlowError("oauth_state");
    mode = state.mode;
    // Mode link : la session est vérifiée AVANT tout échange gotrue.
    const sessionUser =
      mode === "link" ? await sessionUserByToken(readSessionToken(req)) : null;
    if (mode === "link" && !sessionUser) {
      mode = "login"; // pas de session : l'erreur part vers /signin
      throw new OAuthFlowError("oauth_state");
    }
    const config = serverDiscordConfig();
    if (!config) throw new OAuthFlowError("oauth_disabled");
    const code = new URL(req.url).searchParams.get("code");
    // Absent (refus sur Discord : gotrue renvoie ?error=…) ou malformé.
    if (!code || code.length > 512) throw new OAuthFlowError("oauth_exchange");
    const identity = await exchangeDiscordCode(config, code, state.verifier);
    if (!identity) throw new OAuthFlowError("oauth_provider");

    if (sessionUser) {
      const linked = await linkDiscordToUser(sessionUser.userId, identity);
      await syncDiscordAvatar(linked, identity);
      return redirectTo(ACCOUNT_PATH, [clearOAuth]);
    }

    const account = await linkOrCreateDiscordUser(identity);
    await syncDiscordAvatar(account, identity);
    // Pas de recordSuccess : le budget oauth-cb:<ip> borne aussi les succès
    // (comme le signup).
    const token = await createSession(account.userId);
    return redirectTo(safeRelativeReturnPath(state.returnTo), [
      sessionCookie(token, secure),
      clearOAuth,
    ]);
  } catch (e) {
    const key: OAuthErrorKey =
      e instanceof OAuthFlowError || e instanceof DiscordLinkError
        ? e.key
        : e instanceof GotrueError
          ? "oauth_exchange"
          : "oauth_failed";
    if (key === "oauth_failed")
      console.error("Discord callback failed", e instanceof Error ? e.message : "Unknown failure");
    return redirectTo(mode === "link" ? accountErrorPath(key) : signinErrorPath(key), [clearOAuth]);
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
      // Connexion Discord : provider ("discord" | "email"), discord_username
      // et has_password (false = compte Discord pur), à plat à côté de user ;
      // null si anonyme.
      const user = await getChatGPTUser();
      const link = user ? await accountProvider(user.userId) : null;
      return Response.json(
        {
          user,
          isAdmin: isAdmin(user),
          provider: link?.provider ?? null,
          discord_username: link?.discordUsername ?? null,
          has_password: link ? link.hasPassword : null,
        },
        {
          headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
        },
      );
    }

    if (action === "signup" && req.method === "POST") {
      const input = signupInput.parse(await readJson(req));
      const ipKey = ipAttemptKey(clientIp(req));
      await enforceRateLimit(ipKey, SIGNUP_IP_BUDGET);
      // MAJEUR #2 (audit V2-P4) : mêmes règles de pseudo strictes que le PATCH
      // profil — pattern Unicode, pseudos réservés (admin/official/官方…),
      // contrôles/emoji/doubles espaces refusés dès l'inscription. La
      // validation reste APRÈS le budget IP (couverture throttle d'origine).
      const issue = displayNameIssue(input.displayName);
      if (issue) throw new HttpError(400, issue);
      const displayName = input.displayName.trim();
      if (isCommonPassword(input.password)) throw new HttpError(400, COMMON_PASSWORD_CN);
      const { DB } = bindings();
      const exists = await DB.prepare("SELECT id FROM users WHERE email = ?")
        .bind(input.email)
        .first<{ id: string }>();
      if (exists) throw new HttpError(409, EMAIL_TAKEN_CN);
      // MAJEUR #1 (audit V2-P4) : unicité du pseudo (index 0009 COLLATE
      // NOCASE) vérifiée à l'inscription — le badge « créateur vérifié »
      // (match exact auteur ↔ displayName) devient non forgeable.
      const nameTaken = await DB.prepare(
        "SELECT id FROM users WHERE display_name = ? COLLATE NOCASE",
      )
        .bind(displayName)
        .first<{ id: string }>();
      if (nameTaken) throw new HttpError(400, NICKNAME_TAKEN_CN);
      const id = crypto.randomUUID();
      const passwordHash = await hashPassword(input.password);
      try {
        await DB.prepare(
          "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        )
          .bind(id, input.email, displayName, passwordHash, Date.now())
          .run();
      } catch (e) {
        if (e instanceof Error && e.message.includes("UNIQUE")) {
          // Course entre deux inscriptions : départage email vs pseudo (les
          // deux portes ont un index unique).
          const emailRow = await DB.prepare("SELECT id FROM users WHERE email = ?")
            .bind(input.email)
            .first<{ id: string }>();
          if (emailRow) throw new HttpError(409, EMAIL_TAKEN_CN);
          throw new HttpError(400, NICKNAME_TAKEN_CN);
        }
        throw e;
      }
      // No recordSuccess() on the IP key on purpose: the 20 signups/hour/IP
      // budget must also bound successes, not only failures (otherwise a
      // burst of valid signups resets the window after each account). Only
      // the signin flow clears its buckets on success.
      const token = await createSession(id);
      return jsonWithCookie(
        {
          user: { userId: id, displayName, email: input.email, fullName: null },
        },
        sessionCookie(token, secure),
        201,
      );
    }

    if (action === "signin" && req.method === "POST") {
      const input = signinInput.parse(await readJson(req));
      const emailKey = emailAttemptKey(input.email);
      const ipKey = ipAttemptKey(clientIp(req));
      // Throttle per compromised-credential target AND per source IP; both
      // budgets consume an attempt on every signin request.
      if (RATE_LIMITS_ENABLED) {
        const [emailVerdict, ipVerdict] = await Promise.all([
          checkAndRecordFailure(emailKey, SIGNIN_EMAIL_BUDGET.limit, SIGNIN_EMAIL_BUDGET.windowMs),
          checkAndRecordFailure(ipKey, SIGNIN_IP_BUDGET.limit, SIGNIN_IP_BUDGET.windowMs),
        ]);
        const blocked = [emailVerdict, ipVerdict].find((v) => !v.allowed);
        if (blocked)
          throw new RateLimitError(Math.max(emailVerdict.retryAfterSec, ipVerdict.retryAfterSec));
      }
      const row = await bindings()
        .DB.prepare("SELECT id, display_name, email, password_hash FROM users WHERE email = ?")
        .bind(input.email)
        .first<{ id: string; display_name: string; email: string; password_hash: string }>();
      // Burn the same PBKDF2 work for unknown emails so response timing does
      // not reveal whether the address exists.
      const ok = row
        ? await verifyPassword(input.password, row.password_hash)
        : await verifyPassword(input.password, DUMMY_HASH);
      if (!row || !ok) {
        // The consumed attempts stay counted; no cleanup on failure.
        await delay(300);
        throw new HttpError(401, "邮箱或密码不正确。");
      }
      // Successful signin resets both budgets.
      await Promise.all([recordSuccess(emailKey), recordSuccess(ipKey)]);
      const token = await createSession(row.id);
      return jsonWithCookie(
        {
          user: { userId: row.id, displayName: row.display_name, email: row.email, fullName: null },
        },
        sessionCookie(token, secure),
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

    // "Change password": requires a live session, verifies the current
    // password, rehashes with the current PBKDF2 setting and revokes every
    // OTHER session of the user; the calling device stays signed in. The
    // bounded body is consumed before any rejection so an early 401/400 never
    // leaves an unread body that would reset a reused keep-alive connection
    // under local Wrangler (see VALIDATION.md — same fix as the mods route).
    if (action === "change-password" && req.method === "POST") {
      const bytes = await limitedBody(req, 4096);
      const token = readSessionToken(req);
      const user = await sessionUserByToken(token);
      if (!user || !token) throw new HttpError(401, "请先登录。");
      const input = changePasswordInput.parse(JSON.parse(new TextDecoder().decode(bytes)));
      if (isCommonPassword(input.newPassword)) throw new HttpError(400, COMMON_PASSWORD_CN);
      const row = await bindings()
        .DB.prepare("SELECT password_hash FROM users WHERE id = ?")
        .bind(user.userId)
        .first<{ password_hash: string }>();
      if (!row || !(await verifyPassword(input.currentPassword, row.password_hash)))
        throw new HttpError(401, CURRENT_PASSWORD_CN);
      const passwordHash = await hashPassword(input.newPassword);
      await bindings()
        .DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
        .bind(passwordHash, user.userId)
        .run();
      await revokeOtherSessions(user.userId, token);
      return json({ ok: true });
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
    if (e instanceof RateLimitError)
      return Response.json(
        { error: e.message },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Retry-After": String(Math.max(1, e.retryAfterSec)),
          },
        },
      );
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof z.ZodError)
      return Response.json({ error: "表单字段不完整或超出限制，请检查输入。" }, { status: 400 });
    if (e instanceof SyntaxError)
      return Response.json({ error: "请求格式有误。" }, { status: 400 });
    console.error("Auth request failed", e instanceof Error ? e.message : "Unknown failure");
    return Response.json({ error: "服务暂时不可用，请稍后重试。" }, { status: 503 });
  }
}

export { route as GET, route as POST };

// Connexion Discord (09/12/2026) — helpers PURS (aucun accès D1/R2/env), donc
// testables tels quels. Architecture imposée : le gotrue de la ligue
// (warselection.fr) sert d'IdP, flux PKCE, puis session locale WS ATLAS
// (cookie atlas_session existant). Le navigateur ne voit jamais le
// code_verifier : il vit en D1 (table oauth_states), le cookie httpOnly
// atlas_oauth ne porte qu'un jeton opaque dont seul le SHA-256 est stocké.
//
// Paramètres vérifiés empiriquement contre gotrue v2.198 et
// @supabase/auth-js (GoTrueClient._getUrlForProvider / _exchangeCodeForSession) :
//   - authorize : provider, redirect_to, code_challenge, code_challenge_method
//     (« s256 », minuscules comme auth-js ; pas de flow_type) ;
//   - token : POST /token?grant_type=pkce, corps JSON { auth_code, code_verifier }
//     (un corps { code } est refusé : « both auth code and code verifier
//     should be non-empty »).
import { displayNameIssue, DISPLAY_NAME_MAX } from "@/lib/profile";

export const OAUTH_COOKIE = "atlas_oauth";
/** Chemin du cookie éphémère : il n'est renvoyé qu'aux routes Discord. */
export const OAUTH_COOKIE_PATH = "/api/auth/discord";
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const OAUTH_STATE_TTL_SECONDS = OAUTH_STATE_TTL_MS / 1000;

export const DEFAULT_GOTRUE_PUBLIC_URL = "https://warselection.fr/api/auth/v1";
export const DEFAULT_DISCORD_CALLBACK_URL =
  "https://stats.warselection.fr/api/auth/discord/callback";

/** Budgets (auth_attempts) : callback 10/15 min/IP (brief), démarrage 30/15
 *  min/IP (borne les lignes oauth_states qu'un client peut créer). */
export const DISCORD_CALLBACK_IP_BUDGET = { limit: 10, windowMs: 15 * 60 * 1000 };
export const DISCORD_START_IP_BUDGET = { limit: 30, windowMs: 15 * 60 * 1000 };

/** Clé DÉDIÉE au callback (arbitrage orchestrateur 09/12) : ne partage pas le
 *  budget ip:<ip> du login/inscription par mot de passe. */
export function discordCallbackAttemptKey(ip: string): string {
  return `oauth-cb:${ip}`;
}

export function discordStartAttemptKey(ip: string): string {
  return `oauth-start:${ip}`;
}

// ---------------------------------------------------------------------------
// Erreurs : /signin?error=<clé>. La page (phase frontend) traduit la clé via
// OAUTH_ERROR_MESSAGES → chaîne zh canonique → lib/english.ts / lib/french.ts.

export const OAUTH_ERROR_KEYS = [
  "oauth_state",
  "oauth_exchange",
  "oauth_provider",
  "oauth_disabled",
  "oauth_failed",
  // R1 post-revue (09/12)
  "oauth_rate",
] as const;
export type OAuthErrorKey = (typeof OAUTH_ERROR_KEYS)[number];

export const OAUTH_ERROR_MESSAGES: Record<OAuthErrorKey, string> = {
  oauth_state: "Discord 登录会话已过期或无效，请重新登录。",
  oauth_exchange: "Discord 授权失败或已取消，请重试。",
  oauth_provider: "此次登录未关联 Discord 账号。",
  oauth_disabled: "Discord 登录暂不可用。",
  oauth_failed: "Discord 登录失败，请稍后重试。",
  // Clé existante (déjà traduite en/fr) : même message que le throttle signin.
  oauth_rate: "尝试次数过多，请 15 分钟后再试。",
};

/** Libellés zh canoniques (bouton + fiche compte) — traduits en/fr. */
/** Libellé EXACT du brief : bouton Discord de /signin (seul mode de connexion). */
export const DISCORD_LOGIN_CN = "使用 Discord 继续登录";
export const SIGNIN_METHOD_CN = "登录方式";

export function isOAuthErrorKey(value: unknown): value is OAuthErrorKey {
  return typeof value === "string" && (OAUTH_ERROR_KEYS as readonly string[]).includes(value);
}

/** Message zh d'une clé d'erreur (?error=…), ou null si la clé est inconnue. */
export function oauthErrorMessage(value: unknown): string | null {
  return isOAuthErrorKey(value) ? OAUTH_ERROR_MESSAGES[value] : null;
}

export function signinErrorPath(key: OAuthErrorKey): string {
  return `/signin?error=${key}`;
}

/**
 * Lien du bouton « Continuer avec Discord » (/signin) : simple GET
 * plein navigation vers la route start, qui re-valide return_to côté serveur
 * (safeRelativeReturnPath). Le retour par défaut « / » est omis.
 */
export function discordStartPath(returnTo?: string | null): string {
  const base = "/api/auth/discord/start";
  if (!returnTo || returnTo === "/") return base;
  return `${base}?return_to=${encodeURIComponent(returnTo)}`;
}

/** Clés zh de l'interface Discord (frontend) — traduites en/fr. */
export const DISCORD_SIGNIN_HINT_CN = "首次使用 Discord 登录时将自动创建账号。";

// ---------------------------------------------------------------------------
// Ré-import explicite de l'avatar Discord depuis /account (09/12/2026) :
// POST /api/auth/discord/avatar → flux OAuth mode « avatar » → retour
// /account?avatar=<résultat>. Messages zh canoniques traduits en/fr.

export const DISCORD_AVATAR_IMPORT_PATH = "/api/auth/discord/avatar";
export const AVATAR_IMPORT_RESULT_PARAM = "avatar";
export const AVATAR_IMPORT_RESULTS = ["ok", "none", "mismatch", "failed"] as const;
export type AvatarImportResult = (typeof AVATAR_IMPORT_RESULTS)[number];

export const AVATAR_IMPORT_MESSAGES: Record<AvatarImportResult, string> = {
  ok: "已从 Discord 导入头像。",
  none: "你的 Discord 账号没有自定义头像。",
  mismatch: "该 Discord 账号与当前登录的账号不一致，头像未更改。",
  failed: "未能从 Discord 导入头像，请稍后重试。",
};

/** Message zh d'un résultat ?avatar=…, ou null si la valeur est inconnue. */
export function avatarImportMessage(
  value: unknown,
): { result: AvatarImportResult; message: string } | null {
  return typeof value === "string" && (AVATAR_IMPORT_RESULTS as readonly string[]).includes(value)
    ? {
        result: value as AvatarImportResult,
        message: AVATAR_IMPORT_MESSAGES[value as AvatarImportResult],
      }
    : null;
}

// ---------------------------------------------------------------------------
// Configuration (vars du worker, .dev.vars → dist/server/.dev.vars au build).

export type DiscordAuthEnv = {
  GOTRUE_INTERNAL_URL?: string;
  GOTRUE_PUBLIC_URL?: string;
  AUTH_DISCORD_CALLBACK_URL?: string;
};

export type DiscordAuthConfig = {
  /** Base interne (loopback) pour /token et /user — jamais l'URL publique
   *  (hairpin KO sur ce VPS). */
  internalUrl: string;
  /** Base publique de gotrue, vers laquelle le navigateur est redirigé. */
  publicUrl: string;
  /** redirect_to transmis à gotrue (doit figurer dans GOTRUE_URI_ALLOW_LIST). */
  callbackUrl: string;
};

function httpUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** Config Discord, ou null (fonction éteinte) si GOTRUE_INTERNAL_URL est
 *  absente/invalide. URL publique et callback ont des défauts sûrs. */
export function discordAuthConfig(env: DiscordAuthEnv): DiscordAuthConfig | null {
  const internalUrl = httpUrl(env.GOTRUE_INTERNAL_URL);
  if (!internalUrl) return null;
  const publicUrl = httpUrl(env.GOTRUE_PUBLIC_URL) ?? DEFAULT_GOTRUE_PUBLIC_URL;
  const callback = httpUrl(env.AUTH_DISCORD_CALLBACK_URL);
  return {
    internalUrl,
    publicUrl,
    callbackUrl:
      callback && callback.startsWith("https://") ? callback : DEFAULT_DISCORD_CALLBACK_URL,
  };
}

// ---------------------------------------------------------------------------
// PKCE (RFC 7636) et jetons opaques.

export function b64url(bytes: Uint8Array): string {
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** code_verifier : 32 octets aléatoires base64url (43 caractères, borne basse
 *  RFC 7636 = 43). */
export function createCodeVerifier(): string {
  return randomToken(32);
}

/** code_challenge S256 = base64url(SHA-256(verifier)). */
export async function codeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}

/** URL d'autorisation gotrue (mêmes paramètres que @supabase/auth-js). */
export function authorizeUrl(config: DiscordAuthConfig, codeChallenge: string): string {
  const params = [
    "provider=discord",
    `redirect_to=${encodeURIComponent(config.callbackUrl)}`,
    `code_challenge=${encodeURIComponent(codeChallenge)}`,
    "code_challenge_method=s256",
  ];
  return `${config.publicUrl}/authorize?${params.join("&")}`;
}

// ---------------------------------------------------------------------------
// Cookie éphémère atlas_oauth (même posture que sessionCookie).

export function oauthCookie(token: string, secure: boolean): string {
  return `${OAUTH_COOKIE}=${token}; Path=${OAUTH_COOKIE_PATH}; Max-Age=${OAUTH_STATE_TTL_SECONDS}; HttpOnly; SameSite=Lax${
    secure ? "; Secure" : ""
  }`;
}

export function clearedOAuthCookie(secure: boolean): string {
  return `${OAUTH_COOKIE}=; Path=${OAUTH_COOKIE_PATH}; Max-Age=0; HttpOnly; SameSite=Lax${
    secure ? "; Secure" : ""
  }`;
}

export function readOAuthToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== OAUTH_COOKIE) continue;
    const value = part.slice(eq + 1).trim();
    return /^[A-Za-z0-9_-]{20,128}$/.test(value) ? value : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Identité Discord renvoyée par gotrue GET /user.
//
// Forme RÉELLE constatée sur les identités discord de la ligue (09/12) :
//   identity_data.sub = provider_id = ID Discord ;
//   identity_data.name = « username#0 » (discriminant hérité) ;
//   identity_data.full_name = username (sans discriminant) ;
//   identity_data.custom_claims.global_name = nom d'affichage global ;
//   identity_data.avatar_url = https://cdn.discordapp.com/avatars/<id>/<hash>.png|.gif ;
//   identity_data.email + email_verified.

export type DiscordIdentity = {
  gotrueId: string;
  discordId: string;
  username: string;
  globalName: string | null;
  email: string | null;
  emailVerified: boolean;
  avatarUrl: string | null;
};

function str(value: unknown, max = 256): string | null {
  return typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null;
}

/** Extrait l'identité discord d'un user gotrue, ou null si absente. */
export function parseDiscordIdentity(user: unknown): DiscordIdentity | null {
  if (!user || typeof user !== "object") return null;
  const u = user as { id?: unknown; email?: unknown; identities?: unknown };
  const gotrueId = str(u.id, 64);
  if (!gotrueId || !Array.isArray(u.identities)) return null;
  const identity = u.identities.find(
    (i): i is { identity_data?: Record<string, unknown>; id?: unknown; provider_id?: unknown } =>
      !!i && typeof i === "object" && (i as { provider?: unknown }).provider === "discord",
  );
  if (!identity) return null;
  const data = (identity.identity_data ?? {}) as Record<string, unknown>;
  const discordId = str(data.sub, 32) ?? str(data.provider_id, 32) ?? str(identity.provider_id, 32);
  if (!discordId || !/^\d{5,25}$/.test(discordId)) return null;
  const rawName = str(data.full_name, 64) ?? str(data.name, 64)?.replace(/#\d+$/, "") ?? null;
  const claims = (data.custom_claims ?? {}) as Record<string, unknown>;
  const email = str(data.email, 254) ?? str(u.email, 254);
  return {
    gotrueId,
    discordId,
    username: rawName ?? `discord-${discordId.slice(-6)}`,
    globalName: str(claims.global_name, 64),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.toLowerCase() : null,
    emailVerified: data.email_verified === true || data.email_verified === "true",
    avatarUrl: discordAvatarUrl(data.avatar_url ?? data.picture),
  };
}

/** URL d'avatar Discord normalisée (PNG 256 px) ; null si l'hôte n'est pas le
 *  CDN Discord (garde SSRF : le serveur ne fetch que ce CDN). */
export function discordAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "cdn.discordapp.com") return null;
  if (!/^\/(avatars|embed\/avatars)\/[\w/.-]+$/.test(url.pathname)) return null;
  url.pathname = url.pathname.replace(/\.(gif|webp|jpe?g|png)$/i, "") + ".png";
  url.search = "?size=256";
  url.hash = "";
  return url.toString();
}

/** Empreinte de l'avatar Discord (hash du dernier segment), pour ne
 *  ré-importer que si l'avatar a changé. */
export function discordAvatarHash(avatarUrl: string | null): string | null {
  if (!avatarUrl) return null;
  const last = new URL(avatarUrl).pathname.split("/").pop() ?? "";
  return last.replace(/\.png$/, "") || null;
}

// ---------------------------------------------------------------------------
// Pseudo local à la création : username Discord, assaini pour passer
// displayNameIssue() (règles du signup), suffixé -2, -3… en cas de collision.

export function baseDisplayName(username: string, discordId: string): string {
  const fallback = `discord-${discordId.slice(-6)}`;
  let name = username
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} ._-]+/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  name = Array.from(name).slice(0, DISPLAY_NAME_MAX).join("");
  name = name.replace(/[^\p{L}\p{N}]+$/u, "");
  return displayNameIssue(name) ? fallback : name;
}

/** n = 1 → nom de base ; n ≥ 2 → « base-n » tronqué pour tenir en 40. */
export function displayNameCandidate(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  const head = Array.from(base)
    .slice(0, DISPLAY_NAME_MAX - suffix.length)
    .join("")
    .replace(/[^\p{L}\p{N}]+$/u, "");
  return `${head || "discord"}${suffix}`;
}

/** Email local d'un compte Discord sans email vérifié réutilisable. */
const NOREPLY_EMAIL_DOMAIN = "users.noreply.local";

export function noreplyEmail(discordId: string): string {
  return `${discordId}@${NOREPLY_EMAIL_DOMAIN}`;
}

/** Adresse technique d'un compte Discord sans email libre (non affichée). */
export function isNoreplyEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.toLowerCase().endsWith(`@${NOREPLY_EMAIL_DOMAIN}`);
}

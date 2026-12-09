// Connexion Discord (09/12/2026) — partie serveur : état PKCE en D1
// (oauth_states), échanges gotrue (URL INTERNE uniquement), recherche/création
// du compte local (Discord SEUL depuis le 09/12 : aucun compte email, aucune
// liaison), import d'avatar non bloquant. Helpers purs dans
// lib/discord-auth.ts ; la route est app/api/auth/[[...path]]/route.ts.
import { bindings } from "@/lib/atlas-server";
import { hashPassword } from "@/lib/auth-server";
import { avatarKeyFor, inspectAvatar } from "@/lib/profile";
import {
  baseDisplayName,
  discordAuthConfig,
  discordAvatarHash,
  isNoreplyEmail,
  displayNameCandidate,
  noreplyEmail,
  OAUTH_STATE_TTL_MS,
  parseDiscordIdentity,
  randomToken,
  sha256Hex,
  type DiscordAuthConfig,
  type DiscordAuthEnv,
  type DiscordIdentity,
} from "@/lib/discord-auth";

const GOTRUE_TIMEOUT_MS = 5000;
const AVATAR_TIMEOUT_MS = 3000;
const MAX_NAME_ATTEMPTS = 30;

/** Config lue sur les vars du worker (null = fonction éteinte). */
export function serverDiscordConfig(): DiscordAuthConfig | null {
  return discordAuthConfig(bindings() as unknown as DiscordAuthEnv);
}

// ---------------------------------------------------------------------------
// État PKCE (usage unique, TTL 10 min).

/** Mode d'un flux OAuth (colonne oauth_states.mode, 0020) : « login »
 *  (connexion) ou « avatar » (ré-import explicite de l'avatar Discord depuis
 *  /account, 09/12/2026). Le mode « link » a été retiré avec les comptes
 *  email ; toute valeur inconnue relue en base est traitée comme « login ». */
export type OAuthMode = "login" | "avatar";

/** Enregistre un flux et renvoie le jeton opaque à poser en cookie. */
export async function createOAuthState(
  verifier: string,
  returnTo: string,
  mode: OAuthMode = "login",
): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  const { DB } = bindings();
  await DB.batch([
    DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now),
    DB.prepare(
      "INSERT INTO oauth_states (state_hash, verifier, return_to, mode, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(await sha256Hex(token), verifier, returnTo, mode, now + OAUTH_STATE_TTL_MS, now),
  ]);
  return token;
}

/** Consomme (supprime) l'état d'un jeton ; null si inconnu ou expiré. */
export async function consumeOAuthState(
  token: string | null,
): Promise<{ verifier: string; returnTo: string; mode: OAuthMode } | null> {
  if (!token) return null;
  const hash = await sha256Hex(token);
  const { DB } = bindings();
  const row = await DB.prepare(
    "SELECT verifier, return_to, mode, expires_at FROM oauth_states WHERE state_hash = ?",
  )
    .bind(hash)
    .first<{ verifier: string; return_to: string; mode: string | null; expires_at: number }>();
  if (!row) return null;
  // Usage unique : supprimé AVANT l'échange (un rejeu du callback échoue).
  const deleted = await DB.prepare("DELETE FROM oauth_states WHERE state_hash = ?")
    .bind(hash)
    .run();
  if (deleted.meta.changes !== 1) return null;
  if (row.expires_at < Date.now()) return null;
  return {
    verifier: row.verifier,
    returnTo: row.return_to,
    mode: row.mode === "avatar" ? "avatar" : "login",
  };
}

// ---------------------------------------------------------------------------
// Échanges gotrue (loopback).

export class GotrueError extends Error {}

/** POST /token?grant_type=pkce puis GET /user → identité discord (ou null si
 *  le user gotrue n'a pas d'identité discord). GotrueError si l'échange
 *  échoue (code invalide/expiré, gotrue injoignable, réponse inattendue). */
export async function exchangeDiscordCode(
  config: DiscordAuthConfig,
  code: string,
  verifier: string,
): Promise<DiscordIdentity | null> {
  let tokenRes: Response;
  try {
    tokenRes = await fetch(`${config.internalUrl}/token?grant_type=pkce`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      signal: AbortSignal.timeout(GOTRUE_TIMEOUT_MS),
    });
  } catch {
    throw new GotrueError("token request failed");
  }
  if (!tokenRes.ok) throw new GotrueError(`token ${tokenRes.status}`);
  const tokenBody = (await tokenRes.json().catch(() => null)) as { access_token?: unknown } | null;
  const accessToken = tokenBody?.access_token;
  if (typeof accessToken !== "string" || !accessToken) throw new GotrueError("no access_token");

  let userRes: Response;
  try {
    userRes = await fetch(`${config.internalUrl}/user`, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(GOTRUE_TIMEOUT_MS),
    });
  } catch {
    throw new GotrueError("user request failed");
  }
  if (!userRes.ok) throw new GotrueError(`user ${userRes.status}`);
  const user = await userRes.json().catch(() => null);
  if (!user) throw new GotrueError("user body");

  // Hygiène : la session gotrue créée par l'échange n'a pas d'usage ici
  // (WS ATLAS garde sa session locale) → révocation best-effort, non bloquante.
  try {
    await fetch(`${config.internalUrl}/logout?scope=local`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* sans effet sur le login */
  }
  return parseDiscordIdentity(user);
}

// ---------------------------------------------------------------------------
// Recherche / création du compte local.

export type DiscordLinkOutcome = "login" | "created";
export type DiscordLinkResult = {
  userId: string;
  displayName: string;
  email: string;
  outcome: DiscordLinkOutcome;
  avatarKey: string | null;
};

type UserRow = {
  id: string;
  display_name: string;
  email: string;
  discord_id: string | null;
  avatar_key: string | null;
};

const USER_COLUMNS = "id, display_name, email, discord_id, avatar_key";

/** Id du compte local porteur de ce discord_id (null si aucun). */
export async function userIdByDiscordId(discordId: string): Promise<string | null> {
  return (await userByDiscordId(discordId))?.id ?? null;
}

async function userByDiscordId(discordId: string): Promise<UserRow | null> {
  return bindings()
    .DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE discord_id = ?`)
    .bind(discordId)
    .first<UserRow>();
}

async function emailTaken(email: string): Promise<boolean> {
  const row = await bindings()
    .DB.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE")
    .bind(email)
    .first<{ id: string }>();
  return row !== null;
}

async function refreshDiscordFields(
  row: UserRow,
  identity: DiscordIdentity,
): Promise<DiscordLinkResult> {
  // Le display_name local n'est PAS écrasé (éditable, porte le badge
  // créateur vérifié) : seuls le pseudo Discord et l'UUID gotrue suivent.
  const { DB } = bindings();
  await DB.prepare("UPDATE users SET discord_username = ?, gotrue_id = ? WHERE id = ?")
    .bind(identity.username, identity.gotrueId, row.id)
    .run();
  const email = await upgradeNoreplyEmail(row, identity);
  return {
    userId: row.id,
    displayName: row.display_name,
    email,
    outcome: "login",
    avatarKey: row.avatar_key,
  };
}

/**
 * R1 (revue 09/12) : un compte créé en noreply parce que son email Discord
 * vérifié était alors porté par un autre compte (typiquement l'ancien compte
 * email, avant la purge 0021) récupère l'email RÉEL dès qu'il est libre —
 * sinon un admin resterait non-admin pour toujours (isAdmin = email ∈
 * ADMIN_EMAILS). Seul un email noreply est remplacé ; un email réel n'est
 * jamais réécrit. Course sur l'index unique → on garde le noreply.
 */
async function upgradeNoreplyEmail(row: UserRow, identity: DiscordIdentity): Promise<string> {
  const verified = identity.email && identity.emailVerified ? identity.email : null;
  if (!verified || !isNoreplyEmail(row.email) || isNoreplyEmail(verified)) return row.email;
  if (await emailTaken(verified)) return row.email;
  try {
    const res = await bindings()
      .DB.prepare("UPDATE users SET email = ? WHERE id = ? AND email = ?")
      .bind(verified, row.id, row.email)
      .run();
    return res.meta.changes === 1 ? verified : row.email;
  } catch (e) {
    if (e instanceof Error && e.message.includes("UNIQUE")) return row.email;
    throw e;
  }
}

/**
 * Callback Discord (Discord SEUL, 09/12/2026 — plus aucun compte email, donc
 * plus aucune liaison ni conflit par email) :
 * 1. discord_id connu → mise à jour (pseudo Discord, gotrue_id ; email
 *    noreply remplacé par l'email Discord vérifié s'il est devenu libre) + session ;
 * 2. sinon CRÉATION : pseudo = username Discord assaini, suffixé -2, -3… en
 *    cas de collision (index unique NOCASE 0009) ; email = email Discord
 *    vérifié s'il est libre, sinon <discord_id>@users.noreply.local (l'email
 *    n'est qu'une donnée de contact : il n'attache ni ne bloque jamais rien) ;
 *    mot de passe = hash PBKDF2 de 32 octets aléatoires jamais conservés
 *    (invérifiable), has_password = 0.
 */
export async function findOrCreateDiscordUser(
  identity: DiscordIdentity,
): Promise<DiscordLinkResult> {
  const known = await userByDiscordId(identity.discordId);
  if (known) return refreshDiscordFields(known, identity);

  const { DB } = bindings();
  const verifiedEmail = identity.email && identity.emailVerified ? identity.email : null;
  let email =
    verifiedEmail && !(await emailTaken(verifiedEmail))
      ? verifiedEmail
      : noreplyEmail(identity.discordId);

  const base = baseDisplayName(identity.username, identity.discordId);
  const passwordHash = await hashPassword(randomToken(32));
  const id = crypto.randomUUID();
  for (let n = 1; n <= MAX_NAME_ATTEMPTS + 1; n++) {
    const displayName =
      n <= MAX_NAME_ATTEMPTS
        ? displayNameCandidate(base, n)
        : displayNameCandidate(
            base,
            1000 + (crypto.getRandomValues(new Uint16Array(1))[0]! % 9000),
          );
    const taken = await DB.prepare("SELECT id FROM users WHERE display_name = ? COLLATE NOCASE")
      .bind(displayName)
      .first<{ id: string }>();
    if (taken) continue;
    try {
      await DB.prepare(
        "INSERT INTO users (id, email, display_name, password_hash, created_at, discord_id, gotrue_id, discord_username, has_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
      )
        .bind(
          id,
          email,
          displayName,
          passwordHash,
          Date.now(),
          identity.discordId,
          identity.gotrueId,
          identity.username,
        )
        .run();
      return { userId: id, displayName, email, outcome: "created", avatarKey: null };
    } catch (e) {
      if (!(e instanceof Error && e.message.includes("UNIQUE"))) throw e;
      // Départage des index uniques (course entre deux callbacks).
      const raced = await userByDiscordId(identity.discordId);
      if (raced) return refreshDiscordFields(raced, identity);
      // Email pris entre-temps → repli noreply (propre au discord_id), on
      // retente le même pseudo ; sinon pseudo pris → candidat suivant.
      const fallback = noreplyEmail(identity.discordId);
      if (email !== fallback && (await emailTaken(email))) {
        email = fallback;
        n--;
      }
    }
  }
  throw new Error("display name allocation exhausted");
}

// ---------------------------------------------------------------------------
// Avatar Discord → R2 (avatarKeyFor) — JAMAIS bloquant pour le login.
//
// Import à la création du compte (ou au login d'un compte encore sans
// avatar). Ensuite, ré-import uniquement si l'objet R2 courant provient de
// Discord (customMetadata.source = "discord") ET que l'avatar Discord a
// changé : un avatar téléversé à la main via /account (objet sans ces
// métadonnées) n'est jamais écrasé — SAUF ré-import explicite demandé par
// l'utilisateur depuis /account (option force, flux OAuth mode « avatar »).
//
// Correctif 09/12/2026 : le fetch utilisait redirect: "error", REFUSÉ par
// workerd (« Invalid redirect value… use "manual" ») → exception avalée par
// le catch, avatar_key resté NULL pour tout compte créé. Désormais
// redirect: "manual" : une réponse 3xx n'est jamais suivie et, n'étant pas
// res.ok, est rejetée (garde SSRF équivalente).

/** Plafond de l'avatar importé (revue 09/12) : 1 Mo. */
export const DISCORD_AVATAR_MAX_BYTES = 1024 * 1024;

/** Corps borné : Content-Length OBLIGATOIRE et ≤ cap, puis lecture en flux
 *  interrompue (abort) dès que le cap est dépassé (en-tête menteur). */
async function readCapped(
  res: Response,
  cap: number,
  controller: AbortController,
): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length"));
  if (!res.headers.has("content-length") || !Number.isFinite(declared) || declared > cap) {
    controller.abort();
    return null;
  }
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      controller.abort();
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

type AvatarBucket = {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string }; customMetadata: Record<string, string> },
  ): Promise<unknown>;
  head?(key: string): Promise<{ customMetadata?: Record<string, string> } | null>;
};

export async function syncDiscordAvatar(
  result: Pick<DiscordLinkResult, "userId" | "avatarKey" | "outcome">,
  identity: DiscordIdentity,
  opts: { force?: boolean } = {},
): Promise<boolean> {
  try {
    const url = identity.avatarUrl;
    const hash = discordAvatarHash(url);
    if (!url || !hash) return false;
    const key = avatarKeyFor(result.userId);
    const { DB, BUCKET } = bindings();
    const bucket = BUCKET as unknown as AvatarBucket;
    if (result.avatarKey && !opts.force) {
      if (result.outcome !== "login" || result.avatarKey !== key || !bucket.head) return false;
      const meta = (await bucket.head(key))?.customMetadata;
      if (meta?.source !== "discord" || meta.hash === hash) return false;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AVATAR_TIMEOUT_MS);
    let bytes: Uint8Array | null;
    try {
      // redirect: "manual" (seule valeur sûre acceptée par workerd) : aucune
      // redirection suivie ; un 3xx n'est pas res.ok → rejeté (garde SSRF).
      const res = await fetch(url, {
        headers: { accept: "image/png" },
        redirect: "manual",
        signal: controller.signal,
      });
      bytes =
        res.ok && res.status === 200
          ? await readCapped(res, DISCORD_AVATAR_MAX_BYTES, controller)
          : null;
    } finally {
      clearTimeout(timer);
    }
    if (!bytes) return false;
    const inspection = inspectAvatar(bytes);
    if ("error" in inspection) return false;
    await bucket.put(key, inspection.bytes, {
      httpMetadata: { contentType: inspection.type },
      customMetadata: { source: "discord", hash },
    });
    await DB.prepare("UPDATE users SET avatar_key = ?, avatar_type = ? WHERE id = ?")
      .bind(key, inspection.type, result.userId)
      .run();
    return true;
  } catch (e) {
    console.warn("Discord avatar import skipped", e instanceof Error ? e.message : "unknown");
    return false;
  }
}

// ---------------------------------------------------------------------------
// Endpoint me / page compte : fournisseur de connexion du compte courant.
// Discord SEUL : tout compte est un compte Discord (0020 appliquée, comptes
// email purgés par 0021) — plus de repli « email » ni de champ mot de passe.

export async function accountProvider(userId: string): Promise<{
  provider: "discord";
  discordUsername: string | null;
}> {
  const row = await bindings()
    .DB.prepare("SELECT discord_username FROM users WHERE id = ?")
    .bind(userId)
    .first<{ discord_username: string | null }>();
  return { provider: "discord", discordUsername: row?.discord_username ?? null };
}

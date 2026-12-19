/// <reference types="vite/client" />
// Server-only account/session helpers (sign-in is Discord-only since
// 09/12/2026: no password is ever verified; hashPassword() only produces the
// unverifiable random hash stored for OAuth accounts).
// Crypto primitives (PBKDF2 hashing, token generation) use only the WebCrypto
// globals so this module stays runnable in unit tests; D1 access and
// next/headers are imported lazily inside the functions that need them, so
// importing this module never pulls `cloudflare:workers` into a test env.
import type { ChatGPTUser } from "@/app/chatgpt-auth";

export const SESSION_COOKIE = "atlas_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;

// OWASP Password Storage Cheat Sheet calls for hundreds of thousands of
// PBKDF2 iterations; new hashes use 210,000.
export const PBKDF2_ITERATIONS = 210000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const TOKEN_BYTES = 32;

function b64urlEncode(bytes: Uint8Array): string {
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function deriveBits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  crypto.getRandomValues(salt);
  const hash = await deriveBits(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64urlEncode(salt)}$${b64urlEncode(hash)}`;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}

async function db() {
  const { bindings } = await import("@/lib/atlas-server");
  return bindings().DB;
}

// Opaque session token: only its SHA-256 is stored, so a D1 leak cannot be
// replayed. 32 random bytes base64url (~43 chars) is well beyond brute force.
export async function createSession(userId: string): Promise<string> {
  const token = b64urlEncode(crypto.getRandomValues(new Uint8Array(new ArrayBuffer(TOKEN_BYTES))));
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const DB = await db();
  // Opportunistic GC of expired rows, bounded by the expires_at index.
  await DB.batch([
    DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    DB.prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    ).bind(tokenHash, userId, expiresAt, now),
  ]);
  // 0038 : chaque création de session = un login (Discord est le seul
  // chemin depuis 09/12/2026, email+mot de passe retiré). last_seen_at est
  // posé en même temps pour que « dernière connexion » (last_seen ?? login)
  // ne montre jamais une activité antérieure au login le plus récent.
  await touchUserTimestamps(
    DB,
    "UPDATE users SET last_login_at = ?, last_seen_at = ? WHERE id = ?",
    [now, now, userId],
  );
  return token;
}

/** 0038 : intervalle minimal entre deux écritures de users.last_seen_at pour
 *  un même compte (jamais une écriture par requête). */
export const LAST_SEEN_THROTTLE_MS = 10 * 60 * 1000;

/** last_seen_at à rafraîchir ? `undefined` = colonne non lue (base antérieure
 *  à 0038) ⇒ jamais ; NULL ⇒ oui ; sinon seulement après le throttle. Une
 *  valeur dans le futur (horloge) n'est pas réécrite avant son échéance. */
export function shouldTouchLastSeen(lastSeenAt: number | null | undefined, now: number): boolean {
  if (lastSeenAt === undefined) return false;
  if (lastSeenAt === null) return true;
  return now - Number(lastSeenAt) >= LAST_SEEN_THROTTLE_MS;
}

/** Écriture best-effort des horodatages de connexion : n'échoue JAMAIS la
 *  connexion ni la requête (base antérieure à 0038 ⇒ « no such column »
 *  silencieux ; SQLITE_BUSY ou autre ⇒ simple avertissement). */
async function touchUserTimestamps(
  DB: Awaited<ReturnType<typeof db>>,
  sql: string,
  args: unknown[],
): Promise<void> {
  try {
    await DB.prepare(sql)
      .bind(...args)
      .run();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/no such column/i.test(msg) && /last_(login|seen)_at/i.test(msg)) return;
    console.warn("[auth] horodatage de connexion non écrit :", msg);
  }
}

type SessionRow = {
  user_id: string;
  display_name: string;
  email: string;
  avatar_key: string | null;
  avatar_type: string | null;
  locale: string | null;
  role?: string | null;
  last_seen_at?: number | null;
};
const SESSION_SQL = (withRole: boolean, withSeen: boolean) =>
  `SELECT u.id AS user_id, u.display_name, u.email, u.avatar_key, u.avatar_type, u.locale${
    withRole ? ", u.role" : ""
  }${
    withSeen ? ", u.last_seen_at" : ""
  } FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`;

/** Colonne optionnelle absente (users.role avant 0031, users.last_seen_at
 *  avant 0038) : l'erreur SQLite « no such column » déclenche le repli sans
 *  elle (rôle ⇒ member, ADMIN_EMAILS prime ; last_seen ⇒ pas d'écriture)
 *  au lieu de casser toutes les sessions. Toute autre erreur remonte. */
function missingColumn(e: unknown, column: RegExp): boolean {
  return e instanceof Error && /no such column/i.test(e.message) && column.test(e.message);
}
const SESSION_VARIANTS: ReadonlyArray<[withRole: boolean, withSeen: boolean]> = [
  [true, true],
  [true, false],
  [false, false],
];

export async function sessionUserByToken(token: string | null): Promise<ChatGPTUser | null> {
  if (!token || token.length > 128) return null;
  const tokenHash = await sha256Hex(token);
  const DB = await db();
  const now = Date.now();
  let row: SessionRow | null = null;
  for (let i = 0; ; i += 1) {
    const [withRole, withSeen] = SESSION_VARIANTS[i];
    try {
      row = await DB.prepare(SESSION_SQL(withRole, withSeen))
        .bind(tokenHash, now)
        .first<SessionRow>();
      break;
    } catch (e) {
      const next = SESSION_VARIANTS[i + 1];
      if (!next) throw e;
      // Ne retente que si la colonne manquante est l'une de celles qu'on retire.
      if (!missingColumn(e, withSeen ? /last_seen_at|role/i : /role/i)) throw e;
    }
  }
  if (!row) return null;
  // 0038 : dernière activité, au plus une écriture par compte et par
  // LAST_SEEN_THROTTLE_MS ; la condition SQL garde le throttle même si
  // plusieurs requêtes simultanées ont lu la même valeur périmée.
  if (shouldTouchLastSeen(row.last_seen_at, now))
    await touchUserTimestamps(
      DB,
      "UPDATE users SET last_seen_at = ? WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at <= ?)",
      [now, row.user_id, now - LAST_SEEN_THROTTLE_MS],
    );
  return {
    userId: row.user_id,
    displayName: row.display_name,
    email: row.email,
    fullName: null,
    avatarKey: row.avatar_key ?? null,
    avatarType: row.avatar_type ?? null,
    locale: row.locale ?? null,
    role: row.role ?? null,
  };
}

// Request-context variant (server components / route handlers alike).
export async function getSessionUser(): Promise<ChatGPTUser | null> {
  const { cookies } = await import("next/headers");
  return sessionUserByToken((await cookies()).get(SESSION_COOKIE)?.value || null);
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === SESSION_COOKIE) return part.slice(eq + 1).trim() || null;
  }
  return null;
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; SameSite=Lax${
    secure ? "; Secure" : ""
  }`;
}

export function clearedSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export async function destroySession(token: string): Promise<void> {
  const tokenHash = await sha256Hex(token);
  await (await db()).prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

// Reusable GC for expired session rows (cron jobs, opportunistic cleanups...).
export async function deleteExpiredSessions(): Promise<void> {
  await (await db()).prepare("DELETE FROM sessions WHERE expires_at < ?").bind(Date.now()).run();
}

// "Sign out everywhere": drop every active session of a user, revoking all
// other devices while keeping multi-device sessions otherwise possible.
export async function revokeAllSessions(userId: string): Promise<void> {
  await (await db()).prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
}

// ---------------------------------------------------------------------------
// Persisted (D1) brute-force throttling, backed by the auth_attempts table.
//
// Each attempt key (e.g. "oauth-cb:<ip>", "profile:<userId>") maps to one live
// window row. checkAndRecordFailure() reads the row, starts a fresh window
// when the previous one expired and otherwise bumps the counter while under
// the limit. Counters
// are best-effort: concurrent requests can both slip through a nearly
// exhausted budget, and unavailability of D1 must not break auth flows —
// callers treat a thrown error as "limiting unavailable".
//
// Dev escape hatch: the local scripts/test-*.mjs suites hammer the API far
// beyond any sane budget, so rate limiting is compiled out in dev.
// import.meta.env.DEV is a build-time constant (see app/chatgpt-auth.ts), so
// RATE_LIMITS_ENABLED folds to a literal and every guarded branch vanishes
// from dev bundles; production always enforces the limits.
export const RATE_LIMITS_ENABLED = !import.meta.env.DEV;

// The site sits behind a trusted reverse proxy configured to RESET
// X-Forwarded-For (Apache kit: `RequestHeader unset X-Forwarded-For early` +
// `RequestHeader set ... "expr=%{REMOTE_ADDR}"`; nginx kit: `$remote_addr`
// instead of $proxy_add_x_forwarded_for). The header therefore contains at
// most the one value our proxy wrote, and any leading hop would be a
// client-forged chain: the LAST hop — the closest to the server, set by the
// proxy we control — is the only trustworthy one, so it is the one used.
// Requests without the header (local dev, direct origin access) collapse into
// the shared "unknown" bucket. The value is capped so it cannot bloat the key.
export function clientIp(req: Request): string {
  const hops = req.headers.get("x-forwarded-for")?.split(",");
  const last = hops?.[hops.length - 1]?.trim();
  return last ? last.slice(0, 64) : "unknown";
}

// Widest window any caller may configure; doubles as the global GC cutoff.
const RATE_WINDOW_CEILING_MS = 60 * 60 * 1000;

export type RateVerdict = { allowed: boolean; retryAfterSec: number };

export async function checkAndRecordFailure(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateVerdict> {
  const now = Date.now();
  const DB = await db();
  const row = await DB.prepare(
    "SELECT window_start, count FROM auth_attempts WHERE attempt_key = ?",
  )
    .bind(key)
    .first<{ window_start: number; count: number }>();
  if (!row || row.window_start + windowMs <= now) {
    // Absent or expired window: open a fresh one and GC stale rows in the
    // same batch (best effort). The upsert absorbs the read/write race.
    await DB.batch([
      DB.prepare("DELETE FROM auth_attempts WHERE window_start < ?").bind(
        now - RATE_WINDOW_CEILING_MS,
      ),
      DB.prepare(
        "INSERT INTO auth_attempts (attempt_key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(attempt_key) DO UPDATE SET window_start = excluded.window_start, count = 1",
      ).bind(key, now),
    ]);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (row.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((row.window_start + windowMs - now) / 1000)),
    };
  }
  await DB.prepare("UPDATE auth_attempts SET count = count + 1 WHERE attempt_key = ?")
    .bind(key)
    .run();
  return { allowed: true, retryAfterSec: 0 };
}

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Connexion Discord (09/12/2026) — GET /api/auth/discord/start et
// /api/auth/discord/callback, endpoint me enrichi. D1 = VRAI SQLite en
// mémoire avec TOUTES les migrations drizzle (0020 comprise : le SQL de
// liaison/index unique est exécuté). gotrue (/token, /user, /logout) et le
// CDN Discord sont simulés via fetch. RATE_LIMITS_ENABLED forcé (comportement
// production, cf. account-profile-route.test.ts).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
vi.mock("@/lib/auth-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-server")>()),
  RATE_LIMITS_ENABLED: true,
}));

import { GET, POST } from "@/app/api/auth/[[...path]]/route";
import { createSession, sessionUserByToken } from "@/lib/auth-server";
import { accountProvider, DISCORD_AVATAR_MAX_BYTES } from "@/lib/discord-auth-server";
import {
  AVATAR_IMPORT_MESSAGES,
  avatarImportMessage,
  baseDisplayName,
  codeChallengeS256,
  discordAuthConfig,
  discordAvatarUrl,
  displayNameCandidate,
  oauthErrorMessage,
  OAUTH_ERROR_MESSAGES,
  parseDiscordIdentity,
} from "@/lib/discord-auth";
import { english } from "@/lib/english";
import { french } from "@/lib/french";

/* ------------------------------------------------------------------ */
/* D1 réel                                                             */
/* ------------------------------------------------------------------ */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort()) {
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (sql.trim()) db.exec(sql);
    }
  }
}

function d1(db: DatabaseSync) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        args = values.map((v) => (v === undefined ? null : v));
        return stmt;
      },
      async first<T>() {
        return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
      },
      async all<T>() {
        return { results: db.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        const r = db.prepare(sql).run(...(args as never[]));
        return { meta: { changes: Number(r.changes) } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      db.exec("BEGIN");
      try {
        for (const s of statements) await s.run();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return [];
    },
  };
}

function makeBucket() {
  const objects = new Map<
    string,
    { bytes: Uint8Array; type: string; meta?: Record<string, string> }
  >();
  return {
    objects,
    async put(
      key: string,
      bytes: Uint8Array,
      opts: { httpMetadata: { contentType: string }; customMetadata?: Record<string, string> },
    ) {
      objects.set(key, { bytes, type: opts.httpMetadata.contentType, meta: opts.customMetadata });
    },
    async head(key: string) {
      const o = objects.get(key);
      return o ? { customMetadata: o.meta ?? {} } : null;
    },
  };
}

/* ------------------------------------------------------------------ */
/* gotrue + CDN simulés                                                */
/* ------------------------------------------------------------------ */

const DISCORD_ID = "123456789012345678";
const GOTRUE_ID = "8d2c1c8e-0000-4000-8000-000000000001";

type Gotrue = {
  user: Record<string, unknown>;
  tokenStatus: number;
  avatarFails: boolean;
  avatarMode: "ok" | "nolength" | "big" | "lying" | "redirect";
  avatarRedirect: string[];
  lyingChunksPulled: number;
  challenge: string | null;
  tokenBodies: Record<string, unknown>[];
  avatarFetches: number;
};

const pngChunk = (type: string, data: number[]) => [
  data.length >>> 24,
  (data.length >>> 16) & 255,
  (data.length >>> 8) & 255,
  data.length & 255,
  ...Array.from(type).map((c) => c.charCodeAt(0)),
  ...data,
  1,
  2,
  3,
  4,
];
const PNG = new Uint8Array([
  137,
  80,
  78,
  71,
  13,
  10,
  26,
  10,
  ...pngChunk("IHDR", new Array(13).fill(1)),
  ...pngChunk("IEND", []),
]);

function discordUser(
  over: Partial<{
    id: string;
    username: string;
    email: string | null;
    verified: boolean;
    avatar: string;
  }> = {},
) {
  const id = over.id ?? DISCORD_ID;
  const username = over.username ?? "tankcommander";
  return {
    id: GOTRUE_ID,
    email: over.email === undefined ? "ada@example.test" : over.email,
    identities: [
      {
        provider: "discord",
        identity_data: {
          sub: id,
          provider_id: id,
          name: `${username}#0`,
          full_name: username,
          custom_claims: { global_name: "Tank Commander" },
          avatar_url: `https://cdn.discordapp.com/avatars/${id}/${over.avatar ?? "abc123"}.png`,
          email: over.email === undefined ? "ada@example.test" : over.email,
          email_verified: over.verified ?? true,
        },
      },
    ],
  };
}

let gotrue: Gotrue;
let sqlite: DatabaseSync;
let bucket: ReturnType<typeof makeBucket>;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "http://127.0.0.1:9999/token?grant_type=pkce") {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    gotrue.tokenBodies.push(body);
    // PKCE de bout en bout : le verifier envoyé doit correspondre au challenge
    // posé par /start (gotrue fait ce contrôle).
    const ok =
      gotrue.tokenStatus === 200 &&
      body.auth_code === "good-code" &&
      typeof body.code_verifier === "string" &&
      (await codeChallengeS256(body.code_verifier)) === gotrue.challenge;
    return ok
      ? Response.json({ access_token: "gotrue-access", refresh_token: "r" })
      : Response.json(
          { error_code: "flow_state_not_found" },
          { status: gotrue.tokenStatus === 200 ? 404 : gotrue.tokenStatus },
        );
  }
  if (url === "http://127.0.0.1:9999/user") {
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer gotrue-access");
    return Response.json(gotrue.user);
  }
  if (url === "http://127.0.0.1:9999/logout?scope=local")
    return new Response(null, { status: 204 });
  if (url.startsWith("https://cdn.discordapp.com/")) {
    gotrue.avatarFetches++;
    gotrue.avatarRedirect.push(String(init?.redirect));
    if (gotrue.avatarFails) throw new TypeError("network down");
    const headers: Record<string, string> = { "content-type": "image/png" };
    if (gotrue.avatarMode === "nolength") return new Response(PNG, { headers });
    // redirect: "manual" → la 3xx est rendue telle quelle (jamais suivie).
    if (gotrue.avatarMode === "redirect")
      return new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      });
    if (gotrue.avatarMode === "big")
      return new Response(PNG, {
        headers: { ...headers, "content-length": String(DISCORD_AVATAR_MAX_BYTES + 1) },
      });
    if (gotrue.avatarMode === "lying") {
      // En-tête annonçant 100 o, corps de 2 Mo en flux.
      const chunk = new Uint8Array(256 * 1024);
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          if (sent >= 8) return c.close();
          sent++;
          gotrue.lyingChunksPulled = sent;
          c.enqueue(chunk);
        },
      });
      return new Response(body, { headers: { ...headers, "content-length": "100" } });
    }
    return new Response(PNG, { headers: { ...headers, "content-length": String(PNG.length) } });
  }
  throw new Error(`unexpected fetch ${url}`);
});

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  bucket = makeBucket();
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: bucket,
    GOTRUE_INTERNAL_URL: "http://127.0.0.1:9999",
    GOTRUE_PUBLIC_URL: "https://warselection.fr/api/auth/v1",
    AUTH_DISCORD_CALLBACK_URL: "https://stats.warselection.fr/api/auth/discord/callback",
  });
  gotrue = {
    user: discordUser(),
    tokenStatus: 200,
    avatarFails: false,
    avatarMode: "ok",
    avatarRedirect: [],
    lyingChunksPulled: 0,
    challenge: null,
    tokenBodies: [],
    avatarFetches: 0,
  };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  getChatGPTUser.mockReset();
  getChatGPTUser.mockResolvedValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* Helpers de requête                                                  */
/* ------------------------------------------------------------------ */

const ORIGIN = "https://stats.warselection.fr";
const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });

function get(path: string, cookie?: string, ip = "203.0.113.7") {
  return new Request(`${ORIGIN}${path}`, {
    headers: {
      ...(cookie ? { cookie } : {}),
      "x-forwarded-for": ip,
      "x-forwarded-proto": "https",
    },
  });
}

function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

/** /start → cookie atlas_oauth (valeur) + challenge mémorisé côté « gotrue ». */
async function start(returnTo = "/submit", opts: { mode?: "link"; session?: string } = {}) {
  const query = `return_to=${encodeURIComponent(returnTo)}${opts.mode ? `&mode=${opts.mode}` : ""}`;
  const res = await GET(
    get(`/api/auth/discord/start?${query}`, opts.session),
    ctx("discord", "start"),
  );
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get("location")!);
  gotrue.challenge = location.searchParams.get("code_challenge");
  const cookie = setCookies(res).find((c) => c.startsWith("atlas_oauth="))!;
  return { res, location, cookie: cookie.split(";")[0]! };
}

async function callback(cookie: string | undefined, code = "good-code", ip?: string) {
  return GET(
    get(`/api/auth/discord/callback?code=${code}`, cookie, ip),
    ctx("discord", "callback"),
  );
}

const users = () =>
  sqlite
    .prepare(
      "SELECT id, email, display_name, discord_id, gotrue_id, discord_username, avatar_key, avatar_type FROM users ORDER BY created_at",
    )
    .all() as Array<Record<string, string | null>>;

function insertUser(
  id: string,
  email: string,
  displayName: string,
  extra: Record<string, string> = {},
) {
  const cols = [
    "id",
    "email",
    "display_name",
    "password_hash",
    "created_at",
    ...Object.keys(extra),
  ];
  sqlite
    .prepare(`INSERT INTO users (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
    .run(id, email, displayName, "pbkdf2$1$AA$AA", 1, ...Object.values(extra));
}

/* ------------------------------------------------------------------ */

describe("GET /api/auth/discord/start", () => {
  it("302 vers gotrue /authorize avec PKCE S256 + cookie httpOnly atlas_oauth", async () => {
    const { res, location, cookie } = await start("/submit/mod?x=1");
    expect(`${location.origin}${location.pathname}`).toBe(
      "https://warselection.fr/api/auth/v1/authorize",
    );
    expect(location.searchParams.get("provider")).toBe("discord");
    expect(location.searchParams.get("redirect_to")).toBe(
      "https://stats.warselection.fr/api/auth/discord/callback",
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("s256");
    expect(location.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const raw = setCookies(res).find((c) => c.startsWith("atlas_oauth="))!;
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
    expect(raw).toContain("Secure");
    expect(raw).toContain("Max-Age=600");
    expect(raw).toContain("Path=/api/auth/discord");
    // Jeton opaque : ni verifier ni return_to dans le cookie.
    const row = sqlite.prepare("SELECT verifier, return_to FROM oauth_states").get() as {
      verifier: string;
      return_to: string;
    };
    expect(row.return_to).toBe("/submit/mod?x=1");
    expect(cookie).not.toContain(row.verifier);
    expect(await codeChallengeS256(row.verifier)).toBe(location.searchParams.get("code_challenge"));
  });

  it("return_to hostile → « / »", async () => {
    await start("https://evil.example/");
    await start("//evil.example");
    const rows = sqlite.prepare("SELECT return_to FROM oauth_states").all() as Array<{
      return_to: string;
    }>;
    expect(rows.map((r) => r.return_to)).toEqual(["/", "/"]);
  });

  it("R2 : budget start épuisé (30/15 min) → 302 /signin?error=oauth_rate + Retry-After", async () => {
    for (let i = 0; i < 30; i++) await start();
    const res = await GET(get("/api/auth/discord/start"), ctx("discord", "start"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_rate");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("GOTRUE_INTERNAL_URL absente → /signin?error=oauth_disabled, sans crash", async () => {
    delete envStub.GOTRUE_INTERNAL_URL;
    const res = await GET(get("/api/auth/discord/start"), ctx("discord", "start"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_disabled");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/auth/discord/callback", () => {
  it("happy path : création du compte + session + cookies + redirection return_to", async () => {
    const { cookie } = await start("/submit");
    const res = await callback(cookie);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/submit");
    const cookies = setCookies(res);
    expect(
      cookies.some((c) => /^atlas_session=[A-Za-z0-9_-]{43};/.test(c) && c.includes("HttpOnly")),
    ).toBe(true);
    expect(cookies.some((c) => c.startsWith("atlas_oauth=;") && c.includes("Max-Age=0"))).toBe(
      true,
    );
    // Grant PKCE conforme à gotrue : { auth_code, code_verifier }.
    expect(Object.keys(gotrue.tokenBodies[0]!).sort()).toEqual(["auth_code", "code_verifier"]);
    const [u] = users();
    expect(u).toMatchObject({
      email: "ada@example.test",
      display_name: "tankcommander",
      discord_id: DISCORD_ID,
      gotrue_id: GOTRUE_ID,
      discord_username: "tankcommander",
      avatar_key: `avatars/${u!.id}/avatar`,
      avatar_type: "image/png",
    });
    expect(bucket.objects.get(`avatars/${u!.id}/avatar`)?.meta).toEqual({
      source: "discord",
      hash: "abc123",
    });
    // Mot de passe inutilisable mais hash bien formé (NOT NULL).
    const { password_hash } = sqlite.prepare("SELECT password_hash FROM users").get() as {
      password_hash: string;
    };
    expect(password_hash).toMatch(/^pbkdf2\$210000\$/);
    expect(sqlite.prepare("SELECT has_password FROM users").get()).toEqual({ has_password: 0 });
    // Session réelle en base, état PKCE consommé (usage unique).
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(u!.id),
    ).toEqual({ n: 1 });
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM oauth_states").get()).toEqual({ n: 0 });
  });

  it("rejeu du même cookie → oauth_state (usage unique)", async () => {
    const { cookie } = await start();
    expect((await callback(cookie)).headers.get("location")).toBe("/submit");
    const replay = await callback(cookie);
    expect(replay.headers.get("location")).toBe("/signin?error=oauth_state");
  });

  it("re-login : mise à jour, pas de doublon, display_name local conservé", async () => {
    await callback((await start()).cookie);
    sqlite.prepare("UPDATE users SET display_name = 'Renamed Locally'").run();
    gotrue.user = discordUser({ username: "newhandle" });
    const res = await callback((await start("/maps")).cookie);
    expect(res.headers.get("location")).toBe("/maps");
    const all = users();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      display_name: "Renamed Locally",
      discord_username: "newhandle",
    });
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 2 });
  });

  it("re-login : avatar Discord changé → ré-import ; avatar téléversé à la main → jamais écrasé", async () => {
    await callback((await start()).cookie);
    const id = users()[0]!.id!;
    gotrue.user = discordUser({ avatar: "def456" });
    await callback((await start()).cookie);
    expect(bucket.objects.get(`avatars/${id}/avatar`)?.meta?.hash).toBe("def456");
    // Upload manuel (route profil : objet sans customMetadata).
    bucket.objects.set(`avatars/${id}/avatar`, { bytes: PNG, type: "image/png" });
    const before = gotrue.avatarFetches;
    gotrue.user = discordUser({ avatar: "zzz999" });
    await callback((await start()).cookie);
    expect(gotrue.avatarFetches).toBe(before);
    expect(bucket.objects.get(`avatars/${id}/avatar`)?.meta).toBeUndefined();
  });

  it("Discord seul : email vérifié déjà porté par un compte → AUCUNE liaison ni blocage, compte neuf en noreply", async () => {
    // Plus d'email_conflict (09/12) : l'email n'attache ni ne bloque rien.
    insertUser("existing-1", "Ada@Example.test", "Ada Lovelace");
    const res = await callback((await start("/maps")).cookie);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/maps");
    const all = users();
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ id: "existing-1", discord_id: null });
    expect(all[1]).toMatchObject({
      email: `${DISCORD_ID}@users.noreply.local`,
      discord_id: DISCORD_ID,
      display_name: "tankcommander",
    });
    const session = sqlite.prepare("SELECT user_id FROM sessions").get() as { user_id: string };
    expect(session.user_id).toBe(all[1]!.id);
    expect(session.user_id).not.toBe("existing-1");
  });

  it("Discord seul : email porté par un compte lié à un AUTRE Discord → compte neuf en noreply", async () => {
    insertUser("existing-1", "ada@example.test", "Ada Lovelace", { discord_id: "999999999999" });
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).toBe("/submit");
    expect(users()).toHaveLength(2);
    expect(users()[1]).toMatchObject({
      discord_id: DISCORD_ID,
      email: `${DISCORD_ID}@users.noreply.local`,
    });
  });

  it("aucune clé d'erreur de liaison n'est plus émise par le callback", async () => {
    insertUser("existing-1", "ada@example.test", "Ada Lovelace");
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).not.toMatch(
      /email_conflict|discord_already_linked|discord_in_use/,
    );
  });

  it("R1 : discord_id déjà connu → login même si l'email Discord est porté par un autre compte", async () => {
    insertUser("mine", "mine@example.test", "Mine", { discord_id: DISCORD_ID });
    insertUser("other", "ada@example.test", "Other");
    const res = await callback((await start("/maps")).cookie);
    expect(res.headers.get("location")).toBe("/maps");
    expect(sqlite.prepare("SELECT user_id FROM sessions").get()).toEqual({ user_id: "mine" });
  });

  it("email NON vérifié : pas de liaison, compte séparé en noreply", async () => {
    insertUser("existing-1", "ada@example.test", "Ada Lovelace");
    gotrue.user = discordUser({ verified: false });
    await callback((await start()).cookie);
    const all = users();
    expect(all).toHaveLength(2);
    expect(all[0]!.discord_id).toBeNull();
    expect(all[1]).toMatchObject({
      email: `${DISCORD_ID}@users.noreply.local`,
      discord_id: DISCORD_ID,
    });
  });

  it("email absent → <discord_id>@users.noreply.local", async () => {
    gotrue.user = discordUser({ email: null });
    await callback((await start()).cookie);
    expect(users()[0]!.email).toBe(`${DISCORD_ID}@users.noreply.local`);
  });

  it("collision de displayName (NOCASE) → suffixe -2, puis -3", async () => {
    insertUser("u1", "one@example.test", "TankCommander");
    insertUser("u2", "two@example.test", "tankcommander-2");
    await callback((await start()).cookie);
    const created = users().find((u) => u.discord_id === DISCORD_ID)!;
    expect(created.display_name).toBe("tankcommander-3");
  });

  it("cookie atlas_oauth absent ou forgé → /signin?error=oauth_state, sans appel gotrue", async () => {
    const res = await callback(undefined);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_state");
    const forged = await callback("atlas_oauth=" + "A".repeat(43));
    expect(forged.headers.get("location")).toBe("/signin?error=oauth_state");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(users()).toHaveLength(0);
  });

  it("état expiré → oauth_state", async () => {
    const { cookie } = await start();
    sqlite.prepare("UPDATE oauth_states SET expires_at = 1").run();
    expect((await callback(cookie)).headers.get("location")).toBe("/signin?error=oauth_state");
  });

  it("code invalide (gotrue 404 flow_state_not_found) → oauth_exchange, aucun compte", async () => {
    const res = await callback((await start()).cookie, "bad-code");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_exchange");
    expect(setCookies(res).some((c) => c.startsWith("atlas_oauth=;"))).toBe(true);
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(false);
    expect(users()).toHaveLength(0);
  });

  it("refus sur Discord (pas de code) → oauth_exchange", async () => {
    const { cookie } = await start();
    const res = await GET(
      get("/api/auth/discord/callback?error=access_denied", cookie),
      ctx("discord", "callback"),
    );
    expect(res.headers.get("location")).toBe("/signin?error=oauth_exchange");
  });

  it("gotrue injoignable → oauth_exchange (jamais de 500)", async () => {
    const { cookie } = await start();
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError("ECONNREFUSED");
    });
    const res = await callback(cookie);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_exchange");
  });

  it("user gotrue sans identité discord → oauth_provider", async () => {
    gotrue.user = {
      id: GOTRUE_ID,
      email: "x@example.test",
      identities: [{ provider: "email", identity_data: {} }],
    };
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_provider");
    expect(users()).toHaveLength(0);
  });

  it("échec du fetch avatar → compte créé quand même (avatar NULL, repli initiales)", async () => {
    gotrue.avatarFails = true;
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).toBe("/submit");
    const [u] = users();
    expect(u).toMatchObject({ discord_id: DISCORD_ID, avatar_key: null, avatar_type: null });
    expect(bucket.objects.size).toBe(0);
  });

  // Correctif 09/12/2026 : redirect: "error" est REFUSÉ par workerd (l'import
  // levait systématiquement → avatar_key NULL en production). "manual" est
  // la seule valeur sûre acceptée ; la 3xx n'est jamais suivie.
  it("avatar : fetch avec redirect « manual » (valeur acceptée par workerd, aucune redirection suivie)", async () => {
    await callback((await start()).cookie);
    expect(gotrue.avatarRedirect).toEqual(["manual"]);
    expect(users()[0]).toMatchObject({
      avatar_key: `avatars/${users()[0]!.id}/avatar`,
      avatar_type: "image/png",
    });
  });

  it("avatar : réponse 3xx du CDN → rejetée (redirection non suivie), compte créé sans avatar", async () => {
    gotrue.avatarMode = "redirect";
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).toBe("/submit");
    expect(gotrue.avatarFetches).toBe(1);
    expect(users()[0]).toMatchObject({ discord_id: DISCORD_ID, avatar_key: null });
    expect(bucket.objects.size).toBe(0);
  });

  it("compte existant SANS avatar (import raté) → avatar importé au login suivant", async () => {
    gotrue.avatarFails = true;
    await callback((await start()).cookie);
    expect(users()[0]).toMatchObject({ avatar_key: null });
    gotrue.avatarFails = false;
    await callback((await start()).cookie);
    expect(users()[0]).toMatchObject({ avatar_type: "image/png" });
    expect(users()[0]!.avatar_key).toBeTruthy();
  });

  for (const [mode, label] of [
    ["nolength", "sans Content-Length"],
    ["big", "Content-Length > 1 Mo"],
    ["lying", "corps en flux > 1 Mo malgré l'en-tête"],
  ] as const) {
    it(`avatar ${label} → ignoré (abort), compte créé quand même`, async () => {
      gotrue.avatarMode = mode;
      const res = await callback((await start()).cookie);
      expect(res.headers.get("location")).toBe("/submit");
      expect(users()[0]).toMatchObject({ discord_id: DISCORD_ID, avatar_key: null });
      expect(bucket.objects.size).toBe(0);
      // En-tête menteur : lecture interrompue peu après 1 Mo (8 morceaux de
      // 256 Ko = 2 Mo disponibles).
      if (mode === "lying") expect(gotrue.lyingChunksPulled).toBeLessThan(8);
    });
  }

  it("R2 rate limit : 10 callbacks / 15 min / IP, le 11ᵉ → 302 /signin?error=oauth_rate + Retry-After", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await callback(undefined, "good-code", "198.51.100.9");
      expect(res.status).toBe(302);
    }
    const blocked = await callback(undefined, "good-code", "198.51.100.9");
    expect(blocked.status).toBe(302);
    expect(blocked.headers.get("location")).toBe("/signin?error=oauth_rate");
    expect(blocked.headers.get("content-type")).toBeNull(); // plus de JSON brut
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(
      sqlite
        .prepare("SELECT count FROM auth_attempts WHERE attempt_key = 'oauth-cb:198.51.100.9'")
        .get(),
    ).toEqual({ count: 10 });
    // Une autre IP n'est pas touchée.
    expect((await callback(undefined, "good-code", "198.51.100.10")).status).toBe(302);
  });

  it("base non migrée / erreur interne → oauth_failed, pas de 500", async () => {
    const { cookie } = await start();
    sqlite.exec("DROP INDEX idx_users_discord_id; ALTER TABLE users DROP COLUMN discord_id");
    const res = await callback(cookie);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_failed");
  });
});

describe("POST /api/auth/discord/avatar — ré-import explicite depuis /account", () => {
  function post(path: string, cookie?: string, origin: string | null = ORIGIN) {
    return new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(origin ? { origin } : {}),
        "x-forwarded-for": "203.0.113.7",
        "x-forwarded-proto": "https",
      },
    });
  }

  /** Compte Discord existant + session ; renvoie le cookie de session. */
  async function signedIn(extra: Record<string, string> = {}) {
    insertUser("u-av", "ada@example.test", "Ada", { discord_id: DISCORD_ID, ...extra });
    return `atlas_session=${await createSession("u-av")}`;
  }

  // Fix B1 : la route répond en JSON { url } (jamais de 302 : CSP
  // form-action) ; « location » = cible de navigation que suivra le client.
  async function avatarStart(session?: string) {
    const res = await POST(post("/api/auth/discord/avatar", session), ctx("discord", "avatar"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.clone().json()) as { url?: unknown };
    expect(Object.keys(body)).toEqual(["url"]);
    const location = typeof body.url === "string" ? body.url : null;
    if (location?.startsWith("https://")) {
      gotrue.challenge = new URL(location).searchParams.get("code_challenge");
    }
    const cookie = setCookies(res).find((c) => c.startsWith("atlas_oauth="));
    return { res, location, cookie: cookie?.split(";")[0] };
  }

  it("anonyme → 401 { url: /signin?return_to } (aucun état créé)", async () => {
    const { res, location } = await avatarStart();
    expect(res.status).toBe(401);
    expect(location).toBe("/signin?return_to=%2Faccount");
    expect(sqlite.prepare("SELECT count(*) AS n FROM oauth_states").get()).toEqual({ n: 0 });
  });

  it("cross-origin / sans Origin → 403 (pas de déclenchement CSRF)", async () => {
    const session = await signedIn();
    for (const origin of ["https://evil.example", null]) {
      const res = await POST(
        post("/api/auth/discord/avatar", session, origin),
        ctx("discord", "avatar"),
      );
      expect(res.status).toBe(403);
    }
    expect(sqlite.prepare("SELECT count(*) AS n FROM oauth_states").get()).toEqual({ n: 0 });
  });

  it("GET /api/auth/discord/avatar n'existe pas (404)", async () => {
    const res = await GET(get("/api/auth/discord/avatar"), ctx("discord", "avatar"));
    expect(res.status).toBe(404);
  });

  it("session → 200 { url: gotrue PKCE } + cookie atlas_oauth, état mode « avatar » retour /account", async () => {
    const session = await signedIn();
    const { res, location, cookie } = await avatarStart(session);
    expect(res.status).toBe(200);
    expect(location).toMatch(/^https:\/\/warselection\.fr\/api\/auth\/v1\/authorize\?/);
    expect(cookie).toMatch(/^atlas_oauth=/);
    expect(sqlite.prepare("SELECT mode, return_to FROM oauth_states").get()).toEqual({
      mode: "avatar",
      return_to: "/account",
    });
  });

  it("budget start épuisé → 429 { url } + Retry-After (jamais de 302)", async () => {
    const session = await signedIn();
    for (let i = 0; i < 30; i++) await avatarStart(session);
    const { res, location, cookie } = await avatarStart(session);
    expect(res.status).toBe(429);
    expect(location).toBe("/signin?error=oauth_rate");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(cookie).toBeUndefined();
  });

  it("config gotrue absente → 200 { url: /account?avatar=failed }, sans crash", async () => {
    const session = await signedIn();
    delete envStub.GOTRUE_INTERNAL_URL;
    const { res, location, cookie } = await avatarStart(session);
    expect(res.status).toBe(200);
    expect(location).toBe("/account?avatar=failed");
    expect(cookie).toBeUndefined();
  });

  it("callback : avatar importé (écrase même un avatar manuel), aucune nouvelle session ni compte", async () => {
    const session = await signedIn({
      avatar_key: "avatars/u-av/avatar",
      avatar_type: "image/jpeg",
    });
    bucket.objects.set("avatars/u-av/avatar", { bytes: new Uint8Array([1]), type: "image/jpeg" });
    const { cookie } = await avatarStart(session);
    const res = await callback(`${cookie}; ${session}`);
    expect(res.headers.get("location")).toBe("/account?avatar=ok");
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(false);
    expect(users()).toHaveLength(1);
    expect(users()[0]).toMatchObject({
      avatar_key: "avatars/u-av/avatar",
      avatar_type: "image/png",
    });
    expect(bucket.objects.get("avatars/u-av/avatar")?.meta).toEqual({
      source: "discord",
      hash: "abc123",
    });
  });

  it("callback : identité Discord d'un AUTRE compte → mismatch, rien n'est modifié", async () => {
    const session = await signedIn();
    gotrue.user = discordUser({ id: "999999999999999999" });
    const { cookie } = await avatarStart(session);
    const res = await callback(`${cookie}; ${session}`);
    expect(res.headers.get("location")).toBe("/account?avatar=mismatch");
    expect(users()).toHaveLength(1); // aucun compte créé pour l'autre Discord
    expect(bucket.objects.size).toBe(0);
  });

  it("callback : Discord sans avatar personnalisé → none", async () => {
    const session = await signedIn();
    const user = discordUser();
    (user.identities[0]!.identity_data as Record<string, unknown>).avatar_url = "";
    gotrue.user = user;
    const { cookie } = await avatarStart(session);
    expect((await callback(`${cookie}; ${session}`)).headers.get("location")).toBe(
      "/account?avatar=none",
    );
  });

  it("callback : session perdue entre-temps ou échange KO → failed (retour /account, jamais /signin)", async () => {
    const session = await signedIn();
    const first = await avatarStart(session);
    expect((await callback(first.cookie)).headers.get("location")).toBe("/account?avatar=failed");
    const second = await avatarStart(session);
    expect(
      (await callback(`${second.cookie}; ${session}`, "bad-code")).headers.get("location"),
    ).toBe("/account?avatar=failed");
  });

  it("callback : CDN en échec → failed, ancien avatar conservé", async () => {
    const session = await signedIn({
      avatar_key: "avatars/u-av/avatar",
      avatar_type: "image/jpeg",
    });
    gotrue.avatarFails = true;
    const { cookie } = await avatarStart(session);
    expect((await callback(`${cookie}; ${session}`)).headers.get("location")).toBe(
      "/account?avatar=failed",
    );
    expect(users()[0]).toMatchObject({ avatar_type: "image/jpeg" });
  });

  it("messages de résultat : valeurs connues traduites en/fr, inconnue → null", () => {
    for (const [result, msg] of Object.entries(AVATAR_IMPORT_MESSAGES)) {
      expect(avatarImportMessage(result)).toEqual({ result, message: msg });
      expect(english[msg], msg).toBeTruthy();
      expect(french[msg], msg).toBeTruthy();
    }
    expect(avatarImportMessage("<script>")).toBeNull();
    expect(avatarImportMessage(null)).toBeNull();
  });
});

describe("mode=link retiré (Discord seul)", () => {
  it("start?mode=link est ignoré : état « login », return_to respecté, même avec une session", async () => {
    insertUser("local-1", "local@example.test", "Local User", { discord_id: "111111111111" });
    const session = `atlas_session=${await createSession("local-1")}`;
    const { location } = await start("/maps", { mode: "link", session });
    expect(location.pathname).toBe("/api/auth/v1/authorize");
    expect(sqlite.prepare("SELECT mode, return_to FROM oauth_states").get()).toEqual({
      mode: "login",
      return_to: "/maps",
    });
  });

  it("callback avec une session existante : login Discord normal, la session d'origine n'est pas modifiée", async () => {
    insertUser("local-1", "local@example.test", "Local User");
    const session = `atlas_session=${await createSession("local-1")}`;
    const { cookie } = await start("/", { mode: "link", session });
    const res = await callback(`${cookie}; ${session}`);
    expect(res.headers.get("location")).toBe("/");
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(true);
    // local-1 n'a reçu AUCUN discord_id ; un compte Discord distinct est créé.
    expect(users().find((u) => u.id === "local-1")).toMatchObject({ discord_id: null });
    expect(users().filter((u) => u.discord_id === DISCORD_ID)).toHaveLength(1);
  });
});

describe("GET /api/auth/me — provider + discord_username (sans has_password)", () => {
  const me = async () =>
    (await GET(get("/api/auth/me"), ctx("me"))).json() as Promise<Record<string, unknown>>;

  it("anonyme → provider null", async () => {
    const body = await me();
    expect(body).toMatchObject({ user: null, provider: null, discord_username: null });
    expect(body).not.toHaveProperty("has_password");
  });

  it("compte Discord → forme exacte { user, isAdmin, provider, discord_username }", async () => {
    insertUser("u1", "one@example.test", "One", {
      discord_id: DISCORD_ID,
      discord_username: "tankcommander",
    });
    const user = { userId: "u1", displayName: "One", email: "one@example.test", fullName: null };
    getChatGPTUser.mockResolvedValue(user);
    expect(await me()).toEqual({
      user,
      isAdmin: false,
      provider: "discord",
      discord_username: "tankcommander",
    });
  });

  it("accountProvider : { provider, discordUsername } seulement (plus de hasPassword)", async () => {
    insertUser("u1", "one@example.test", "One", {
      discord_id: DISCORD_ID,
      discord_username: "tankcommander",
    });
    expect(await accountProvider("u1")).toEqual({
      provider: "discord",
      discordUsername: "tankcommander",
    });
  });

  it("compte créé par Discord (callback réel) → provider discord, aucun champ password", async () => {
    await callback((await start()).cookie);
    const u = users()[0]!;
    getChatGPTUser.mockResolvedValue({
      userId: u.id,
      displayName: u.display_name,
      email: u.email,
      fullName: null,
    });
    const body = await me();
    expect(body).toMatchObject({ provider: "discord", discord_username: "tankcommander" });
    expect(Object.keys(body).some((k) => /password/i.test(k))).toBe(false);
  });

  it("R2-4 : plus de repli « email » — provider toujours discord", async () => {
    insertUser("u1", "one@example.test", "One");
    expect(await accountProvider("u1")).toEqual({ provider: "discord", discordUsername: null });
  });
});

describe("R1 : email noreply rattrapé au login quand l'email Discord vérifié est libre", () => {
  const NOREPLY = `${DISCORD_ID}@users.noreply.local`;
  const meWithSession = async (res: Response) => {
    const token = setCookies(res)
      .find((c) => c.startsWith("atlas_session="))!
      .split(";")[0]!
      .slice("atlas_session=".length);
    getChatGPTUser.mockImplementation(() => sessionUserByToken(token));
    return (await GET(get("/api/auth/me"), ctx("me"))).json() as Promise<{
      user: { email: string } | null;
      isAdmin: boolean;
    }>;
  };

  it("connexion après purge → email réel restauré, isAdmin vrai", async () => {
    envStub.ADMIN_EMAILS = "ada@example.test";
    // Avant 0021 : l'ancien compte email porte l'adresse → compte Discord en noreply, non admin.
    insertUser("old-email", "ada@example.test", "Ada Lovelace");
    const first = await callback((await start()).cookie);
    expect(users().find((u) => u.discord_id === DISCORD_ID)!.email).toBe(NOREPLY);
    expect((await meWithSession(first)).isAdmin).toBe(false);
    // apply-0021 : purge des comptes sans discord_id.
    sqlite.exec(
      "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE discord_id IS NULL)",
    );
    sqlite.exec("DELETE FROM users WHERE discord_id IS NULL");
    // Connexion suivante : reconnu par discord_id, email réel récupéré.
    const second = await callback((await start()).cookie);
    expect(users()).toHaveLength(1);
    expect(users()[0]!.email).toBe("ada@example.test");
    const me = await meWithSession(second);
    expect(me.user?.email).toBe("ada@example.test");
    expect(me.isAdmin).toBe(true);
  });

  it("email Discord encore pris par un autre compte → reste noreply", async () => {
    insertUser("other", "ada@example.test", "Other", { discord_id: "999999999999" });
    insertUser("mine", NOREPLY, "Mine", { discord_id: DISCORD_ID });
    await callback((await start()).cookie);
    expect(users().find((u) => u.id === "mine")!.email).toBe(NOREPLY);
  });

  it("email Discord non vérifié → reste noreply", async () => {
    insertUser("mine", NOREPLY, "Mine", { discord_id: DISCORD_ID });
    gotrue.user = discordUser({ verified: false });
    await callback((await start()).cookie);
    expect(users()[0]!.email).toBe(NOREPLY);
  });

  it("un email réel n'est jamais réécrit (seul un noreply est remplacé)", async () => {
    insertUser("mine", "mine@example.test", "Mine", { discord_id: DISCORD_ID });
    await callback((await start()).cookie);
    expect(users()[0]!.email).toBe("mine@example.test");
  });
});

describe("budget callback dédié oauth-cb:<ip>", () => {
  it("indépendant de tout autre budget ip:<ip> (dans les deux sens)", async () => {
    const ip = "192.0.2.44";
    // Budget ip:<ip> (héritage du login mot de passe) épuisé : callback ouvert.
    sqlite
      .prepare("INSERT INTO auth_attempts (attempt_key, window_start, count) VALUES (?, ?, ?)")
      .run(`ip:${ip}`, Date.now(), 999);
    expect((await callback(undefined, "good-code", ip)).status).toBe(302);
    // Et les callbacks ne consomment pas ip:<ip>.
    expect(
      sqlite.prepare("SELECT count FROM auth_attempts WHERE attempt_key = ?").get(`ip:${ip}`),
    ).toEqual({ count: 999 });
    expect(
      sqlite.prepare("SELECT count FROM auth_attempts WHERE attempt_key = ?").get(`oauth-cb:${ip}`),
    ).toEqual({ count: 1 });
  });
});

describe("helpers purs", () => {
  it("parseDiscordIdentity suit la forme réelle gotrue (name=username#0, full_name=username)", () => {
    expect(parseDiscordIdentity(discordUser())).toEqual({
      gotrueId: GOTRUE_ID,
      discordId: DISCORD_ID,
      username: "tankcommander",
      globalName: "Tank Commander",
      email: "ada@example.test",
      emailVerified: true,
      avatarUrl: `https://cdn.discordapp.com/avatars/${DISCORD_ID}/abc123.png?size=256`,
    });
    expect(parseDiscordIdentity({ id: "x", identities: [] })).toBeNull();
    expect(parseDiscordIdentity(null)).toBeNull();
  });

  it("discordAvatarUrl : PNG 256, CDN Discord uniquement (garde SSRF)", () => {
    expect(discordAvatarUrl("https://cdn.discordapp.com/avatars/1/a_hash.gif")).toBe(
      "https://cdn.discordapp.com/avatars/1/a_hash.png?size=256",
    );
    expect(discordAvatarUrl("http://cdn.discordapp.com/avatars/1/h.png")).toBeNull();
    expect(discordAvatarUrl("https://169.254.169.254/avatars/1/h.png")).toBeNull();
    expect(discordAvatarUrl("https://cdn.discordapp.com.evil.example/avatars/1/h.png")).toBeNull();
  });

  it("pseudo : assaini pour les règles du signup, repli discord-xxxxxx, suffixe tenant en 40", () => {
    expect(baseDisplayName("_tank.commander_", DISCORD_ID)).toBe("tank.commander");
    expect(baseDisplayName("admin", DISCORD_ID)).toBe("discord-345678");
    expect(baseDisplayName("x", DISCORD_ID)).toBe("discord-345678");
    const long = "a".repeat(40);
    expect(displayNameCandidate(long, 12)).toBe(`${"a".repeat(37)}-12`);
    expect(displayNameCandidate("tank", 1)).toBe("tank");
  });

  it("config : interne absente → null ; défauts publics sûrs", () => {
    expect(discordAuthConfig({})).toBeNull();
    expect(discordAuthConfig({ GOTRUE_INTERNAL_URL: "http://127.0.0.1:9999/" })).toEqual({
      internalUrl: "http://127.0.0.1:9999",
      publicUrl: "https://warselection.fr/api/auth/v1",
      callbackUrl: "https://stats.warselection.fr/api/auth/discord/callback",
    });
  });

  it("i18n : chaque message d'erreur + libellés ont une traduction en/fr", () => {
    expect(oauthErrorMessage("oauth_state")).toBe(OAUTH_ERROR_MESSAGES.oauth_state);
    expect(oauthErrorMessage("nope")).toBeNull();
    const keys = [...Object.values(OAUTH_ERROR_MESSAGES), "使用 Discord 继续登录", "登录方式"];
    for (const k of keys) {
      expect(english[k], k).toBeTruthy();
      expect(french[k], k).toBeTruthy();
    }
    expect(english["使用 Discord 继续登录"]).toBe("Continue with Discord");
  });
});

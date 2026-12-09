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

import { GET } from "@/app/api/auth/[[...path]]/route";
import { createSession } from "@/lib/auth-server";
import { DISCORD_AVATAR_MAX_BYTES } from "@/lib/discord-auth-server";
import {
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
  avatarMode: "ok" | "nolength" | "big" | "lying";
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

  it("R1 : email vérifié déjà pris (compte NON lié) → email_conflict, RIEN n'est créé ni lié", async () => {
    insertUser("existing-1", "Ada@Example.test", "Ada Lovelace");
    const res = await callback((await start()).cookie);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin?error=email_conflict");
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(false);
    expect(setCookies(res).some((c) => c.startsWith("atlas_oauth=;"))).toBe(true);
    const all = users();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: "existing-1", discord_id: null });
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 0 });
    expect(gotrue.avatarFetches).toBe(0);
  });

  it("R1 : email vérifié déjà pris par un compte DÉJÀ lié à un autre Discord → email_conflict", async () => {
    insertUser("existing-1", "ada@example.test", "Ada Lovelace", { discord_id: "999999999999" });
    const res = await callback((await start()).cookie);
    expect(res.headers.get("location")).toBe("/signin?error=email_conflict");
    expect(users()).toHaveLength(1);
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

  it("avatar : fetch avec redirect « error » (aucune redirection suivie)", async () => {
    await callback((await start()).cookie);
    expect(gotrue.avatarRedirect).toEqual(["error"]);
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

describe("mode link (liaison explicite depuis /account)", () => {
  async function signedIn(
    id = "local-1",
    email = "local@example.test",
    extra: Record<string, string> = {},
  ) {
    insertUser(id, email, "Local User", extra);
    return `atlas_session=${await createSession(id)}`;
  }

  it("OK : discord_id attaché à l'utilisateur COURANT, session conservée, 302 /account", async () => {
    // Email Discord différent ET non vérifié : aucune confiance email en mode link.
    gotrue.user = discordUser({ email: "someone-else@example.test", verified: false });
    const session = await signedIn();
    const { cookie, location } = await start("/ignored", { mode: "link", session });
    expect(location.hostname).toBe("warselection.fr");
    expect(
      sqlite.prepare("SELECT mode, return_to FROM oauth_states").get() as Record<string, string>,
    ).toEqual({ mode: "link", return_to: "/account" });
    const res = await callback(`${session}; ${cookie}`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/account");
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(false);
    expect(setCookies(res).some((c) => c.startsWith("atlas_oauth=;"))).toBe(true);
    expect(users()).toEqual([
      expect.objectContaining({
        id: "local-1",
        email: "local@example.test",
        display_name: "Local User",
        discord_id: DISCORD_ID,
        gotrue_id: GOTRUE_ID,
        discord_username: "tankcommander",
        avatar_key: "avatars/local-1/avatar",
      }),
    ]);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 1 });
    // Mot de passe d'origine intact (has_password inchangé).
    expect(sqlite.prepare("SELECT has_password FROM users").get()).toEqual({ has_password: 1 });
  });

  it("OK aussi quand l'email Discord vérifié est celui du compte courant (pas d'email_conflict en link)", async () => {
    const session = await signedIn("local-1", "ada@example.test");
    const { cookie } = await start("/", { mode: "link", session });
    const res = await callback(`${session}; ${cookie}`);
    expect(res.headers.get("location")).toBe("/account");
    expect(users()[0]).toMatchObject({ id: "local-1", discord_id: DISCORD_ID });
  });

  it("déjà lié : start → /account?error=discord_already_linked (aucun aller-retour gotrue)", async () => {
    const session = await signedIn("local-1", "local@example.test", { discord_id: "555555555555" });
    const res = await GET(
      get("/api/auth/discord/start?mode=link", session),
      ctx("discord", "start"),
    );
    expect(res.headers.get("location")).toBe("/account?error=discord_already_linked");
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM oauth_states").get()).toEqual({ n: 0 });
  });

  it("déjà lié entre start et callback → /account?error=discord_already_linked, rien d'écrasé", async () => {
    const session = await signedIn();
    const { cookie } = await start("/", { mode: "link", session });
    sqlite.prepare("UPDATE users SET discord_id = '555555555555' WHERE id = 'local-1'").run();
    const res = await callback(`${session}; ${cookie}`);
    expect(res.headers.get("location")).toBe("/account?error=discord_already_linked");
    expect(users()[0]!.discord_id).toBe("555555555555");
  });

  it("sans session au callback → /signin?error=oauth_state, sans appel gotrue", async () => {
    const session = await signedIn();
    const { cookie } = await start("/", { mode: "link", session });
    const res = await callback(cookie); // atlas_session absent
    expect(res.headers.get("location")).toBe("/signin?error=oauth_state");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(users()[0]!.discord_id).toBeNull();
  });

  it("session révoquée entre start et callback → /signin?error=oauth_state", async () => {
    const session = await signedIn();
    const { cookie } = await start("/", { mode: "link", session });
    sqlite.prepare("DELETE FROM sessions").run();
    const res = await callback(`${session}; ${cookie}`);
    expect(res.headers.get("location")).toBe("/signin?error=oauth_state");
  });

  it("sans session au start → /signin?return_to=/account", async () => {
    const res = await GET(get("/api/auth/discord/start?mode=link"), ctx("discord", "start"));
    expect(res.headers.get("location")).toBe("/signin?return_to=%2Faccount");
  });

  it("conflit : ce Discord est déjà lié à un AUTRE compte → /account?error=discord_in_use", async () => {
    insertUser("other", "other@example.test", "Other", { discord_id: DISCORD_ID });
    const session = await signedIn();
    const { cookie } = await start("/", { mode: "link", session });
    const res = await callback(`${session}; ${cookie}`);
    expect(res.headers.get("location")).toBe("/account?error=discord_in_use");
    expect(users().find((u) => u.id === "local-1")!.discord_id).toBeNull();
    expect(setCookies(res).some((c) => c.startsWith("atlas_session="))).toBe(false);
  });

  it("erreur gotrue en mode link → /account?error=oauth_exchange (l'utilisateur reste connecté)", async () => {
    const session = await signedIn();
    const { cookie } = await start("/", { mode: "link", session });
    const res = await callback(`${session}; ${cookie}`, "bad-code");
    expect(res.headers.get("location")).toBe("/account?error=oauth_exchange");
  });
});

describe("GET /api/auth/me — provider + discord_username + has_password", () => {
  const me = async () =>
    (await GET(get("/api/auth/me"), ctx("me"))).json() as Promise<Record<string, unknown>>;

  it("anonyme → provider null", async () => {
    expect(await me()).toMatchObject({
      user: null,
      provider: null,
      discord_username: null,
      has_password: null,
    });
  });

  it("compte email → provider email", async () => {
    insertUser("u1", "one@example.test", "One");
    getChatGPTUser.mockResolvedValue({
      userId: "u1",
      displayName: "One",
      email: "one@example.test",
      fullName: null,
    });
    expect(await me()).toMatchObject({
      provider: "email",
      discord_username: null,
      has_password: true,
      isAdmin: false,
    });
  });

  it("compte email LIÉ à Discord → provider discord, has_password true ; user garde sa forme", async () => {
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
      has_password: true,
    });
  });

  it("compte créé par Discord (callback réel) → has_password false", async () => {
    await callback((await start()).cookie);
    const u = users()[0]!;
    getChatGPTUser.mockResolvedValue({
      userId: u.id,
      displayName: u.display_name,
      email: u.email,
      fullName: null,
    });
    expect(await me()).toMatchObject({
      provider: "discord",
      discord_username: "tankcommander",
      has_password: false,
    });
  });

  it("base pré-0020 → repli email + has_password true (session jamais cassée)", async () => {
    insertUser("u1", "one@example.test", "One");
    sqlite.exec("ALTER TABLE users DROP COLUMN has_password");
    getChatGPTUser.mockResolvedValue({
      userId: "u1",
      displayName: "One",
      email: "one@example.test",
      fullName: null,
    });
    expect(await me()).toMatchObject({ provider: "email", has_password: true });
  });
});

describe("budget callback dédié oauth-cb:<ip>", () => {
  it("indépendant du budget ip:<ip> du login mot de passe (dans les deux sens)", async () => {
    const ip = "192.0.2.44";
    // Budget mot de passe de l'IP épuisé : le callback Discord reste ouvert.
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
    const keys = [
      ...Object.values(OAUTH_ERROR_MESSAGES),
      "使用 Discord 继续登录",
      "登录方式",
      "邮箱和密码",
      "已关联 Discord 账号",
    ];
    for (const k of keys) {
      expect(english[k], k).toBeTruthy();
      expect(french[k], k).toBeTruthy();
    }
    expect(english["使用 Discord 继续登录"]).toBe("Continue with Discord");
  });
});

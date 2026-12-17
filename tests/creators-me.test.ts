import { beforeEach, describe, expect, it, vi } from "vitest";

// 17/12 m13-api — self-service de la bio créateur (GET/PATCH
// /api/creators/me). Fake D1 minimal au patron de tests/creators.test.ts :
// seules les requêtes de la route sont simulées (toute autre SQL lève).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
// m17-biofix : throttle compilé hors DEV (RATE_LIMITS_ENABLED = !DEV) — activé
// ici pour tester le comportement PRODUCTION (10 PATCH/min, 11ᵉ → 429).
vi.mock("@/lib/auth-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-server")>()),
  RATE_LIMITS_ENABLED: true,
}));

import { GET, PATCH } from "@/app/api/creators/me/route";
import { CREATOR_BIO_MAX, cleanCreatorBio, cleanCreatorApplication } from "@/lib/creators-server";

const ORIGIN = "http://localhost:8787";
const AUTHOR = "44444444-4444-4444-8444-444444444444";
const OTHER = "55555555-5555-4555-8555-555555555555";
const AUTHOR_USER = { userId: AUTHOR, email: "author@sites.test" };
const OTHER_USER = { userId: OTHER, email: "other@sites.test" };

type Row = Record<string, unknown>;
let creators: Row[];
let sqlLog: string[];
let attempts: Map<string, { window_start: number; count: number }>;

function makeDb() {
  return {
    prepare(sql: string) {
      const q = sql.replace(/\s+/g, " ").trim();
      sqlLog.push(q);
      let args: unknown[] = [];
      const stmt = {
        // marqueurs lus par batch() (statements liés réels de D1)
        get __q() {
          return q;
        },
        get __args() {
          return args;
        },
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first<T>() {
          if (q.startsWith("SELECT window_start, count FROM auth_attempts WHERE attempt_key = ?"))
            return (attempts.get(String(args[0])) ?? null) as T;
          if (
            q.startsWith(
              "SELECT id, name, bio FROM creators WHERE user_id = ? AND status = 'published'",
            )
          ) {
            const rows = creators
              .filter((c) => c.user_id === args[0] && c.status === "published")
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
            const r = rows[0];
            return (r ? { id: r.id, name: r.name, bio: r.bio } : null) as T;
          }
          throw new Error("unexpected first: " + q);
        },
        async run() {
          if (q.startsWith("UPDATE auth_attempts SET count = count + 1 WHERE attempt_key = ?")) {
            const row = attempts.get(String(args[0]));
            if (row) row.count += 1;
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (
            q.startsWith(
              "UPDATE creators SET bio = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status = 'published'",
            )
          ) {
            const row = creators.find(
              (c) => c.id === args[2] && c.user_id === args[3] && c.status === "published",
            );
            if (!row) return { meta: { changes: 0 } };
            row.bio = args[0];
            row.updated_at = args[1];
            return { meta: { changes: 1 } };
          }
          throw new Error("unexpected run: " + q);
        },
      };
      return stmt;
    },
    async batch(stmts: { __q: string; __args: unknown[] }[]) {
      for (const st of stmts) {
        if (st.__q.startsWith("INSERT INTO auth_attempts"))
          attempts.set(String(st.__args[0]), { window_start: Number(st.__args[1]), count: 1 });
        else if (!st.__q.startsWith("DELETE FROM auth_attempts"))
          throw new Error("unexpected batch: " + st.__q);
      }
      return stmts.map(() => ({ meta: { changes: 1 } }));
    },
  };
}

beforeEach(() => {
  creators = [
    {
      id: "c-author",
      name: "Auteur",
      user_id: AUTHOR,
      bio: "ancienne bio",
      status: "published",
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: "c-author-old",
      name: "Auteur v0",
      user_id: AUTHOR,
      bio: "retirée",
      status: "withdrawn",
      created_at: "2026-11-01T00:00:00Z",
    },
    {
      id: "c-other",
      name: "Autre",
      user_id: OTHER,
      bio: "bio de l'autre",
      status: "published",
      created_at: "2026-12-02T00:00:00Z",
    },
    {
      id: "c-pending",
      name: "En attente",
      user_id: "66666666-6666-4666-8666-666666666666",
      bio: "",
      status: "pending",
      created_at: "2026-12-03T00:00:00Z",
    },
  ];
  sqlLog = [];
  attempts = new Map();
  envStub.DB = makeDb();
  envStub.BUCKET = {};
  getChatGPTUser.mockReset();
});

function as(user: unknown) {
  getChatGPTUser.mockResolvedValue((user ?? null) as never);
}

function patch(
  body: unknown,
  opts: { user?: unknown; origin?: string | null; raw?: boolean } = {},
) {
  as(opts.user === undefined ? AUTHOR_USER : opts.user);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.origin !== null) headers.Origin = opts.origin ?? ORIGIN;
  return new Request(ORIGIN + "/api/creators/me", {
    method: "PATCH",
    headers,
    body: opts.raw ? (body as string) : JSON.stringify(body),
  });
}

const j = async (r: Response) =>
  (await r.json()) as { error?: string; bio?: string; ok?: boolean; id?: string; name?: string };

const byId = (id: string) => creators.find((c) => c.id === id)!;

describe("GET /api/creators/me", () => {
  it("200 { id, name, bio } du profil publié du compte", async () => {
    as(AUTHOR_USER);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await j(res)).toEqual({ id: "c-author", name: "Auteur", bio: "ancienne bio" });
  });

  it("404 multilingue sans profil publié (pending/withdrawn ignorés)", async () => {
    as({ userId: "66666666-6666-4666-8666-666666666666", email: "p@sites.test" });
    const res = await GET();
    expect(res.status).toBe(404);
    const { error } = await j(res);
    expect(error).toMatch(/。 \/ .+\. \/ .+\./);
    creators = creators.filter((c) => c.id !== "c-author");
    as(AUTHOR_USER);
    expect((await GET()).status).toBe(404);
  });

  it("401 sans session", async () => {
    as(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect((await j(res)).error).toContain("Please sign in.");
    expect(sqlLog).toEqual([]);
  });

  it("503 générique si D1 indisponible", async () => {
    envStub.DB = {
      prepare: () => {
        throw new Error("boom");
      },
    };
    as(AUTHOR_USER);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET();
    expect(res.status).toBe(503);
    spy.mockRestore();
  });
});

describe("PATCH /api/creators/me", () => {
  it("200 { ok, bio } et UPDATE de la seule ligne publiée du compte", async () => {
    const res = await PATCH(patch({ bio: "Nouvelle présentation" }));
    expect(res.status).toBe(200);
    expect(await j(res)).toEqual({ ok: true, bio: "Nouvelle présentation" });
    expect(byId("c-author").bio).toBe("Nouvelle présentation");
    expect(byId("c-author").updated_at).toBeTypeOf("string");
    expect(byId("c-author-old").bio).toBe("retirée");
    expect(byId("c-other").bio).toBe("bio de l'autre");
  });

  it("sanitize : contrôles retirés, trim, troncature à 500", async () => {
    const res = await PATCH(patch({ bio: "  a\u0000b\u0007c\nd\u007f  " }));
    expect(await j(res)).toEqual({ ok: true, bio: "abcd" });
    const long = "é".repeat(CREATOR_BIO_MAX + 40);
    const res2 = await PATCH(patch({ bio: long }));
    expect(res2.status).toBe(200);
    const { bio } = await j(res2);
    expect(bio).toHaveLength(CREATOR_BIO_MAX);
    expect(byId("c-author").bio).toBe(bio);
  });

  it("bio vide acceptée (efface la présentation)", async () => {
    const res = await PATCH(patch({ bio: "   " }));
    expect(await j(res)).toEqual({ ok: true, bio: "" });
  });

  it("rejet d'un user_id / id étranger : la cible reste le profil de la session", async () => {
    const res = await PATCH(
      patch({ bio: "piratage", user_id: OTHER, id: "c-other", userId: OTHER }),
    );
    expect(res.status).toBe(200);
    expect(byId("c-other").bio).toBe("bio de l'autre");
    expect(byId("c-author").bio).toBe("piratage");
    // Compte sans profil publié visant celui d'un autre → 404, rien n'est écrit.
    const res2 = await PATCH(
      patch(
        { bio: "piratage", user_id: AUTHOR, id: "c-author" },
        { user: { userId: "77777777-7777-4777-8777-777777777777", email: "x@sites.test" } },
      ),
    );
    expect(res2.status).toBe(404);
    expect(byId("c-author").bio).toBe("piratage");
    expect(sqlLog.filter((q) => q.startsWith("UPDATE")).length).toBe(1);
  });

  it("OTHER n'édite que le sien", async () => {
    await PATCH(patch({ bio: "à moi" }, { user: OTHER_USER }));
    expect(byId("c-other").bio).toBe("à moi");
    expect(byId("c-author").bio).toBe("ancienne bio");
  });

  it("401 sans session, 404 sans profil publié", async () => {
    const res = await PATCH(patch({ bio: "x" }, { user: null }));
    expect(res.status).toBe(401);
    const res2 = await PATCH(
      patch(
        { bio: "x" },
        { user: { userId: "66666666-6666-4666-8666-666666666666", email: "p@sites.test" } },
      ),
    );
    expect(res2.status).toBe(404);
    expect(byId("c-pending").bio).toBe("");
  });

  it("403 hors origine, 400 JSON invalide / bio manquante ou non textuelle, 413 corps trop gros", async () => {
    expect((await PATCH(patch({ bio: "x" }, { origin: "https://evil.test" }))).status).toBe(403);
    expect((await PATCH(patch({ bio: "x" }, { origin: null }))).status).toBe(403);
    expect((await PATCH(patch("{nope", { raw: true }))).status).toBe(400);
    expect((await PATCH(patch({}))).status).toBe(400);
    expect((await PATCH(patch({ bio: 42 }))).status).toBe(400);
    expect((await PATCH(patch([{ bio: "x" }]))).status).toBe(400);
    expect((await PATCH(patch({ bio: "x".repeat(5000) }))).status).toBe(413);
    expect(byId("c-author").bio).toBe("ancienne bio");
  });
});

describe("PATCH /api/creators/me — throttle creator-bio:<userId> (10/min)", () => {
  it("rafale de 11 PATCH : #1 à #10 → 200, #11 → 429 multilingue + Retry-After, rien d'écrit", async () => {
    for (let i = 1; i <= 10; i++) {
      const r = await PATCH(patch({ bio: `v${i}` }));
      expect(r.status, `PATCH n°${i} de la fenêtre`).toBe(200);
    }
    const r11 = await PATCH(patch({ bio: "v11" }));
    expect(r11.status).toBe(429);
    const retry = r11.headers.get("Retry-After");
    expect(retry).toMatch(/^\d+$/);
    expect(Number(retry)).toBeGreaterThan(0);
    expect(Number(retry)).toBeLessThanOrEqual(60);
    expect(r11.headers.get("cache-control")).toBe("no-store");
    const { error } = await j(r11);
    expect(error).toMatch(/。 \/ .+\. \/ .+\./);
    expect(error).toContain("Too many edits");
    expect(byId("c-author").bio).toBe("v10");
    expect(sqlLog.filter((q) => q.startsWith("UPDATE creators")).length).toBe(10);
    expect(attempts.get(`creator-bio:${AUTHOR}`)?.count).toBe(10);
  });

  it("budget par compte, distinct du budget profil ; GET non compté", async () => {
    attempts.set(`creator-bio:${AUTHOR}`, { window_start: Date.now(), count: 10 });
    attempts.set(`profile:${OTHER}`, { window_start: Date.now(), count: 10 });
    expect((await PATCH(patch({ bio: "x" }))).status).toBe(429);
    expect((await PATCH(patch({ bio: "à moi" }, { user: OTHER_USER }))).status).toBe(200);
    as(AUTHOR_USER);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await j(res)).toEqual({ id: "c-author", name: "Auteur", bio: "ancienne bio" });
    expect(attempts.get(`creator-bio:${AUTHOR}`)?.count).toBe(10);
  });

  it("fenêtre expirée : le compteur repart à zéro", async () => {
    attempts.set(`creator-bio:${AUTHOR}`, { window_start: Date.now() - 61_000, count: 99 });
    expect((await PATCH(patch({ bio: "neuf" }))).status).toBe(200);
    expect(attempts.get(`creator-bio:${AUTHOR}`)).toEqual({
      window_start: expect.any(Number),
      count: 1,
    });
  });

  it("refus 401/403 et 429 : pas de comptage hors session, ni d'écriture", async () => {
    expect((await PATCH(patch({ bio: "x" }, { user: null }))).status).toBe(401);
    expect((await PATCH(patch({ bio: "x" }, { origin: "https://evil.test" }))).status).toBe(403);
    expect(attempts.size).toBe(0);
  });
});

describe("PATCH /api/creators/me — drain du corps sur refus précoce", () => {
  it.each([
    ["401 sans session", { user: null }, 401],
    ["403 hors origine", { origin: "https://evil.test" }, 403],
  ] as const)("%s : corps consommé avant réponse", async (_l, opts, status) => {
    const req = patch({ bio: "x" }, opts as { user?: unknown; origin?: string });
    const res = await PATCH(req);
    expect(res.status).toBe(status);
    expect(req.bodyUsed).toBe(true);
  });

  it("413 Content-Length annoncé trop gros : corps drainé", async () => {
    as(AUTHOR_USER);
    const req = new Request(ORIGIN + "/api/creators/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, "Content-Length": "999999" },
      body: JSON.stringify({ bio: "x" }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(413);
    expect(req.bodyUsed).toBe(true);
  });

  it("429 : corps drainé", async () => {
    attempts.set(`creator-bio:${AUTHOR}`, { window_start: Date.now(), count: 10 });
    const req = patch({ bio: "x" });
    expect((await PATCH(req)).status).toBe(429);
    expect(req.bodyUsed).toBe(true);
  });
});

describe("cleanCreatorBio", () => {
  it("même nettoyage que la candidature", () => {
    expect(cleanCreatorBio(42)).toBeNull();
    expect(cleanCreatorBio(" x\u0001y ")).toBe("xy");
    const app = cleanCreatorApplication({ name: "N", bio: " x\u0001y " });
    expect(app?.bio).toBe("xy");
    expect(cleanCreatorApplication({ name: "N" })?.bio).toBe("");
  });
});

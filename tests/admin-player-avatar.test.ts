import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// pp Discord dans /admin/joueurs (19/12/2026) : listPlayers expose hasAvatar
// (users.avatar_key, 0006) ; GET /api/admin/users/<id>/avatar sert les octets
// R2 aux admins uniquement. D1 = vrai SQLite en mémoire (toutes migrations).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET as avatarGet } from "@/app/api/admin/users/[id]/avatar/route";
import { listPlayers } from "@/lib/roles-server";

function migrate(db: DatabaseSync, upTo = "9999") {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= upTo)
    .sort())
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint"))
      if (sql.trim()) db.exec(sql);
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
    };
    return stmt;
  };
  return { prepare };
}

const ORIGIN = "http://localhost:8787";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const who = (role: string) => ({
  userId: `u-${role}`,
  email: `${role}@sites.test`,
  displayName: role,
  fullName: null,
  role,
});

let sqlite: DatabaseSync;
let bucket: Map<string, Uint8Array>;
function setup(upTo?: string) {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, upTo);
  bucket = new Map([["avatars/u-a/avatar", PNG]]);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: {
      get: async (key: string) => (bucket.has(key) ? { body: bucket.get(key) } : null),
    },
    ADMIN_EMAILS: "",
  });
  const ins = sqlite.prepare(
    "INSERT INTO users (id, email, display_name, password_hash, created_at, role, avatar_key, avatar_type) VALUES (?, ?, ?, 'x', 1, ?, ?, ?)",
  );
  ins.run("u-admin", "admin@sites.test", "Admina", "admin", null, null);
  ins.run("u-a", "a@sites.test", "Alpha", "member", "avatars/u-a/avatar", "image/png");
  ins.run("u-b", "b@sites.test", "Bravo", "member", null, null);
  ins.run("u-gone", "g@sites.test", "Gone", "member", "avatars/u-gone/avatar", "image/png"); // objet R2 absent
}

beforeEach(() => {
  setup();
  getChatGPTUser.mockResolvedValue(who("admin") as never);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const call = (id: string, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
  avatarGet(new Request(`${ORIGIN}/api/admin/users/${id}/avatar`, { headers }), {
    params: Promise.resolve({ id }),
  });

describe("listPlayers : hasAvatar", () => {
  const actor = { userId: "u-admin", role: "admin" as const };
  it("avatar_key non NULL ⇒ true, NULL ⇒ false ; aucun avatar_key exposé", async () => {
    const { items } = await listPlayers(actor, { q: "", sort: "name_asc" });
    const by = new Map(items.map((i) => [i.id, i]));
    expect(by.get("u-a")?.hasAvatar).toBe(true);
    expect(by.get("u-b")?.hasAvatar).toBe(false);
    expect(by.get("u-admin")?.hasAvatar).toBe(false);
    expect(items.map((i) => i.id)).toEqual(["u-admin", "u-a", "u-b", "u-gone"]); // tri inchangé
    expect(items.every((i) => !("avatar_key" in i) && !("avatarKey" in i))).toBe(true);
  });
  it("base sans 0038 : repli missingLastConnection toujours fonctionnel, hasAvatar lu", async () => {
    setup("0037");
    const { items } = await listPlayers(actor, { q: "alp", sort: "seen_desc" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "u-a", hasAvatar: true, lastLoginAt: null });
  });
});

describe("GET /api/admin/users/<id>/avatar", () => {
  it("admin : 200 avec les octets, Content-Type stocké, cache privé 60 s", async () => {
    const r = await call("u-a");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toBe("private, max-age=60");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
  });
  it("founder : 200 ; Origin même-origine accepté", async () => {
    getChatGPTUser.mockResolvedValue(who("founder") as never);
    expect((await call("u-a", { origin: ORIGIN })).status).toBe(200);
  });
  it("403 : modérateur, membre, anonyme", async () => {
    for (const u of [who("moderator"), who("member"), null]) {
      getChatGPTUser.mockResolvedValue(u as never);
      const r = await call("u-a");
      expect(r.status).toBe(403);
      expect(r.headers.get("content-type")).toMatch(/json/);
    }
  });
  it("403 : requête cross-site (Origin étranger ou Sec-Fetch-Site cross-site)", async () => {
    expect((await call("u-a", { origin: "https://evil.test" })).status).toBe(403);
    expect((await call("u-a", { "sec-fetch-site": "cross-site" })).status).toBe(403);
  });
  it("404 JSON : sans avatar, compte inconnu, objet R2 absent, id invalide", async () => {
    for (const id of ["u-b", "u-nope", "u-gone", "a%2Fb"]) {
      const r = await call(id);
      expect(r.status, id).toBe(404);
      const body = JSON.stringify(await r.json());
      expect(body).not.toMatch(/@sites\.test|Bravo|member|admin"/);
    }
  });
});

describe("page /admin/joueurs : pp avant le pseudo", () => {
  it("img lazy décorative si hasAvatar, sinon initiales", () => {
    const page = readFileSync("app/admin/joueurs/page.tsx", "utf8");
    expect(page).toContain("src={`/api/admin/users/${encodeURIComponent(p.id)}/avatar`}");
    expect(page).toMatch(/alt=""\s+width=\{28\}\s+height=\{28\}\s+loading="lazy"\s+decoding="async"/);
    expect(page).toContain("{initialsOf(p.displayName)}");
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Rôles des comptes (migration 0031, 12/12/2026) : hiérarchie
// member < moderator < admin < founder ; fondateur = ADMIN_EMAILS OU
// role='founder' (ADMIN_EMAILS prime, jamais retirable) ; page /admin/joueurs
// (GET liste / PATCH rôle) ; modérateur limité à la revue cartes + mods.
// D1 = VRAI SQLite en mémoire avec TOUTES les migrations (harnais votes /
// announcements), batch transactionnel.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET as usersGet } from "@/app/api/admin/users/route";
import { PATCH as rolePatch } from "@/app/api/admin/users/[id]/role/route";
import { GET as atlasGet, PATCH as atlasPatch } from "@/app/api/atlas/[[...path]]/route";
import { GET as modsGet, PATCH as modsPatch } from "@/app/api/mods/[[...path]]/route";
import { GET as annGet } from "@/app/api/announcements/[[...path]]/route";
import { GET as feedbackGet } from "@/app/api/feedback/[[...path]]/route";
import { GET as creatorsAppsGet } from "@/app/api/creators/applications/route";
import { GET as capturesGet } from "@/app/api/map-captures/[[...path]]/route";
import { GET as replayGet, PATCH as replayPatch } from "@/app/api/replay/[[...path]]/route";
import { DELETE as atlasDelete } from "@/app/api/atlas/[[...path]]/route";
import { DELETE as modsDelete, POST as modsPost } from "@/app/api/mods/[[...path]]/route";
import { GET as editorGet } from "@/app/api/editor/[id]/route";
import { translate } from "@/lib/i18n";
import { makeT } from "@/lib/i18n/catalog";
import { isAdmin, isFounder, isModerator, identity } from "@/lib/atlas-server";
import { sessionUserByToken, createSession } from "@/lib/auth-server";
import { writeRole } from "@/lib/roles-server";
import {
  ROLES,
  assignableRoles,
  decideRoleChange,
  effectiveRole,
  escapeLike,
  normalizeRole,
  parsePlayerSort,
  type Role,
  type RoleActor,
  type RoleTarget,
} from "@/lib/roles";

/* ------------------------------------------------------------------ */
/* D1 réel                                                             */

function migrate(db: DatabaseSync, upTo = "9999") {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= upTo)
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
    async batch(statements: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
      db.exec("BEGIN");
      const out: Array<{ meta: { changes: number } }> = [];
      try {
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return out;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Données                                                             */

const ORIGIN = "http://localhost:8787";
type U = { userId: string; email: string; displayName: string; fullName: null; role?: string };
const mk = (userId: string, email: string, displayName: string, role?: string): U => ({
  userId,
  email,
  displayName,
  fullName: null,
  ...(role ? { role } : {}),
});
// FOUNDER = fondateur ADMIN_EMAILS (rôle stocké « member » : ADMIN_EMAILS prime).
const FOUNDER = mk("u-founder", "Adrien@Sites.test", "Adrien");
const FOUNDER2 = mk("u-founder2", "second@sites.test", "Second"); // 2e email ADMIN_EMAILS
const SFOUNDER = mk("u-sfounder", "sf@sites.test", "StoredFounder", "founder");
const ADMIN = mk("u-admin", "admin@sites.test", "Admina", "admin");
const ADMIN2 = mk("u-admin2", "admin2@sites.test", "Adminb", "admin");
const MOD = mk("u-mod", "mod@sites.test", "Modo", "moderator");
const MEMBER = mk("u-member", "member@sites.test", "membre", "member");
const MEMBER2 = mk("u-member2", "m2@sites.test", "Zoé_100%", "member");
const ALL = [FOUNDER, FOUNDER2, SFOUNDER, ADMIN, ADMIN2, MOD, MEMBER, MEMBER2];

let sqlite: DatabaseSync;
function setup(upTo?: string) {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, upTo);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    ADMIN_EMAILS: " adrien@sites.test , SECOND@sites.test ",
  });
  const withRole = !upTo || upTo >= "0031";
  ALL.forEach((u, i) => {
    if (withRole)
      sqlite
        .prepare(
          "INSERT INTO users (id, email, display_name, password_hash, created_at, role) VALUES (?, ?, ?, 'x', ?, ?)",
        )
        .run(u.userId, u.email, u.displayName, 1_765_000_000_000 + i, u.role ?? "member");
    else
      sqlite
        .prepare(
          "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, 'x', ?)",
        )
        .run(u.userId, u.email, u.displayName, 1_765_000_000_000 + i);
  });
}
const as = (user: U | null) => getChatGPTUser.mockResolvedValue(user as never);
const storedRole = (id: string) =>
  (sqlite.prepare("SELECT role FROM users WHERE id = ?").get(id) as { role: string }).role;
const events = () =>
  sqlite
    .prepare(
      "SELECT user_id, actor_id, old_role, new_role FROM user_role_events ORDER BY created_at, rowid",
    )
    .all();

const patchRole = (id: string, body: unknown, origin = ORIGIN) =>
  rolePatch(
    new Request(`${ORIGIN}/api/admin/users/${id}/role`, {
      method: "PATCH",
      headers: { Origin: origin, "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
const listUsers = (qs = "") => usersGet(new Request(`${ORIGIN}/api/admin/users${qs}`));

beforeEach(() => {
  setup();
  as(null);
});

/* ------------------------------------------------------------------ */
/* Logique pure                                                        */

describe("lib/roles — rôle effectif", () => {
  const emails = ["adrien@sites.test"];
  it("ADMIN_EMAILS ⇒ founder, quelle que soit la colonne (casse/espaces ignorés)", () => {
    expect(effectiveRole({ email: "ADRIEN@sites.test ", role: "member" }, emails)).toBe("founder");
    expect(effectiveRole({ email: "adrien@sites.test", role: null }, emails)).toBe("founder");
    expect(effectiveRole({ email: "adrien@sites.test" }, emails)).toBe("founder");
  });
  it("colonne absente/vide/inconnue ⇒ member ; anonyme ⇒ null", () => {
    expect(effectiveRole({ email: "x@y.z" }, emails)).toBe("member");
    expect(effectiveRole({ email: "x@y.z", role: "" }, emails)).toBe("member");
    expect(effectiveRole({ email: "x@y.z", role: "Admin" }, emails)).toBe("member");
    expect(effectiveRole({ email: "x@y.z", role: "superuser" }, emails)).toBe("member");
    expect(effectiveRole(null, emails)).toBeNull();
    expect(normalizeRole(undefined)).toBe("member");
  });
  it("ADMIN_EMAILS vide : personne n'est fondateur par email", () => {
    expect(effectiveRole({ email: "", role: "member" }, [])).toBe("member");
    expect(effectiveRole({ email: "adrien@sites.test" }, [])).toBe("member");
  });
  it("tri et motif LIKE", () => {
    expect(parsePlayerSort("name_desc")).toBe("name_desc");
    expect(parsePlayerSort("drop table")).toBe("name_asc");
    expect(escapeLike("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });
});

describe("lib/roles — matrice d'autorisation exhaustive (acteur × cible × rôle)", () => {
  // Oracle INDÉPENDANT, écrit depuis le brief (pas depuis l'implémentation).
  function oracle(actor: RoleActor, target: RoleTarget, next: Role): boolean {
    if (actor.role === "member" || actor.role === "moderator") return false;
    if (actor.userId === target.id) return false;
    if (target.envFounder) return false; // rang ADMIN_EMAILS jamais retirable / modifiable
    if (actor.role === "founder") return true;
    // admin : member ↔ moderator uniquement
    return (
      (target.role === "member" || target.role === "moderator") &&
      (next === "member" || next === "moderator")
    );
  }
  const actors: RoleActor[] = ROLES.map((role) => ({ userId: "actor", role }));
  const targets: RoleTarget[] = [
    ...ROLES.map((role) => ({ id: "t-" + role, role, envFounder: false })),
    { id: "t-env", role: "founder", envFounder: true },
  ];
  for (const actor of actors) {
    for (const target of [...targets, { id: "actor", role: actor.role, envFounder: false }]) {
      for (const next of ROLES) {
        const expected = oracle(actor, target, next);
        it(`${actor.role} → ${target.id}${target.id === "actor" ? " (soi)" : ""} := ${next} : ${expected ? "OK" : "refus"}`, () => {
          const d = decideRoleChange(actor, target, next);
          expect(d.ok).toBe(expected);
          if (!d.ok) expect(d.status).toBe(403);
          // Les options affichées et la garde serveur concordent.
          expect(assignableRoles(actor, target).includes(next)).toBe(expected);
        });
      }
    }
  }
});

/* ------------------------------------------------------------------ */
/* Migration + session                                                 */

describe("migration 0031", () => {
  it("users.role NOT NULL DEFAULT 'member' + user_role_events ; aucun UPDATE de données", () => {
    const col = sqlite
      .prepare(
        "SELECT \"notnull\" AS nn, dflt_value AS d FROM pragma_table_info('users') WHERE name = 'role'",
      )
      .get();
    expect(col).toEqual({ nn: 1, d: "'member'" });
    const cols = sqlite
      .prepare("SELECT name FROM pragma_table_info('user_role_events')")
      .all() as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toEqual([
      "id",
      "user_id",
      "actor_id",
      "old_role",
      "new_role",
      "created_at",
    ]);
    const sql = readFileSync(join(process.cwd(), "drizzle/0031_user_roles.sql"), "utf8");
    expect(sql).not.toMatch(/^\s*UPDATE\b/im);
    expect(sql).not.toMatch(/^\s*INSERT\b/im);
  });
  it("base antérieure : les lignes existantes prennent 'member' ; rejeu idempotent (ALTER sauté comme apply-0031.sh)", () => {
    setup("0030");
    const sql = readFileSync(join(process.cwd(), "drizzle/0031_user_roles.sql"), "utf8");
    const stmts = sql.split("--> statement-breakpoint").filter((s) => s.trim());
    for (const s of stmts) sqlite.exec(s);
    expect(sqlite.prepare("SELECT DISTINCT role FROM users").all()).toEqual([{ role: "member" }]);
    for (const s of stmts) {
      if (/ALTER TABLE/.test(s)) expect(() => sqlite.exec(s)).toThrow(/duplicate column/);
      else sqlite.exec(s); // CREATE … IF NOT EXISTS
    }
  });
  it("script apply-0031.sh : backup avant écriture, ALTER sauté si présent, aucune autre instruction", () => {
    const sh = readFileSync(join(process.cwd(), "deploy/vps/apply-0031.sh"), "utf8");
    expect(sh).toMatch(/backup frais/);
    expect(sh).toMatch(/déjà présente — SAUTÉE/);
    expect(sh).toMatch(/instruction non idempotente inattendue/);
  });
});

describe("session : chargement du rôle", () => {
  it("sessionUserByToken porte users.role", async () => {
    const token = await createSession(MOD.userId);
    const u = await sessionUserByToken(token);
    expect(u?.role).toBe("moderator");
    expect(isModerator(u)).toBe(true);
    expect(isAdmin(u)).toBe(false);
  });
  it("colonne absente (base 0030) : repli sans erreur ⇒ member ; ADMIN_EMAILS reste fondateur", async () => {
    setup("0030");
    const t1 = await createSession(MEMBER.userId);
    const u1 = await sessionUserByToken(t1);
    expect(u1).toMatchObject({ userId: MEMBER.userId, role: null });
    expect(isModerator(u1)).toBe(false);
    const t2 = await createSession(FOUNDER.userId);
    const u2 = await sessionUserByToken(t2);
    expect(isFounder(u2)).toBe(true);
    expect(isAdmin(u2)).toBe(true);
  });
  it("identity() : admin/moderator par rôle ; rétrocompat ADMIN_EMAILS", async () => {
    as(FOUNDER);
    expect(await identity()).toMatchObject({ role: "founder", admin: true, moderator: true });
    as(ADMIN);
    expect(await identity()).toMatchObject({ role: "admin", admin: true, moderator: true });
    as(MOD);
    expect(await identity()).toMatchObject({ role: "moderator", admin: false, moderator: true });
    as(MEMBER);
    expect(await identity()).toMatchObject({ role: "member", admin: false, moderator: false });
    as({ ...MEMBER, role: "founder ' OR 1" });
    expect(await identity()).toMatchObject({ role: "member", admin: false });
    as(null);
    expect(await identity()).toMatchObject({ role: null, admin: false, moderator: false });
  });
});

/* ------------------------------------------------------------------ */
/* API PATCH /api/admin/users/<id>/role                                */

describe("PATCH /api/admin/users/<id>/role — gardes serveur", () => {
  it("anonyme, membre, modérateur : 403, rien n'est écrit", async () => {
    for (const actor of [null, MEMBER, MOD]) {
      as(actor);
      for (const [target, role] of [
        [MEMBER2, "moderator"],
        [MOD, "member"],
        [MOD, "admin"],
        [MEMBER, "founder"],
      ] as const) {
        const r = await patchRole(target.userId, { role });
        expect(r.status).toBe(403);
      }
    }
    expect(storedRole(MEMBER2.userId)).toBe("member");
    expect(storedRole(MOD.userId)).toBe("moderator");
    expect(events()).toEqual([]);
  });

  it("admin : member ↔ moderator OK et journalisé", async () => {
    as(ADMIN);
    let r = await patchRole(MEMBER2.userId, { role: "moderator" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ id: MEMBER2.userId, role: "moderator", changed: true });
    r = await patchRole(MOD.userId, { role: "member" });
    expect(r.status).toBe(200);
    expect(storedRole(MEMBER2.userId)).toBe("moderator");
    expect(storedRole(MOD.userId)).toBe("member");
    expect(events()).toEqual([
      {
        user_id: MEMBER2.userId,
        actor_id: ADMIN.userId,
        old_role: "member",
        new_role: "moderator",
      },
      { user_id: MOD.userId, actor_id: ADMIN.userId, old_role: "moderator", new_role: "member" },
    ]);
  });

  it("admin : escalades interdites (→admin, →founder, cible admin/founder, soi) ⇒ 403", async () => {
    as(ADMIN);
    const cases: Array<[U, Role, string]> = [
      [MEMBER, "admin", "forbidden"],
      [MEMBER, "founder", "forbidden"],
      [MOD, "admin", "forbidden"],
      [ADMIN2, "member", "forbidden"],
      [ADMIN2, "moderator", "forbidden"],
      [SFOUNDER, "member", "forbidden"],
      [FOUNDER, "member", "founder_locked"],
      [ADMIN, "founder", "self"],
      [ADMIN, "member", "self"],
    ];
    for (const [target, role, code] of cases) {
      const r = await patchRole(target.userId, { role });
      expect(r.status, `${target.userId} := ${role}`).toBe(403);
      expect(((await r.json()) as { code?: string; error?: string }).code).toBe(code);
    }
    expect(storedRole(MEMBER.userId)).toBe("member");
    expect(storedRole(ADMIN2.userId)).toBe("admin");
    expect(storedRole(ADMIN.userId)).toBe("admin");
    expect(storedRole(SFOUNDER.userId)).toBe("founder");
    expect(events()).toEqual([]);
  });

  it("founder : tout, y compris promouvoir admin/founder et rétrograder un fondateur stocké", async () => {
    as(FOUNDER);
    for (const [target, role] of [
      [MEMBER, "admin"],
      [MEMBER2, "founder"],
      [ADMIN2, "moderator"],
      [SFOUNDER, "member"],
    ] as const) {
      const r = await patchRole(target.userId, { role });
      expect(r.status).toBe(200);
      expect(storedRole(target.userId)).toBe(role);
    }
    expect(events()).toHaveLength(4);
    // Un fondateur stocké (non ADMIN_EMAILS) a les mêmes droits.
    as({ ...MEMBER2, role: "founder" });
    expect((await patchRole(MEMBER.userId, { role: "member" })).status).toBe(200);
  });

  it("fondateur ADMIN_EMAILS : rang jamais retirable, même par un autre fondateur ; soi interdit", async () => {
    for (const actor of [FOUNDER, SFOUNDER]) {
      as(actor);
      for (const role of ROLES) {
        const r = await patchRole(FOUNDER2.userId, { role });
        expect(r.status).toBe(403);
        expect(((await r.json()) as { code?: string; error?: string }).code).toBe("founder_locked");
      }
    }
    as(FOUNDER);
    expect((await patchRole(FOUNDER.userId, { role: "member" })).status).toBe(403);
    as(SFOUNDER);
    expect(
      ((await (await patchRole(SFOUNDER.userId, { role: "member" })).json()) as { code?: string })
        .code,
    ).toBe("self");
    expect(events()).toEqual([]);
    // Même si la colonne d'un fondateur ADMIN_EMAILS valait « member », il reste fondateur.
    expect(storedRole(FOUNDER.userId)).toBe("member");
    as(FOUNDER);
    expect(await identity()).toMatchObject({ role: "founder", admin: true });
  });

  it("origine étrangère 403, corps invalide 400, rôle hors liste 400, clé en trop 400, id inconnu 404", async () => {
    as(FOUNDER);
    expect(
      (await patchRole(MEMBER.userId, { role: "moderator" }, "https://evil.test")).status,
    ).toBe(403);
    expect((await patchRole(MEMBER.userId, "{oops")).status).toBe(400);
    expect((await patchRole(MEMBER.userId, { role: "superadmin" })).status).toBe(400);
    expect((await patchRole(MEMBER.userId, { role: "Admin" })).status).toBe(400);
    expect(
      (await patchRole(MEMBER.userId, { role: "moderator", userId: FOUNDER.userId })).status,
    ).toBe(400);
    expect((await patchRole(MEMBER.userId, {})).status).toBe(400);
    expect((await patchRole("nobody", { role: "moderator" })).status).toBe(404);
    expect((await patchRole("../etc", { role: "moderator" })).status).toBe(404);
    expect(storedRole(MEMBER.userId)).toBe("member");
    expect(events()).toEqual([]);
  });

  it("no-op (même rôle) : 200 changed:false, aucun journal", async () => {
    as(FOUNDER);
    const r = await patchRole(MOD.userId, { role: "moderator" });
    expect(await r.json()).toEqual({ id: MOD.userId, role: "moderator", changed: false });
    expect(events()).toEqual([]);
  });

  it("écriture concurrente : ancien rôle périmé ⇒ ni rôle ni journal (409 côté route)", async () => {
    expect(await writeRole(MOD.userId, FOUNDER.userId, "member", "admin")).toBe(false);
    expect(storedRole(MOD.userId)).toBe("moderator");
    expect(events()).toEqual([]);
    expect(await writeRole(MOD.userId, FOUNDER.userId, "moderator", "admin")).toBe(true);
    expect(events()).toHaveLength(1);
  });

  it("base sans 0031 : 503 propre (aucune écriture)", async () => {
    setup("0030");
    as(FOUNDER);
    const r = await patchRole(MEMBER.userId, { role: "moderator" });
    expect(r.status).toBe(503);
    expect(((await r.json()) as { code?: string; error?: string }).code).toBe("unavailable");
  });
});

/* ------------------------------------------------------------------ */
/* API GET /api/admin/users                                            */

describe("GET /api/admin/users — liste, recherche, tri", () => {
  type Item = {
    id: string;
    displayName: string;
    role: Role;
    envFounder: boolean;
    assignable: Role[];
  };
  const names = (items: Item[]) => items.map((i) => i.displayName);

  it("anonyme / membre / modérateur : 403", async () => {
    for (const actor of [null, MEMBER, MOD]) {
      as(actor);
      expect((await listUsers()).status).toBe(403);
    }
  });

  it("tri nom asc (défaut, insensible à la casse) et desc", async () => {
    as(ADMIN);
    const asc = (await (await listUsers()).json()) as { items: Item[] };
    expect(names(asc.items)).toEqual([
      "Admina",
      "Adminb",
      "Adrien",
      "membre",
      "Modo",
      "Second",
      "StoredFounder",
      "Zoé_100%",
    ]);
    const desc = (await (await listUsers("?sort=name_desc")).json()) as { items: Item[] };
    expect(names(desc.items)).toEqual([...names(asc.items)].reverse());
  });

  it("recherche pseudo/email, LIKE échappé (% et _ littéraux)", async () => {
    as(ADMIN);
    const q = async (s: string) =>
      names(
        ((await (await listUsers("?q=" + encodeURIComponent(s))).json()) as { items: Item[] })
          .items,
      );
    expect(await q("adm")).toEqual(["Admina", "Adminb"]);
    expect(await q("SITES.TEST")).toHaveLength(ALL.length);
    expect(await q("%")).toEqual(["Zoé_100%"]);
    expect(await q("_")).toEqual(["Zoé_100%"]);
    expect(await q("sf@")).toEqual(["StoredFounder"]);
    expect(await q("introuvable")).toEqual([]);
  });

  it("rôles effectifs et options filtrées selon l'acteur", async () => {
    as(ADMIN);
    const byId = async () =>
      new Map(
        ((await (await listUsers()).json()) as { items: Item[] }).items.map((i) => [i.id, i]),
      );
    let m = await byId();
    expect(m.get(FOUNDER.userId)).toMatchObject({
      role: "founder",
      envFounder: true,
      assignable: [],
    });
    expect(m.get(SFOUNDER.userId)).toMatchObject({
      role: "founder",
      envFounder: false,
      assignable: [],
    });
    expect(m.get(ADMIN2.userId)!.assignable).toEqual([]);
    expect(m.get(ADMIN.userId)!.assignable).toEqual([]); // soi
    expect(m.get(MOD.userId)!.assignable).toEqual(["member", "moderator"]);
    expect(m.get(MEMBER.userId)!.assignable).toEqual(["member", "moderator"]);
    as(FOUNDER);
    m = await byId();
    expect(m.get(FOUNDER2.userId)!.assignable).toEqual([]);
    expect(m.get(FOUNDER.userId)!.assignable).toEqual([]);
    expect(m.get(ADMIN2.userId)!.assignable).toEqual([...ROLES]);
    expect(m.get(SFOUNDER.userId)!.assignable).toEqual([...ROLES]);
  });

  it("borne LIMIT 200 + indicateur truncated", async () => {
    const ins = sqlite.prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, 'x', 0)",
    );
    for (let i = 0; i < 205; i++)
      ins.run(`bulk-${i}`, `bulk${i}@x.test`, `Bulk ${String(i).padStart(3, "0")}`);
    as(ADMIN);
    const d = (await (await listUsers()).json()) as {
      items: Item[];
      truncated: boolean;
      limit: number;
    };
    expect(d.items).toHaveLength(200);
    expect(d).toMatchObject({ truncated: true, limit: 200 });
  });
});

/* ------------------------------------------------------------------ */
/* Périmètre modérateur : cartes + mods SEULEMENT                      */

const MAP_ID = "11111111-1111-4111-8111-111111111111";
const MOD_ID = "22222222-2222-4222-8222-222222222222";
function seedCreations() {
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, revision) VALUES (?, 'owner', 'A', 'Carte', 'résumé de test', 'description de test suffisamment longue pour la validation.', 'v1', 8, '历史战役', '', 'pending', 'm.zip', 'k', 4, '', '2026-12-01T00:00:00Z', 0)",
    )
    .run(MAP_ID);
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, revision, created_at, updated_at) VALUES (?, 'owner', 'community', ?, 'pending', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(MOD_ID, JSON.stringify({ title: "Mod", summary: "résumé de test", kind: "gameplay" }));
}
const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const get = (fn: typeof atlasGet, url: string, ...path: string[]) =>
  fn(new Request(ORIGIN + url), ctx(...path));
const reviewBody = (revision: number, status = "approved") => ({
  status,
  feedback: "Vérifié en jeu, conforme.",
  revision,
  checks: ["ownership", "files", "gameplay", "description"],
});
const patchJson = (fn: typeof atlasPatch, url: string, body: unknown, ...path: string[]) =>
  fn(
    new Request(ORIGIN + url, {
      method: "PATCH",
      headers: { Origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctx(...path),
  );

describe("modérateur : revue cartes + mods ouverte, le reste fermé", () => {
  beforeEach(seedCreations);

  it("file de revue cartes/mods (?scope=admin) : modérateur 200, membre 403", async () => {
    as(MOD);
    expect((await get(atlasGet, "/api/atlas/submissions?scope=admin", "submissions")).status).toBe(
      200,
    );
    expect((await get(modsGet, "/api/mods/submissions?scope=admin", "submissions")).status).toBe(
      200,
    );
    as(MEMBER);
    expect((await get(atlasGet, "/api/atlas/submissions?scope=admin", "submissions")).status).toBe(
      403,
    );
    expect((await get(modsGet, "/api/mods/submissions?scope=admin", "submissions")).status).toBe(
      403,
    );
  });

  it("publier/refuser une carte : modérateur OK (journal reviews), membre 403", async () => {
    as(MEMBER);
    expect(
      (await patchJson(atlasPatch, `/api/atlas/review/${MAP_ID}`, reviewBody(0), "review", MAP_ID))
        .status,
    ).toBe(403);
    as(MOD);
    const r = await patchJson(
      atlasPatch,
      `/api/atlas/review/${MAP_ID}`,
      reviewBody(0),
      "review",
      MAP_ID,
    );
    expect(r.status).toBe(200);
    expect(sqlite.prepare("SELECT status FROM maps WHERE id = ?").get(MAP_ID)).toEqual({
      status: "approved",
    });
    expect(sqlite.prepare("SELECT reviewer_id FROM reviews WHERE map_id = ?").get(MAP_ID)).toEqual({
      reviewer_id: MOD.userId,
    });
    const r2 = await patchJson(
      atlasPatch,
      `/api/atlas/review/${MAP_ID}`,
      reviewBody(1, "rejected"),
      "review",
      MAP_ID,
    );
    expect(r2.status).toBe(200);
  });

  it("publier un mod : modérateur OK, membre 403", async () => {
    as(MEMBER);
    expect(
      (await patchJson(modsPatch, `/api/mods/review/${MOD_ID}`, reviewBody(1), "review", MOD_ID))
        .status,
    ).toBe(403);
    as(MOD);
    const r = await patchJson(
      modsPatch,
      `/api/mods/review/${MOD_ID}`,
      reviewBody(1),
      "review",
      MOD_ID,
    );
    expect(r.status).toBe(200);
    expect(sqlite.prepare("SELECT status FROM community_mods WHERE id = ?").get(MOD_ID)).toEqual({
      status: "approved",
    });
  });

  it("lecture d'une création en attente (fiche/fichier à vérifier) : modérateur oui, membre non", async () => {
    as(MOD);
    expect((await get(modsGet, `/api/mods/${MOD_ID}`, MOD_ID)).status).toBe(200);
    as(MEMBER);
    expect((await get(modsGet, `/api/mods/${MOD_ID}`, MOD_ID)).status).toBe(404);
    expect((await get(atlasGet, `/api/atlas/files/${MAP_ID}`, "files", MAP_ID)).status).toBe(404);
    as(MOD);
    // Autorisé (fichier R2 absent dans le stub ⇒ 404 « 文件未找到 », pas le refus d'accès).
    const r = await get(atlasGet, `/api/atlas/files/${MAP_ID}`, "files", MAP_ID);
    expect(((await r.json()) as { code?: string; error?: string }).error).toBe("文件未找到。");
  });

  it("modérateur : actions hors revue des cartes/mods refusées (édition de visibilité, statut de test)", async () => {
    sqlite.prepare("UPDATE maps SET status = 'approved' WHERE id = ?").run(MAP_ID);
    as(MOD);
    const vis = await patchJson(
      atlasPatch,
      `/api/atlas/visibility/${MAP_ID}`,
      { visibility: "private", revision: 0 },
      "visibility",
      MAP_ID,
    );
    expect([403, 404]).toContain(vis.status);
    const ts = await patchJson(
      atlasPatch,
      `/api/atlas/test-status/${MAP_ID}`,
      { status: "working", tested_at: "2026-12-01", notes: "Testé en jeu.", revision: 0 },
      "test-status",
      MAP_ID,
    );
    expect(ts.status).toBe(403);
    expect(
      sqlite.prepare("SELECT visibility, test_status FROM maps WHERE id = ?").get(MAP_ID),
    ).toEqual({
      visibility: "public",
      test_status: "untested",
    });
  });

  it("modérateur : replays/créateurs/feedback/annonces/captures/Joueurs ⇒ 403 ; admin ⇒ 200", async () => {
    const calls = () => [
      annGet(new Request(`${ORIGIN}/api/announcements`), ctx()),
      feedbackGet(new Request(`${ORIGIN}/api/feedback/queue`), ctx("queue")),
      creatorsAppsGet(new Request(`${ORIGIN}/api/creators/applications?scope=admin`)),
      capturesGet(new Request(`${ORIGIN}/api/map-captures/queue`), ctx("queue")),
      listUsers(),
    ];
    as(MOD);
    for (const r of await Promise.all(calls())) expect(r.status).toBe(403);
    as(ADMIN);
    for (const r of await Promise.all(calls())) expect(r.status).toBe(200);
    as(FOUNDER);
    for (const r of await Promise.all(calls())) expect(r.status).toBe(200);
  });
});

/* ------------------------------------------------------------------ */
/* Correctifs post-revue sécu (R1, R2)                                 */

const OWN_MAP = "33333333-3333-4333-8333-333333333333";
const OWN_MOD = "44444444-4444-4444-8444-444444444444";
function seedOwned(owner: string) {
  sqlite
    .prepare(
      "INSERT INTO maps (id, owner_id, author, title, summary, description, game_version, players, category, mods, status, file_name, file_key, file_size, sha256, created_at, revision) VALUES (?, ?, 'A', 'Ma carte', 'résumé de test', 'description de test suffisamment longue pour la validation.', 'v1', 8, '历史战役', '', 'pending', 'm.zip', 'k', 4, '', '2026-12-01T00:00:00Z', 0)",
    )
    .run(OWN_MAP, owner);
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, revision, created_at, updated_at) VALUES (?, ?, 'community', ?, 'pending', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
    )
    .run(
      OWN_MOD,
      owner,
      JSON.stringify({ title: "Mon mod", summary: "résumé de test", kind: "gameplay" }),
    );
}
const status = (table: "maps" | "community_mods", id: string) =>
  (sqlite.prepare(`SELECT status FROM ${table} WHERE id = ?`).get(id) as { status: string }).status;

describe("R1 — auto-validation : un modérateur ne revoit jamais SA soumission", () => {
  it("modérateur → sa carte / son mod : 403 own_submission, aucune écriture, aucun journal reviews", async () => {
    seedOwned(MOD.userId);
    as(MOD);
    for (const st of ["approved", "rejected"]) {
      const r = await patchJson(
        atlasPatch,
        `/api/atlas/review/${OWN_MAP}`,
        reviewBody(0, st),
        "review",
        OWN_MAP,
      );
      expect(r.status).toBe(403);
      expect(await r.json()).toMatchObject({ code: "own_submission" });
      const m = await patchJson(
        modsPatch,
        `/api/mods/review/${OWN_MOD}`,
        reviewBody(1, st),
        "review",
        OWN_MOD,
      );
      expect(m.status).toBe(403);
      expect(await m.json()).toMatchObject({ code: "own_submission" });
    }
    expect(status("maps", OWN_MAP)).toBe("pending");
    expect(status("community_mods", OWN_MOD)).toBe("pending");
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM reviews").get()).toEqual({ n: 0 });
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM mod_reviews").get()).toEqual({ n: 0 });
  });

  it("un AUTRE modérateur peut revoir cette même soumission", async () => {
    seedOwned(MOD.userId);
    as(mk("u-mod2", "mod2@sites.test", "Modo2", "moderator"));
    expect(
      (
        await patchJson(
          atlasPatch,
          `/api/atlas/review/${OWN_MAP}`,
          reviewBody(0),
          "review",
          OWN_MAP,
        )
      ).status,
    ).toBe(200);
    expect(
      (await patchJson(modsPatch, `/api/mods/review/${OWN_MOD}`, reviewBody(1), "review", OWN_MOD))
        .status,
    ).toBe(200);
  });

  it("administration → sa propre carte / son mod : autorisé (inchangé)", async () => {
    seedOwned(ADMIN.userId);
    as(ADMIN);
    expect(
      (
        await patchJson(
          atlasPatch,
          `/api/atlas/review/${OWN_MAP}`,
          reviewBody(0),
          "review",
          OWN_MAP,
        )
      ).status,
    ).toBe(200);
    expect(
      (await patchJson(modsPatch, `/api/mods/review/${OWN_MOD}`, reviewBody(1), "review", OWN_MOD))
        .status,
    ).toBe(200);
    expect(status("maps", OWN_MAP)).toBe("approved");
  });

  it("fondateur (ADMIN_EMAILS) → sa propre carte / son mod : autorisé (inchangé)", async () => {
    seedOwned(FOUNDER.userId);
    as(FOUNDER);
    expect(
      (
        await patchJson(
          atlasPatch,
          `/api/atlas/review/${OWN_MAP}`,
          reviewBody(0, "rejected"),
          "review",
          OWN_MAP,
        )
      ).status,
    ).toBe(200);
    expect(
      (await patchJson(modsPatch, `/api/mods/review/${OWN_MOD}`, reviewBody(1), "review", OWN_MOD))
        .status,
    ).toBe(200);
  });

  it("message localisé en/fr/zh/ru (catalogue moderation.ownSubmission), intact à travers <T>", () => {
    const msgs = (["en", "fr", "zh", "ru"] as const).map((l) => makeT(l)("moderation.ownSubmission"));
    expect(new Set(msgs).size).toBe(4);
    for (const m of msgs) expect(m).not.toBe("moderation.ownSubmission");
    expect(msgs[1]).toMatch(/modérateur/);
    expect(translate(msgs[1], "fr")).toBe(msgs[1]);
    expect(translate(msgs[0], "en")).toBe(msgs[0]);
    expect(translate(msgs[3], "ru")).toBe(msgs[3]);
  });
});

describe("R2 — modérateur : replays, suppression et édition restent admin", () => {
  beforeEach(seedCreations);
  const del = (fn: typeof atlasDelete, url: string, revision: number, ...path: string[]) =>
    fn(
      new Request(ORIGIN + url, {
        method: "DELETE",
        headers: { Origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ revision }),
      }),
      ctx(...path),
    );

  it("replays : file ?scope=admin, publication/refus, synthèse feedback ⇒ 403 modérateur ; admin non refusé", async () => {
    const CODE = "rep-ABCDEFGHJK1";
    const calls = () => [
      replayGet(new Request(`${ORIGIN}/api/replay/submissions?scope=admin`), ctx("submissions")),
      replayGet(new Request(`${ORIGIN}/api/replay/feedback-summary`), ctx("feedback-summary")),
      ...(["published", "rejected"] as const).map((st) =>
        replayPatch(
          new Request(`${ORIGIN}/api/replay/${CODE}`, {
            method: "PATCH",
            headers: { Origin: ORIGIN, "content-type": "application/json" },
            body: JSON.stringify({ status: st, note: "x" }),
          }),
          ctx(CODE),
        ),
      ),
    ];
    as(MOD);
    for (const r of await Promise.all(calls())) expect(r.status).toBe(403);
    as(ADMIN);
    const [list, summary, ...moderations] = await Promise.all(calls());
    expect(list.status).toBe(200);
    expect(summary.status).toBe(200);
    for (const r of moderations) expect(r.status).not.toBe(403); // replay inexistant ⇒ 404, mais autorisé
  });

  it("suppression définitive carte / mod d'un tiers : modérateur 403 (rien supprimé), admin 200", async () => {
    as(MOD);
    expect(
      (await del(atlasDelete, `/api/atlas/submissions/${MAP_ID}`, 0, "submissions", MAP_ID)).status,
    ).toBe(403);
    expect(
      (await del(modsDelete, `/api/mods/submissions/${MOD_ID}`, 1, "submissions", MOD_ID)).status,
    ).toBe(403);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM maps WHERE id = ?").get(MAP_ID)).toEqual({
      n: 1,
    });
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM community_mods WHERE id = ?").get(MOD_ID),
    ).toEqual({ n: 1 });
    as(ADMIN);
    expect(
      (await del(atlasDelete, `/api/atlas/submissions/${MAP_ID}`, 0, "submissions", MAP_ID)).status,
    ).toBe(200);
    expect(
      (await del(modsDelete, `/api/mods/submissions/${MOD_ID}`, 1, "submissions", MOD_ID)).status,
    ).toBe(200);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM maps WHERE id = ?").get(MAP_ID)).toEqual({
      n: 0,
    });
  });

  it("édition / retrait d'une création d'un tiers : modérateur refusé, admin autorisé", async () => {
    as(MOD);
    expect(
      (
        await editorGet(new Request(`${ORIGIN}/api/editor/${MAP_ID}`), {
          params: Promise.resolve({ id: MAP_ID }),
        })
      ).status,
    ).toBe(404);
    const withdraw = await modsPost(
      new Request(`${ORIGIN}/api/mods/withdraw/${MOD_ID}`, {
        method: "POST",
        headers: { Origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ revision: 1 }),
      }),
      ctx("withdraw", MOD_ID),
    );
    expect([403, 404]).toContain(withdraw.status);
    expect(status("community_mods", MOD_ID)).toBe("pending");
    as(ADMIN);
    expect(
      (
        await editorGet(new Request(`${ORIGIN}/api/editor/${MAP_ID}`), {
          params: Promise.resolve({ id: MAP_ID }),
        })
      ).status,
    ).toBe(200);
  });
});

import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 0038 (19/12/2026) : « Dernière connexion » de /admin/joueurs.
// users.last_login_at posé à chaque création de session ; users.last_seen_at
// rafraîchi à la validation de session au plus toutes les 10 min ; affichage
// last_seen ?? last_login ?? vide ; tri ; migration additive + apply-0038.sh.
// D1 = VRAI SQLite en mémoire (toutes les migrations), journal des requêtes.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET as usersGet } from "@/app/api/admin/users/route";
import {
  createSession,
  LAST_SEEN_THROTTLE_MS,
  sessionUserByToken,
  shouldTouchLastSeen,
} from "@/lib/auth-server";
import { lastConnectionAt, parsePlayerSort } from "@/lib/roles";
import { playersOrderBy } from "@/lib/roles-server";

/* ------------------------------------------------------------------ */
/* Harnais D1                                                          */

const statements = (sql: string) =>
  sql
    .split("--> statement-breakpoint")
    .map((s) =>
      s
        .split("\n")
        .filter((l) => !l.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);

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

let log: string[] = [];
function d1(db: DatabaseSync) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const stmt = {
      bind(...values: unknown[]) {
        args = values.map((v) => (v === undefined ? null : v));
        return stmt;
      },
      async first<T>() {
        log.push(sql);
        return ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null) as T | null;
      },
      async all<T>() {
        log.push(sql);
        return { results: db.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        log.push(sql);
        const r = db.prepare(sql).run(...(args as never[]));
        return { meta: { changes: Number(r.changes) } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(list: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
      db.exec("BEGIN");
      const out: Array<{ meta: { changes: number } }> = [];
      try {
        for (const s of list) out.push(await s.run());
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return out;
    },
  };
}

const ORIGIN = "http://localhost:8787";
const T0 = 1_766_000_000_000; // epoch ms
const ADMIN = {
  userId: "u-admin",
  email: "admin@sites.test",
  displayName: "Admina",
  fullName: null,
  role: "admin",
};
const USERS = [
  { id: "u-admin", name: "Admina", role: "admin" },
  { id: "u-a", name: "Alpha", role: "member" },
  { id: "u-b", name: "Bravo", role: "member" },
  { id: "u-c", name: "Charlie", role: "member" },
];

let sqlite: DatabaseSync;
let now = T0;
function setup(upTo?: string) {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, upTo);
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    ADMIN_EMAILS: "",
  });
  const withRole = !upTo || upTo >= "0031";
  USERS.forEach((u, i) => {
    sqlite
      .prepare(
        withRole
          ? "INSERT INTO users (id, email, display_name, password_hash, created_at, role) VALUES (?, ?, ?, 'x', ?, ?)"
          : "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, 'x', ?)",
      )
      .run(
        ...([u.id, `${u.id}@sites.test`, u.name, T0 - 1e9 + i, ...(withRole ? [u.role] : [])] as [
          string,
          string,
          string,
          number,
        ]),
      );
  });
  log = [];
}
const stamps = (id: string) =>
  sqlite.prepare("SELECT last_login_at, last_seen_at FROM users WHERE id = ?").get(id) as {
    last_login_at: number | null;
    last_seen_at: number | null;
  };
const seenWrites = () => log.filter((s) => /^UPDATE users SET last_seen_at/.test(s)).length;
const at = (ms: number) => {
  now = ms;
};

beforeEach(() => {
  now = T0;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  setup();
  getChatGPTUser.mockResolvedValue(null as never);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* Login                                                               */

describe("login : last_login_at posé à chaque création de session", () => {
  it("createSession pose last_login_at ET last_seen_at = maintenant (epoch ms)", async () => {
    expect(stamps("u-a")).toEqual({ last_login_at: null, last_seen_at: null });
    await createSession("u-a");
    expect(stamps("u-a")).toEqual({ last_login_at: T0, last_seen_at: T0 });
    expect(stamps("u-b")).toEqual({ last_login_at: null, last_seen_at: null });
  });

  it("chaque nouveau login réécrit (pas de throttle sur le login)", async () => {
    await createSession("u-a");
    at(T0 + 5_000);
    await createSession("u-a");
    expect(stamps("u-a")).toEqual({ last_login_at: T0 + 5_000, last_seen_at: T0 + 5_000 });
  });

  it("chemin Discord : la route de callback passe par createSession (seul point d'entrée)", () => {
    const route = readFileSync("app/api/auth/[[...path]]/route.ts", "utf8");
    expect(route).toMatch(/await createSession\(account\.userId\)/);
    // Aucun autre INSERT de session dans le code applicatif.
    const auth = readFileSync("lib/auth-server.ts", "utf8");
    expect(auth.match(/INSERT INTO sessions/g)).toHaveLength(1);
  });

  it("base antérieure à 0038 : le login réussit quand même (écriture ignorée)", async () => {
    setup("0037");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const token = await createSession("u-a");
    expect(await sessionUserByToken(token)).toMatchObject({ userId: "u-a", role: "member" });
    expect(warn).not.toHaveBeenCalled();
  });

  it("erreur D1 inattendue sur l'horodatage : login maintenu, simple avertissement", async () => {
    const DB = envStub.DB as ReturnType<typeof d1>;
    const prepare = DB.prepare;
    envStub.DB = {
      ...DB,
      prepare: (sql: string) => {
        if (/^UPDATE users SET last_login_at/.test(sql)) throw new Error("D1_ERROR: SQLITE_BUSY");
        return prepare(sql);
      },
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const token = await createSession("u-a");
    expect(token).toMatch(/^[\w-]{40,}$/);
    expect(warn).toHaveBeenCalledOnce();
  });
});

/* ------------------------------------------------------------------ */
/* Throttle last_seen                                                  */

describe("validation de session : last_seen_at throttlé (≥ 600 s)", () => {
  it("décision pure", () => {
    expect(LAST_SEEN_THROTTLE_MS).toBe(600_000);
    expect(shouldTouchLastSeen(undefined, T0)).toBe(false); // colonne absente
    expect(shouldTouchLastSeen(null, T0)).toBe(true);
    expect(shouldTouchLastSeen(T0 - 599_999, T0)).toBe(false);
    expect(shouldTouchLastSeen(T0 - 600_000, T0)).toBe(true);
    expect(shouldTouchLastSeen(T0 + 60_000, T0)).toBe(false); // futur
  });

  it("aucune écriture par requête : rafale < 10 min ⇒ 0 écriture ; ≥ 10 min ⇒ 1", async () => {
    const token = await createSession("u-a");
    log = [];
    for (let s = 1; s <= 30; s += 1) {
      at(T0 + s * 19_000); // 30 requêtes sur ~9,5 min
      expect(await sessionUserByToken(token)).toMatchObject({ userId: "u-a" });
    }
    expect(seenWrites()).toBe(0);
    expect(stamps("u-a").last_seen_at).toBe(T0);

    at(T0 + LAST_SEEN_THROTTLE_MS);
    await sessionUserByToken(token);
    expect(seenWrites()).toBe(1);
    expect(stamps("u-a")).toEqual({ last_login_at: T0, last_seen_at: T0 + LAST_SEEN_THROTTLE_MS });

    at(T0 + LAST_SEEN_THROTTLE_MS + 1_000);
    await sessionUserByToken(token);
    expect(seenWrites()).toBe(1); // nouvelle fenêtre ⇒ toujours 1
  });

  it("last_seen_at NULL (session antérieure à 0038) ⇒ écrit dès la première validation", async () => {
    const token = await createSession("u-b");
    sqlite.prepare("UPDATE users SET last_seen_at = NULL WHERE id = 'u-b'").run();
    log = [];
    at(T0 + 1_000);
    await sessionUserByToken(token);
    expect(seenWrites()).toBe(1);
    expect(stamps("u-b").last_seen_at).toBe(T0 + 1_000);
  });

  it("garde SQL : deux validations concurrentes sur une valeur périmée ⇒ une seule modification", async () => {
    const token = await createSession("u-a");
    at(T0 + LAST_SEEN_THROTTLE_MS + 5);
    await Promise.all([sessionUserByToken(token), sessionUserByToken(token)]);
    // La 2e UPDATE (même `now`) ne matche plus : last_seen_at > now − throttle.
    const updates = log.filter((s) => /^UPDATE users SET last_seen_at/.test(s));
    expect(updates.length).toBeLessThanOrEqual(2);
    expect(updates.every((s) => /last_seen_at IS NULL OR last_seen_at <= \?/.test(s))).toBe(true);
    expect(stamps("u-a").last_seen_at).toBe(T0 + LAST_SEEN_THROTTLE_MS + 5);
  });

  it("session invalide/expirée ⇒ aucune écriture", async () => {
    const token = await createSession("u-a");
    log = [];
    at(T0 + 31 * 24 * 3600 * 1000);
    expect(await sessionUserByToken(token)).toBeNull();
    expect(await sessionUserByToken("inconnu")).toBeNull();
    expect(seenWrites()).toBe(0);
  });

  it("base antérieure à 0038 : session valide, aucune tentative d'écriture", async () => {
    setup("0037");
    const token = await createSession("u-a");
    log = [];
    at(T0 + 3 * LAST_SEEN_THROTTLE_MS);
    expect(await sessionUserByToken(token)).toMatchObject({ userId: "u-a", role: "member" });
    expect(seenWrites()).toBe(0);
  });

  it("base antérieure à 0031 (ni rôle ni last_seen) : repli en cascade conservé", async () => {
    setup("0030");
    const token = await createSession("u-a");
    expect(await sessionUserByToken(token)).toMatchObject({ userId: "u-a", role: null });
  });
});

/* ------------------------------------------------------------------ */
/* Affichage / tri                                                     */

type Item = {
  id: string;
  displayName: string;
  lastLoginAt: number | null;
  lastSeenAt: number | null;
};
const listUsers = async (qs = "") => {
  const r = await usersGet(new Request(`${ORIGIN}/api/admin/users${qs}`));
  return { status: r.status, body: (await r.json()) as { items: Item[] } };
};

describe("affichage : dernière connexion = last_seen ?? last_login ?? vide", () => {
  it("lastConnectionAt : repli dans l'ordre", () => {
    expect(lastConnectionAt({ lastSeenAt: 3, lastLoginAt: 1 })).toBe(3);
    expect(lastConnectionAt({ lastSeenAt: null, lastLoginAt: 1 })).toBe(1);
    expect(lastConnectionAt({ lastSeenAt: null, lastLoginAt: null })).toBeNull();
    expect(lastConnectionAt({ lastSeenAt: 0, lastLoginAt: 5 })).toBe(0); // 0 ≠ absent
  });

  it("tri : parsePlayerSort accepte seen_desc/seen_asc, rejette le reste", () => {
    expect(parsePlayerSort("seen_desc")).toBe("seen_desc");
    expect(parsePlayerSort("seen_asc")).toBe("seen_asc");
    expect(parsePlayerSort("seen_desc; DROP TABLE users")).toBe("name_asc");
    expect(playersOrderBy("seen_desc", false)).toMatch(/^display_name/); // colonnes absentes
  });

  it("API admin : champs exposés, comptes sans date en fin, desc/asc", async () => {
    sqlite
      .prepare("UPDATE users SET last_login_at = ?, last_seen_at = ? WHERE id = 'u-a'")
      .run(T0, T0 + 9);
    sqlite.prepare("UPDATE users SET last_login_at = ? WHERE id = 'u-b'").run(T0 + 5); // seen NULL
    getChatGPTUser.mockResolvedValue(ADMIN as never);
    const byId = new Map((await listUsers()).body.items.map((i) => [i.id, i]));
    expect(byId.get("u-a")).toMatchObject({ lastLoginAt: T0, lastSeenAt: T0 + 9 });
    expect(byId.get("u-b")).toMatchObject({ lastLoginAt: T0 + 5, lastSeenAt: null });
    expect(byId.get("u-c")).toMatchObject({ lastLoginAt: null, lastSeenAt: null });
    expect([...byId.values()].map(lastConnectionAt)).toEqual(
      [...byId.values()].map((i) => (i.id === "u-a" ? T0 + 9 : i.id === "u-b" ? T0 + 5 : null)),
    );
    const ids = async (sort: string) =>
      (await listUsers(`?sort=${sort}`)).body.items.map((i) => i.id);
    expect(await ids("seen_desc")).toEqual(["u-a", "u-b", "u-admin", "u-c"]);
    expect(await ids("seen_asc")).toEqual(["u-b", "u-a", "u-admin", "u-c"]);
    expect(await ids("name_asc")).toEqual(["u-admin", "u-a", "u-b", "u-c"]);
  });

  it("permissions inchangées : membre ⇒ 403", async () => {
    getChatGPTUser.mockResolvedValue({ ...ADMIN, userId: "u-a", role: "member" } as never);
    expect((await listUsers()).status).toBe(403);
  });

  it("base antérieure à 0038 : liste servie sans dates (null), tri dernière connexion ⇒ nom", async () => {
    setup("0037");
    getChatGPTUser.mockResolvedValue(ADMIN as never);
    const r = await listUsers("?sort=seen_desc");
    expect(r.status).toBe(200);
    expect(r.body.items.map((i) => i.id)).toEqual(["u-admin", "u-a", "u-b", "u-c"]);
    expect(r.body.items.every((i) => i.lastLoginAt === null && i.lastSeenAt === null)).toBe(true);
  });

  it("page : colonne « Dernière connexion » rendue via IsoDate (même rendu que Inscription)", () => {
    const page = readFileSync("app/admin/joueurs/page.tsx", "utf8");
    expect(page).toContain('<Tk k="admin.desk.players.colLastSeen" />');
    expect(page).toContain("<IsoDate ms={p.createdAt} />");
    expect(page).toContain("<IsoDate ms={lastConnectionAt(p)} />");
    expect(page).toContain("requireChatGPTUser"); // garde inchangée
    expect(page).toContain("isAdminRole(role)");
  });

  it("i18n : libellés présents dans les 4 langues", () => {
    for (const l of ["fr", "en", "zh", "ru"]) {
      const src = readFileSync(`lib/i18n/catalog/sections/admin-desk.${l}.ts`, "utf8");
      for (const k of ["colLastSeen", "sortSeenDesc", "sortSeenAsc"])
        expect(src, `${l}.${k}`).toMatch(new RegExp(`${k}: "[^"]+"`));
    }
    expect(readFileSync("lib/i18n/catalog/sections/admin-desk.fr.ts", "utf8")).toContain(
      'colLastSeen: "Dernière connexion"',
    );
  });
});

/* ------------------------------------------------------------------ */
/* Migration 0038                                                      */

const SQL_FILE = "drizzle/0038_user_last_login.sql";

describe("migration 0038 — additive, backfill, idempotente", () => {
  it("2 ALTER ADD integer nullable + 2 UPDATE de backfill, rien d'autre", () => {
    const stmts = statements(readFileSync(SQL_FILE, "utf8"));
    expect(stmts).toHaveLength(4);
    expect(stmts[0]).toBe("ALTER TABLE `users` ADD `last_login_at` integer;");
    expect(stmts[1]).toBe("ALTER TABLE `users` ADD `last_seen_at` integer;");
    for (const s of stmts.slice(2)) {
      expect(s).toMatch(
        /^UPDATE `users` SET `last_(login|seen)_at` = \(SELECT MAX\(`created_at`\)/,
      );
      expect(s).toMatch(/IS NULL AND EXISTS/);
    }
    for (const s of stmts) expect(s).not.toMatch(/\b(DROP|DELETE|INSERT|RENAME)\b/i);
  });

  it("db/schema.ts déclare les deux colonnes", () => {
    const schema = readFileSync("db/schema.ts", "utf8");
    expect(schema).toContain('lastLoginAt: integer("last_login_at")');
    expect(schema).toContain('lastSeenAt: integer("last_seen_at")');
  });

  it("backfill = MAX(sessions.created_at) si NULL ; valeurs existantes préservées ; rejouable", () => {
    setup("0037");
    const ins = sqlite.prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    );
    ins.run("h1", "u-a", T0 + 1e9, T0 - 3000);
    ins.run("h2", "u-a", T0 + 1e9, T0 - 1000);
    ins.run("h3", "u-b", T0 + 1e9, T0 - 2000);
    const stmts = statements(readFileSync(SQL_FILE, "utf8"));
    for (const s of stmts.slice(0, 2)) sqlite.exec(s);
    sqlite.prepare("UPDATE users SET last_seen_at = 42 WHERE id = 'u-b'").run(); // déjà rempli
    for (const s of stmts.slice(2)) sqlite.exec(s);
    const snap = () =>
      sqlite.prepare("SELECT id, last_login_at, last_seen_at FROM users ORDER BY id").all();
    const first = snap();
    expect(first).toEqual([
      { id: "u-a", last_login_at: T0 - 1000, last_seen_at: T0 - 1000 },
      { id: "u-admin", last_login_at: null, last_seen_at: null }, // aucune session
      { id: "u-b", last_login_at: T0 - 2000, last_seen_at: 42 },
      { id: "u-c", last_login_at: null, last_seen_at: null },
    ]);
    // Idempotence : ALTER rejoué ⇒ duplicate column (sauté par apply-0038) ; UPDATE rejoués ⇒ 0 changement.
    for (const s of stmts.slice(0, 2)) expect(() => sqlite.exec(s)).toThrow(/duplicate column/);
    for (const s of stmts.slice(2)) expect(Number(sqlite.prepare(s).run().changes)).toBe(0);
    expect(snap()).toEqual(first);
    expect((sqlite.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n).toBe(4);
  });

  it("apply-0038.sh : patron (ret_backup avant écriture, d1_retry, DRY_RUN, verrou, refus DROP)", () => {
    const sh = readFileSync("deploy/vps/apply-0038.sh", "utf8");
    expect(sh).toContain(`SQL_FILE="${SQL_FILE}"`);
    expect(sh).toContain("lib-d1-retry.sh");
    expect(sh).toContain("lib-backup-retention.sh");
    expect(sh).toContain("ws-d1-ecriture.lock");
    expect(sh).toContain("ORDRE DE DÉPLOIEMENT : appliquer 0038 AVANT");
    expect(sh.indexOf("ret_backup users")).toBeLessThan(sh.indexOf("3/4 application"));
    expect(sh.indexOf('if [ "$DRY_RUN" = "1" ]')).toBeLessThan(sh.indexOf("3/4 application"));
    expect(sh).toMatch(/DROP\|DELETE/);
  });

  it("exécution réelle sur base scratch : DRY_RUN n'écrit rien, 1er passage applique, 2e saute, DROP refusé", () => {
    // Faux wrangler (node) adossé à sqlite3 sur une base jetable ; le script et
    // la vraie lib-backup-retention tournent dans une copie isolée (jamais la prod).
    const root = mkdtempSync(join(tmpdir(), "apply-0038-"));
    try {
      for (const d of [
        "deploy/vps",
        "drizzle",
        "dist/server",
        "scripts",
        "node_modules/wrangler/bin",
      ])
        mkdirSync(join(root, d), { recursive: true });
      cpSync("deploy/vps/apply-0038.sh", join(root, "deploy/vps/apply-0038.sh"));
      cpSync(
        "deploy/vps/lib-backup-retention.sh",
        join(root, "deploy/vps/lib-backup-retention.sh"),
      );
      cpSync(SQL_FILE, join(root, SQL_FILE));
      writeFileSync(join(root, "deploy/vps/lib-d1-retry.sh"), 'd1_retry() { "$@"; }\n');
      writeFileSync(join(root, "dist/server/wrangler.json"), "{}");
      writeFileSync(join(root, "scripts/sites-env.mjs"), "");
      const dbDir = join(root, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
      mkdirSync(dbDir, { recursive: true });
      const db = join(dbDir, "scratch.sqlite");
      execFileSync("sqlite3", [
        db,
        "CREATE TABLE users (id text primary key, created_at integer); CREATE TABLE sessions (token_hash text primary key, user_id text, expires_at integer, created_at integer);" +
          "INSERT INTO users VALUES ('a', 1), ('b', 2), ('c', 3);" +
          "INSERT INTO sessions VALUES ('h1','a',9e12,100), ('h2','a',9e12,300), ('h3','b',9e12,200);",
      ]);
      writeFileSync(
        join(root, "node_modules/wrangler/bin/wrangler.js"),
        `const { execFileSync } = require("node:child_process");
const a = process.argv.slice(2); const cmd = a[a.indexOf("--command") + 1];
const out = execFileSync("sqlite3", ["-json", ${JSON.stringify(db)}, cmd]).toString().trim();
if (a.includes("--json")) process.stdout.write(JSON.stringify([{ results: out ? JSON.parse(out) : [] }]));
`,
      );
      const run = (dry: boolean) =>
        execFileSync("bash", ["deploy/vps/apply-0038.sh"], {
          cwd: root,
          env: { ...process.env, DRY_RUN: dry ? "1" : "0", BACKUP_DIR: join(root, "backups") },
          stdio: ["ignore", "pipe", "pipe"],
        }).toString();
      const rows = () =>
        execFileSync("sqlite3", [
          db,
          "SELECT group_concat(id||':'||ifnull(last_login_at,'-')||':'||ifnull(last_seen_at,'-'), ' ') FROM (SELECT * FROM users ORDER BY id)",
        ])
          .toString()
          .trim();
      const cols = () =>
        execFileSync("sqlite3", [
          db,
          "SELECT COUNT(*) FROM pragma_table_info('users') WHERE name LIKE 'last_%'",
        ])
          .toString()
          .trim();

      const dry = run(true);
      expect(dry).toContain("users.last_login_at=0 ; users.last_seen_at=0 ; comptes=3");
      expect(dry).toContain("DRY_RUN : arrêt avant application.");
      expect(cols()).toBe("0");

      const first = run(false);
      expect(first).toContain("4 instruction(s) exécutée(s), 0 sautée(s)");
      expect(first).toContain("3 compte(s) intacts");
      expect(rows()).toBe("a:300:300 b:200:200 c:-:-");

      const second = run(false);
      expect(second).toContain("SAUTÉE (idempotence)");
      expect(second).toContain("0 instruction(s) exécutée(s), 4 sautée(s)");
      expect(rows()).toBe("a:300:300 b:200:200 c:-:-");

      expect(
        readdirSync(join(root, "backups")).some(
          (f) => f.startsWith("pre-0038-") && f.endsWith(".tar.gz"),
        ),
      ).toBe(true);

      writeFileSync(join(root, SQL_FILE), "ALTER TABLE `users` DROP COLUMN `last_seen_at`;\n");
      expect(() => run(false)).toThrow(/REFUS/);
      expect(cols()).toBe("2");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

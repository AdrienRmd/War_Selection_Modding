import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mission m15 (17/12/2026) — formulaire de soumission de MOD :
//  1. fichier de mod PNG accepté (client + serveur : signature \x89PNG,
//     stockage/téléchargement image/png, nom de repli mod.png) ;
//  2. couverture OBLIGATOIRE (blocage client + 400 serveur), migration 0035 ;
//  3. brouillon auto-sauvegardé en localStorage (lib/mod-draft.ts).
// Routes testées sur un VRAI SQLite en mémoire avec toutes les migrations.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(async () => null as unknown),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import * as mods from "@/app/api/mods/[[...path]]/route";
import {
  coverFileProblem,
  hasPngSignature,
  modFileContentProblem,
  modFileContentType,
  modFileKind,
  storedModFileKind,
  MOD_FILE_ACCEPT,
} from "@/lib/mod-files";
import {
  MOD_DRAFT_KEY,
  MOD_DRAFT_TTL_MS,
  clearModDraft,
  isDraftEmpty,
  loadModDraft,
  parseDraft,
  saveModDraft,
  serializeDraft,
} from "@/lib/mod-draft";
import { emptyMod, type ModEntry } from "@/lib/mod-types";
import { modObjectKeys } from "@/lib/deletion";
import { LocaleProvider } from "@/components/i18n";
import { ModEditor } from "@/components/mod-editor";
import { hasHan } from "@/lib/bilingual";
import { catalogs } from "@/lib/i18n/catalog";

/* ------------------------------------------------------------------ */
/* Fixtures binaires                                                   */

const chunk = (type: string, data: number[]) => [
  (data.length >>> 24) & 255,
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
const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const png = (meta = false) =>
  new Uint8Array([
    ...PNG_SIG,
    ...chunk("IHDR", new Array(13).fill(1)),
    ...(meta ? chunk("tEXt", [65, 0, 66]) : []),
    ...chunk("IDAT", [1, 2, 3]),
    ...chunk("IEND", []),
  ]);
const fileOf = (bytes: Uint8Array | string, name: string, type = "") =>
  new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name, { type });

/* ------------------------------------------------------------------ */
/* 1. Règles pures                                                     */

describe("lib/mod-files — PNG accepté", () => {
  it("extensions : lua / zip / png (casse ignorée), le reste refusé", () => {
    expect(modFileKind("Mod.LUA")).toBe("lua");
    expect(modFileKind("pack.zip")).toBe("zip");
    expect(modFileKind("Unités.PNG")).toBe("png");
    expect(modFileKind("x.jpg")).toBe("");
    expect(modFileKind("setup.exe")).toBe("");
    expect(modFileKind("png")).toBe("");
    expect(MOD_FILE_ACCEPT).toContain(".png");
    expect(MOD_FILE_ACCEPT).toContain("image/png");
  });
  it("signature magique PNG exigée (8 octets)", () => {
    expect(hasPngSignature(png())).toBe(true);
    expect(hasPngSignature(new Uint8Array(PNG_SIG.slice(0, 7)))).toBe(false);
    expect(modFileContentProblem("png", png())).toBeNull();
    expect(modFileContentProblem("png", new TextEncoder().encode("not a png"))).toMatch(
      /Invalid PNG signature/,
    );
    // Un ZIP renommé en .png est refusé, un PNG renommé en .zip aussi.
    expect(modFileContentProblem("png", new Uint8Array([80, 75, 3, 4]))).not.toBeNull();
    expect(modFileContentProblem("zip", png())).toMatch(/ZIP/);
    expect(modFileContentProblem("lua", new TextEncoder().encode("print(1)"))).toBeNull();
  });
  it("type MIME et nom de repli au téléchargement", () => {
    expect(modFileContentType("png")).toBe("image/png");
    expect(modFileContentType("zip")).toBe("application/octet-stream");
    expect(modFileContentType("lua")).toBe("application/octet-stream");
    expect(storedModFileKind("carte.png", "mods/x/y/mod.png")).toBe("png");
    expect(storedModFileKind("ancien", "mods/x/y/mod.lua")).toBe("lua");
    expect(storedModFileKind("", null)).toBe("zip");
  });
  it("couverture côté client : présente, PNG/JPEG, ≤ 2 Mo", () => {
    expect(coverFileProblem({ name: "a.png", size: 0, type: "" })).toBe("missing");
    expect(coverFileProblem({ name: "a.gif", size: 10, type: "image/gif" })).toBe("type");
    expect(coverFileProblem({ name: "a.jpg", size: 3 * 1024 * 1024, type: "image/jpeg" })).toBe("size");
    expect(coverFileProblem({ name: "a.jpeg", size: 10, type: "image/jpeg" })).toBeNull();
    expect(coverFileProblem({ name: "a.png", size: 10, type: "image/png" })).toBeNull();
  });
  it("purge R2 : fichier ET couverture d'un mod", () => {
    expect(modObjectKeys({ file_key: "f", cover_key: "c" })).toEqual(["f", "c"]);
    expect(modObjectKeys({ file_key: null, cover_key: null })).toEqual([]);
    expect(modObjectKeys({ file_key: "f" })).toEqual(["f"]);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Brouillon local                                                  */

function memoryStorage(fail = false) {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      if (fail) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("lib/mod-draft — brouillon auto-sauvegardé (localStorage)", () => {
  const filled = { ...emptyMod, title: "Mon mod", summary: "Un résumé assez long" };

  it("aller-retour : champs, type libre et étape restaurés", () => {
    const store = memoryStorage();
    expect(saveModDraft(store, filled, "Pack sonore", 3, 1000)).toBe(true);
    expect([...store.map.keys()]).toEqual([MOD_DRAFT_KEY]);
    const draft = loadModDraft(store, 2000)!;
    expect(draft.data.title).toBe("Mon mod");
    expect(draft.data.summary).toBe("Un résumé assez long");
    expect(draft.kindCustom).toBe("Pack sonore");
    expect(draft.step).toBe(3);
    expect(draft.savedAt).toBe(1000);
  });
  it("aucun fichier ni case d'autorisation dans le brouillon (clés ModBody seules)", () => {
    const raw = serializeDraft({ ...filled, file: "x", rights: "true" } as never, "", 1, 1);
    const parsed = JSON.parse(raw);
    expect(Object.keys(parsed).sort()).toEqual(["data", "kindCustom", "savedAt", "step", "v"]);
    expect(Object.keys(parsed.data).sort()).toEqual(Object.keys(emptyMod).sort());
  });
  it("formulaire vide : rien à reprendre, la clé est effacée", () => {
    const store = memoryStorage();
    saveModDraft(store, filled, "", 0, 1);
    saveModDraft(store, { ...emptyMod }, "", 0, 2);
    expect(store.map.size).toBe(0);
    expect(isDraftEmpty({ data: { ...emptyMod }, kindCustom: "" })).toBe(true);
    expect(isDraftEmpty({ data: { ...emptyMod }, kindCustom: "x" })).toBe(false);
  });
  it("corrompu, version inconnue ou expiré → ignoré ET purgé", () => {
    for (const raw of [
      "{oops",
      JSON.stringify({ v: 2, savedAt: 1, step: 0, data: filled, kindCustom: "" }),
      serializeDraft(filled, "", 0, 0),
    ]) {
      const store = memoryStorage();
      store.map.set(MOD_DRAFT_KEY, raw);
      expect(loadModDraft(store, MOD_DRAFT_TTL_MS + 10)).toBeNull();
      expect(store.map.size).toBe(0);
    }
    // Valeurs non textuelles filtrées, étape négative ramenée à 0.
    const d = parseDraft(
      JSON.stringify({ v: 1, savedAt: 5, step: -4, data: { title: 42, summary: "ok ok ok ok" }, kindCustom: 7 }),
      10,
    )!;
    expect(d.data.title).toBe("");
    expect(d.step).toBe(0);
    expect(d.kindCustom).toBe("");
  });
  it("stockage indisponible (quota / mode privé) : jamais d'exception", () => {
    expect(saveModDraft(memoryStorage(true), filled, "", 0)).toBe(false);
    expect(saveModDraft(null, filled, "", 0)).toBe(false);
    expect(loadModDraft(null)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => undefined,
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(loadModDraft(broken)).toBeNull();
    expect(() => clearModDraft(broken)).not.toThrow();
  });
  it("purge explicite (envoi réussi / Recommencer à zéro)", () => {
    const store = memoryStorage();
    saveModDraft(store, filled, "", 0);
    clearModDraft(store);
    expect(store.map.size).toBe(0);
  });
  it("le formulaire branche le brouillon : clé dédiée, purge après envoi, AUCUN appel serveur", () => {
    const src = readFileSync("components/mod-editor.tsx", "utf8");
    expect(src).toContain("loadModDraft(browserDraftStorage())");
    expect(src).toContain("MOD_DRAFT_DEBOUNCE_MS");
    expect(src).toMatch(/onStep=\{\(step\) => \{[\s\S]*?writeDraft\(\)/);
    // Purge AVANT la redirection après un envoi réussi.
    expect(src.indexOf("clearModDraft(browserDraftStorage());\n      }\n      const published")).toBeGreaterThan(0);
    const lib = readFileSync("lib/mod-draft.ts", "utf8");
    expect(lib).not.toMatch(/fetch\(|\/api\//);
  });
});

/* ------------------------------------------------------------------ */
/* Rendu du formulaire (fr / en / zh)                                  */

const renderIn = (locale: "fr" | "en" | "zh", initial?: ModEntry, admin = false) =>
  render(h(LocaleProvider, { initial: locale, children: h(ModEditor, { initial, admin }) }));
const entry = (over: Partial<ModEntry> = {}): ModEntry => ({
  ...emptyMod,
  id: "m1",
  origin: "community",
  status: "pending",
  revision: 0,
  created_at: "",
  updated_at: "",
  file_name: "",
  file_size: 0,
  sha256: "",
  has_file: false,
  ...over,
});
const coverInput = (html: string) => /<input[^>]*name="cover"[^>]*>/.exec(html)?.[0] ?? "";
const fileInput = (html: string) => /<input[^>]*name="file"[^>]*>/.exec(html)?.[0] ?? "";

describe("formulaire mod — couverture obligatoire et PNG (rendu)", () => {
  it("nouvelle soumission : champ couverture requis, sans « facultatif », PNG proposé", () => {
    const fr = renderIn("fr");
    expect(coverInput(fr)).toMatch(/required/);
    expect(coverInput(fr)).toContain('accept=".png,.jpg,.jpeg,image/png,image/jpeg"');
    expect(fr).toContain("Téléverser une image de couverture (obligatoire)");
    expect(fileInput(fr)).toContain(".png");
    expect(fr).toContain(".lua / .zip / .png · 10 Mo max.");
    expect(fr).toContain("Image de couverture"); // récapitulatif
    expect(fr).toMatch(/Au moins un code mod-… valide et une image de couverture sont requis/);
    expect(fr).not.toMatch(/couverture \(facultatif\)/i);
    expect(hasHan(fr.replace(/<[^>]+>/g, " "))).toBe(false);
    const en = renderIn("en");
    expect(en).toContain("Upload a cover image (required)");
    expect(en).toContain(".lua / .zip / .png · Up to 10 MB");
    expect(en).not.toMatch(/cover image \(optional\)/i);
    expect(hasHan(en.replace(/<[^>]+>/g, " "))).toBe(false);
    const zh = renderIn("zh");
    expect(zh).toContain("上传封面图片（必填）");
    expect(zh).not.toMatch(/封面(图片)?（选填）/);
  });
  it("édition d'un mod qui a déjà une couverture : champ non requis, couverture conservée", () => {
    const html = renderIn("fr", entry({ has_cover: true }));
    expect(coverInput(html)).not.toMatch(/required/);
    expect(html).toContain("Remplacer l&#x27;image de couverture");
    expect(html).toContain("laissez le champ vide pour la conserver");
  });
  it("édition par son auteur d'un mod sans couverture : requise ; admin : non requise", () => {
    expect(coverInput(renderIn("fr", entry()))).toMatch(/required/);
    expect(coverInput(renderIn("fr", entry(), true))).not.toMatch(/required/);
  });
  it("catalogue submit.modDraft cohérent dans les 3 locales", () => {
    const keys = ["found", "resume", "restart", "note", "saved"] as const;
    for (const locale of ["zh", "fr", "en"] as const) {
      const section = (catalogs[locale] as unknown as { submit: { modDraft: Record<string, string> } })
        .submit.modDraft;
      for (const key of keys) expect(section[key], `${locale}.${key}`).toBeTruthy();
      expect(section.found).toContain("{date}");
      expect(section.saved).toContain("{time}");
      if (locale !== "zh") expect(hasHan(Object.values(section).join(" "))).toBe(false);
    }
    expect((catalogs.fr as unknown as { submit: { modDraft: Record<string, string> } }).submit.modDraft)
      .toMatchObject({ resume: "Reprendre", restart: "Recommencer à zéro" });
  });
});

/* ------------------------------------------------------------------ */
/* 1 + 2. API /api/mods — D1 réel                                      */

function migrate(db: DatabaseSync) {
  const dir = join(process.cwd(), "drizzle");
  for (const file of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort())
    for (const sql of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint"))
      if (sql.trim()) db.exec(sql);
}
function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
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
          return { meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } };
        },
      };
      return stmt;
    },
    async batch(statements: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}

const ORIGIN = "http://localhost:8787";
const ALICE = "11111111-1111-4111-8111-111111111111";
const LEGACY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const alice = { userId: ALICE, email: "alice@sites.test", displayName: "Alice", fullName: null };
const admin = { userId: "admin", email: "admin@sites.test", displayName: "Admin", fullName: null };

let sqlite: DatabaseSync;
let objects: Map<string, { bytes: Uint8Array; type?: string }>;
let deleted: string[];
const as = (user: unknown) => getChatGPTUser.mockResolvedValue(user as never);

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  migrate(sqlite);
  objects = new Map();
  deleted = [];
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, {
    DB: d1(sqlite),
    BUCKET: {
      put: async (key: string, bytes: Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) => {
        objects.set(key, { bytes, type: opts?.httpMetadata?.contentType });
      },
      get: async (key: string) => (objects.has(key) ? { body: objects.get(key)!.bytes } : null),
      delete: async (key: string) => {
        deleted.push(key);
        objects.delete(key);
      },
    },
    ADMIN_EMAILS: "admin@sites.test",
  });
  // Mod communautaire existant SANS couverture (antérieur à 0035).
  sqlite
    .prepare(
      "INSERT INTO community_mods (id, owner_id, origin, body, status, revision, created_at, updated_at, file_key, file_name, file_size) VALUES (?, ?, 'community', ?, 'approved', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', NULL, '', 0)",
    )
    .run(LEGACY, ALICE, JSON.stringify({ title: "Ancien mod", summary: "résumé de test", kind: "gameplay" }));
  as(alice);
});

const fields = (over: Record<string, string> = {}) => ({
  title: "Mod de test",
  title_en: "",
  summary_en: "",
  description_en: "",
  author: "Alice",
  summary: "résumé de test suffisant",
  description: "description de test suffisamment longue.",
  mod_code: "mod-abc123",
  source_url: "",
  license: "",
  map_slug: "",
  kind: "gameplay",
  usage_status: "active",
  rights: "true",
  revision: "0",
  ...over,
});
function form(over: Record<string, string> = {}, files: Record<string, File> = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields(over))) f.set(k, v);
  for (const [k, v] of Object.entries(files)) f.set(k, v);
  return f;
}
const post = (body: FormData, id = crypto.randomUUID()) =>
  mods.POST(
    new Request(`${ORIGIN}/api/mods`, {
      method: "POST",
      headers: { Origin: ORIGIN, "X-Submission-Id": id },
      body,
    }),
    { params: Promise.resolve({ path: [] }) },
  );
const patch = (id: string, body: FormData) =>
  mods.PATCH(
    new Request(`${ORIGIN}/api/mods/${id}`, { method: "PATCH", headers: { Origin: ORIGIN }, body }),
    { params: Promise.resolve({ path: [id] }) },
  );
const get = (path: string[], query = "") =>
  mods.GET(new Request(`${ORIGIN}/api/mods/${path.join("/")}${query}`), {
    params: Promise.resolve({ path }),
  });
const modRow = (id: string) =>
  sqlite.prepare("SELECT * FROM community_mods WHERE id = ?").get(id) as Record<string, unknown> | undefined;

describe("API mods — couverture obligatoire (400 si absente)", () => {
  it("migration 0035 : colonnes cover_key / cover_type sur community_mods", () => {
    const cols = (sqlite.prepare("SELECT name FROM pragma_table_info('community_mods')").all() as {
      name: string;
    }[]).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["cover_key", "cover_type"]));
  });
  it("création sans couverture → 400 cover_required, rien écrit (ni base ni R2)", async () => {
    const id = crypto.randomUUID();
    const res = await post(form({}, { file: fileOf(png(), "unites.png", "image/png") }), id);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; code?: string };
    expect(body.code).toBe("cover_required");
    expect(body.error).toMatch(/cover image is required/);
    expect(modRow(id)).toBeUndefined();
    expect(objects.size).toBe(0);
  });
  it("couverture invalide (pas une image) → 400, fichier déjà envoyé nettoyé", async () => {
    const id = crypto.randomUUID();
    const res = await post(
      form({}, {
        cover: fileOf("GIF89a....", "cover.png", "image/png"),
        file: fileOf("print('ok')", "mod.lua"),
      }),
      id,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/PNG or JPEG|invalid/i);
    expect(modRow(id)).toBeUndefined();
    expect(objects.size).toBe(0);
  });
  it("création avec couverture PNG + fichier .png → 201, types stockés, métadonnées purgées", async () => {
    const id = crypto.randomUUID();
    const res = await post(
      form({}, {
        cover: fileOf(png(true), "couverture.png", "image/png"),
        file: fileOf(png(), "Unités.png", "image/png"),
      }),
      id,
    );
    expect(res.status).toBe(201);
    const item = ((await res.json()) as { item: ModEntry }).item;
    expect(item.has_cover).toBe(true);
    expect(item.has_file).toBe(true);
    const row = modRow(id)!;
    expect(row.cover_type).toBe("image/png");
    expect(String(row.cover_key)).toMatch(new RegExp(`^mods/${id}/[0-9a-f-]+/cover$`));
    expect(String(row.file_key)).toMatch(/\/mod\.png$/);
    expect(row.file_name).toBe("Unités.png");
    expect(objects.get(String(row.file_key))!.type).toBe("image/png");
    const cover = objects.get(String(row.cover_key))!;
    expect(cover.type).toBe("image/png");
    expect(new TextDecoder().decode(cover.bytes)).not.toContain("tEXt");
  });
  it("couverture JPEG acceptée", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9]);
    const id = crypto.randomUUID();
    const res = await post(form({}, { cover: fileOf(jpeg, "c.jpg", "image/jpeg") }), id);
    expect(res.status).toBe(201);
    expect(modRow(id)!.cover_type).toBe("image/jpeg");
  });
  it("édition par l'autrice d'un mod sans couverture → 400 ; avec couverture → 200", async () => {
    const without = await patch(LEGACY, form({ revision: "1" }));
    expect(without.status).toBe(400);
    expect(((await without.json()) as { code?: string }).code).toBe("cover_required");
    const ok = await patch(
      LEGACY,
      form({ revision: "1" }, { cover: fileOf(png(), "c.png", "image/png") }),
    );
    expect(ok.status).toBe(200);
    expect(modRow(LEGACY)!.cover_key).toBeTruthy();
    // Couverture existante conservée si le champ reste vide.
    const again = await patch(LEGACY, form({ revision: "2" }));
    expect(again.status).toBe(200);
    expect(modRow(LEGACY)!.cover_key).toBeTruthy();
  });
  it("retouche de modération par un admin d'un mod sans couverture → acceptée", async () => {
    as(admin);
    const res = await patch(LEGACY, form({ revision: "1" }));
    expect(res.status).toBe(200);
    expect(modRow(LEGACY)!.cover_key).toBeNull();
  });
  it("remplacement de couverture : l'ancien objet R2 est purgé", async () => {
    await patch(LEGACY, form({ revision: "1" }, { cover: fileOf(png(), "a.png", "image/png") }));
    const first = String(modRow(LEGACY)!.cover_key);
    await patch(LEGACY, form({ revision: "2" }, { cover: fileOf(png(), "b.png", "image/png") }));
    const second = String(modRow(LEGACY)!.cover_key);
    expect(second).not.toBe(first);
    expect(deleted).toContain(first);
    expect(objects.has(second)).toBe(true);
  });
});

describe("API mods — fichier PNG (signature, type, téléchargement)", () => {
  const cover = () => fileOf(png(), "c.png", "image/png");
  it("faux PNG (signature absente) → 400, rien stocké", async () => {
    const id = crypto.randomUUID();
    const res = await post(form({}, { cover: cover(), file: fileOf("PK\u0003\u0004zip", "faux.png") }), id);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Invalid PNG signature/);
    expect(modRow(id)).toBeUndefined();
    expect(objects.size).toBe(0);
  });
  it("extension hors liste (.gif) → 400 avec le nouveau message Lua/ZIP/PNG", async () => {
    const res = await post(form({}, { cover: cover(), file: fileOf(png(), "x.gif") }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Lua, ZIP or PNG/);
  });
  it("téléchargement d'un .png : image/png, nom de repli mod.png, en-têtes durcis", async () => {
    const id = crypto.randomUUID();
    await post(form({}, { cover: cover(), file: fileOf(png(), "Mes unités.png", "image/png") }), id);
    sqlite.prepare("UPDATE community_mods SET status='approved' WHERE id=?").run(id);
    as(null);
    const res = await get(["files", id]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="mod.png"; filename*=UTF-8''${encodeURIComponent("Mes unités.png")}`,
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(hasPngSignature(new Uint8Array(await res.arrayBuffer()))).toBe(true);
  });
  it("téléchargement .lua / .zip inchangé (octet-stream, mod.lua / mod.zip)", async () => {
    const id = crypto.randomUUID();
    await post(form({}, { cover: cover(), file: fileOf("print(1)", "a.lua") }), id);
    sqlite.prepare("UPDATE community_mods SET status='approved' WHERE id=?").run(id);
    const res = await get(["files", id]);
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="mod\.lua"/);
  });
  it("couverture servie en ligne (?type=cover) avec son type ; 404 sans couverture", async () => {
    const id = crypto.randomUUID();
    await post(form({}, { cover: cover() }), id);
    sqlite.prepare("UPDATE community_mods SET status='approved' WHERE id=?").run(id);
    as(null);
    const res = await get(["files", id], "?type=cover");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-disposition")).toBe("inline");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    expect((await get(["files", LEGACY], "?type=cover")).status).toBe(404);
  });
  it("couverture d'un mod non publié : invisible pour un anonyme (404)", async () => {
    const id = crypto.randomUUID();
    await post(form({}, { cover: cover() }), id);
    as(null);
    expect((await get(["files", id], "?type=cover")).status).toBe(404);
  });
});

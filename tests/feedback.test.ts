import { beforeEach, describe, expect, it, vi } from "vitest";

// Migration 0027 (10/12/2026) — feedback des visiteurs : soumission anonyme
// (nom + type + texte + PNG/JPEG ≤ 5), honeypot, quotas IP (60 s, 5/24 h)
// verrouillés dans l'INSERT, détail public par capability ID, réponse admin
// (→ answered), marquage lu, suppression hard D1 + R2, image par rang.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET, PATCH, POST, DELETE } from "@/app/api/feedback/[[...path]]/route";
import { sniffFeedbackImage } from "@/lib/feedback-server";

const ORIGIN = "http://localhost:8787";
const ADMIN = { userId: "admin", email: "admin@sites.test" };
const VISITOR = { userId: "visitor", email: "visitor@sites.test" };

interface FeedbackRow {
  id: string;
  created_at: string;
  ip_hash: string;
  author_name: string;
  kind: string;
  body: string;
  locale: string;
  image_count: number;
  status: string;
  admin_reply: string | null;
  admin_replied_at: string | null;
}
interface ImageRow {
  feedback_id: string;
  n: number;
  storage_key: string;
  content_type: string;
}

// PNG 1×1 minimal (magie valide — validation par magie, pas par dimension).
// Fixtures structurellement valides (parcourables par inspectImage) ; chacune
// porte une métadonnée « GPS » qui DOIT être purgée avant stockage R2.
const chars = (str: string) => Array.from(str).map((c) => c.charCodeAt(0));
const jpegSeg = (marker: number, payload: number[]) => {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
};
const pngChunk = (type: string, data: number[]) => [
  data.length >>> 24,
  (data.length >>> 16) & 255,
  (data.length >>> 8) & 255,
  data.length & 255,
  ...chars(type),
  ...data,
  1, 2, 3, 4, // CRC recopié tel quel
];
const PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10,
  ...pngChunk("IHDR", new Array(13).fill(1)),
  ...pngChunk("tEXt", [...chars("GPS"), 0, ...chars("48.85,2.35")]),
  ...pngChunk("IEND", []),
]);
const JPEG = new Uint8Array([
  0xff, 0xd8,
  ...jpegSeg(0xe0, [...chars("JFIF\0"), 1, 2, 0, 0, 0, 0]),
  ...jpegSeg(0xe1, [...chars("Exif\0\0GPS48.85,2.35")]),
  ...jpegSeg(0xdb, [0, 1, 2, 3]),
  ...jpegSeg(0xc0, [0, 1, 2, 3]),
  ...jpegSeg(0xda, [0x01, 0x00]),
  0x12, 0x34, 0x56,
  0xff, 0xd9,
]);
// PNG tronqué (magie seule) : refusé (structure non parcourable).
const PNG_BROKEN = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72]);
const NOT_AN_IMAGE = new Uint8Array([104, 101, 108, 108, 111]);
// WebP : refusé pour le feedback (PNG/JPEG uniquement, spec visiteur).
const WEBP_MAGIC = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);

function makeDb(state: { rows: FeedbackRow[]; images: ImageRow[] }) {
  const stmtFor = (sql: string, args: unknown[]) => ({
    sql: sql.replace(/\s+/g, " ").trim(),
    async run() {
      const s = this.sql;
      const now = new Date().toISOString();
      if (s.startsWith("INSERT INTO feedback_images")) {
        const [feedbackId, n, storageKey, contentType] = args as [string, number, string, string];
        state.images.push({ feedback_id: feedbackId, n, storage_key: storageKey, content_type: contentType });
        return { meta: { changes: 1 } };
      }
      if (s.startsWith("INSERT INTO feedback")) {
        const [id, createdAt, hash, name, kind, body, locale, imageCount] = args as string[];
        const minuteAgo = new Date(Date.now() - 60_000).toISOString();
        const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
        const burst = state.rows.filter((r) => r.ip_hash === hash && r.created_at > minuteAgo).length;
        const daily = state.rows.filter((r) => r.ip_hash === hash && r.created_at > dayAgo).length;
        if (burst > 0 || daily >= 5) return { meta: { changes: 0 } };
        state.rows.push({
          id,
          created_at: createdAt ?? now,
          ip_hash: hash,
          author_name: name,
          kind,
          body,
          locale,
          image_count: Number(imageCount ?? 0),
          status: "new",
          admin_reply: null,
          admin_replied_at: null,
        });
        return { meta: { changes: 1 } };
      }
      if (s.startsWith("UPDATE feedback SET admin_reply")) {
        const row = state.rows.find((r) => r.id === args[2]);
        if (!row) return { meta: { changes: 0 } };
        row.admin_reply = String(args[0]);
        row.admin_replied_at = String(args[1]);
        row.status = "answered";
        return { meta: { changes: 1 } };
      }
      if (s.startsWith("UPDATE feedback SET status = 'read'")) {
        const row = state.rows.find((r) => r.id === args[0] && r.status === "new");
        if (!row) return { meta: { changes: 0 } };
        row.status = "read";
        return { meta: { changes: 1 } };
      }
      if (s.startsWith("DELETE FROM feedback_images")) {
        const before = state.images.length;
        state.images = state.images.filter((i) => i.feedback_id !== args[0]);
        return { meta: { changes: before - state.images.length } };
      }
      if (s.startsWith("DELETE FROM feedback")) {
        const before = state.rows.length;
        state.rows = state.rows.filter((r) => r.id !== args[0]);
        return { meta: { changes: before - state.rows.length } };
      }
      return { meta: { changes: 0 } };
    },
    async first<T>() {
      const s = this.sql;
      if (s.startsWith("SELECT COUNT(*) AS n FROM feedback WHERE ip_hash = ? AND created_at > ?"))
        return { n: state.rows.filter((r) => r.ip_hash === args[0] && r.created_at > String(args[1])).length } as T;
      if (s.startsWith("SELECT created_at FROM feedback WHERE ip_hash = ?")) {
        const rows = state.rows
          .filter((r) => r.ip_hash === args[0] && r.created_at > String(args[1]))
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        return (rows[0] as T) ?? null;
      }
      if (s.startsWith("SELECT * FROM feedback WHERE id = ?")) return (state.rows.find((r) => r.id === args[0]) as T) ?? null;
      if (s.startsWith("SELECT status FROM feedback WHERE id = ?"))
        return (state.rows.find((r) => r.id === args[0]) as T) ?? null;
      if (s.startsWith("SELECT id FROM feedback WHERE id = ?")) return (state.rows.find((r) => r.id === args[0]) as T) ?? null;
      if (s.startsWith("SELECT storage_key, content_type FROM feedback_images WHERE feedback_id = ? AND n = ?"))
        return (state.images.find((i) => i.feedback_id === args[0] && i.n === args[1]) as T) ?? null;
      return null;
    },
    async all<T>() {
      const s = this.sql;
      const wrap = async (): Promise<T[]> => {
        if (s.startsWith("SELECT * FROM feedback ORDER BY created_at DESC"))
          return state.rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)) as T[];
        if (s.startsWith("SELECT storage_key FROM feedback_images WHERE feedback_id = ?"))
          return state.images.filter((i) => i.feedback_id === args[0]) as T[];
        return [] as T[];
      };
      const results = await wrap();
      return { results } as unknown as { results: T[] };
    },
  });
  return {
    prepare(sql: string) {
      const args: unknown[] = [];
      const stmt = stmtFor(sql, args);
      return {
        ...stmt,
        bind(...values: unknown[]) {
          return stmtFor(sql, values);
        },
      };
    },
  };
}

let state: { rows: FeedbackRow[]; images: ImageRow[] };
let r2: Map<string, Uint8Array>;
let r2Fail: boolean;

function multipartForm(fields: Record<string, string>, images: { bytes: Uint8Array; name: string }[] = []) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  for (const img of images) form.append("image", new File([img.bytes as BlobPart], img.name, { type: "image/png" }));
  return form;
}

async function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  init: RequestInit = {},
  user: unknown = null,
  ip = "9.9.9.9",
) {
  getChatGPTUser.mockResolvedValue((user ?? null) as never);
  const headers: Record<string, string> = {
    Origin: ORIGIN,
    "X-Forwarded-For": ip,
    ...((init.headers as Record<string, string>) ?? {}),
  };
  const req = new Request(new URL(path, ORIGIN), { ...init, method, headers });
  const segments = path.replace(/^\/api\/feedback\/?/, "").split("/").filter(Boolean);
  const handler = method === "GET" ? GET : method === "POST" ? POST : method === "PATCH" ? PATCH : DELETE;
  const response = await handler(req, { params: Promise.resolve({ path: segments }) });
  let data: unknown = null;
  try {
    data = await response.clone().json();
  } catch {
    data = null;
  }
  return { status: response.status, data, response };
}

async function submit(
  fields: Record<string, string> = { name: "Adrien", kind: "suggestion", body: "Ajouter un thème sombre.", locale: "fr" },
  images: { bytes: Uint8Array; name: string }[] = [],
  ip = "9.9.9.9",
) {
  return call("POST", "/api/feedback", { body: multipartForm(fields, images) }, null, ip);
}

beforeEach(() => {
  state = { rows: [], images: [] };
  r2 = new Map();
  r2Fail = false;
  envStub.DB = makeDb(state);
  envStub.BUCKET = {
    async put(key: string, bytes: Uint8Array) {
      if (r2Fail) throw new Error("r2 down");
      r2.set(key, bytes);
    },
    async get(key: string) {
      if (!r2.has(key)) return null;
      const value = r2.get(key)!;
      return { body: new Blob([value as BlobPart]).stream() };
    },
    async delete(key: string) {
      r2.delete(key);
    },
    async list(options: { prefix: string }) {
      return { objects: [...r2.keys()].filter((k) => k.startsWith(options.prefix)).map((key) => ({ key })) };
    },
  };
  envStub.ADMIN_EMAILS = "admin@sites.test";
  getChatGPTUser.mockReset();
});

describe("validation d'image (sniff magique)", () => {
  it("accepte PNG et JPEG, refuse WebP et le reste", () => {
    expect(sniffFeedbackImage(PNG)).toBe("image/png");
    expect(sniffFeedbackImage(JPEG)).toBe("image/jpeg");
    expect(sniffFeedbackImage(WEBP_MAGIC)).toBeNull();
    expect(sniffFeedbackImage(NOT_AN_IMAGE)).toBeNull();
  });
});

describe("soumission anonyme", () => {
  it("accepte nom + texte (+ captures) → 201, id court, R2 feedback/<id>/n", async () => {
    const r = await submit(
      { name: "Adrien", kind: "question", body: "Où voir le classement ?", locale: "fr" },
      [
        { bytes: PNG, name: "a.png" },
        { bytes: JPEG, name: "b.jpg" },
      ],
    );
    expect(r.status).toBe(201);
    const id = (r.data as { id: string }).id;
    expect(id).toMatch(/^[0-9a-f]{12}$/);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      author_name: "Adrien",
      kind: "question",
      locale: "fr",
      status: "new",
      image_count: 2,
    });
    expect(state.images.map((i) => i.n)).toEqual([1, 2]);
    expect([...r2.keys()].sort()).toEqual([`feedback/${id}/1.png`, `feedback/${id}/2.jpg`]);
  });

  it("purge EXIF/texte des captures avant R2 ; PNG tronqué refusé (400)", async () => {
    const r = await submit(undefined, [
      { bytes: PNG, name: "a.png" },
      { bytes: JPEG, name: "b.jpg" },
    ]);
    expect(r.status).toBe(201);
    const stored = [...r2.values()].map((b) => new TextDecoder("latin1").decode(b));
    expect(stored).toHaveLength(2);
    for (const text of stored) expect(text).not.toContain("48.85");
    const bad = await submit(undefined, [{ bytes: PNG_BROKEN, name: "x.png" }], "7.7.7.7");
    expect(bad.status).toBe(400);
    expect(state.rows).toHaveLength(1);
  });

  it("ID hors format (non 12 hex) → 404 sans requête", async () => {
    expect((await call("GET", "/api/feedback/ABC")).status).toBe(404);
    expect((await call("GET", "/api/feedback/zzzzzzzzzzzz")).status).toBe(404);
  });

  it("honeypot rempli → 201 factice, AUCUNE écriture (D1/R2)", async () => {
    const r = await submit({ name: "Bot", kind: "suggestion", body: "spam", locale: "en", website: "http://spam.example" });
    expect(r.status).toBe(201);
    expect((r.data as { id: string }).id).toBe("000000000000");
    expect(state.rows).toHaveLength(0);
    expect(r2.size).toBe(0);
  });

  it("refuse champs manquants (zod)", async () => {
    expect((await submit({ name: "", kind: "suggestion", body: "x", locale: "fr" })).status).toBe(400);
    expect((await submit({ name: "A", kind: "autre", body: "x", locale: "fr" })).status).toBe(400);
    expect((await submit({ name: "A", kind: "suggestion", body: "", locale: "fr" })).status).toBe(400);
    expect((await submit({ name: "A", kind: "suggestion", body: "x", locale: "xx" })).status).toBe(400);
  });

  it("refuse plus de 5 images", async () => {
    const r = await submit(undefined, Array.from({ length: 6 }, (_, i) => ({ bytes: PNG, name: `p${i}.png` })));
    expect(r.status).toBe(400);
    expect(state.rows).toHaveLength(0);
  });

  it("refuse une capture qui n'est pas PNG/JPEG", async () => {
    const r = await submit(undefined, [{ bytes: NOT_AN_IMAGE, name: "h.txt" }]);
    expect(r.status).toBe(400);
    expect(state.rows).toHaveLength(0);
    expect(r2.size).toBe(0);
  });

  it("R2 en panne → 503 ET rollback complet (ligne + images)", async () => {
    r2Fail = true;
    const r = await submit(undefined, [{ bytes: PNG, name: "a.png" }]);
    expect(r.status).toBe(503);
    expect(state.rows).toHaveLength(0);
    expect(state.images).toHaveLength(0);
    expect(r2.size).toBe(0);
  });
});

describe("quotas IP (INSERT atomique)", () => {
  it("60 s minimum entre deux envois de la même IP", async () => {
    expect((await submit(undefined, [], "1.1.1.1")).status).toBe(201);
    const r = await submit(undefined, [], "1.1.1.1");
    expect(r.status).toBe(429);
    expect((r.data as { error: string }).error).toContain("一分钟");
    // Une autre IP n'est pas pénalisée (IP ≠ compte, visiteur sans session).
    expect((await submit(undefined, [], "2.2.2.2")).status).toBe(201);
  });

  it("5 par 24 h par IP puis 429 + Retry-After", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await submit({ name: `V${i}`, kind: "suggestion", body: `msg ${i}`, locale: "fr" }, [], "3.3.3.3");
      expect(r.status).toBe(201);
      // Horodatage antidaté (> 60 s, dans la fenêtre 24 h) pour contourner
      // uniquement l'intervalle minute — la limite 24 h reste testée.
      state.rows[i].created_at = new Date(Date.now() - 60_000 * (i + 2)).toISOString();
    }
    const r = await submit(undefined, [], "3.3.3.3");
    expect(r.status).toBe(429);
    expect((r.data as { error: string }).error).toContain("24");
    const retry = r.response.headers.get("retry-after");
    expect(retry).toBeTruthy();
    expect(Number(retry)).toBeGreaterThan(0);
  });
});

describe("détail public (capability ID)", () => {
  it("GET /api/feedback/<id> rend le message SANS ip_hash ; 404 si inconnu", async () => {
    const posted = await submit();
    const id = (posted.data as { id: string }).id;
    const r = await call("GET", `/api/feedback/${id}`);
    expect(r.status).toBe(200);
    const view = r.data as Record<string, unknown>;
    expect(view.id).toBe(id);
    expect(view.body).toBe("Ajouter un thème sombre.");
    expect(view.adminReply).toBeNull();
    expect(view.ip_hash).toBeUndefined();
    expect((await call("GET", "/api/feedback/ffffffffffff")).status).toBe(404);
  });

  it("GET image par rang : type servi, rang inconnu → 404", async () => {
    const posted = await submit(undefined, [{ bytes: PNG, name: "a.png" }]);
    const id = (posted.data as { id: string }).id;
    const img = await call("GET", `/api/feedback/${id}/image/1`);
    expect(img.status).toBe(200);
    expect(img.response.headers.get("content-type")).toBe("image/png");
    expect(img.response.headers.get("content-security-policy")).toContain("sandbox");
    expect((await call("GET", `/api/feedback/${id}/image/2`)).status).toBe(404);
    expect((await call("GET", `/api/feedback/${id}/image/0`)).status).toBe(404);
  });
});

describe("file admin et modération", () => {
  it("queue : admin 200 ; visiteur connecté et anonyme 403", async () => {
    await submit();
    expect((await call("GET", "/api/feedback/queue", {}, ADMIN)).status).toBe(200);
    expect((await call("GET", "/api/feedback/queue", {}, VISITOR)).status).toBe(403);
    expect((await call("GET", "/api/feedback/queue", {}, null)).status).toBe(403);
  });

  it("réponse admin → statut answered + admin_replied_at, visible côté public", async () => {
    const posted = await submit();
    const id = (posted.data as { id: string }).id;
    const r = await call("PATCH", `/api/feedback/${id}`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reply: "Merci — le thème sombre arrive." }),
    }, ADMIN);
    expect(r.status).toBe(200);
    expect((r.data as { status: string }).status).toBe("answered");
    const view = (await call("GET", `/api/feedback/${id}`)).data as { adminReply: string; adminRepliedAt: string };
    expect(view.adminReply).toBe("Merci — le thème sombre arrive.");
    expect(view.adminRepliedAt).toBeTruthy();
  });

  it("réponse réservée aux admins ; réponse vide refusée", async () => {
    const posted = await submit();
    const id = (posted.data as { id: string }).id;
    expect(
      (
        await call("PATCH", `/api/feedback/${id}`, {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reply: "moi aussi" }),
        }, VISITOR)
      ).status,
    ).toBe(403);
    expect(
      (
        await call("PATCH", `/api/feedback/${id}`, {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reply: "   " }),
        }, ADMIN)
      ).status,
    ).toBe(400);
  });

  it("marquage lu : new → read, idempotent, inconnu → 404", async () => {
    const posted = await submit();
    const id = (posted.data as { id: string }).id;
    const r1 = await call("PATCH", `/api/feedback/${id}`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }, ADMIN);
    expect(r1.status).toBe(200);
    expect((r1.data as { status: string }).status).toBe("read");
    const r2bis = await call("PATCH", `/api/feedback/${id}`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }, ADMIN);
    expect((r2bis.data as { status: string }).status).toBe("read");
    expect((await call("PATCH", "/api/feedback/ffffffffffff", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }, ADMIN)).status).toBe(404);
  });

  it("suppression admin : purge D1 + R2, page de suivi 404 ensuite ; non-admin 403", async () => {
    const posted = await submit(undefined, [{ bytes: PNG, name: "a.png" }]);
    const id = (posted.data as { id: string }).id;
    expect((await call("DELETE", `/api/feedback/${id}`, {}, VISITOR)).status).toBe(403);
    expect((await call("DELETE", `/api/feedback/${id}`, {}, ADMIN)).status).toBe(200);
    expect(state.rows).toHaveLength(0);
    expect(state.images).toHaveLength(0);
    expect(r2.size).toBe(0);
    expect((await call("GET", `/api/feedback/${id}`)).status).toBe(404);
    expect((await call("DELETE", "/api/feedback/ffffffffffff", {}, ADMIN)).status).toBe(404);
  });
});

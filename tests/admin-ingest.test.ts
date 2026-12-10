import { beforeEach, describe, expect, it, vi } from "vitest";

// Refonte M6 — supervision de la récolte (/admin/ingest) et backfill v4 :
// fonctions pures (résumés de runs, séries, version de digest, roster),
// route /admin/ingest/api (secret 503/403, session admin 401/403, même
// origine), rafraîchissement d'un digest stocké (200/404/409/422, stats
// retirées puis réappliquées). D1/R2 factices minimaux.

const { envStub, getChatGPTUser, stats } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
  stats: {
    calls: [] as string[],
    applyThrows: false,
  },
}));

vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
vi.mock("@/lib/replay-stats", async (orig) => {
  const real = await orig<typeof import("@/lib/replay-stats")>();
  return {
    ...real,
    removeReplayStats: vi.fn(async (code: string) => {
      stats.calls.push(`remove:${code}`);
    }),
    upsertReplayResult: vi.fn(async (code: string, teamSize: number, modeKey: string, digest: { v?: number }) => {
      stats.calls.push(`upsert:${code}:${teamSize}:${modeKey}:v${digest.v}`);
    }),
    applyReplayStats: vi.fn(async (code: string) => {
      stats.calls.push(`apply:${code}`);
      if (stats.applyThrows) throw new Error("boom");
    }),
  };
});

import {
  appendRun,
  bucketSeries,
  latestRun,
  parseBackfillRequest,
  parseRuns,
  sameRoster,
  sanitizeRunSummary,
  storedDigestVersion,
  digestRefreshAllowed,
  totalsSince,
  type RunSummary,
} from "@/app/admin/ingest/ingest-lib";
import { GET, POST } from "@/app/admin/ingest/api/[[...path]]/route";

const ORIGIN = "http://localhost:8787";
const SECRET = "test-ingest-secret-m6-0123456789";

function run(over: Partial<RunSummary> = {}): RunSummary {
  return {
    kind: "nightly",
    runId: "2026-12-05T20:30:01.000Z",
    durationMs: 1000,
    dryRun: false,
    fetches: 10,
    created: 8,
    conflict: 1,
    http4xx: 0,
    http5xx: 0,
    transient: 1,
    parseFailed: 0,
    skippedInvalid: 0,
    pending: 42,
    errors: 0,
    ...over,
  };
}

describe("ingest-lib (pur)", () => {
  it("sanitizeRunSummary : kind/runId obligatoires, compteurs bornés, champs libres ignorés", () => {
    expect(sanitizeRunSummary(null)).toBeNull();
    expect(sanitizeRunSummary({ kind: "other", runId: "2026-12-05T20:30:01.000Z" })).toBeNull();
    expect(sanitizeRunSummary({ kind: "nightly", runId: "hier" })).toBeNull();
    const s = sanitizeRunSummary({
      kind: "backfill",
      runId: "2026-12-05T20:30:01Z",
      created: 3.7,
      http4xx: -5,
      http5xx: "9",
      pending: 1e12,
      warnings: ["XSzez59VRc7: secret"],
      dryRun: "yes",
    });
    expect(s).toMatchObject({ kind: "backfill", created: 3, http4xx: 0, http5xx: 0, pending: 10_000_000, dryRun: false });
    expect(JSON.stringify(s)).not.toContain("XSzez59VRc7");
  });

  it("appendRun : dédoublonne, trie, plafonne", () => {
    let runs: RunSummary[] = [];
    runs = appendRun(runs, run({ runId: "2026-12-05T22:30:00.000Z" }));
    runs = appendRun(runs, run({ runId: "2026-12-05T20:30:00.000Z" }));
    runs = appendRun(runs, run({ runId: "2026-12-05T22:30:00.000Z", created: 99 }));
    expect(runs.map((r) => r.runId)).toEqual(["2026-12-05T20:30:00.000Z", "2026-12-05T22:30:00.000Z"]);
    expect(runs[1].created).toBe(99);
    expect(appendRun(runs, run({ runId: "2026-12-06T00:30:00.000Z" }), 2)).toHaveLength(2);
    expect(parseRuns(JSON.stringify(runs))).toEqual(runs);
    expect(parseRuns("{pas du json")).toEqual([]);
  });

  it("totalsSince / latestRun : fenêtre 24 h, dry-run et autre type exclus", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    const runs = [
      run({ runId: "2026-12-05T10:00:00.000Z", conflict: 100 }), // hors fenêtre
      run({ runId: "2026-12-05T14:00:00.000Z", http4xx: 2 }),
      run({ runId: "2026-12-06T10:00:00.000Z", http5xx: 3, dryRun: true }),
      run({ runId: "2026-12-06T11:00:00.000Z", kind: "backfill", http5xx: 7 }),
      run({ runId: "2026-12-06T11:30:00.000Z", conflict: 4, pending: 7 }),
    ];
    expect(totalsSince(runs, "nightly", now - 86_400_000)).toMatchObject({
      runs: 2,
      conflict: 5,
      http4xx: 2,
      http5xx: 0,
      created: 16,
    });
    expect(latestRun(runs, "nightly")?.pending).toBe(7);
    expect(latestRun(runs, "backfill")?.http5xx).toBe(7);
    expect(latestRun([], "backfill")).toBeNull();
  });

  it("bucketSeries : cases régulières terminant maintenant, trous à 0", () => {
    const now = Date.parse("2026-12-05T22:40:00Z");
    const h = bucketSeries({ "2026-12-05T22": 5, "2026-12-05T20": 2, "2026-12-01T00": 9 }, now, 4, "hour");
    expect(h).toEqual([
      { key: "2026-12-05T19", count: 0 },
      { key: "2026-12-05T20", count: 2 },
      { key: "2026-12-05T21", count: 0 },
      { key: "2026-12-05T22", count: 5 },
    ]);
    const d = bucketSeries({ "2026-12-04": 3 }, now, 2, "day");
    expect(d).toEqual([
      { key: "2026-12-04", count: 3 },
      { key: "2026-12-05", count: 0 },
    ]);
  });

  it("digestRefreshAllowed : v3/v4 → v5 oui, même version ou rétrograde → 409", () => {
    expect(digestRefreshAllowed(3, 5)).toBe(true);
    expect(digestRefreshAllowed(4, 5)).toBe(true); // digests v4 cassés (parseur)
    expect(digestRefreshAllowed(5, 5)).toBe(false); // idempotence
    expect(digestRefreshAllowed(5, 4)).toBe(false);
    expect(digestRefreshAllowed(3, 4)).toBe(true); // ancien comportement conservé
    expect(digestRefreshAllowed(4, 4)).toBe(false);
    expect(digestRefreshAllowed(3, Number.NaN)).toBe(false);
  });

  it("storedDigestVersion / sameRoster / parseBackfillRequest", () => {
    expect(storedDigestVersion(JSON.stringify({ players: [] }))).toBe(3);
    expect(storedDigestVersion(JSON.stringify({ v: 4 }))).toBe(4);
    expect(storedDigestVersion("x")).toBe(0);
    expect(storedDigestVersion(null)).toBe(0);
    expect(sameRoster([{ n: "a" }, { n: "b" }], [{ n: "b" }, { n: "a" }])).toBe(true);
    expect(sameRoster([{ n: "a" }], [{ n: "b" }])).toBe(false);
    expect(sameRoster([{ n: "a" }], [{ n: "a" }, { n: "b" }])).toBe(false);
    expect(parseBackfillRequest(JSON.stringify({ requestedAt: "2026-12-05T22:00:00.000Z" }))).toEqual({
      requestedAt: "2026-12-05T22:00:00.000Z",
    });
    expect(parseBackfillRequest(JSON.stringify({ requestedAt: "bientôt" }))).toBeNull();
    expect(parseBackfillRequest(null)).toBeNull();
  });
});

/* ---------------- D1 / R2 factices ---------------- */

const v3Digest = {
  startedAt: 1793673600,
  durationS: 2349,
  region: "europe-2",
  mapCode: "",
  players: [
    { n: "Vzgo", w: 1, m: 1, k: 120, l: 40, s: 30 },
    { n: "HANIBAL", w: 0, m: 0, k: 80, l: 60, s: 20 },
  ],
};
const v4Digest = { ...v3Digest, v: 4 };

type ResultRow = { team_size: number; mode_key: string; started_at: string; data: string; status: string };
let rows: Record<string, ResultRow>;
let r2: Map<string, string>;

function makeDb() {
  return {
    prepare(sql: string) {
      const args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args.splice(0, args.length, ...values);
          return stmt;
        },
        async first<T>() {
          if (sql.includes("FROM replay_results r JOIN replays p")) return (rows[String(args[0])] ?? null) as T;
          throw new Error(`SQL inattendu: ${sql}`);
        },
      };
      return stmt;
    },
  };
}
function makeBucket() {
  return {
    async get(key: string) {
      const v = r2.get(key);
      return v === undefined ? null : { text: async () => v };
    },
    async put(key: string, value: string) {
      r2.set(key, value);
    },
    async delete(key: string) {
      r2.delete(key);
    },
  };
}

const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const secretReq = (path: string, init: RequestInit = {}, secret = SECRET) =>
  new Request(`${ORIGIN}/admin/ingest/api/${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Ingest-Secret": secret, ...(init.headers ?? {}) },
  });

beforeEach(() => {
  rows = {
    AAAAAAAAAA1: { team_size: 4, mode_key: "4v4", started_at: "2026-11-01T00:00:00.000Z", data: JSON.stringify(v3Digest), status: "published" },
    BBBBBBBBBB2: { team_size: 4, mode_key: "4v4", started_at: "2026-11-01T00:00:00.000Z", data: JSON.stringify(v4Digest), status: "published" },
    CCCCCCCCCC3: { team_size: 2, mode_key: "2v2", started_at: "2026-11-01T00:00:00.000Z", data: JSON.stringify(v3Digest), status: "withdrawn" },
  };
  r2 = new Map();
  stats.calls = [];
  stats.applyThrows = false;
  for (const k of Object.keys(envStub)) delete envStub[k];
  Object.assign(envStub, { DB: makeDb(), BUCKET: makeBucket(), INGEST_SECRET: SECRET, ADMIN_EMAILS: "admin@example.test" });
  getChatGPTUser.mockReset();
  getChatGPTUser.mockResolvedValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("route /admin/ingest/api — secret", () => {
  it("503 sans INGEST_SECRET, 403 secret faux, rien n'est écrit", async () => {
    delete envStub.INGEST_SECRET;
    let res = await POST(secretReq("report", { method: "POST", body: JSON.stringify(run()) }), ctx("report"));
    expect(res.status).toBe(503);
    envStub.INGEST_SECRET = SECRET;
    res = await POST(secretReq("report", { method: "POST", body: JSON.stringify(run()) }, "faux-secret-0000000000"), ctx("report"));
    expect(res.status).toBe(403);
    res = await GET(secretReq("backfill-request", {}, "faux-secret-0000000000"), ctx("backfill-request"));
    expect(res.status).toBe(403);
    expect(r2.size).toBe(0);
  });

  it("secret vérifié AVANT la lecture du corps (C2) : 403 et non 413, corps drainé sans être bufferisé", async () => {
    // Corps annoncé > borne : l'ancien ordre (limitedBody puis secret)
    // répondait 413 → preuve que le corps était examiné avant le secret.
    const big = JSON.stringify({ pad: "x".repeat(600 * 1024) });
    let res = await POST(
      secretReq("digest", { method: "POST", body: big, headers: { "Content-Length": String(big.length) } }, "faux-secret-0000000000"),
      ctx("digest"),
    );
    expect(res.status).toBe(403);
    // Corps en flux : rien n'est lu avant le refus (le drain commence après
    // le 403 décidé), puis le flux est consommé (connexion propre).
    const events: string[] = [];
    const warn = vi.mocked(console.warn);
    warn.mockImplementation(() => void events.push("refus"));
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        events.push("lecture");
        c.enqueue(new TextEncoder().encode("{}"));
        c.close();
      },
    }, { highWaterMark: 0 });
    const req = new Request(`${ORIGIN}/admin/ingest/api/report`, {
      method: "POST",
      body: stream,
      headers: { "X-Ingest-Secret": "faux-secret-0000000000" },
      duplex: "half",
    } as RequestInit);
    res = await POST(req, ctx("report"));
    expect(res.status).toBe(403);
    expect(events).toEqual(["refus", "lecture"]);
    expect(r2.size).toBe(0);
  });

  it("report : 201 stocké dans l'objet roulant, 400 si invalide", async () => {
    let res = await POST(secretReq("report", { method: "POST", body: JSON.stringify(run()) }), ctx("report"));
    expect(res.status).toBe(201);
    expect(parseRuns(r2.get("ops/ingest/runs.json") ?? null)).toHaveLength(1);
    res = await POST(secretReq("report", { method: "POST", body: JSON.stringify({ kind: "nightly" }) }), ctx("report"));
    expect(res.status).toBe(400);
  });

  it("backfill-request : faux puis vrai après demande admin, consommé par un backfill terminé", async () => {
    let res = await GET(secretReq("backfill-request"), ctx("backfill-request"));
    expect(await res.json()).toMatchObject({ requested: false });

    getChatGPTUser.mockResolvedValue({ userId: "u1", email: "admin@example.test", displayName: "A", fullName: null });
    res = await POST(
      new Request(`${ORIGIN}/admin/ingest/api/backfill`, { method: "POST", headers: { Origin: ORIGIN } }),
      ctx("backfill"),
    );
    expect(res.status).toBe(202);
    const { requestedAt } = (await res.json()) as { requestedAt: string };

    res = await GET(secretReq("backfill-request"), ctx("backfill-request"));
    expect(await res.json()).toEqual({ requested: true, requestedAt });

    // Lot partiel qui progresse : la demande reste posée.
    await POST(secretReq("report", { method: "POST", body: JSON.stringify(run({ kind: "backfill", created: 5, pending: 10 })) }), ctx("report"));
    expect(((await (await GET(secretReq("backfill-request"), ctx("backfill-request"))).json()) as { requested: boolean }).requested).toBe(true);
    // File vide : demande consommée.
    res = await POST(
      secretReq("report", { method: "POST", body: JSON.stringify(run({ kind: "backfill", runId: "2026-12-05T22:30:01.000Z", created: 2, pending: 0 })) }),
      ctx("report"),
    );
    expect(await res.json()).toMatchObject({ requestCleared: true });
    expect(((await (await GET(secretReq("backfill-request"), ctx("backfill-request"))).json()) as { requested: boolean }).requested).toBe(false);
  });
});

describe("route /admin/ingest/api — session admin", () => {
  const post = (headers: Record<string, string> = { Origin: ORIGIN }) =>
    POST(new Request(`${ORIGIN}/admin/ingest/api/backfill`, { method: "POST", headers }), ctx("backfill"));

  it("401 anonyme, 403 non-admin, 403 autre origine, le secret seul ne suffit pas", async () => {
    expect((await post()).status).toBe(401);
    getChatGPTUser.mockResolvedValue({ userId: "u2", email: "joueur@example.test", displayName: "J", fullName: null });
    expect((await post()).status).toBe(403);
    getChatGPTUser.mockResolvedValue({ userId: "u1", email: "admin@example.test", displayName: "A", fullName: null });
    expect((await post({ Origin: "https://evil.example" })).status).toBe(403);
    getChatGPTUser.mockResolvedValue(null);
    expect((await post({ Origin: ORIGIN, "X-Ingest-Secret": SECRET })).status).toBe(401);
    expect(r2.has("ops/ingest/backfill-request.json")).toBe(false);
  });

  it("404 action inconnue", async () => {
    expect((await GET(secretReq("nope"), ctx("nope"))).status).toBe(404);
  });
});

describe("route /admin/ingest/api/digest — rafraîchissement v4", () => {
  const send = (body: unknown) =>
    POST(secretReq("digest", { method: "POST", body: JSON.stringify(body) }), ctx("digest"));

  it("200 : stats retirées, digest remplacé (team_size/mode conservés), réappliquées", async () => {
    const res = await send({ code: "AAAAAAAAAA1", digest: v4Digest });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "refreshed", reaggregated: true });
    expect(stats.calls).toEqual(["remove:AAAAAAAAAA1", "upsert:AAAAAAAAAA1:4:4v4:v4", "apply:AAAAAAAAAA1"]);
  });

  it("replay non publié : digest remplacé, aucune réagrégation", async () => {
    const res = await send({ code: "CCCCCCCCCC3", digest: v4Digest });
    expect(await res.json()).toMatchObject({ reaggregated: false });
    expect(stats.calls).not.toContain("apply:CCCCCCCCCC3");
  });

  it("échec d'agrégation : 200 avec warning stats-pending (jamais 5xx)", async () => {
    stats.applyThrows = true;
    const res = await send({ code: "AAAAAAAAAA1", digest: v4Digest });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ warning: "stats-pending" });
  });

  it("400 / 404 / 409 / 422 sans aucune écriture", async () => {
    expect((await send({ code: "AAAAAAAAAA1", digest: v3Digest })).status).toBe(400);
    expect((await send({ code: "pas-un-code", digest: v4Digest })).status).toBe(400);
    expect((await send({ code: "ZZZZZZZZZZ9", digest: v4Digest })).status).toBe(404);
    expect((await send({ code: "BBBBBBBBBB2", digest: v4Digest })).status).toBe(409);
    const other = { ...v4Digest, players: [{ n: "Intrus", w: 1, m: 0, k: 1, l: 1, s: 1 }, v3Digest.players[1]] };
    expect((await send({ code: "AAAAAAAAAA1", digest: other })).status).toBe(422);
    expect(stats.calls).toEqual([]);
  });
});

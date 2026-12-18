import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildGameContext } from "@/lib/replay/context";
import { parseJsonLenient, ReplayInfoParser } from "@/lib/replay/parser";

// File replay (09/12) : parse KO → fin de file puis clôture parse-failed au
// 3e échec ; index espacé (--index-ttl) ; repli JSON « Bad escaped character ».
// Aucune requête externe : index, games-api et ingest = serveur local.
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const FIXTURE = join(REPLAYS_DIR, "replay-jxXISVZ90rk.json");
const hasFixtures = existsSync(FIXTURE) && existsSync(CONTEXT_PATH);

describe("parseJsonLenient", () => {
  it("parse le JSON valide tel quel (échappements légaux intacts)", () => {
    expect(parseJsonLenient('{"a":"x\\\\y\\"z\\u00e9\\n"}')).toEqual({ a: 'x\\y"zé\n' });
  });
  it("répare un antislash isolé (Bad escaped character) en le gardant littéral", () => {
    expect(() => JSON.parse('[["DSK\\_1197"]]')).toThrow(/Bad escaped character/);
    expect(parseJsonLenient('[["DSK\\_1197"],["a\\q\\\\b"]]')).toEqual([["DSK\\_1197"], ["a\\q\\b"]]);
  });
  it("répare un \\u sans 4 hexadécimaux", () => {
    expect(parseJsonLenient('["\\uZZ"]')).toEqual(["\\uZZ"]);
  });
  it("relance l'erreur d'origine si rien n'est réparable", () => {
    expect(() => parseJsonLenient('{"a":')).toThrow(SyntaxError);
  });
});

describe.skipIf(!hasFixtures)("parser : pseudo avec antislash", () => {
  it("un replay réel dont un pseudo porte « \\_ » se parse", () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));
    const raw: string = fixture.data.extraData["0"];
    fixture.data.extraData["0"] = raw.replace('["DSK1197"]', '["DSK\\_1197"]');
    expect(() => JSON.parse(fixture.data.extraData["0"])).toThrow(/Bad escaped character/);
    const context = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
    const result = new ReplayInfoParser(context, "jxXISVZ90rk").parse(fixture);
    expect(result.error).toBe(0);
  });
});

// ---------- bout-en-bout du crawler contre des mocks locaux ----------
const GOOD = "AAAAAAAAAA1";
const BAD = ["BADBADBAD01", "BADBADBAD02"];
const OTHERS = ["CCCCCCCCC01", "CCCCCCCCC02", "CCCCCCCCC03"];

describe.skipIf(!hasFixtures)("replay-nightly : file pending", () => {
  let server: Server;
  let base = "";
  let dir = "";
  let indexHits = 0;
  let apiHits: string[] = [];

  beforeAll(async () => {
    const good = readFileSync(FIXTURE, "utf8");
    server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/index502") {
        indexHits += 1;
        res.writeHead(502);
        return res.end("bad gateway");
      }
      if (url.pathname === "/index") {
        indexHits += 1;
        res.writeHead(304, { etag: '"e1"' });
        return res.end();
      }
      if (url.pathname === "/api") {
        const code = url.searchParams.get("code") ?? "";
        apiHits.push(code);
        res.writeHead(200, { "content-type": "application/json" });
        // Parse KO déterministe : extraData["0"] tronqué (irréparable).
        if (code.startsWith("BAD")) return res.end(JSON.stringify({ error: 0, data: { extraData: { "0": "{" } } }));
        return res.end(good);
      }
      if (url.pathname === "/ingest") {
        req.resume();
        req.on("end", () => {
          res.writeHead(201);
          res.end("{}");
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    dir = mkdtempSync(join(tmpdir(), "replay-queue-"));
  });
  afterAll(() => {
    server?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const statePath = () => join(dir, "state.json");
  const run = async (extra: string[] = []) => {
    // spawn ASYNCHRONE : le serveur mock vit dans ce processus (spawnSync le gèlerait).
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/replay-nightly.mjs",
        "--backfill",
        "3",
        "--index-url",
        `${base}${extra.includes("--index-502") ? "/index502" : "/index"}`,
        "--api-base",
        `${base}/api?code=`,
        "--ingest-url",
        `${base}/ingest`,
        "--state",
        statePath(),
        "--context",
        CONTEXT_PATH,
        "--no-site-report",
        "--no-indexnow",
        ...extra.filter((a) => a !== "--index-502"),
      ],
      // REPLAY_DISK_MAX_PCT=100 : la garde disque (> 90 % → backfill sauté) ne doit pas
      // dépendre du remplissage réel de la machine (faux échecs 17/12, disque 88-99 %).
      { env: { ...process.env, INGEST_SECRET: "test-secret", REPLAY_MIN_DELAY_MS: "0", REPLAY_DISK_MAX_PCT: "100" } },
    );
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
    child.stderr.resume();
    const status = await new Promise<number | null>((r) => child.on("close", r));
    const report = JSON.parse(stdout.slice(stdout.lastIndexOf("\n{\n") + 1));
    return { status, report, state: JSON.parse(readFileSync(statePath(), "utf8")) };
  };

  it("parse KO → fin de file (la tête avance), clos parse-failed au 3e échec", async () => {
    writeFileSync(
      statePath(),
      JSON.stringify({ etag: '"e1"', codes: {}, pending: [...BAD, GOOD, ...OTHERS] }),
    );
    // Run 1 : BAD01, BAD02 échouent (1/3) → fin de file ; GOOD ingéré.
    let r = await run();
    expect(r.status).toBe(0);
    expect(r.report.parseRequeued).toBe(2);
    expect(r.report.ingest.created).toBe(1);
    expect(r.state.pending).toEqual([...OTHERS, ...BAD]);
    expect(r.state.parseAttempts).toEqual({ [BAD[0]]: 1, [BAD[1]]: 1 });

    // Run 2 : la tête = OTHERS (ingérés), BAD non retentés ce run.
    apiHits = [];
    r = await run();
    expect(apiHits).toEqual(OTHERS);
    expect(r.state.pending).toEqual(BAD);

    // Run 3 : 2e échec → encore requeue ; run 4 : 3e échec → clos.
    r = await run();
    expect(r.state.parseAttempts).toEqual({ [BAD[0]]: 2, [BAD[1]]: 2 });
    r = await run();
    expect(r.status).toBe(0);
    expect(r.report.parseFailedClosed).toBe(2);
    expect(r.state.pending).toEqual([]);
    expect(r.state.parseAttempts).toEqual({});
    expect(Object.keys(r.state.parseFailed).sort()).toEqual(BAD);
    expect(r.state.codes[BAD[0]]).toBe(1);
  }, 120_000);

  it("--index-ttl : l'index n'est redemandé qu'après le TTL", async () => {
    writeFileSync(statePath(), JSON.stringify({ etag: '"e1"', codes: {}, pending: [] }));
    indexHits = 0;
    let r = await run(["--index-ttl", "15"]);
    expect(indexHits).toBe(1);
    expect(r.report.index.skippedTtl).toBe(false);
    r = await run(["--index-ttl", "15"]);
    expect(indexHits).toBe(1);
    expect(r.report.index.skippedTtl).toBe(true);
    // Dernier GET il y a 14 min 30 s : dans la tolérance de 60 s → redemandé.
    const s = JSON.parse(readFileSync(statePath(), "utf8"));
    s.indexCheckedAt = new Date(Date.now() - 14.5 * 60_000).toISOString();
    writeFileSync(statePath(), JSON.stringify(s));
    r = await run(["--index-ttl", "15"]);
    expect(indexHits).toBe(2);
    // Sans --index-ttl : comportement historique (index à chaque run).
    await run();
    expect(indexHits).toBe(3);
  }, 120_000);

  it("index en 5xx : erreur signalée mais la file pending est traitée", async () => {
    writeFileSync(statePath(), JSON.stringify({ etag: '"e1"', codes: {}, pending: [GOOD] }));
    indexHits = 0;
    let r = await run(["--index-502", "--index-ttl", "15"]);
    expect(r.status).toBe(1);
    expect(r.report.errors.join(" ")).toMatch(/HTTP 502/);
    expect(r.report.ingest.created).toBe(1);
    expect(r.state.pending).toEqual([]);
    expect(typeof r.state.indexCheckedAt).toBe("string");
    // Retenté seulement après le TTL (pas à chaque run */5).
    r = await run(["--index-502", "--index-ttl", "15"]);
    expect(indexHits).toBe(1);
    expect(r.report.index.skippedTtl).toBe(true);
  }, 120_000);
});

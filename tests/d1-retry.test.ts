import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { classify503, DEFAULT_BACKOFF_MS, parseBackoff, sendWithBackoff } from "../scripts/lib/site-retry.mjs";

const BUSY = JSON.stringify({ error: "Temporary failure." });
const KILL = JSON.stringify({ error: "Ingest disabled: INGEST_SECRET missing." });

/** Réponses successives simulées du site ; compte les envois. */
function fakeSite(...replies: Array<[number, string]>) {
  let calls = 0;
  const send = async () => {
    const [status, body] = replies[Math.min(calls, replies.length - 1)];
    calls += 1;
    return new Response(body, { status });
  };
  return { send, calls: () => calls };
}

describe("site-retry (backfill-digest-v4 : 503 passager vs configuration)", () => {
  it("classe le kill-switch en configuration, le reste en passager", () => {
    expect(classify503(KILL)).toBe("config");
    expect(classify503(BUSY)).toBe("transient");
    expect(classify503("")).toBe("transient");
  });

  it("backoff 5/15/60 s par défaut, surchargeable, entrée invalide → défaut", () => {
    expect(DEFAULT_BACKOFF_MS).toEqual([5_000, 15_000, 60_000]);
    expect(parseBackoff("0,10")).toEqual([0, 10]);
    expect(parseBackoff("a,b")).toEqual(DEFAULT_BACKOFF_MS);
    expect(parseBackoff(undefined)).toEqual(DEFAULT_BACKOFF_MS);
  });

  it("503 BUSY puis 200 : réessaie avec les délais prévus et réussit", async () => {
    const site = fakeSite([503, BUSY], [503, BUSY], [200, "{}"]);
    const waits: number[] = [];
    const r = await sendWithBackoff(site.send, { sleep: async (ms) => void waits.push(ms) });
    expect(r).toMatchObject({ status: 200, attempts: 3, busy: false, config: false });
    expect(waits).toEqual([5_000, 15_000]);
  });

  it("503 BUSY persistant : 1 essai + 3 reprises, puis busy (pas d'arrêt configuration)", async () => {
    const site = fakeSite([503, BUSY]);
    const waits: number[] = [];
    const r = await sendWithBackoff(site.send, { sleep: async (ms) => void waits.push(ms) });
    expect(r).toMatchObject({ status: 503, attempts: 4, busy: true, config: false });
    expect(site.calls()).toBe(4);
    expect(waits).toEqual([5_000, 15_000, 60_000]);
  });

  it("503 kill-switch : aucun nouvel essai, config", async () => {
    const site = fakeSite([503, KILL]);
    const r = await sendWithBackoff(site.send, { sleep: async () => {} });
    expect(r).toMatchObject({ status: 503, attempts: 1, busy: false, config: true });
  });

  it("autres statuts (200/409/500) : rendus tels quels sans nouvel essai", async () => {
    for (const status of [200, 409, 500]) {
      const site = fakeSite([status, "{}"]);
      const r = await sendWithBackoff(site.send, { sleep: async () => {} });
      expect(r).toMatchObject({ status, attempts: 1, busy: false });
    }
  });
});

describe("deploy/vps/lib-d1-retry.sh (apply-NNNN.sh)", () => {
  const LIB = resolve(__dirname, "../deploy/vps/lib-d1-retry.sh");
  const dir = mkdtempSync(join(tmpdir(), "d1-retry-test-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** Commande factice : échoue (stderr = $msg) tant que le compteur < $fails. */
  const run = (fails: number, msg: string) =>
    spawnSync(
      "bash",
      [
        "-c",
        `set -euo pipefail; . "$1"; n=0
         fake() { n=$((n+1)); if [ "$n" -le ${fails} ]; then echo "${msg}" >&2; return 7; fi; echo "ok:$n"; }
         d1_retry fake; echo "rc=$?"`,
        "_",
        LIB,
      ],
      { encoding: "utf8", env: { ...process.env, D1_RETRY_DELAYS: "0 0 0" }, cwd: dir },
    );

  it("SQLITE_BUSY puis succès : réessaie, stdout = seule sortie réussie", () => {
    const r = run(2, "SQLITE_BUSY: database is locked");
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("ok:3\nrc=0\n");
    expect(r.stderr.match(/nouvel essai/g)).toHaveLength(2);
  });

  it("SQLITE_BUSY persistant : 4 essais puis code d'origine", () => {
    const r = run(9, "database is locked");
    expect(r.status).toBe(7);
    expect(r.stderr.match(/nouvel essai/g)).toHaveLength(3);
    expect(r.stderr).toContain("database is locked");
  });

  it("autre erreur : aucun nouvel essai, code et message d'origine", () => {
    const r = run(1, "no such table: foo");
    expect(r.status).toBe(7);
    expect(r.stderr).not.toContain("nouvel essai");
    expect(r.stderr).toContain("no such table: foo");
  });
});

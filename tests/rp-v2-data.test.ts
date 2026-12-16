import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canonicalReplayHref,
  deriveReplayState,
  guessBenchKey,
  loadReplayView,
  peekBenchmarks,
  type ReplayResult,
} from "@/components/replay-v2/data";
import type { MatchSheet } from "@/components/replay-v2/model";

// Revue M8 — C1 (URL réécrite vers l'ancien code), P3 (contexte en
// parallèle de l'API), P4 (benchmarks lancés dès la réponse API, fiche
// rendue une fois les deux tenues, attente bornée).

const A = "ZoGZhtFPewj";
const B = "JUqOV1ljGxg";
const sheetOf = (code: string) => ({ code, mode: "big", season: "2026-11", players: [] }) as unknown as MatchSheet;
const ready = (code: string, attempt = 0): ReplayResult => ({ code, attempt, out: sheetOf(code) });

describe("C1 — état dérivé du code demandé", () => {
  it("reproduction : fiche A prête, saisie de B → « en chargement B », jamais ready/A", () => {
    // Ancien comportement : l'état restait ready/A pendant le rendu qui suit
    // la saisie, et l'effet « code canonique » faisait replaceState(A).
    const s = deriveReplayState(B, ready(A), 0);
    expect(s).toEqual({ status: "loading", code: B });
    expect(canonicalReplayHref(s, { code: B, player: null })).toBeNull();
  });

  it("même un état périmé ready/A ne réécrit pas l'URL d'une route B (garde explicite)", () => {
    const stale = { status: "ready", code: A, sheet: sheetOf(A) } as const;
    expect(canonicalReplayHref(stale, { code: B, player: null })).toBeNull();
    expect(canonicalReplayHref(stale, { code: B, player: "kaktus" })).toBeNull();
  });

  it("code canonique reporté seulement pour le MÊME code (préfixe rep-, badge de mode)", () => {
    const s = deriveReplayState(`rep-${A}`, ready(A), 0);
    expect(s.status).toBe("ready");
    expect(canonicalReplayHref(s, { code: `rep-${A}`, player: "[TIR] kaktus183" })).toBe(
      `/replay/${A}?p=%5BTIR%5D+kaktus183`, // URL propre (SEO 16/12)
    );
    expect(canonicalReplayHref(deriveReplayState(`${A}6v6`, ready(A), 0), { code: `${A}6v6`, player: null })).toBe(
      `/replay/${A}`,
    );
    // Déjà canonique : rien à réécrire.
    expect(canonicalReplayHref(deriveReplayState(A, ready(A), 0), { code: A, player: null })).toBeNull();
  });

  it("idle / code invalide / nouvelle tentative = chargement", () => {
    expect(deriveReplayState(null, ready(A), 0)).toEqual({ status: "idle" });
    expect(deriveReplayState("pas-un-code", null, 0)).toMatchObject({
      status: "error",
      error: { key: "replay.ui.errors.invalidCode" },
    });
    const failed: ReplayResult = { code: A, attempt: 0, out: { key: "replay.ui.errors.network" } };
    expect(deriveReplayState(A, failed, 0)).toMatchObject({ status: "error", code: A });
    expect(deriveReplayState(A, failed, 1)).toEqual({ status: "loading", code: A });
  });
});

describe("guessBenchKey — mode/saison lisibles avant le parse", () => {
  it("équipes sans joueur (neutres) ignorées ; 2v2 → big ; 1v1 → solo ; saison UTC", () => {
    const start = Date.UTC(2026, 10, 30, 23, 0) / 1000;
    // Forme réelle : équipes 0/1 neutres, joueurs = bitsets de factions.
    const teams = [[0], [1], [2, 3], [4, 5]];
    expect(guessBenchKey({ error: 0, data: { start, initData: { teams, players: [4, 8, 16, 32] } } })).toEqual({
      mode: "big",
      season: "2026-11",
    });
    const duel = { teams: [[0], [1], [2], [3]], players: [4, 8] };
    expect(guessBenchKey({ error: 0, data: { start, initData: duel } }).mode).toBe("solo");
    expect(guessBenchKey({ error: 0, data: {} })).toEqual({ mode: "solo", season: "all" });
  });
});

// Chaîne complète sur fixture réelle (VPS ; skip ailleurs, comme
// rp-v2-model.test.ts).
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const FIXTURE = "Jd894wx6so9";
const hasFixture = existsSync(CONTEXT_PATH) && existsSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`);
const real = hasFixture ? describe : describe.skip;

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const jsonRes = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

real("loadReplayView — parallélisme (P3) et rendu unique (P4)", () => {
  const contextJson = hasFixture ? JSON.parse(readFileSync(CONTEXT_PATH, "utf8")) : null;
  const replayJson = hasFixture ? JSON.parse(readFileSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`, "utf8")) : null;
  const benchBody = { mode: "big", season: "x", metrics: { rating: { n: 50, p10: 1, p25: 2, p50: 3, p75: 4, p90: 5 } } };

  it("contexte demandé AVANT la réponse API ; benchmarks lancés dès la réponse API et tenus au premier rendu", async () => {
    const log: string[] = [];
    const api = deferred<Response>();
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://games-api.warselect.io/")) {
        log.push("api");
        return api.promise;
      }
      if (url.endsWith("/context.json")) {
        log.push("context");
        return jsonRes(contextJson);
      }
      if (url.endsWith("/legacy-ids.json")) {
        log.push("legacy");
        return jsonRes({ units: {} });
      }
      if (url.startsWith("/api/replay/benchmarks")) {
        log.push(`bench:${new URL(url, "http://x").searchParams.get("mode")}`);
        return jsonRes(benchBody);
      }
      log.push(`autre:${url}`);
      return new Response("", { status: 404 });
    }) as typeof fetch;

    const view = loadReplayView(FIXTURE, fetchImpl, 5_000);
    await new Promise((r) => setTimeout(r, 10));
    // P3 : contexte et ids legacy déjà en vol alors que l'API n'a pas répondu.
    expect(log).toContain("context");
    expect(log).toContain("legacy");
    expect(log).toContain("api");
    expect(log.some((l) => l.startsWith("bench"))).toBe(false);
    api.resolve(jsonRes(replayJson));
    const out = (await view) as MatchSheet;
    expect("key" in out).toBe(false);
    // P4 : benchmarks demandés une seule fois (clé devinée = clé réelle) et
    // déjà en cache quand la fiche est rendue → aucun second rendu.
    expect(log.filter((l) => l.startsWith("bench"))).toEqual([`bench:${out.mode}`]);
    expect(peekBenchmarks(out.mode, out.season)).toMatchObject({ metrics: benchBody.metrics });
  });

  it("benchmarks lents : la fiche n'attend pas au-delà du délai borné", async () => {
    const never = new Promise<Response>(() => {});
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/replay/benchmarks")) return never;
      if (url.endsWith("/context.json")) return jsonRes(contextJson);
      return jsonRes({ ...replayJson, data: { ...replayJson.data, start: Date.UTC(2020, 0, 5) / 1000 } });
    }) as typeof fetch;
    const t0 = Date.now();
    // Code distinct : pas de cache de fiche ni de benchmarks partagé.
    const out = (await loadReplayView("Zz894wx6so9", fetchImpl, 80)) as MatchSheet;
    expect("key" in out).toBe(false);
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(peekBenchmarks(out.mode, out.season)).toBeUndefined();
  });
});

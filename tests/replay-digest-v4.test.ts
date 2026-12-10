import { describe, expect, it, vi } from "vitest";

// Refonte M0 (05/12/2026) — digest v4 : champs additifs optionnels
// (rf/rw/ri, c, b, rs, am, rt) + version `v`. Contrat de récolte : un digest
// v3 (production actuelle du récolteur cron) DOIT continuer à passer à
// l'identique ; un champ v4 invalide est ignoré, jamais bloquant.

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn() }));

import { cleanDigest } from "@/lib/replay-stats";
import {
  DIGEST_V4_BOUNDS,
  DIGEST_V4_FIELDS,
  DIGEST_VERSION,
  type ReplayDigest,
} from "@/lib/replay/digest";

/** Digest v3 réel (forme produite par buildReplayDigest avant M0). */
const digestV3: ReplayDigest = {
  startedAt: 1793394040,
  durationS: 3356,
  region: "europe",
  mapCode: null,
  players: [
    { n: "Vzgo", w: 0, m: 0, k: 791, l: 477, r: 138, s: 26, bn: 2, ln: 2, la: 1, md: ["deserter"] },
    { n: "dbat", w: 1, m: 1, k: 490, l: 244, r: 201, s: 84, bn: 3, ln: 13, la: 59, md: ["champion", "farmer"] },
  ],
  units: [["WarSelection/1/worker", 493]],
  unitsByAge: [["Vzgo", [["stone", "WarSelection/1/pathfinder", 12]]]],
  ageReach: [["Vzgo", [[1, 794_000]]]],
};

describe("cleanDigest — rétrocompatibilité v3 (OBLIGATOIRE, contrat de récolte)", () => {
  it("un digest v3 ressort strictement identique (aucun champ ajouté)", () => {
    const out = cleanDigest(JSON.parse(JSON.stringify(digestV3)));
    expect(out).toEqual(digestV3);
    expect(out!.v).toBeUndefined();
    for (const p of out!.players) for (const f of DIGEST_V4_FIELDS) expect(p[f]).toBeUndefined();
  });

  it("un digest v1 minimal (k/l seuls) passe toujours", () => {
    const out = cleanDigest({ startedAt: null, durationS: 60, players: [{ n: "a", w: 1, m: 0, k: 1, l: 0 }] });
    expect(out!.players).toEqual([{ n: "a", w: 1, m: 0, k: 1, l: 0 }]);
  });

  it("idempotent : cleanDigest(cleanDigest(v3)) === cleanDigest(v3)", () => {
    const once = cleanDigest(digestV3);
    expect(cleanDigest(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});

describe("cleanDigest — champs v4", () => {
  const v4 = {
    ...digestV3,
    v: DIGEST_VERSION,
    players: digestV3.players.map((p, i) => ({
      ...p,
      rf: 18_420 + i,
      rw: 9_100,
      ri: 4_400,
      c: 212,
      b: 37,
      rs: 41,
      am: 96,
      rt: 74,
    })),
  };

  it("conserve tous les champs v4 valides et la version", () => {
    const out = cleanDigest(JSON.parse(JSON.stringify(v4)))!;
    expect(out.v).toBe(DIGEST_VERSION); // 5 depuis le 10/12/2026 (schéma v4 inchangé)
    expect(out.players[0]).toMatchObject({ rf: 18_420, rw: 9_100, ri: 4_400, c: 212, b: 37, rs: 41, am: 96, rt: 74 });
    expect(out.players[1].rf).toBe(18_421);
    // les champs v3 sont intacts
    expect(out.players[1]).toMatchObject({ r: 201, s: 84, md: ["champion", "farmer"] });
  });

  it("v4 partiel : seuls les champs présents ressortent", () => {
    const out = cleanDigest({ ...digestV3, players: [{ n: "x", w: 0, m: 0, k: 0, l: 0, rt: 50 }] })!;
    expect(out.players[0]).toEqual({ n: "x", w: 0, m: 0, k: 0, l: 0, rt: 50 });
  });

  it("bornes : valeurs limites acceptées, hors bornes / non entières / non numériques ignorées", () => {
    for (const f of DIGEST_V4_FIELDS) {
      const [min, max] = DIGEST_V4_BOUNDS[f];
      const ok = (val: unknown) =>
        cleanDigest({ ...digestV3, players: [{ n: "x", w: 0, m: 0, k: 0, l: 0, [f]: val }] })!.players[0][f];
      expect(ok(min)).toBe(min);
      expect(ok(max)).toBe(max);
      expect(ok(max + 1)).toBeUndefined();
      expect(ok(min - 1)).toBeUndefined();
      expect(ok(1.5)).toBeUndefined();
      expect(ok("abc")).toBeUndefined();
      expect(ok(null)).toBeUndefined();
    }
  });

  it("un champ v4 invalide ne fait JAMAIS échouer la validation (pas de throw)", () => {
    expect(() =>
      cleanDigest({ ...digestV3, players: [{ n: "x", w: 0, m: 0, k: 0, l: 0, rt: 9999, rf: {}, c: [] }] }),
    ).not.toThrow();
  });

  it("version : entier 1–99 conservé, sinon ignoré", () => {
    expect(cleanDigest({ ...digestV3, v: 4 })!.v).toBe(4);
    expect(cleanDigest({ ...digestV3, v: 0 })!.v).toBeUndefined();
    expect(cleanDigest({ ...digestV3, v: 100 })!.v).toBeUndefined();
    expect(cleanDigest({ ...digestV3, v: "4.0x" })!.v).toBe(4); // parseInt historique (boundedInt)
    expect(cleanDigest({ ...digestV3, v: 4.5 })!.v).toBeUndefined();
  });

  it("note rt bornée 0–100 (note ×10)", () => {
    expect(DIGEST_V4_BOUNDS.rt).toEqual([0, 100]);
  });
});

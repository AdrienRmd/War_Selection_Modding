import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PENDING_KEY,
  knownVote,
  pendingFor,
  readPending,
  reconcilePending,
  rememberVote,
  resetVoteMemory,
  sendVote,
  subscribeVote,
  writePending,
  type VoteStorage,
} from "@/lib/vote-sync";

// Anomalie 1 (12/12/2026) — « le vote se perd au changement de catégorie ».
// Cause confirmée : les filtres (collection /maps, /mods) démontent les
// cartes masquées ; au retour le VoteButton remontait avec les props SSR
// d'origine. Correctif : mémoire de page partagée + keepalive + filet
// localStorage `atlas.votes.pending`.

function memStorage(): VoteStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => resetVoteMemory());

describe("mémoire de page — le remontage reprend l'état réel", () => {
  it("rememberVote → knownVote, et prévient les autres instances de la même cible", () => {
    const seen: unknown[] = [];
    const off = subscribeVote("map", "m1", (s) => seen.push(s));
    const other = vi.fn();
    subscribeVote("map", "m2", other);
    rememberVote("map", "m1", { voted: true, count: 4 });
    expect(knownVote("map", "m1")).toEqual({ voted: true, count: 4 });
    expect(seen).toEqual([{ voted: true, count: 4 }]);
    expect(other).not.toHaveBeenCalled();
    off();
    rememberVote("map", "m1", { voted: false, count: 3 });
    expect(seen).toHaveLength(1);
  });

  it("le composant lit la mémoire à l'initialisation (useState), pas seulement les props", () => {
    const src = readFileSync(join(process.cwd(), "components/vote-button.tsx"), "utf8");
    expect(src).toMatch(/useState\(\(\) => knownVote\(type, id\)\?\.count \?\? initialCount\)/);
    expect(src).toMatch(/useState\(\(\) => knownVote\(type, id\)\?\.voted \?\? initialVoted\)/);
    // L'optimiste est mémorisé AVANT la requête (remontage pendant le vol).
    expect(src.indexOf("rememberVote(type, id, { voted: next")).toBeLessThan(
      src.indexOf("await sendVote(type, id, next)"),
    );
  });
});

describe("sendVote — keepalive + filet localStorage", () => {
  it("écrit le filet AVANT la requête, keepalive, purge au succès ; état serveur mémorisé", async () => {
    const storage = memStorage();
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      expect(pendingFor(storage, "creator", "c 1")).toEqual({ type: "creator", id: "c 1", next: true });
      expect(url).toBe("/api/votes/creator/c%201");
      expect(init).toMatchObject({ method: "PUT", keepalive: true });
      return json(200, { voted: true, count: 7 });
    });
    const out = await sendVote("creator", "c 1", true, { storage, fetcher });
    expect(out).toEqual({ kind: "ok", state: { voted: true, count: 7 } });
    expect(storage.data.has(PENDING_KEY)).toBe(false);
    expect(knownVote("creator", "c 1")).toEqual({ voted: true, count: 7 });
  });

  it("retrait = DELETE keepalive", async () => {
    const storage = memStorage();
    const fetcher = vi.fn(async () => json(200, { voted: false, count: 0 }));
    await sendVote("mod", "x", false, { storage, fetcher });
    expect(fetcher).toHaveBeenCalledWith("/api/votes/mod/x", { method: "DELETE", keepalive: true });
  });

  it("erreurs définitives (401 → signin, 403 own, 429, 404) : filet purgé", async () => {
    for (const [status, kind] of [
      [401, "signin"],
      [403, "error"],
      [429, "error"],
      [404, "error"],
    ] as const) {
      const storage = memStorage();
      const out = await sendVote("map", "m", true, {
        storage,
        fetcher: async () => json(status, { error: "x" }),
      });
      expect(out.kind).toBe(kind);
      if (out.kind === "error") expect(out.status).toBe(status);
      expect(readPending(storage)).toEqual([]);
    }
  });

  it("panne réseau page visible : erreur, filet purgé (l'UI annule l'optimiste)", async () => {
    const storage = memStorage();
    const out = await sendVote("map", "m", true, {
      storage,
      fetcher: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(out).toEqual({ kind: "error", status: 0 });
    expect(readPending(storage)).toEqual([]);
  });

  it("requête coupée par le départ de la page (AbortError) : filet CONSERVÉ", async () => {
    const storage = memStorage();
    const out = await sendVote("map", "m", true, {
      storage,
      fetcher: async () => {
        throw new DOMException("aborted", "AbortError");
      },
    });
    expect(out).toEqual({ kind: "interrupted" });
    expect(readPending(storage)).toEqual([{ type: "map", id: "m", next: true }]);
  });

  it("une entrée par cible (dernière intention), JSON corrompu ou entrée invalide ignorés", () => {
    const storage = memStorage();
    writePending(storage, { type: "map", id: "a", next: true });
    writePending(storage, { type: "mod", id: "a", next: true });
    writePending(storage, { type: "map", id: "a", next: false });
    expect(readPending(storage)).toEqual([
      { type: "mod", id: "a", next: true },
      { type: "map", id: "a", next: false },
    ]);
    storage.setItem(PENDING_KEY, "{oops");
    expect(readPending(storage)).toEqual([]);
    storage.setItem(PENDING_KEY, JSON.stringify([{ type: "user", id: "a", next: true }, null]));
    expect(readPending(storage)).toEqual([]);
    expect(readPending(null)).toEqual([]);
  });
});

describe("reconcilePending — rejeu silencieux au montage", () => {
  it("rien en attente → aucune requête", async () => {
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", false, { storage: memStorage(), fetcher })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("le rendu serveur reflète déjà l'intention → purge sans requête", async () => {
    const storage = memStorage();
    writePending(storage, { type: "map", id: "m", next: true });
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", true, { storage, fetcher })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(readPending(storage)).toEqual([]);
  });

  it("intention non reflétée → rejouée UNE fois même avec plusieurs boutons, puis purgée", async () => {
    const storage = memStorage();
    writePending(storage, { type: "map", id: "m", next: true });
    writePending(storage, { type: "mod", id: "z", next: false });
    const fetcher = vi.fn(async () => json(200, { voted: true, count: 2 }));
    const [a, b] = await Promise.all([
      reconcilePending("map", "m", false, { storage, fetcher }),
      reconcilePending("map", "m", false, { storage, fetcher }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("/api/votes/map/m", { method: "PUT", keepalive: true });
    expect(a).toEqual({ kind: "ok", state: { voted: true, count: 2 } });
    expect(b).toBe(a);
    // Seule la cible rejouée est purgée.
    expect(readPending(storage)).toEqual([{ type: "mod", id: "z", next: false }]);
    expect(knownVote("map", "m")).toEqual({ voted: true, count: 2 });
  });

  it("rejeu en erreur définitive (ex. 403 own) → purgé, jamais de boucle", async () => {
    const storage = memStorage();
    writePending(storage, { type: "map", id: "m", next: true });
    const fetcher = vi.fn(async () => json(403, { error: "self" }));
    const out = await reconcilePending("map", "m", false, { storage, fetcher });
    expect(out).toEqual({ kind: "error", status: 403 });
    expect(readPending(storage)).toEqual([]);
    expect(await reconcilePending("map", "m", false, { storage, fetcher })).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

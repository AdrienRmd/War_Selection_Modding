import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PENDING_KEY,
  PENDING_TTL_MS,
  VIEWER_ATTR,
  clearPending,
  prunePending,
  replayInFlight,
  viewerTag,
  knownVote,
  pendingFor,
  readPending,
  reconcilePending,
  rememberVote,
  resetVoteMemory,
  sendVote,
  subscribeVote,
  writePending,
  type PendingVote,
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

// Lecteur A (empreinte du header) et horloge figée.
const A = viewerTag("user-a");
const B = viewerTag("user-b");
const T0 = 1_765_500_000_000;
const now = () => T0;
const entry = (over: Partial<PendingVote> = {}): PendingVote => ({
  type: "map",
  id: "m",
  next: true,
  uid: A,
  at: T0,
  ...over,
});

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
      expect(pendingFor(storage, "creator", "c 1", A, T0)).toEqual({
        type: "creator",
        id: "c 1",
        next: true,
        uid: A,
        at: T0,
      });
      expect(url).toBe("/api/votes/creator/c%201");
      expect(init).toMatchObject({ method: "PUT", keepalive: true });
      return json(200, { voted: true, count: 7 });
    });
    const out = await sendVote("creator", "c 1", true, { storage, fetcher, viewer: A, now });
    expect(out).toEqual({ kind: "ok", state: { voted: true, count: 7 } });
    expect(storage.data.has(PENDING_KEY)).toBe(false);
    expect(knownVote("creator", "c 1")).toEqual({ voted: true, count: 7 });
  });

  it("retrait = DELETE keepalive", async () => {
    const storage = memStorage();
    const fetcher = vi.fn(async () => json(200, { voted: false, count: 0 }));
    await sendVote("mod", "x", false, { storage, fetcher, viewer: A, now });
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
        viewer: A,
        now,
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
      viewer: A,
      now,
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
      viewer: A,
      now,
      fetcher: async () => {
        throw new DOMException("aborted", "AbortError");
      },
    });
    expect(out).toEqual({ kind: "interrupted" });
    expect(readPending(storage)).toEqual([entry()]);
  });

  it("une entrée par cible (dernière intention), JSON corrompu ou entrée invalide ignorés", () => {
    const storage = memStorage();
    writePending(storage, entry({ id: "a" }));
    writePending(storage, entry({ type: "mod", id: "a" }));
    writePending(storage, entry({ id: "a", next: false }));
    expect(readPending(storage)).toEqual([
      entry({ type: "mod", id: "a" }),
      entry({ id: "a", next: false }),
    ]);
    storage.setItem(PENDING_KEY, "{oops");
    expect(readPending(storage)).toEqual([]);
    storage.setItem(
      PENDING_KEY,
      JSON.stringify([
        { ...entry(), type: "user" },
        null,
        // ancien format (avant R1) : sans uid ni date → ignoré
        { type: "map", id: "a", next: true },
      ]),
    );
    expect(readPending(storage)).toEqual([]);
    expect(readPending(null)).toEqual([]);
  });
});

describe("reconcilePending — rejeu silencieux au montage", () => {
  it("rien en attente → aucune requête", async () => {
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", false, { storage: memStorage(), fetcher, viewer: A, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("le rendu serveur reflète déjà l'intention → purge sans requête", async () => {
    const storage = memStorage();
    writePending(storage, entry());
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", true, { storage, fetcher, viewer: A, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(readPending(storage)).toEqual([]);
  });

  it("intention non reflétée → rejouée UNE fois même avec plusieurs boutons, puis purgée", async () => {
    const storage = memStorage();
    writePending(storage, entry());
    writePending(storage, entry({ type: "mod", id: "z", next: false }));
    const fetcher = vi.fn(async () => json(200, { voted: true, count: 2 }));
    const [a, b] = await Promise.all([
      reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now }),
      reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("/api/votes/map/m", { method: "PUT", keepalive: true });
    expect(a).toEqual({ kind: "ok", state: { voted: true, count: 2 } });
    expect(b).toBe(a);
    // Seule la cible rejouée est purgée.
    expect(readPending(storage)).toEqual([entry({ type: "mod", id: "z", next: false })]);
    expect(knownVote("map", "m")).toEqual({ voted: true, count: 2 });
  });

  it("rejeu en erreur définitive (ex. 403 own) → purgé, jamais de boucle", async () => {
    const storage = memStorage();
    writePending(storage, entry());
    const fetcher = vi.fn(async () => json(403, { error: "self" }));
    const out = await reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now });
    expect(out).toEqual({ kind: "error", status: 403 });
    expect(readPending(storage)).toEqual([]);
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now })).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("revue R1 — filet lié au compte et borné dans le temps", () => {
  it("empreinte : stable, distincte par compte, jamais l'id brut", () => {
    expect(viewerTag("user-a")).toBe(A);
    expect(A).not.toBe(B);
    expect(A).toMatch(/^v[0-9a-f]{8}$/);
    expect(A).not.toContain("user-a");
    expect(VIEWER_ATTR).toBe("data-atlas-viewer");
  });

  it("navigateur partagé : l'entrée d'un AUTRE compte est ignorée (aucune requête, jamais au nom de B)", async () => {
    const storage = memStorage();
    writePending(storage, entry({ uid: A }));
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: B, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    // Conservée pour A (non périmée) — elle expirera par TTL.
    expect(readPending(storage)).toEqual([entry()]);
  });

  it("anonyme (pas d'empreinte) : ni rejeu, ni filet écrit", async () => {
    const storage = memStorage();
    writePending(storage, entry());
    const fetcher = vi.fn(async () => json(200, { voted: true, count: 1 }));
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: null, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    const s2 = memStorage();
    await sendVote("map", "x", true, {
      storage: s2,
      viewer: null,
      now,
      fetcher: async () => {
        throw new DOMException("aborted", "AbortError");
      },
    });
    expect(s2.data.has(PENDING_KEY)).toBe(false);
  });

  it("TTL expiré : purgé, JAMAIS rejoué (tous comptes)", async () => {
    const storage = memStorage();
    writePending(storage, entry({ at: T0 - PENDING_TTL_MS - 1 }));
    writePending(storage, entry({ id: "b", uid: B, at: T0 - PENDING_TTL_MS - 1 }));
    writePending(storage, entry({ id: "fresh", at: T0 - 1000 }));
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(readPending(storage)).toEqual([entry({ id: "fresh", at: T0 - 1000 })]);
  });

  it("vote retiré ailleurs : au retour après le délai, le vote ne ressuscite pas", async () => {
    // A vote ici puis quitte la page avant la réponse : filet next=true.
    const storage = memStorage();
    await sendVote("map", "m", true, {
      storage,
      viewer: A,
      now,
      fetcher: async () => {
        throw new DOMException("aborted", "AbortError");
      },
    });
    expect(readPending(storage)).toHaveLength(1);
    // Retiré depuis un autre appareil ; retour ici 11 min plus tard : le
    // SSR dit voted=false — aucune requête PUT, entrée purgée.
    const fetcher = vi.fn();
    const later = () => T0 + 11 * 60 * 1000;
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now: later })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(readPending(storage)).toEqual([]);
  });

  it("entrée datée dans le futur (horloge faussée) : ignorée", async () => {
    const storage = memStorage();
    writePending(storage, entry({ at: T0 + 10 * 60 * 1000 }));
    const fetcher = vi.fn();
    expect(await reconcilePending("map", "m", false, { storage, fetcher, viewer: A, now })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("prunePending : ancien format sans uid purgé du stockage", () => {
    const storage = memStorage();
    storage.setItem(PENDING_KEY, JSON.stringify([{ type: "map", id: "a", next: true }, entry()]));
    prunePending(storage, T0);
    expect(JSON.parse(storage.getItem(PENDING_KEY) ?? "[]")).toEqual([entry()]);
  });
});

describe("revue R2/R4 — compare-and-clear, bouton en attente du rejeu", () => {
  it("la réponse d'une requête ancienne ne purge pas l'intention plus récente", async () => {
    const storage = memStorage();
    let release!: (r: Response) => void;
    const slow = sendVote("map", "m", true, {
      storage,
      viewer: A,
      now: () => T0,
      fetcher: () => new Promise<Response>((r) => (release = r)),
    });
    // Autre onglet : DELETE plus récent, interrompu (filet next=false).
    writePending(storage, entry({ next: false, at: T0 + 500 }));
    release(json(200, { voted: true, count: 1 }));
    await slow;
    expect(readPending(storage)).toEqual([entry({ next: false, at: T0 + 500 })]);
    // Purge à jeton : seul le jeton courant efface.
    clearPending(storage, "map", "m", T0);
    expect(readPending(storage)).toHaveLength(1);
    clearPending(storage, "map", "m", T0 + 500);
    expect(readPending(storage)).toEqual([]);
  });

  it("replayInFlight expose le rejeu en cours (le bouton l'attend) puis se libère", async () => {
    const storage = memStorage();
    writePending(storage, entry());
    let release!: (r: Response) => void;
    const run = reconcilePending("map", "m", false, {
      storage,
      viewer: A,
      now,
      fetcher: () => new Promise<Response>((r) => (release = r)),
    });
    expect(replayInFlight("map", "m")).toBe(run);
    release(json(200, { voted: true, count: 1 }));
    await run;
    expect(replayInFlight("map", "m")).toBeUndefined();
    const src = readFileSync(join(process.cwd(), "components/vote-button.tsx"), "utf8");
    expect(src).toMatch(/const replay = replayInFlight\(type, id\);\s*if \(replay\) \{\s*setBusy\(true\)/);
  });

  it("panne réseau onglet masqué = erreur (R3), filet purgé", async () => {
    const storage = memStorage();
    const out = await sendVote("map", "m", true, {
      storage,
      viewer: A,
      now,
      fetcher: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(out).toEqual({ kind: "error", status: 0 });
    expect(readPending(storage)).toEqual([]);
  });
});

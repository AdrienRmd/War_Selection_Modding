import { describe, expect, it } from "vitest";
import { createSwrCache } from "@/lib/swr-cache";

// m35-latence (18/12/2026) : cache stale-while-revalidate + singleflight.
// Contrat : un visiteur n'attend JAMAIS une reconstruction quand une valeur
// (même périmée) existe ; une seule reconstruction simultanée ; échec →
// dernière valeur conservée, retry espacé ; démarrage à froid partagé.

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function harness(ttlMs = 1000, retryMs?: number) {
  const clock = { t: 0 };
  const pending: Array<ReturnType<typeof deferred<number>>> = [];
  const scheduled: Promise<unknown>[] = [];
  const cache = createSwrCache<number>({
    ttlMs,
    retryMs,
    now: () => clock.t,
    schedule: (p) => scheduled.push(p),
    load: () => {
      const d = deferred<number>();
      pending.push(d);
      return d.promise;
    },
  });
  return { clock, pending, scheduled, cache };
}

describe("createSwrCache", () => {
  it("froid : N appels simultanés partagent UNE exécution (singleflight)", async () => {
    const { pending, cache } = harness();
    const calls = Promise.all([cache.get(), cache.get(), cache.get()]);
    await flush();
    expect(pending).toHaveLength(1);
    pending[0].resolve(42);
    expect(await calls).toEqual([42, 42, 42]);
    expect(cache.loads).toBe(1);
  });

  it("frais : aucune reconstruction avant le TTL", async () => {
    const { clock, pending, cache } = harness(1000);
    const first = cache.get();
    await flush();
    pending[0].resolve(1);
    await first;
    clock.t = 999;
    expect(await cache.get()).toBe(1);
    await flush();
    expect(cache.loads).toBe(1);
  });

  it("périmé : valeur servie immédiatement, UNE reconstruction de fond planifiée", async () => {
    const { clock, pending, scheduled, cache } = harness(1000);
    const first = cache.get();
    await flush();
    pending[0].resolve(1);
    await first;
    clock.t = 1000;
    // La reconstruction reste pendante : get() doit répondre quand même.
    expect(await cache.get()).toBe(1);
    expect(await cache.get()).toBe(1);
    await flush();
    expect(cache.loads).toBe(2);
    expect(pending).toHaveLength(2);
    expect(scheduled).toHaveLength(2); // froid + fond, rattachés à waitUntil
    pending[1].resolve(2);
    await flush();
    expect(await cache.get()).toBe(2);
    expect(cache.loads).toBe(2); // fraîche à nouveau : pas de 3e relevé
  });

  it("échec de reconstruction : dernière valeur conservée, nouvel essai après retryMs", async () => {
    const { clock, pending, cache } = harness(1000, 100);
    const first = cache.get();
    await flush();
    pending[0].resolve(7);
    await first;
    clock.t = 1500;
    expect(await cache.get()).toBe(7);
    await flush();
    pending[1].reject(new Error("D1 down"));
    await flush();
    clock.t = 1550; // < retryMs depuis l'échec
    expect(await cache.get()).toBe(7);
    await flush();
    expect(cache.loads).toBe(2);
    clock.t = 1600; // retryMs écoulé
    expect(await cache.get()).toBe(7);
    await flush();
    expect(cache.loads).toBe(3);
  });

  it("échec à froid : propagé à l'appelant, rien en cache, l'appel suivant réessaie", async () => {
    const { pending, cache } = harness();
    const first = cache.get();
    await flush();
    pending[0].reject(new Error("D1 down"));
    await expect(first).rejects.toThrow("D1 down");
    const second = cache.get();
    await flush();
    expect(pending).toHaveLength(2);
    pending[1].resolve(5);
    expect(await second).toBe(5);
  });

  it("load qui lève de façon synchrone : pas de singleflight bloqué", async () => {
    let n = 0;
    const cache = createSwrCache<number>({
      ttlMs: 1000,
      load: () => {
        n += 1;
        if (n === 1) throw new Error("sync");
        return Promise.resolve(9);
      },
    });
    await expect(cache.get()).rejects.toThrow("sync");
    expect(await cache.get()).toBe(9);
  });

  it("planificateur qui lève (hors requête) : sans effet sur la valeur", async () => {
    const cache = createSwrCache<number>({
      ttlMs: 1000,
      load: async () => 3,
      schedule: () => {
        throw new Error("waitUntil hors contexte");
      },
    });
    expect(await cache.get()).toBe(3);
  });

  it("reset : oublie la valeur et ignore une reconstruction antérieure", async () => {
    const { pending, cache } = harness();
    const stale = cache.get();
    await flush();
    cache.reset();
    pending[0].resolve(1);
    await stale;
    const fresh = cache.get();
    await flush();
    expect(pending).toHaveLength(2);
    pending[1].resolve(2);
    expect(await fresh).toBe(2);
  });
});

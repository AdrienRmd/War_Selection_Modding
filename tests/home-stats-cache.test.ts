import { beforeEach, describe, expect, it, vi } from "vitest";

// m35-latence (18/12/2026) : homeStats (6 requêtes, 4 scans) n'est plus
// recalculé à chaque GET / — cache SWR 45 s + singleflight ; la page
// d'accueil lit cachedHomeStats().

const { state, envStub } = vi.hoisted(() => {
  const state = { batches: 0, fail: false, hold: null as Promise<void> | null, replays: 10 };
  const stmt = (sql: string) => {
    const s = {
      bind: () => s,
      _sql: sql,
    };
    return s;
  };
  const envStub = {
    BUCKET: {},
    DB: {
      prepare: stmt,
      batch: async (list: Array<{ _sql: string }>) => {
        state.batches += 1;
        if (state.hold) await state.hold;
        if (state.fail) throw new Error("D1 down");
        return list.map((x) => ({
          results: [
            x._sql.includes("AS replays")
              ? { replays: state.replays, last24h: 1 }
              : { players: 2, games: 3, recent: 1, left_games: 0, left_recent: 0 },
          ],
        }));
      },
    },
  };
  return { state, envStub };
});
vi.mock("cloudflare:workers", () => ({ env: envStub }));

import { cachedHomeStats, HOME_STATS_TTL_MS, resetHomeStatsCacheForTests } from "@/lib/home-live";
import { readFileSync } from "node:fs";

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

beforeEach(() => {
  vi.useRealTimers();
  resetHomeStatsCacheForTests();
  state.batches = 0;
  state.fail = false;
  state.hold = null;
  state.replays = 10;
});

describe("cachedHomeStats — SWR + singleflight (m35)", () => {
  it("TTL entre 30 et 60 s", () => {
    expect(HOME_STATS_TTL_MS).toBeGreaterThanOrEqual(30_000);
    expect(HOME_STATS_TTL_MS).toBeLessThanOrEqual(60_000);
  });

  it("rafale de 11 GET / à froid = UN seul batch D1", async () => {
    const all = await Promise.all(Array.from({ length: 11 }, () => cachedHomeStats()));
    expect(state.batches).toBe(1);
    expect(all.every((s) => s?.replays === 10)).toBe(true);
  });

  it("dans le TTL : 0 nouvelle requête ; au-delà : valeur périmée immédiate + 1 reconstruction", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
    await cachedHomeStats();
    vi.setSystemTime(new Date(Date.parse("2026-12-18T10:00:00Z") + HOME_STATS_TTL_MS - 1));
    await cachedHomeStats();
    expect(state.batches).toBe(1);

    state.replays = 11;
    let release!: () => void;
    state.hold = new Promise<void>((r) => (release = r));
    vi.setSystemTime(new Date(Date.parse("2026-12-18T10:00:00Z") + HOME_STATS_TTL_MS + 1));
    expect((await cachedHomeStats())?.replays).toBe(10); // périmée, sans attendre
    expect((await cachedHomeStats())?.replays).toBe(10);
    await flush();
    expect(state.batches).toBe(2); // une seule reconstruction
    release();
    await flush();
    expect((await cachedHomeStats())?.replays).toBe(11);
  });

  it("panne D1 à froid → null (section indisponible), non mise en cache", async () => {
    state.fail = true;
    expect(await cachedHomeStats()).toBeNull();
    state.fail = false;
    expect((await cachedHomeStats())?.replays).toBe(10);
  });

  it("l'accueil lit le cache (plus d'appel direct à homeStats)", () => {
    const src = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/cachedHomeStats\(\)/);
    expect(src).not.toMatch(/\bhomeStats\(/);
  });
});

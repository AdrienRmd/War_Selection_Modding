/** Brique Steam Charts (ws-data 02/12/2026) : collecteur scripts/steam-collect.mjs
 *  (fail-closed, idempotence par minute) et seed versionné db/seeds/steam-history.sql. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  collect,
  logLine,
  minuteTs,
  parsePlayerCount,
  STEAM_API_URL,
} from "../scripts/steam-collect.mjs";

describe("steam-collect.mjs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lit player_count de la réponse officielle", () => {
    expect(parsePlayerCount({ response: { player_count: 756, result: 1 } })).toBe(756);
    expect(STEAM_API_URL).toBe(
      "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=1022450",
    );
  });

  it("refuse toute réponse inattendue (fail-closed)", () => {
    for (const bad of [
      null,
      {},
      { response: { result: 42 } },
      { response: { player_count: -1, result: 1 } },
      { response: { player_count: 1.5, result: 1 } },
    ])
      expect(() => parsePlayerCount(bad)).toThrow(/inattendue/);
  });

  it("arrondit l'horodatage à la minute UTC (clé d'idempotence)", () => {
    expect(minuteTs(Date.parse("2026-12-02T13:49:59.999Z"))).toBe(
      Date.parse("2026-12-02T13:49:00Z") / 1000,
    );
    expect(logLine("OK", "x", new Date("2026-12-02T13:49:00Z"))).toBe(
      "[2026-12-02T13:49:00.000Z] steam-collect.mjs OK x",
    );
  });

  it("échec réseau ou ingest refusé → exception (aucune écriture)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(collect([])).rejects.toThrow(/fetch failed/);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ response: { player_count: 700, result: 1 } })),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    process.env.INGEST_SECRET ||= "test-secret";
    await expect(collect([])).rejects.toThrow(/ingest HTTP 403/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("db/seeds/steam-history.sql", () => {
  const sql = readFileSync(join(__dirname, "../db/seeds/steam-history.sql"), "utf8");
  const months = [
    ...sql.matchAll(
      /VALUES \('(\d{4}-\d{2})', (\d+), (-?\d+|NULL), (-?\d+|NULL), (\d+), 'seed'\)/g,
    ),
  ];

  it("contient 86 mois contigus oct. 2019 → nov. 2026, record 1984 en avril 2022", () => {
    expect(months).toHaveLength(86);
    expect(months[0]![1]).toBe("2019-10");
    expect(months.at(-1)![1]).toBe("2026-11");
    const record = months.reduce((a, m) => (+m[5]! > +a[5]! ? m : a));
    expect([record[1], +record[5]!]).toEqual(["2022-04", 1984]);
  });

  it("pose le sample live 756 à 2026-12-02T13:49Z", () => {
    expect(sql).toContain(`VALUES (${Date.parse("2026-12-02T13:49:00Z") / 1000}, 756, 'api')`);
  });

  it("chaque upsert ne réécrit que si la valeur diffère (rejeu = no-op)", () => {
    const inserts = sql.split(";").filter((s) => /INSERT INTO/.test(s));
    expect(inserts).toHaveLength(88);
    for (const s of inserts)
      expect(s).toMatch(/ON CONFLICT\(\w+\) DO UPDATE SET [\s\S]+ WHERE [\s\S]+ IS NOT excluded\./);
  });
});

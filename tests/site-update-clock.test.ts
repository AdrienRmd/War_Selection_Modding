import { describe, expect, it } from "vitest";
import {
  formatElapsed,
  isoDuration,
  readBuildInfo,
  splitElapsed,
  versionLabel,
} from "@/lib/site-update-clock";

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;

describe("readBuildInfo", () => {
  it("lit un /version.json complet", () => {
    const info = readBuildInfo({
      buildId: "abc-123",
      commit: "c25d2f3",
      version: 409,
      builtAt: "2026-12-17T02:42:00.000Z",
    });
    expect(info).toEqual({
      buildId: "abc-123",
      commit: "c25d2f3",
      version: 409,
      builtAt: Date.parse("2026-12-17T02:42:00.000Z"),
      builtAtIso: "2026-12-17T02:42:00.000Z",
    });
  });
  it("rejette les charges inexploitables", () => {
    expect(readBuildInfo(null)).toBeNull();
    expect(readBuildInfo("x")).toBeNull();
    expect(readBuildInfo({ buildId: "a" })).toBeNull();
    expect(readBuildInfo({ buildId: "", builtAt: "2026-12-17T00:00:00Z" })).toBeNull();
    expect(readBuildInfo({ buildId: "a", builtAt: "pas une date" })).toBeNull();
  });
  it("tolère version/commit absents ou invalides", () => {
    const info = readBuildInfo({
      buildId: "a",
      builtAt: "2026-12-17T00:00:00Z",
      version: "409",
      commit: "unknown",
    });
    expect(info?.version).toBeNull();
    expect(info?.commit).toBeNull();
  });
});

describe("versionLabel", () => {
  it("préfère vNNN, puis le commit court", () => {
    expect(versionLabel({ version: 409, commit: "c25d2f3" })).toBe("v409");
    expect(versionLabel({ version: null, commit: "c25d2f3abcdef" })).toBe("c25d2f3");
    expect(versionLabel({ version: null, commit: null })).toBeNull();
  });
});

describe("formatElapsed", () => {
  const ms = 3 * D + 4 * H + 12 * M + 30 * S + 999;
  it("formate l'exemple du brief (fr/en/zh)", () => {
    expect(formatElapsed(ms, "fr")).toBe("3 j 04 h 12 min 30 s");
    expect(formatElapsed(ms, "en")).toBe("3d 04h 12m 30s");
    expect(formatElapsed(ms, "zh")).toBe("3 天 04 小时 12 分 30 秒");
  });
  it("omet les jours nuls et les secondes en mouvement réduit", () => {
    expect(formatElapsed(4 * H + 5 * M + 6 * S, "fr")).toBe("4 h 05 min 06 s");
    expect(formatElapsed(ms, "fr", false)).toBe("3 j 04 h 12 min");
  });
  it("repart de 0 (durée négative ou non finie → 0)", () => {
    expect(formatElapsed(-5000, "fr")).toBe("0 h 00 min 00 s");
    expect(formatElapsed(Number.NaN, "en")).toBe("0h 00m 00s");
    expect(splitElapsed(59_999)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 59 });
  });
  it("produit une durée ISO 8601", () => {
    expect(isoDuration(ms)).toBe("P3DT4H12M30S");
  });
});

import { describe, expect, it } from "vitest";
import { catalogs, interpolate, makeT, translateKey } from "@/lib/i18n/catalog";

// Refonte M0 — catalogue typé : parité des clés, repli EN, interpolation.

const flatten = (node: unknown, prefix = ""): string[] =>
  typeof node === "string"
    ? [prefix]
    : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));

describe("catalogue i18n typé", () => {
  it("fr et zh ont exactement les clés de en (aucune vide)", () => {
    const ref = flatten(catalogs.en).sort();
    for (const locale of ["fr", "zh"] as const) {
      expect(flatten(catalogs[locale]).sort()).toEqual(ref);
      for (const key of ref) expect(translateKey(locale, key as never).length).toBeGreaterThan(0);
    }
  });
  it("traduit par locale", () => {
    expect(makeT("fr")("nav.leaderboard")).toBe("Classement");
    expect(makeT("en")("nav.live")).toBe("Live");
    expect(makeT("zh")("replay.axes.economy")).toBe("经济");
  });
  it("repli final : en, puis la clé", () => {
    expect(translateKey("xx" as never, "nav.creators")).toBe("Creators");
    expect(translateKey("fr", "nope.missing" as never)).toBe("nope.missing");
  });
  it("interpolation {var}", () => {
    expect(makeT("fr")("common.basedOnGames", { n: 42 })).toBe("Basé sur 42 parties");
    expect(interpolate("{a} et {b}", { a: 1 })).toBe("1 et {b}");
  });
});

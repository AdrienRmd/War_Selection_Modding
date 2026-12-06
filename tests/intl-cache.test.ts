import { describe, expect, it } from "vitest";
import { fixedNumberFormat, formattersFor } from "@/lib/intl-cache";
import { fmtCompact, fmtDec, fmtInt } from "@/components/replay-v2/format";

// Revue M8 P1 — formateurs Intl partagés par locale (plus de construction
// par ligne / par frame). Identité stable + sorties inchangées.
describe("intl-cache", () => {
  it("formattersFor : une instance par locale, identité stable", () => {
    expect(formattersFor("fr")).toBe(formattersFor("fr"));
    expect(formattersFor("en")).not.toBe(formattersFor("fr"));
  });

  it("formattersFor : sorties identiques à l'ancien useFormatters", () => {
    const fr = formattersFor("fr");
    expect(fr.int(1801)).toBe(new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(1801));
    expect(fr.one(7.44)).toBe("7,4");
    expect(fr.pct(0.25)).toMatch(/^25\s?%$/u);
    expect(fr.season("2026-11")).toBe("novembre 2026");
    expect(fr.season("all")).toBe("all");
    expect(fr.day("pas une date")).toBe("—");
    expect(fr.duration(125_000)).toBe("2:05");
    const en = formattersFor("en");
    expect(en.dayShort("2026-11-03T12:00:00Z")).toBe("Nov 3");
    expect(en.season("2026-11")).toBe("November 2026");
  });

  it("fixedNumberFormat : cache par (locale, décimales)", () => {
    expect(fixedNumberFormat("fr", 1)).toBe(fixedNumberFormat("fr", 1));
    expect(fixedNumberFormat("fr", 0)).not.toBe(fixedNumberFormat("fr", 1));
    expect(fixedNumberFormat("en", 2).format(3)).toBe("3.00");
  });

  it("format replay-v2 : sorties inchangées avec le cache", () => {
    expect(fmtInt(1234.6, "en")).toBe("1,235");
    expect(fmtDec(5.84, "fr")).toBe("5,8");
    expect(fmtDec(1.234, "en", 2)).toBe("1.23");
    expect(fmtCompact(12_345, "en")).toBe("12.3K");
    expect(fmtInt(1234.6, "en")).toBe(fmtInt(1234.6, "en"));
  });
});

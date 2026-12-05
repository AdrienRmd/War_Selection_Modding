import { describe, expect, it } from "vitest";
import {
  CARD_H,
  CARD_W,
  buildCardSvg,
  cardFilename,
  escapeXml,
  type CardData,
  type CardPalette,
} from "@/components/replay-v2/export-card";

// Carte joueur PNG (M3) — construction SVG pure (la rastérisation canvas est
// vérifiée en navigateur, cf. rapport).
const palette: CardPalette = {
  bg: "#07090C",
  surface: "#0D1117",
  line: "rgba(255,255,255,0.12)",
  ink: "#C9D1DC",
  inkStrong: "#F0F3F7",
  inkMuted: "#8B96A5",
  amber: "#FBBF24",
  team: "#4C8DFF",
  ghost: "#6B7686",
  grade: "#3fb950",
};

const data: CardData = {
  name: `<Evil & "Co">`,
  team: "Blue team",
  result: "Victory",
  grade: "A",
  score: "7.4",
  scoreLabel: "Match rating / 10",
  potm: "Player of the Match",
  axes: [
    { label: "Economy", value: 80, ghost: 50 },
    { label: "Production", value: null, ghost: 50 },
    { label: "Combat", value: 100, ghost: 50 },
    { label: "Construction", value: 40, ghost: 50 },
    { label: "Technology", value: 0, ghost: null },
  ],
  exploits: [{ value: "351", metric: "Units killed", rank: "Best in the match" }],
  footer: "stats.warselection.fr",
  code: "ZoGZhtFPewj",
  eyebrow: "Combat sheet",
};

describe("buildCardSvg", () => {
  const svg = buildCardSvg(data, palette);

  it("SVG autonome 1200×630, couleurs explicites (aucune var CSS)", () => {
    expect(
      svg.startsWith(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}"`,
      ),
    ).toBe(true);
    expect(svg).not.toContain("var(--");
    expect(svg).toContain(palette.team);
  });

  it("échappe le texte utilisateur (pseudo hostile)", () => {
    expect(svg).toContain("&lt;Evil &amp; &quot;Co&quot;&gt;");
    expect(svg).not.toContain("<Evil");
  });

  it("liseré PotM + lettre + exploit présents, axe null → centre", () => {
    expect(svg).toContain("PLAYER OF THE MATCH");
    expect(svg).toContain(">A<");
    expect(svg).toContain("351");
    expect(svg.match(/<circle /g)?.length).toBe(4); // 4 axes connus sur 5
  });

  it("sans note ni PotM : libellé seul, pas de cadre ambre", () => {
    const s = buildCardSvg(
      { ...data, grade: null, score: null, potm: null, scoreLabel: "Not rated" },
      palette,
    );
    expect(s).toContain("Not rated");
    expect(s).not.toContain("PLAYER OF THE MATCH");
  });

  it("XML bien formé (balises équilibrées)", () => {
    const open = (svg.match(/<(?!\/)[a-zA-Z]+[^>]*[^/]>/g) ?? []).length;
    const close = (svg.match(/<\/[a-zA-Z]+>/g) ?? []).length;
    expect(open).toBe(close);
  });
});

describe("aides", () => {
  it("escapeXml", () => {
    expect(escapeXml(`a<b>&"'`)).toBe("a&lt;b&gt;&amp;&quot;&apos;");
  });
  it("cardFilename : sûr, borné, repli « player »", () => {
    expect(cardFilename("ZoGZhtFPewj", "[TIR] kaktus183")).toBe(
      "ws-atlas-ZoGZhtFPewj-TIR-kaktus183.png",
    );
    expect(cardFilename("X", "ВОЛС")).toBe("ws-atlas-X-player.png");
    expect(cardFilename("X", "a".repeat(80)).length).toBeLessThanOrEqual(
      "ws-atlas-X-.png".length + 32,
    );
  });
});

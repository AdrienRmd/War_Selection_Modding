import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// XP de carrière v1 + 22 grades (10/12/2026) : formule (bornes 10/100
// EXACTES, repli sans combat, custom ×0,5, durée, égalités, T = 1), garde
// pseudo partagé, adaptateur registre ≡ digest, insignes (22 devices
// distincts, métaux, pseudo partagé), catalogues i18n complets.

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  usePathname: () => "/players",
}));

import { LocaleProvider } from "@/components/i18n";
import {
  SHARED_MIN_OVERLAPS,
  XP_RULES,
  XP_VERSION,
  durationFactor,
  isSharedName,
  modeFactor,
  overlapStats,
  sharedNames,
  xpForLedgerGame,
  xpForMatch,
  xpPlayersFromDigest,
  type XpPlayer,
} from "@/lib/replay/xp";
import { InsigniaGlyph, RankInsignia, RankProgress } from "@/app/players/_ranking/insignia";
import { RANK_GROUPS, RANK_TIERS, careerStandingOf, XP_THRESHOLDS } from "@/app/players/_ranking/tiers";
import { XpBreakdownList } from "@/components/replay-v2/xp-award";
import { XpExplainView } from "@/app/players/xp/xp-view";
import { catalogs, translateKey, type CatalogKey } from "@/lib/i18n/catalog";

const FULL = { durationS: 1200, modeKey: "replayMatchTypeTeam" };
const P = (name: string, o: Partial<XpPlayer> = {}): XpPlayer => ({
  name,
  won: false,
  mvp: false,
  kills: 0,
  lost: 0,
  share: 0,
  ...o,
});

/** 4v4 générique : gagnants A1–A4 (A1 MVP), perdants B1–B4. */
function fourVsFour(withCombat: boolean): XpPlayer[] {
  const k = (v: number) => (withCombat ? v : 0);
  return [
    P("A1", { won: true, mvp: true, share: 40, kills: k(400), lost: k(0) }),
    P("A2", { won: true, share: 30, kills: k(150), lost: k(100) }),
    P("A3", { won: true, share: 20, kills: k(100), lost: k(100) }),
    P("A4", { won: true, share: 10, kills: k(50), lost: k(150) }),
    P("B1", { share: 40, kills: k(100), lost: k(200) }),
    P("B2", { share: 30, kills: k(50), lost: k(150) }),
    P("B3", { share: 20, kills: k(20), lost: k(100) }),
    P("B4", { share: 10, kills: k(0), lost: k(100) }),
  ];
}

describe("formule XP v1 — bornes exactes", () => {
  it("version figée, coefficients arrêtés (10 + 40 + 10 + perf ≤ 40, ×0,4 en défaite)", () => {
    expect(XP_VERSION).toBe(1);
    expect(XP_RULES.base + XP_RULES.win + XP_RULES.mvp + XP_RULES.perfCap).toBe(100);
    expect(XP_RULES.positionMax + XP_RULES.combatMax).toBe(XP_RULES.perfCap);
    expect(XP_RULES.lossFactor).toBe(0.4);
  });
  it("maximum EXACT 100 : victoire, MVP, 1er, combat ≥ 2× la moyenne sans perte", () => {
    const xp = xpForMatch(fourVsFour(true), FULL);
    const a1 = xp.get("A1")!;
    expect(a1.xp).toBe(100);
    expect(a1).toMatchObject({ base: 10, win: 40, position: 25, combat: 15, mvp: 10, raw: 100 });
    expect(a1.combatData).toBe(true);
    expect(a1.rankInTeam).toBe(1);
    expect(a1.teamSize).toBe(4);
  });
  it("maximum 100 aussi sans données de combat (repli : combat = 15 × position)", () => {
    const a1 = xpForMatch(fourVsFour(false), FULL).get("A1")!;
    expect(a1.xp).toBe(100);
    expect(a1.combatData).toBe(false);
    expect(a1.combat).toBe(15);
  });
  it("plancher EXACT 10 : défaite, dernier de l'équipe, aucun kill", () => {
    const b4 = xpForMatch(fourVsFour(true), FULL).get("B4")!;
    expect(b4.xp).toBe(10);
    expect(b4).toMatchObject({ win: 0, position: 0, combat: 0, mvp: 0, resultFactor: 0.4 });
    expect(xpForMatch(fourVsFour(false), FULL).get("B4")!.xp).toBe(10);
  });
  it("aucune partie complète hors [10, 100] (balayage pseudo-aléatoire)", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let g = 0; g < 400; g++) {
      const n = 2 + Math.floor(rnd() * 14);
      const players = Array.from({ length: n }, (_, i) =>
        P(`p${i}`, {
          won: i % 2 === 0,
          mvp: i === 0,
          kills: g % 3 === 0 ? 0 : Math.floor(rnd() * 3000),
          lost: g % 3 === 0 ? 0 : Math.floor(rnd() * 3000),
          share: Math.floor(rnd() * 100),
        }),
      );
      for (const b of xpForMatch(players, FULL).values()) {
        expect(b.xp).toBeGreaterThanOrEqual(10);
        expect(b.xp).toBeLessThanOrEqual(100);
        expect(Number.isInteger(b.xp)).toBe(true);
      }
    }
  });
  it("meilleure défaite = 36 (MVP, 1re de l'équipe, combat max) — sous toute victoire", () => {
    const players = [
      P("W1", { won: true, share: 60, kills: 10, lost: 10 }),
      P("W2", { won: true, share: 40, kills: 10, lost: 10 }),
      P("L1", { mvp: true, share: 70, kills: 1000, lost: 0 }),
      P("L2", { share: 30, kills: 0, lost: 50 }),
    ];
    const xp = xpForMatch(players, FULL);
    expect(xp.get("L1")!.xp).toBe(36);
    expect(Math.min(xp.get("W1")!.xp, xp.get("W2")!.xp)).toBeGreaterThan(36);
  });
});

describe("formule XP v1 — composantes", () => {
  it("position : rang moyen en cas d'égalité, T = 1 ⇒ position 0,5", () => {
    const tie = xpForMatch(
      [
        P("a", { won: true, share: 50 }),
        P("b", { won: true, share: 25 }),
        P("c", { won: true, share: 25 }),
        P("d", { share: 100 }),
      ],
      FULL,
    );
    expect(tie.get("b")!.rankInTeam).toBe(2.5);
    expect(tie.get("b")!.position).toBe(6.3); // 25 × (3 − 2,5)/2 = 6,25
    expect(tie.get("c")!.xp).toBe(tie.get("b")!.xp);
    const solo = tie.get("d")!;
    expect(solo.teamSize).toBe(1);
    expect(solo.position).toBe(5); // 25 × 0,5 × 0,4
    // repli : combat = 15 × 0,5 × 0,4 = 3 ; 10 + 0,4 × 20 = 18
    expect(solo.xp).toBe(18);
  });
  it("combat : kills relatifs plafonnés à 2×, efficacité kills/(kills+pertes)", () => {
    const xp = xpForMatch(
      [
        P("farm", { won: true, share: 50, kills: 10_000, lost: 10_000 }),
        P("x", { won: true, share: 50, kills: 0, lost: 0 }),
        P("y", { share: 50, kills: 0, lost: 100 }),
        P("z", { share: 50, kills: 0, lost: 100 }),
      ],
      FULL,
    );
    // kr = 10 000 / 2 500 = 4 → plafonné à 2 ; e = 0,5 ⇒ 10 + 2,5
    expect(xp.get("farm")!.combat).toBe(12.5);
    // x : 0 kill, 0 perte ⇒ e neutre 0,5 ⇒ 2,5
    expect(xp.get("x")!.combat).toBe(2.5);
  });
  it("un farm de kills en défaite rapporte peu (×0,4)", () => {
    const xp = xpForMatch(
      [
        P("W", { won: true, share: 100, kills: 10, lost: 1000 }),
        P("L", { share: 100, kills: 2327, lost: 500 }),
      ],
      FULL,
    );
    expect(xp.get("L")!.xp).toBeLessThan(xp.get("W")!.xp);
    expect(xp.get("L")!.xp).toBeLessThanOrEqual(26);
  });
  it("durée : < 5 min ⇒ 0, rampe linéaire jusqu'à 20 min, aucun bonus au-delà", () => {
    expect(durationFactor(0)).toBe(0);
    expect(durationFactor(299)).toBe(0);
    expect(durationFactor(300)).toBe(0);
    expect(durationFactor(750)).toBe(0.5);
    expect(durationFactor(1200)).toBe(1);
    expect(durationFactor(9999)).toBe(1);
    const players = fourVsFour(true);
    expect(xpForMatch(players, { ...FULL, durationS: 240 }).get("A1")!.xp).toBe(0);
    expect(xpForMatch(players, { ...FULL, durationS: 750 }).get("A1")!.xp).toBe(50);
    expect(xpForMatch(players, { ...FULL, durationS: 3600 }).get("A1")!.xp).toBe(100);
  });
  it("partie personnalisée ×0,5 (max 50, plancher 5)", () => {
    expect(modeFactor("replayMatchTypeUndef")).toBe(0.5);
    expect(modeFactor("replayMatchTypeTeam")).toBe(1);
    const custom = xpForMatch(fourVsFour(true), { durationS: 1200, modeKey: "replayMatchTypeUndef" });
    expect(custom.get("A1")!.xp).toBe(50);
    expect(custom.get("B4")!.xp).toBe(5);
    expect(custom.get("A1")!.modeFactor).toBe(0.5);
  });
  it("adaptateurs digest et registre ⇒ résultats identiques", () => {
    const digest = [
      { n: "A", w: 1 as const, m: 1 as const, k: 300, l: 50, s: 60 },
      { n: "B", w: 1 as const, m: 0 as const, k: 100, l: 80, s: 40 },
      { n: "C", w: 0 as const, m: 0 as const, k: 120, l: 300, s: 100 },
    ];
    const fromDigest = xpForMatch(xpPlayersFromDigest(digest), { durationS: 900, modeKey: "m" });
    const fromLedger = xpForLedgerGame(
      digest.map((p) => ({
        player_name: p.n,
        won: p.w,
        mvp: p.m,
        kills: p.k,
        units_lost: p.l,
        impact_pct: p.s,
        duration_s: 900,
        mode_key: "m",
      })),
    );
    for (const name of ["A", "B", "C"])
      expect(fromLedger.get(name)!.xp).toBe(fromDigest.get(name)!.xp);
    expect(xpForMatch([], FULL).size).toBe(0);
  });
});

describe("garde « pseudo partagé »", () => {
  const H = 3_600_000;
  /** n parties d'une heure, sans chevauchement, une par jour. */
  const daily = (n: number) =>
    Array.from({ length: n }, (_, i) => [i * 24 * H, i * 24 * H + H] as [number, number]);
  it("0 / 2 chevauchements ⇒ non partagé ; 3 ⇒ partagé (≥ 1 %)", () => {
    expect(SHARED_MIN_OVERLAPS).toBe(3);
    expect(isSharedName(daily(50))).toBe(false);
    const two = [...daily(50), [0.5 * H, 1.5 * H] as [number, number], [24.5 * H, 25.5 * H] as [number, number]];
    expect(overlapStats(two).overlaps).toBe(2);
    expect(isSharedName(two)).toBe(false);
    const three = [...two, [48.5 * H, 49.5 * H] as [number, number]];
    expect(overlapStats(three)).toEqual({ games: 53, overlaps: 3, involved: 6 });
    expect(isSharedName(three)).toBe(true);
  });
  it("bornes qui se touchent ≠ chevauchement", () => {
    expect(overlapStats([[0, 10], [10, 20], [20, 30]]).overlaps).toBe(0);
  });
  it("seuil 1 % : 3 chevauchements noyés dans 1 000 parties ⇒ non partagé", () => {
    const many = daily(1000);
    many.push([0.5 * H, 0.6 * H], [0.7 * H, 0.8 * H]);
    // 3 paires (0–1 h avec les deux ajouts, + les deux ajouts entre eux ? non : disjoints)
    many.push([0.55 * H, 0.65 * H]);
    const s = overlapStats(many);
    expect(s.overlaps).toBeGreaterThanOrEqual(3);
    expect(s.involved / s.games).toBeLessThan(0.01);
    expect(isSharedName(many)).toBe(false);
  });
  it("sharedNames : depuis les lignes du registre (ISO + durée)", () => {
    const rows = [
      ...[0, 1, 2, 3].map((i) => ({ player_name: "123", started_at: `2026-12-01T10:0${i}:00.000Z`, duration_s: 1800 })),
      { player_name: "solo", started_at: "2026-12-01T10:00:00.000Z", duration_s: 1800 },
      { player_name: "solo", started_at: "2026-12-01T11:00:00.000Z", duration_s: 1800 },
    ];
    expect([...sharedNames(rows)]).toEqual(["123"]);
  });
});

/* ------------------------------------------------------------------ */
/* Insignes + i18n                                                      */

const renderIn = (el: ReactElement, locale: "en" | "fr" | "zh" = "fr") =>
  render(h(LocaleProvider, { initial: locale, children: el }));

describe("insignes des 22 grades", () => {
  it("22 devices distincts (aucun glyphe dupliqué), SVG décoratif", () => {
    const glyphs = RANK_TIERS.map((tier) => render(h(InsigniaGlyph, { tier, size: 40 })));
    expect(new Set(glyphs).size).toBe(22);
    for (const g of glyphs) {
      expect(g).toContain('aria-hidden="true"');
      expect(g).toContain('viewBox="0 0 48 56"');
    }
    // Généraux : 2 → 5 étoiles ; Maréchal : 7 étoiles + bâtons.
    const stars = (tier: (typeof RANK_TIERS)[number]) =>
      (render(h(InsigniaGlyph, { tier })).match(/<path d="M[^"]*" class="pl-ins-fill"/g) ?? []).length;
    expect(stars("brigadierGeneral")).toBe(2);
    expect(stars("divisionGeneral")).toBe(3);
    expect(stars("corpsGeneral")).toBe(4);
    expect(stars("armyGeneral")).toBe(5);
    expect(stars("marshal")).toBe(7);
    expect(render(h(InsigniaGlyph, { tier: "marshal" }))).toContain("pl-ins-baton");
  });
  it("métal par groupe et nom accessible complet", () => {
    const html = renderIn(h(RankInsignia, { career: careerStandingOf(16_000, 300) }));
    expect(html).toContain('data-tier="corporalChief1"');
    expect(html).toContain('data-metal="bronze"');
    expect(html).toContain('aria-label="Grade Caporal-chef de 1ʳᵉ classe, 5 sur 22"');
    const general = renderIn(h(RankInsignia, { career: careerStandingOf(XP_THRESHOLDS[17]) }));
    expect(general).toContain('data-metal="legend"');
  });
  it("pseudo partagé : grade normal sur XP cumulée + mention partagé", () => {
    const c = careerStandingOf(40_000, 600, true);
    const plain = careerStandingOf(40_000, 600);
    expect(c.tier).toBe(plain.tier);
    const html = renderIn(h(RankInsignia, { career: c, interactive: true }));
    expect(html).toContain(`data-tier="${c.tier}"`);
    expect(html).toContain('data-shared=""');
    expect(html).toContain(`data-metal="${c.metal}"`);
    expect(html).not.toContain("pl-ins-shield--none");
    expect(html).toContain("Pseudo partagé par plusieurs joueurs — grade sur XP cumulée");
    expect(html).toMatch(/aria-label="Grade [^"]+, \d+ sur 22\. Pseudo partagé/);
    // Non partagé : pas de marqueur.
    expect(renderIn(h(RankInsignia, { career: plain }))).not.toContain("data-shared");
    const progress = renderIn(h(RankProgress, { career: c }));
    expect(progress).toContain('role="progressbar"');
    expect(progress).toContain(`data-tier="${c.tier}"`);
  });
  it("tooltip : XP avant le grade suivant", () => {
    const html = renderIn(h(RankInsignia, { career: careerStandingOf(11_245, 10), interactive: true }));
    expect(html).toMatch(/4[\s  ]380 XP avant Caporal-chef de 1ʳᵉ classe/);
  });
  it("détail d'une partie (composant replay réutilisable)", () => {
    const b = xpForMatch(fourVsFour(false), { durationS: 750, modeKey: "replayMatchTypeUndef" }).get("B2")!;
    const html = renderIn(h(XpBreakdownList, { xp: b }));
    expect(html).toContain("Position 2/4 dans l&#x27;équipe");
    expect(html).toContain("Combat (pas de données de combat : suit la position)");
    expect(html).toContain("Défaite : performance ×0,4");
    expect(html).toContain("Partie personnalisée ×0,5");
    expect(html).toContain(`+${b.xp} XP`);
  });
});

describe("page « Comment fonctionne l'XP »", () => {
  it("échelle complète générée (22 grades, seuils exacts, 5 groupes), formule et garde", () => {
    const html = renderIn(h(XpExplainView, { version: XP_VERSION }));
    expect((html.match(/<tr>/g) ?? []).length).toBe(22 + 5); // lignes + en-têtes
    expect(html).toMatch(/90[\s\u202f\u00a0]949[\s\u202f\u00a0]470[\s\u202f\u00a0]178/);
    expect(html).toContain("Officiers généraux");
    expect(html).toContain("quasi impossibles");
    expect(html).toContain("Maréchal de France est une dignité");
    expect(html).toContain("XP par partie (formule v1)");
    expect(html).toContain("au moins 3 paires de parties simultanées");
    expect(html).toContain("XP observée");
  });
});

describe("catalogues i18n (en/fr/zh)", () => {
  it("22 grades + 5 groupes traduits dans les 3 langues, sans doublon", () => {
    for (const locale of ["en", "fr", "zh", "ru"] as const) {
      const names = RANK_TIERS.map((tier) => translateKey(locale, `rank.tiers.${tier}` as CatalogKey));
      expect(new Set(names).size, locale).toBe(22);
      for (const n of names) expect(n).not.toMatch(/^rank\./);
      for (const g of RANK_GROUPS)
        expect(translateKey(locale, `rank.groups.${g}` as CatalogKey)).not.toMatch(/^rank\./);
    }
    expect(translateKey("fr", "rank.tiers.private2")).toBe("Soldat de 2ᵉ classe");
    expect(translateKey("fr", "rank.tiers.marshal")).toBe("Maréchal de France");
    expect(translateKey("en", "rank.tiers.marshal")).toBe("Marshal of France");
    expect(translateKey("zh", "rank.tiers.marshal")).toBe("法国元帅");
  });
  it("mêmes clés xp.* dans les trois catalogues", () => {
    const keys = (o: unknown, p = ""): string[] =>
      typeof o === "string"
        ? [p]
        : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k));
    const en = keys(catalogs.en.xp).sort();
    expect(keys(catalogs.fr.xp).sort()).toEqual(en);
    expect(keys(catalogs.zh.xp).sort()).toEqual(en);
    expect(keys(catalogs.fr.rank).sort()).toEqual(keys(catalogs.en.rank).sort());
    expect(keys(catalogs.zh.rank).sort()).toEqual(keys(catalogs.en.rank).sort());
  });
});

// m16b-visuals (17/12/2026) — famille visuelle unique des grandes sections :
// décor « relevé cartographique » (SurveyField, référence hero /createurs) +
// titre à balayage. Garde-fous : primitive pure et décorative, une seule
// source CSS (jetons DS, aucun hex), reduced-motion, et application aux
// sections ciblées (radar AmbientField retiré de /replay).
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SurveyField } from "@/components/motion/survey-field";
import { PageHero } from "@/components/pages-ds/page-hero";

const read = (p: string) => readFileSync(p, "utf8");

/** Extrait le bloc CSS entre deux marqueurs de commentaire. */
function block(css: string, from: string, to: string) {
  const a = css.indexOf(from);
  const b = css.indexOf(to, a + from.length);
  expect(a, from).toBeGreaterThanOrEqual(0);
  return css.slice(a, b < 0 ? undefined : b);
}

describe("SurveyField (primitive)", () => {
  it("rend trois couches décoratives, masquées aux technologies d'assistance", () => {
    const html = render(h(SurveyField, { className: "x-survey" }));
    expect(html).toBe(
      '<div class="ds-survey x-survey" aria-hidden="true"><span class="ds-survey-grid"></span>' +
        '<span class="ds-survey-contours"></span><span class="ds-survey-glow"></span></div>',
    );
  });
  it("PageHero animated utilise SurveyField (source unique)", () => {
    const html = render(h(PageHero, { animated: true, eyebrow: "E", title: "T" }));
    expect(html).toContain('class="ds-survey pg-hero-bg" aria-hidden="true"');
    expect(html).toContain("ds-survey-contours");
    expect(html).not.toContain("pg-hero-bg-grid");
  });
});

describe("CSS de la famille", () => {
  const ds = read("app/ds/ds.css");
  const survey = block(ds, "Décor « relevé cartographique » .ds-survey", "Titre « balayage de relevé » .pg-shimmer-*");
  it("jetons DS uniquement (aucun hex, aucune échelle --ws-neutral)", () => {
    expect(survey).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(survey).not.toContain("--ws-");
    expect(survey).toContain("var(--ds-amber-line)");
  });
  it("figé sous prefers-reduced-motion et data-motion=off", () => {
    expect(survey).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ds-survey > span\s*\{\s*animation: none/);
    expect(survey).toMatch(/html\[data-motion="off"\] \.ds-survey > span\s*\{\s*animation: none/);
  });
  it("plus de couches pg-hero-bg-* dupliquées dans pages-ds.css", () => {
    expect(read("app/pages-ds.css")).not.toMatch(/\.pg-hero-bg-(grid|contours|glow)/);
  });
  it("règles ajoutées côté pages sans couleur en dur", () => {
    for (const [file, from, to] of [
      ["app/home.css", "m16b-visuals (17/12/2026) — bande", ".home-mods {"],
      ["app/home.css", "m16b-visuals (17/12/2026) : bloc REPLAY", ".home-pill {"],
      ["app/replay/replay-v2.css", "m16b-visuals (17/12/2026) : décor", ".rv-section-head {"],
      ["app/players/_ranking/ranking.css", "m16b-visuals (17/12/2026) — en-tête", "/* « ? »"],
    ] as const) {
      expect(block(read(file), from, to), file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});

describe("sections harmonisées", () => {
  it("/replay : radar AmbientField retiré, décor + titre à balayage", () => {
    const src = read("components/replay-v2/landing.tsx");
    expect(src).not.toContain("<AmbientField");
    expect(src).not.toContain("rv-hero-slot");
    expect(src).toContain('<SurveyField className="rv-hero-survey" />');
    expect(src).toContain('<HeroShimmerTk k="replay.ui.landing.title" />');
    expect(read("app/replay/replay-v2.css")).not.toContain(".rv-hero-slot");
  });
  it("/players : décor + titre à balayage, squelette à la même forme", () => {
    const src = read("app/players/players-view.tsx");
    expect(src).toContain('<SurveyField className="pl-hero-survey" />');
    expect(src).toContain('<HeroShimmerTk k="players.title" />');
    expect(read("app/players/loading.tsx")).toContain('className="pl-hero pl-hero--survey"');
  });
  it("archives /researches, /units, /modding : PageHero animé (plus de PageTitle)", () => {
    for (const p of ["app/researches/page.tsx", "app/units/page.tsx", "app/modding/page.tsx"]) {
      const src = read(p);
      expect(src, p).toMatch(/<PageHero\s+animated/);
      expect(src, p).toContain("<HeroShimmerT text=");
      expect(src, p).not.toContain("<PageTitle");
      expect(src, p).toContain('import "../pages-ds.css";');
    }
  });
  it("/stats, /maps, /createurs : même variante animée (plus d'ambient)", () => {
    for (const p of ["app/stats/stats-view.tsx", "app/maps/page.tsx", "app/createurs/page.tsx"])
      expect(read(p), p).toMatch(/<PageHero\s+animated/);
    expect(read("app/stats/stats-view.tsx")).not.toMatch(/<PageHero\s+ambient/);
  });
  it("m19-herorevert : /mods revenu au titre simple (ni décor ni balayage)", () => {
    const src = read("app/mods/page.tsx");
    expect(src).toContain('title={<Tk k="pages.mods.title" />}');
    expect(src).not.toMatch(/<PageHero\s+animated|HeroShimmer/);
  });
  it("accueil : bande classement + mods et bloc REPLAY sous la même famille", () => {
    expect(read("app/page.tsx")).toContain('<SurveyField className="home-split-survey" />');
    const home = read("components/home/home-sections.tsx");
    expect(home).toContain('<SurveyField className="home-replay-survey" />');
    expect(home).not.toContain("AmbientField");
  });
});

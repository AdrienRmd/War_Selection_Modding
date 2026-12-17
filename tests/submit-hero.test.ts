// 12/12/2026 — /submit et /submit/mod : hero animé (pattern /createurs) et
// retrait du champ « Version du jeu » des deux formulaires de soumission.
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/components/i18n";
import { HeroShimmerT } from "@/components/pages-ds/hero-shimmer-t";

const pages = ["app/submit/page.tsx", "app/submit/mod/page.tsx"];

describe("hero /submit et /submit/mod", () => {
  // m19-herorevert (17/12/2026) : titre simple <T>, sans décor ni balayage.
  it("PageHero simple + titre <T>, ni animation ni PageTitle", () => {
    for (const p of pages) {
      const src = readFileSync(p, "utf8");
      expect(src, p).not.toMatch(/<PageHero\s+animated|HeroShimmer/);
      expect(src, p).toMatch(/title=\{<T text="/);
      expect(src, p).not.toContain("<PageTitle");
      expect(src, p).toMatch(/import "(\.\.\/)+pages-ds\.css";/);
      // Le formulaire garde ses styles historiques (pas de remap .pg-page).
      expect(src, p).not.toContain("pg-page");
    }
  });
  it("titre traduit et peint dès le rendu serveur (jamais masqué)", () => {
    const html = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(HeroShimmerT, { text: "把你的战场，交给下一位指挥官。" }),
      }),
    );
    expect(html).toContain('<span class="pg-shimmer-title-head">Confiez</span>');
    expect(html).toContain("votre champ de bataille au prochain commandant.");
    expect(html).not.toMatch(/style=|\shidden[\s>=]/);
    const zh = render(
      h(LocaleProvider, {
        initial: "zh",
        children: h(HeroShimmerT, { text: "分享你的 Mod，让新玩法被发现。" }),
      }),
    );
    expect(zh).toContain("分享你的");
  });
  it("animations coupées sous prefers-reduced-motion (CSS partagée)", () => {
    const css = readFileSync("app/pages-ds.css", "utf8");
    // m16b (17/12/2026) : titre à balayage + décor promus en primitives DS
    // globales (app/ds/ds.css), partagées hors pages-ds (/replay, /players).
    const ds = readFileSync("app/ds/ds.css", "utf8");
    expect(ds).toMatch(
      /@media \(prefers-reduced-motion: no-preference\)\s*\{[^}]*\.pg-shimmer-title-text/,
    );
    expect(ds).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ds-survey > span\s*\{\s*animation: none/,
    );
    expect(css).not.toContain(".pg-shimmer-title-text");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.pg-hero-bg > span\s*\{\s*animation: none/,
    );
  });
});

describe("formulaires de soumission : champ « Version du jeu » retiré", () => {
  it("ni la carte ni le mod ne rendent game_version", () => {
    for (const f of ["components/submission-form.tsx", "components/mod-editor.tsx"])
      expect(readFileSync(f, "utf8"), f).not.toMatch(/name="game_version"/);
  });
  it("statut de test admin intact (autre usage)", () => {
    expect(readFileSync("components/map-test-status.tsx", "utf8")).toContain("game_version");
  });
});

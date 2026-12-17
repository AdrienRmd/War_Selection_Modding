import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fix-mods 16/12/2026 : a4b684f avait retiré tous les liens vers /mods
// (nav, pied de page, accueil, fiche créateur) ; la bibliothèque des mods
// publiés par la communauté redevient accessible. Les mods éditoriaux restent
// masqués (SEED_MODS_PUBLIC=false, lib/catalog-exposure.ts).
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("bibliothèque /mods joignable depuis le site", () => {
  it("menu Mods (desktop + feuille mobile) : /mods avant l'Atelier", () => {
    const nav = src("components/atlas-nav.tsx");
    expect(nav).toMatch(
      /const MODS: NavItem\[\] = \[\s*\{ href: "\/mods", k: "nav.modLibrary" \},\s*\{ href: "\/workbench", k: "nav.workbench" \},?\s*\];/,
    );
    // Le même tableau alimente le menu desktop et la feuille mobile.
    expect(nav).toContain("menuItems(MODS)");
    expect(nav).toContain('MODS.map((i) => link(i, "atlas-nav-sheet-link"))');
  });

  it("pied de page, tuile d'accueil et fiche créateur", () => {
    expect(src("components/site-footer.tsx")).toContain(
      '<Link href="/mods">{t("nav.modLibrary")}</Link>',
    );
    expect(src("components/home/home-sections.tsx")).toContain(
      '{ href: "/mods", icon: Layers3, title: t("home.mods.libraryTitle")',
    );
    const creator = src("app/createurs/[id]/page.tsx");
    expect(creator).toMatch(/href="\/mods">\s*<ArrowRight[^>]*\/>\s*\{t\("pages.creators.modsBrowse"\)\}/);
  });

  it("libellés réutilisés, traduits fr/en/zh", () => {
    for (const l of ["fr", "en", "zh", "ru"]) {
      const cat = src(`lib/i18n/catalog/${l}.ts`);
      for (const k of ["modLibrary:", "libraryTitle:", "libraryBody:", "modsBrowse:"])
        expect(cat, `${l} ${k}`).toContain(k);
    }
  });

  it("les mods éditoriaux restent masqués", () => {
    expect(src("lib/catalog-exposure.ts")).toMatch(/SEED_MODS_PUBLIC\s*=\s*false/);
  });
});

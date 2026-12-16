import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Sitemap & robots (V3-P1) : les routes publiques des sections de données
// livrées le 30/10 (/units, /researches, /modding, /workbench, /workbench/
// simple) doivent être déclarées aux moteurs, sans jamais exposer les routes
// privées bloquées par robots.txt.

const sitemap = readFileSync(new URL("../public/sitemap-static.xml", import.meta.url), "utf8");
const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);

describe("sitemap.xml — vitrine des sections de données (V3-P1)", () => {
  it("déclare les nouvelles routes publiques", () => {
    for (const route of [
      "https://stats.warselection.fr/units",
      "https://stats.warselection.fr/researches",
      "https://stats.warselection.fr/modding",
      "https://stats.warselection.fr/workbench",
      "https://stats.warselection.fr/workbench/simple",
      "https://stats.warselection.fr/players",
      "https://stats.warselection.fr/players/xp",
      "https://stats.warselection.fr/season-statistics",
      // Labo de bataille BÊTA (SEO 16/12) — lastmod git du HTML généré.
      "https://stats.warselection.fr/lab/battle-table",
    ]) {
      expect(locs, `${route} absente du sitemap`).toContain(route);
    }
  });

  it("garde les routes historiques (accueil, cartes, légales)", () => {
    // /maps/stalingrad et /mods (vide) retirés le 16/12/2026
    // (lib/catalog-exposure.ts) — cf. bloc « nettoyage » plus bas.
    for (const route of [
      "https://stats.warselection.fr/",
      "https://stats.warselection.fr/maps",
      "https://stats.warselection.fr/reference",
      "https://stats.warselection.fr/guidelines",
      "https://stats.warselection.fr/legal",
      "https://stats.warselection.fr/privacy",
      "https://stats.warselection.fr/terms",
    ]) {
      expect(locs).toContain(route);
    }
  });

  it("n'expose aucune route privée ou bloquée par robots.txt", () => {
    const disallowed = [...robots.matchAll(/Disallow: (\S+)/g)].map((m) => m[1]!);
    for (const loc of locs) {
      const path = new URL(loc).pathname;
      for (const rule of disallowed) {
        expect(
          path === rule || path.startsWith(`${rule}/`),
          `${loc} est déclarée alors que robots.txt bloque ${rule}`,
        ).toBe(false);
      }
    }
    expect(disallowed).toContain("/admin");
    expect(disallowed).toContain("/api");
  });

  it("n'utilise que des URL absolues du domaine public, sans doublon", () => {
    expect(locs.length).toBeGreaterThan(0);
    expect(new Set(locs).size).toBe(locs.length);
    for (const loc of locs) {
      expect(loc.startsWith("https://stats.warselection.fr/")).toBe(true);
    }
  });

  // Le sitemap est régénéré à CHAQUE build (scripts/generate-sitemap.ts dans
  // `npm run build`) : ses lastmod sont réels, jamais inventés. Seules les
  // pages dont la date vient exclusivement de la D1 (replays / steam) peuvent
  // en être dépourvues quand le build tourne sans base locale (poste de dev).
  it("chaque lastmod est une date ISO réelle (aaaa-mm-jj), jamais dans le futur", () => {
    const D1_ONLY = new Set(["/replay", "/players", "/season-statistics", "/steam"]);
    const today = new Date().toISOString().slice(0, 10);
    const entries = sitemap.split("<url>").slice(1);
    expect(entries.length).toBe(locs.length);
    for (const entry of entries) {
      const path = new URL(/<loc>(.*?)<\/loc>/.exec(entry)![1]!).pathname;
      const lastmod = /<lastmod>(.*?)<\/lastmod>/.exec(entry)?.[1];
      if (lastmod === undefined) {
        expect(D1_ONLY.has(path), `${path} sans lastmod`).toBe(true);
        continue;
      }
      expect(lastmod, path).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${lastmod}T00:00:00Z`).toISOString().slice(0, 10), path).toBe(lastmod);
      expect(lastmod <= today, `${path} lastmod futur ${lastmod}`).toBe(true);
    }
  });
});

describe("robots.txt — cohérence avec le sitemap", () => {
  it("autorise le crawl global et référence le sitemap", () => {
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://stats.warselection.fr/sitemap.xml");
  });

  it("ne bloque aucune route déclarée dans le sitemap", () => {
    const disallowed = [...robots.matchAll(/Disallow: (\S+)/g)].map((m) => m[1]!);
    for (const loc of locs) {
      const path = new URL(loc).pathname;
      for (const rule of disallowed) {
        expect(path === rule || path.startsWith(`${rule}/`)).toBe(false);
      }
    }
  });
});

// Audit sitemap 02/12 : le fichier est généré par scripts/generate-sitemap.ts
// (cartes + mods détaillés, lastmod issus de données réelles) et chaque page
// statique du sitemap doit déclarer SON PROPRE canonical (l'ancien repli sur
// la racine faisait de l'accueil le canonical de /maps, /mods, /legal…).
describe("sitemap.xml — audit 02/12 (génération + canonicals)", () => {
  it("nettoyage 16/12 : ni archive crawlée, ni mods éditoriaux, ni Stalingrad", async () => {
    const { collectedSeeds } = await import("../lib/collection");
    const { seedMods } = await import("../lib/mod-seeds");
    for (const m of collectedSeeds)
      expect(locs).not.toContain(`https://stats.warselection.fr/maps/${m.id}`);
    for (const m of seedMods)
      expect(locs).not.toContain(`https://stats.warselection.fr/mods/${m.id}`);
    // Décision Adrien (16/12) : /maps/stalingrad ne revient pas au sitemap.
    expect(locs).not.toContain("https://stats.warselection.fr/maps/stalingrad");
    // Fix-mods 16/12 : /mods (bibliothèque communautaire) est listée dès
    // qu'au moins un mod public existe. SEO 16/12 (sitemap-content) : les
    // fiches communautaires sont déclarées par /sitemap-content.xml, plus
    // ici — aucune fiche /maps/<id>, /mods/<id>, /createurs/<id>, /replay/<code>
    // dans la partie statique (zéro doublon entre fichiers).
    expect(locs.some((l) => /\/maps\/map-/.test(l))).toBe(false);
    for (const loc of locs) {
      const path = new URL(loc).pathname;
      expect(path, "fiche dynamique dans la partie statique").not.toMatch(
        /^\/(maps|mods|createurs|replay|player)\/(?!candidature$)[^/]+$/,
      );
    }
  });

  it("n'expose ni profils joueurs, ni routes d'édition, ni query string", () => {
    for (const loc of locs) {
      expect(loc).not.toMatch(/\/player\/|\/edit$|\?|\/signin|\/signup|\/signout|\/account/);
    }
  });

  it("chaque page statique du sitemap porte son propre canonical dans le registre", async () => {
    const { pageRoutes } = await import("../lib/page-titles");
    const dynamic = /^\/(maps|mods)\/(?!stalingrad$)[^/]+$/;
    for (const loc of locs) {
      const path = new URL(loc).pathname;
      if (dynamic.test(path)) continue;
      // HTML statique autonome de public/ (labo de bataille) : hors registre.
      if (existsSync(new URL(`../public${path}.html`, import.meta.url))) continue;
      const route = Object.values(pageRoutes).find((r) => r.path.test(path));
      expect(route, `${path} absente du registre`).toBeDefined();
      expect(route!.canonical, `${path} sans canonical propre`).toBe(path);
    }
  });

  it("lastmod jamais dans le futur", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const m of sitemap.matchAll(/<lastmod>(.*?)<\/lastmod>/g)) {
      expect(m[1]! <= today).toBe(true);
    }
  });
});

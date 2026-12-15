import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Soumission de mod (10/12/2026) : retrait « Carte associée » et de la
// section « Contenu en anglais » (la traduction EN est assurée par le site,
// scripts/translate-en.mjs), ajout de l'option « Autre » + type libre.
import { LocaleProvider } from "@/components/i18n";
import { ModEditor } from "@/components/mod-editor";
import { emptyMod, type ModEntry } from "@/lib/mod-types";
import { hasHan } from "@/lib/bilingual";

const renderFr = (initial?: ModEntry) =>
  render(h(LocaleProvider, { initial: "fr", children: h(ModEditor, { initial }) }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ");
const entry = (over: Partial<ModEntry> = {}): ModEntry => ({
  ...emptyMod,
  id: "m1",
  origin: "community",
  status: "pending",
  revision: 0,
  created_at: "",
  updated_at: "",
  file_name: "",
  file_size: 0,
  sha256: "",
  has_file: false,
  ...over,
});

describe("formulaire de soumission de mod", () => {
  it("ne propose plus « Carte associée » ni la section « Contenu en anglais »", () => {
    const html = renderFr();
    expect(html).not.toMatch(/Carte associée|Associated map|Aucune carte associée/);
    expect(html).not.toMatch(/Contenu en anglais|English content/);
    for (const name of [
      "map_slug",
      "title_en",
      "summary_en",
      "description_en",
      "instructions_en",
      "compatibility_en",
    ])
      expect(html).not.toContain(`name="${name}"`);
    expect(hasHan(text(html))).toBe(false);
  });
  it("type « Autre » : champ libre affiché, prérempli en édition", () => {
    const html = renderFr(entry({ kind: "other", kind_custom: "Pack sonore" }));
    expect(html).toContain('name="kind_custom"');
    expect(html).toContain('value="Pack sonore"');
    expect(html).toContain("Type personnalisé (facultatif)");
  });
  it("type prédéfini : pas de champ libre", () => {
    expect(renderFr(entry({ kind: "visual" }))).not.toContain('name="kind_custom"');
  });
});

describe("contre-vérification : la routine EN couvre tous les champs retirés", () => {
  it("translate-en.mjs (mods) traduit title, summary, description, instructions, compatibility", () => {
    const script = readFileSync("scripts/translate-en.mjs", "utf8");
    const mod = script.match(/mod:\s*\{[\s\S]*?fields:\s*\{([^}]*)\}/)?.[1] ?? "";
    for (const field of ["title", "summary", "description", "instructions", "compatibility"])
      expect(mod, field).toMatch(new RegExp(`\\b${field}:\\s*\\d+`));
    const editor = readFileSync("components/mod-editor.tsx", "utf8");
    expect(editor).toContain(
      'translatedFields = ["title", "summary", "description", "instructions", "compatibility"]',
    );
  });
});

// Restructuration 11/12/2026 : section « 02 · Codes et instructions »
// retirée ; « Codes de mod en jeu » obligatoire dans « 01 · Essentiel ».
import { keepOmittedModFields, modCodeProblem, MOD_FORM_OMITTED } from "@/lib/mod-types";
import { ModPreviewCard } from "@/components/live-preview";

describe("codes de mod obligatoires (assistant : étape dédiée)", () => {
  it("plus de section 02, plus de champs installation / compatibilité", () => {
    const html = renderFr();
    expect(html).not.toMatch(/<span>02<\/span>/);
    expect(html).not.toMatch(/Codes et instructions d.utilisation/);
    expect(html).not.toMatch(/Toute nouvelle soumission doit fournir/);
    for (const name of ["instructions", "compatibility"]) expect(html).not.toContain(`name="${name}"`);
    expect(html).not.toMatch(/Installation, dépendances et ordre de chargement \(facultatif\)/);
    expect(html).not.toMatch(/Compatibilité, conflits et périmètre de test/);
  });
  // 15/12/2026 — assistant multi-étapes : le champ vit dans le panneau de
  // l'étape 04 « Codes et fichiers » (panneaux tous montés, inactifs
  // masqués), toujours dans la colonne principale avant l'aperçu (aside).
  it("champ codes en étape 04, obligatoire, aide de format conservée", () => {
    const html = renderFr();
    const step4 = html.indexOf('data-step="4"');
    const field = html.indexOf('name="mod_code"');
    expect(step4).toBeGreaterThan(-1);
    expect(field).toBeGreaterThan(step4);
    expect(field).toBeLessThan(html.indexOf('data-step="5"'));
    expect(field).toBeLessThan(html.indexOf("detail-aside"));
    expect(html).toContain("Codes de mod en jeu (obligatoire)");
    expect(html).not.toContain("Codes de mod en jeu (facultatif)");
    expect(html).toMatch(/<textarea[^>]*name="mod_code"[^>]*required/);
    expect(html).toContain("Mod gameplay : mod-…");
    expect(html).toContain("Un code mod-… par ligne");
    expect(hasHan(text(html))).toBe(false);
  });
  it("format invalide : erreur immédiate (aria-invalid + message)", () => {
    const html = renderFr(entry({ mod_code: "pas un code" }));
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Chaque ligne doit contenir un code mod-…");
  });
  it("fiche éditoriale (admin) : code facultatif", () => {
    const html = render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(ModEditor, { initial: entry({ origin: "curated" }), admin: true }),
      }),
    );
    expect(html).toContain("Codes de mod en jeu (facultatif)");
    expect(html).not.toMatch(/<textarea[^>]*name="mod_code"[^>]*required/);
  });
  it("modCodeProblem : même découpage que le serveur", () => {
    expect(modCodeProblem("")).toBe("missing");
    expect(modCodeProblem("  \n ")).toBe("missing");
    expect(modCodeProblem("", false)).toBeNull();
    expect(modCodeProblem("mod-ObN4zEbPvC6")).toBeNull();
    expect(modCodeProblem("Wave PVE: mod-MtNRIa6lil4\n\nVisuel : mod-TbiDQ5Es1k0  ")).toBeNull();
    expect(modCodeProblem("mod-ab")).toBe("invalid");
    expect(modCodeProblem("mod-ObN4zEbPvC6\nhello")).toBe("invalid");
    expect(modCodeProblem("mod-ObN4zEbPvC6 suite")).toBe("invalid");
  });
  it("l'éditeur n'envoie pas les champs retirés", () => {
    const editor = readFileSync("components/mod-editor.tsx", "utf8");
    expect(editor).toMatch(/if \(!omitted\.includes\(key\)\) form\.set\(key/);
    expect([...MOD_FORM_OMITTED]).toEqual([
      "instructions",
      "instructions_en",
      "compatibility",
      "compatibility_en",
      "game_version",
    ]);
    // Le champ « version du jeu » n'est plus rendu par l'éditeur.
    expect(editor).not.toMatch(/name="game_version"/);
  });
});

describe("serveur : champs installation / compatibilité absents de la payload", () => {
  const route = readFileSync("app/api/mods/[[...path]]/route.ts", "utf8");
  it("facultatifs dans le schéma zod (absence ≠ 400)", () => {
    for (const f of MOD_FORM_OMITTED)
      expect(route).toMatch(new RegExp(`\\b${f}: z\\.string\\(\\)\\.trim\\(\\)\\.max\\(\\d+\\)\\.optional\\(\\)`));
  });
  it("règle « code OU URL OU fichier » inchangée", () => {
    expect(route).toContain("if (creating && !body.mod_code && !body.source_url && !file_key)");
  });
  it("édition : valeurs existantes conservées ; création : vides", () => {
    const prev = JSON.stringify({ instructions: "Charger A puis B", compatibility_en: "Tested", x: 1 });
    const parsed = { title: "t" };
    expect(keepOmittedModFields(parsed, prev)).toEqual({
      title: "t",
      instructions: "Charger A puis B",
      instructions_en: "",
      compatibility: "",
      compatibility_en: "Tested",
      game_version: "",
    });
    expect(keepOmittedModFields({}, null)).toEqual({
      instructions: "",
      instructions_en: "",
      compatibility: "",
      compatibility_en: "",
      game_version: "",
    });
    // Version du jeu historique conservée à l'édition (aucune perte de données).
    expect(keepOmittedModFields({}, JSON.stringify({ game_version: "297.4" })).game_version).toBe("297.4");
    expect(keepOmittedModFields({}, "{corrompu")).toMatchObject({ instructions: "" });
    // Un ancien client qui envoie encore les champs garde la main.
    expect(keepOmittedModFields({ instructions: "neuf" }, prev).instructions).toBe("neuf");
  });
});

describe("aperçu : nouvelle structure", () => {
  const preview = (over: Partial<ModEntry>, codeRequired = true) =>
    render(
      h(LocaleProvider, {
        initial: "fr",
        children: h(ModPreviewCard, { data: { ...emptyMod, ...over }, codeRequired }),
      }),
    );
  it("codes affichés ; rappel « obligatoire » quand vide ; aucun bloc vide", () => {
    expect(preview({ mod_code: "Visuel : mod-TbiDQ5Es1k0" })).toContain("mod-TbiDQ5Es1k0");
    const empty = preview({});
    expect(empty).toContain("Aucun code de mod saisi (obligatoire).");
    expect(empty).not.toMatch(/Installation, dépendances|Compatibilité/);
  });
  it("données existantes d'installation toujours affichées (comme la fiche)", () => {
    expect(preview({ instructions: "Charger A puis B" })).toContain("Charger A puis B");
  });
});

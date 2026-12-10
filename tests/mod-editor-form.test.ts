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

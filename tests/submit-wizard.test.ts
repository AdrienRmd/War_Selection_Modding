import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Assistant de soumission multi-étapes (15/12/2026, demande joueur) :
// une question à la fois, progression visible, retour sans perte, envoi
// final inchangé. Ici : structure SSR (tous les champs restent montés,
// seuls les panneaux inactifs sont masqués), i18n ×3 immédiate, boutons,
// récapitulatif, CSS de transition (reduced-motion), aucune couleur neuve.
// La navigation vivante (validation par étape, allers-retours sans perte,
// envoi réel) est couverte par scripts/test-submit-wizard-e2e.mjs.

import { LocaleProvider } from "@/components/i18n";
import { SubmissionForm } from "@/components/submission-form";
import { SubmitWizard } from "@/components/submit-wizard";
import { ModEditor } from "@/components/mod-editor";
import { emptyMod, type ModEntry } from "@/lib/mod-types";
import { catalogs, makeT } from "@/lib/i18n/catalog";
import { hasHan } from "@/lib/bilingual";
import type { Locale } from "@/lib/i18n";

const renderIn = (el: ReactElement, locale: Locale) =>
  render(h(LocaleProvider, { initial: locale, children: el }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ");
const entry = (over: Partial<ModEntry> = {}): ModEntry => ({
  ...emptyMod,
  id: "m1",
  origin: "community",
  status: "pending",
  revision: 0,
  created_at: "",
  updated_at: "",
  file_name: "mod.lua",
  file_size: 10,
  sha256: "",
  has_file: true,
  ...over,
});

// Champs historiques du formulaire de carte — AUCUN ne doit disparaître de
// l'assistant (ils sont répartis par étape, jamais retirés).
const MAP_FIELDS = [
  "title",
  "author",
  "players",
  "map_code",
  "summary",
  "description",
  "mods",
  "file",
  "cover",
];
const MOD_FIELDS = [
  "title",
  "author",
  "summary",
  "description",
  "mod_code",
  "source_url",
  "license",
  "file",
];

describe("assistant — structure SSR (carte /submit)", () => {
  it("étape 1 visible (nom + auteur), étapes suivantes masquées, toutes montées", () => {
    const html = renderIn(h(SubmissionForm, { initialAuthor: "Maréchal Neige" }), "fr");
    // 5 panneaux, tous présents dans le DOM (retour sans perte de saisie).
    for (let i = 1; i <= 5; i++) expect(html).toContain(`data-step="${i}"`);
    // Seule la première étape est visible : hidden sur les 4 autres.
    expect(html).toMatch(/<section class="sw-panel" data-step="1"/);
    for (let i = 2; i <= 5; i++)
      expect(html).toMatch(new RegExp(`<section class="sw-panel" hidden="" data-step="${i}"`));
  });
  it("aucun champ retiré : les 9 champs historiques restent dans le formulaire", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    for (const name of MAP_FIELDS)
      expect(html, name).toMatch(new RegExp(`name="${name}"`));
  });
  it("étape 1 = nom + auteur prérempli (SB7-a conservé)", () => {
    const html = renderIn(h(SubmissionForm, { initialAuthor: "Maréchal Neige" }), "fr");
    const step1 = html.slice(html.indexOf('data-step="1"'), html.indexOf('data-step="2"'));
    expect(step1).toContain('name="title"');
    expect(step1).toContain('name="author"');
    expect(step1).toContain('value="Maréchal Neige"');
    expect(step1).not.toContain('name="players"');
    // Étape 2 = joueurs max + type (demande explicite du joueur).
    const step2 = html.slice(html.indexOf('data-step="2"'), html.indexOf('data-step="3"'));
    expect(step2).toContain('name="players"');
    expect(step2).toContain("Type de carte");
  });
  it("progression visible : 5 libellés d'étape, compteur 1/5, barre remplie à 20 %", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    expect(html).toContain("Nom et auteur");
    expect(html).toContain("Réglages de partie");
    expect(html).toContain("Description");
    expect(html).toContain("Partage et fichiers");
    expect(html).toContain("Vérification et envoi");
    expect(html).toContain("Étape 1 sur 5");
    expect(html).toMatch(/width: ?20%/);
  });
  it("boutons Précédent (désactivé en étape 1) / Continuer, envoi final inchangé", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    expect(html).toContain("Continuer");
    expect(html).toContain("Précédent");
    // Précédent désactivé en étape 1 (pas d'étape antérieure).
    const back = html.indexOf("Précédent");
    expect(html.slice(html.lastIndexOf("<button", back), back)).toContain("disabled");
    // L'envoi part toujours du même formulaire / même API (aucun changement serveur).
    const src = readFileSync("components/submission-form.tsx", "utf8");
    expect(src).toContain('fetch("/api/atlas/submissions"');
    expect(src).toContain('headers: { "X-Submission-Id": id.current }');
    expect(src).toContain('noValidate');
  });
  it("récapitulatif final dans l'étape 5, avec autorisation et bouton d'envoi", () => {
    const html = renderIn(h(SubmissionForm, { initialAuthor: "Maréchal Neige" }), "fr");
    const step5 = html.slice(html.indexOf('data-step="5"'), html.indexOf("</form>"));
    expect(step5).toContain("Récapitulatif final");
    expect(step5).toContain("(non renseigné)");
    expect(step5).toContain("Nom de la carte");
    expect(step5).toContain("Joueurs maximum");
    // Le bouton d'envoi (action finale) n'est rendu qu'en dernière étape
    // (navigation), mais il reste LE bouton submit du formulaire.
    const src = readFileSync("components/submission-form.tsx", "utf8");
    expect(src).toMatch(/finalAction=\{\s*<Button[\s\S]*?type="submit" disabled=\{busy \|\| !rights\}/);
    // L'aperçu live (aside, chantier F) reste à côté, comme avant.
    expect(html).toContain("Aperçu en direct");
  });
});

describe("assistant — structure SSR (mod /submit/mod)", () => {
  it("nouvelle soumission : 5 étapes, champs répartis, champs historiques tous présents", () => {
    const html = renderIn(h(ModEditor, {}), "fr");
    for (let i = 1; i <= 5; i++) expect(html).toContain(`data-step="${i}"`);
    for (const name of MOD_FIELDS)
      expect(html, name).toMatch(new RegExp(`name="${name}"`));
    const step1 = html.slice(html.indexOf('data-step="1"'), html.indexOf('data-step="2"'));
    expect(step1).toContain('name="title"');
    expect(step1).toContain('name="author"');
    const step4 = html.slice(html.indexOf('data-step="4"'), html.indexOf('data-step="5"'));
    expect(step4).toContain('name="mod_code"');
    expect(step4).toContain('name="source_url"');
    expect(step4).toContain('name="file"');
  });
  it("envoi final inchangé : même bouton, même endpoint, validateAll avant les garde-fous", () => {
    const src = readFileSync("components/mod-editor.tsx", "utf8");
    expect(src).toContain('initial ? `/api/mods/${encodeURIComponent(initial.id)}` : "/api/mods"');
    expect(src).toContain("wizard.current.validateAll()");
    expect(src).toMatch(/noValidate/);
  });
  it("édition d'un dossier existant : formulaire d'un bloc, PAS d'assistant", () => {
    const html = renderIn(h(ModEditor, { initial: entry() }), "fr");
    expect(html).not.toContain("data-step=");
    expect(html).not.toContain("sw-panels");
    expect(html).toContain("Enregistrer et soumettre à nouveau à la modération");
    expect(html).toContain("Supprimer définitivement ce mod");
  });
});

describe("assistant — message d'erreur des garde-fous (correctif post-revue)", () => {
  it("le slot banner est rendu en tête de l'assistant, hors de tout panneau", () => {
    const html = renderIn(
      h(SubmitWizard, {
        steps: [
          {
            id: "s1",
            label: "Étape",
            heading: "Titre",
            content: h("input", { name: "x", required: true }),
          },
        ],
        finalAction: h("button", { type: "submit" }, "Envoyer"),
        banner: h("div", { className: "notice error", role: "alert" }, "Message de garde"),
      }),
      "fr",
    );
    // En tête : AVANT la barre de progression, donc visible sur toute étape.
    expect(html.indexOf('class="notice error"')).toBeGreaterThan(-1);
    expect(html.indexOf('class="notice error"')).toBeLessThan(html.indexOf('class="sw-progress"'));
    // Jamais dans un panneau d'étape (un panneau masqué cacherait l'erreur).
    const panel = html.slice(html.indexOf('class="sw-panel"'));
    expect(panel.indexOf("notice error")).toBe(-1);
  });
  it("la carte passe son erreur au banner (plus de notice dans le panneau étape 5)", () => {
    const src = readFileSync("components/submission-form.tsx", "utf8");
    expect(src).toMatch(/banner=\{\s*error \? \(\s*<div className="notice error" role="alert">/);
    // Le contenu de l'étape 5 (id "confirm" → finalAction) ne rend plus le notice.
    const step5 = src.slice(src.indexOf('id: "confirm"'), src.indexOf("finalAction="));
    expect(step5, "étape 5 ne doit plus contenir notice error").not.toContain("notice error");
    // Le wizard rend bien le banner en tête (garde structurelle du correctif).
    const wizard = readFileSync("components/submit-wizard.tsx", "utf8");
    const head = wizard.slice(wizard.indexOf("return ("), wizard.indexOf('className="sw-progress"'));
    expect(head).toContain("{banner}");
  });
  it("SSR : aucune notice dans les panneaux (l'état initial est sans erreur)", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    expect(html).not.toMatch(/sw-panel[\s\S]*?notice error/);
  });
});

describe("assistant — i18n ×3 immédiate (catalogue typé)", () => {
  it("les clés submit.* existent dans les trois catalogues (non vides)", () => {
    for (const key of [
      "submit.progress",
      "submit.stepOf",
      "submit.back",
      "submit.next",
      "submit.mapSteps.name",
      "submit.mapSteps.confirm",
      "submit.modSteps.profile",
      "submit.modHeadings.shareIntro",
      "submit.recap.title",
      "submit.recap.empty",
    ] as const) {
      for (const locale of ["fr", "en", "zh", "ru"] as const) {
        expect(makeT(locale)(key), `${locale} ${key}`).toMatch(/\S/);
      }
    }
    expect(makeT("fr")("submit.stepOf", { n: 2, total: 5 })).toBe("Étape 2 sur 5");
    expect(makeT("zh")("submit.stepOf", { n: 2, total: 5 })).toBe("第 2 步，共 5 步");
    expect(makeT("en")("submit.next")).toBe("Continue");
  });
  it("le libellé d'étape suit la locale dès le rendu serveur (fr / en / zh)", () => {
    for (const [locale, label] of [
      ["fr", "Nom et auteur"],
      ["en", "Name &amp; author"],
      ["zh", "命名与署名"],
    ] as const) {
      const html = renderIn(h(SubmissionForm, {}), locale);
      expect(html, locale).toContain(label);
      expect(html, locale).toContain(locale === "fr" ? "Continuer" : locale === "en" ? "Continue" : "下一步");
    }
  });
  it("fr : aucun caractère chinois dans l'assistant de carte", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    expect(hasHan(text(html))).toBe(false);
  });
  it("parité des clés du catalogue (submit.*) entre locales", () => {
    const flat = (node: unknown, prefix = ""): string[] =>
      typeof node === "string"
        ? [prefix]
        : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
            flat(v, prefix ? `${prefix}.${k}` : k),
          );
    const ref = flat(catalogs.en.submit).sort();
    expect(flat(catalogs.fr.submit).sort()).toEqual(ref);
    expect(flat(catalogs.zh.submit).sort()).toEqual(ref);
  });
});

describe("assistant — mouvement sobre et reduced-motion (CSS partagé)", () => {
  const css = readFileSync("app/pages-ds.css", "utf8");
  it("transition 200–300 ms en keyframes, posée seulement après navigation JS", () => {
    expect(css).toMatch(/@keyframes sw-in-fwd/);
    expect(css).toMatch(/@keyframes sw-in-back/);
    expect(css).toMatch(/\.sw-panel\.sw-in-fwd\s*\{\s*animation: sw-in-fwd \d+ms/);
    const ms = Number(css.match(/animation: sw-in-fwd (\d+)ms/)?.[1] ?? 0);
    expect(ms).toBeGreaterThanOrEqual(200);
    expect(ms).toBeLessThanOrEqual(300);
    // La classe n'est JAMAIS dans le rendu serveur (état initial « none ») :
    // sans JS, aucune transition ; au chargement, la 1ʳᵉ étape ne s'anime pas.
    const wizard = readFileSync("components/submit-wizard.tsx", "utf8");
    expect(wizard).toContain('const [anim, setAnim] = useState<"none" | "fwd" | "back">("none")');
    expect(wizard).toMatch(/i === step && anim !== "none" \? ` sw-in-/);
  });
  it("prefers-reduced-motion : animation et transitions coupées (état final direct)", () => {
    const reduce = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/g)?.join("\n") ?? "";
    expect(reduce).toMatch(/\.sw-panel\.sw-in-fwd,\s*\n?\s*\.sw-panel\.sw-in-back\s*\{\s*animation: none/);
    expect(css).toMatch(/html\[data-motion="off"\] \.sw-panel\s*\{\s*animation: none/);
  });
  it("aucune couleur hex/rgb/hsl neuve dans les fichiers touchés", () => {
    for (const file of [
      "components/submit-wizard.tsx",
      "components/submission-form.tsx",
      "components/mod-editor.tsx",
      "lib/i18n/catalog/sections/submit.en.ts",
      "lib/i18n/catalog/sections/submit.fr.ts",
      "lib/i18n/catalog/sections/submit.zh.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    }
    // Bloc .sw-* : uniquement des jetons --ds-* (aucune valeur de couleur).
    const block = css.slice(css.indexOf(".sw-progress"));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });
  it("mobile L11 : libellés masqués sous 640 px, boutons pleine largeur, césure des valeurs", () => {
    const block = css.slice(css.indexOf(".sw-progress"));
    expect(block).toMatch(/\.sw-step-label\s*\{\s*display: none/);
    expect(block).toMatch(/\.sw-footer \.button\s*\{\s*width: 100%/);
    expect(block).toMatch(/\.sw-recap dd\s*\{[\s\S]*?overflow-wrap: anywhere/);
    expect(block).toMatch(/min-width: 0/);
  });
});

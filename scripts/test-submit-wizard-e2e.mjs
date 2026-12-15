#!/usr/bin/env node
/** E2E assistant de soumission multi-étapes (15/12/2026) — preuve
 *  navigateur sur /submit (carte) et /submit/mod (mod), base scratch :
 *    1. parcours complet étape par étape, POST réel vers l'API existante ;
 *    2. allers-retours SANS perte de saisie (champs conservés, fichier
 *       exclu du test mais jamais démonté — panneaux masqués, pas retirés) ;
 *    3. validation PAR étape (Continuer bloqué, focus sur le champ),
 *       et garde final : soumission refusée si une étape antérieure est
 *       invalide (navigation libre par la barre de progression) ;
 *    4. Entrée dans un champ = « Continuer » (jamais de soumission implicite) ;
 *    5. focus clavier après bascule (en-tête d'étape) ;
 *    6. transition animée ~240 ms en condition normale, AUCUNE animation
 *       sous prefers-reduced-motion (état final direct) ;
 *    7. i18n immédiate fr/en/zh (étiquettes d'étapes, boutons, compteur) ;
 *    8. mobile 375 px : aucun débordement horizontal, boutons empilés.
 *
 *  Serveur : dev vinext lancé depuis une COPIE dont la .wrangler/state est
 *  une base scratch (sur le VPS, ~/war_selecion/.wrangler/state = PROD).
 *  Usage : E2E_STATE_DIR=<scratch> [E2E_CHROMIUM=<binaire>] \
 *          node scripts/test-submit-wizard-e2e.mjs [origin] */
import { chromium } from "playwright";
import { seedTestSession } from "./lib/test-session.mjs";

const origin = process.argv[2] || "http://127.0.0.1:5199";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error("Tests are restricted to a local, non-production origin.");

const report = [];
const check = (name, ok, detail = "") => {
  if (!ok) throw new Error(`FAIL ${name} ${detail}`);
  report.push(name);
  console.log("PASS", name, detail);
};

const stamp = Date.now();
const author = seedTestSession({
  email: `qa-wizard-${stamp}@ws-atlas.test`,
  displayName: `QA Wizard ${stamp}`,
});
const [, sessionToken] = author.cookie.split("=");
check("session auteur seedée (D1 scratch)", !!sessionToken);

const browser = await chromium.launch(
  process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {},
);
const cookies = (locale, extra = []) => [
  { name: "atlas_locale", value: locale, url: origin },
  ...extra.map(([name, value]) => ({ name, value, url: origin })),
];
const stepPanel = (n) => `.sw-panel[data-step="${n}"]`;
/** textContent (stable) : innerText subirait le text-transform: uppercase
 *  des libellés mono-capitales (ÉTAPE 1 SUR 5). */
const textOf = (page, selector) =>
  page.evaluate((sel) => document.querySelector(sel)?.textContent ?? "", selector);

// ---------------------------------------------------------------- carte /submit
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addCookies(cookies("fr", [["atlas_session", sessionToken]]));
const page = await ctx.newPage();
const posts = [];
page.on("request", (r) => {
  if (r.method() === "POST" && r.url().includes("/api/")) posts.push(r.url());
});
await page.goto(`${origin}/submit`, { waitUntil: "networkidle" });
await page.locator("form.atlas-form").waitFor({ state: "visible", timeout: 20000 });

check("étape 1 seule visible, 4 masquées", (await page.locator(`${stepPanel(1)}`).isVisible()) && (await page.locator(`${stepPanel(2)}`).isHidden()));
check(
  "étape 1 = nom + auteur prérempli (SB7-a)",
  (await page.locator(`${stepPanel(1)} input[name="title"]`).count()) === 1 &&
    (await page.locator(`${stepPanel(1)} input[name="author"]`).inputValue()) === author.displayName,
);
const progress1 = await textOf(page, ".sw-progress");
check(
  "progression : Étape 1 sur 5 + libellés + barre 20 %",
  progress1.includes("Étape 1 sur 5") && progress1.includes("Nom et auteur") &&
    (await page.evaluate(() => document.querySelector(".sw-meter > span")?.style.width)) === "20%",
);

const title = `QA wizard ${stamp}`;
await page.locator('input[name="title"]').fill(title);
// Transition animée en condition normale (compositeur, ~240 ms).
// Contrôle déterministe (pas de fenêtre temporelle) : la classe de
// transition est posée sur le panneau entrant et l'animation CSS effective
// (keyframes + 240 ms) est résolue par le moteur — le lancement effectif a
// été vérifié par getAnimations() en diagnostic ; sous prefers-reduced-motion
// le contrôle dédié ci-dessous exige zéro animation.
const [animOk] = await Promise.all([
  page
    .waitForFunction(
      () => {
        const el = document.querySelector('.sw-panel[data-step="2"]');
        if (!el) return false;
        const cs = getComputedStyle(el);
        return (
          el.classList.contains("sw-in-fwd") &&
          cs.animationName === "sw-in-fwd" &&
          cs.animationDuration === "0.24s"
        );
      },
      { polling: 50, timeout: 3000 },
    )
    .then(() => true)
    .catch(() => false),
  page.getByRole("button", { name: "Continuer" }).click(),
]);
check("transition de l'étape entrante : classe sw-in-fwd + animation 240 ms appliquée", animOk);
check("bascule vers l'étape 2 (joueurs max + type)", await page.locator(`${stepPanel(2)} input[name="players"]`).isVisible());
check(
  "focus clavier posé sur l'en-tête de l'étape arrivée",
  (await page.evaluate(() => {
    const el = document.activeElement;
    return el?.tagName === "H2" && el.closest(".sw-panel")?.dataset.step === "2";
  })),
);

// Retour arrière sans perte, puis retour avant sans perte.
await page.getByRole("button", { name: "Précédent" }).click();
check(
  "retour arrière : saisie conservée (titre)",
  (await page.locator('input[name="title"]').inputValue()) === title &&
    (await page.locator(stepPanel(1)).isVisible()),
);
await page.getByRole("button", { name: "Continuer" }).click();
check("retour avant : étape 2, valeur joueurs intacte", (await page.locator('input[name="players"]').inputValue()) === "30");

// Validation PAR étape : champ vidé → Continuer bloque et focalise le champ.
await page.getByRole("button", { name: "Précédent" }).click();
await page.locator('input[name="title"]').fill("");
await page.getByRole("button", { name: "Continuer" }).click();
check(
  "validation par étape : reste en étape 1, focus sur le champ requis",
  (await page.locator(stepPanel(1)).isVisible()) &&
    (await page.evaluate(() => document.activeElement?.name)) === "title",
);
await page.locator('input[name="title"]').fill(title);

// Entrée dans un champ = Continuer (aucune soumission implicite du form).
await page.locator('input[name="title"]').press("Enter");
check(
  "Entrée = Continuer (étape 2), pas de POST",
  (await page.locator(stepPanel(2)).isVisible()) && posts.length === 0,
);
await page.locator('input[name="players"]').press("Enter");
check("Entrée en étape 2 → étape 3 (description)", await page.locator(`${stepPanel(3)} textarea[name="description"]`).isVisible());

await page.locator('input[name="summary"]').fill("Carte de test de l'assistant local.");
await page
  .locator('textarea[name="description"]')
  .fill("Donnée de test locale : validation du parcours étape par étape de l'assistant de soumission.");
await page.getByRole("button", { name: "Continuer" }).click();
check("étape 4 : code de partage + fichiers", await page.locator('input[name="map_code"]').isVisible());

// Navigation libre : saut direct vers l'étape 5 par la barre de progression.
await page.getByRole("button", { name: "Vérification et envoi" }).click();
check(
  "navigation libre par la barre : étape 5 + récapitulatif",
  (await page.locator(stepPanel(5)).isVisible()) && (await page.getByText("Récapitulatif final").count()) >= 1,
);
const recap1 = await textOf(page, `${stepPanel(5)} .sw-recap`);
check(
  "récapitulatif à jour : titre + joueurs + code absent",
  recap1.includes(title) && recap1.includes("30") && !recap1.includes("map-"),
);
// Garde final : une étape antérieure est incomplète → l'envoi est refusé
// et l'assistant ramène sur l'étape fautive (champ focalisé). Le clic est
// distribué en synchrone : le bouton disparaît DANS le gestionnaire
// (bascule d'étape) — un clic Playwright attendrait un élément détaché.
await page.locator('.check-line.rights [role="checkbox"]').click();
await page.evaluate(() => {
  const btn = document.querySelector('button[type="submit"]');
  if (!(btn instanceof HTMLButtonElement)) throw new Error("bouton d'envoi introuvable");
  btn.click();
});
await page.waitForTimeout(300);
// Correctif post-revue (15/12) : le message d'erreur des garde-fous vit
// maintenant EN TÊTE de l'assistant (hors des panneaux) — il doit rester
// visible pendant que le wizard ramène à l'étape fautive.
const banner = page.locator(".submit-wizard .notice.error");
check(
  "envoi refusé (étape 4 incomplète) : bascule sur l'étape fautive, focus map_code, zéro POST",
  (await page.locator(stepPanel(4)).isVisible()) &&
    (await page.evaluate(() => document.activeElement?.name)) === "map_code" &&
    posts.length === 0,
);
check(
  "erreur de garde VISIBLE en tête de l'assistant (hors panneau masqué), au-dessus de la progression",
  (await banner.isVisible()) &&
    (await page.locator(".sw-panel .notice.error").count()) === 0 &&
    (await banner.boundingBox()).y < (await page.locator(".sw-progress").boundingBox()).y &&
    /Saisissez un code de partage/.test(await banner.innerText()),
);

// Parcours final : code de partage, puis envoi réel. NB : les droits,
// cochés pour le garde précédent, restent cochés (le refus ne les
// réinitialise pas) — ne pas les re-cliquer, cela les décocherait.
await page.locator('input[name="map_code"]').fill(`map-${String(stamp).slice(-8)}`);
await page.getByRole("button", { name: "Continuer" }).click();
const submitResp = page.waitForResponse(
  (r) => r.url().endsWith("/api/atlas/submissions") && r.request().method() === "POST",
);
const rightsOn = await page.evaluate(
  () => document.querySelector('.check-line.rights [role="checkbox"]')?.getAttribute("aria-checked") === "true",
);
if (!rightsOn) await page.locator('.check-line.rights [role="checkbox"]').click();
await page.locator('button[type="submit"]').click();
const sr = await submitResp;
check("soumission via l'assistant → même API (POST /api/atlas/submissions)", sr.status() < 300, `(${sr.status()})`);
await page.getByText("SOUMISSION REÇUE").waitFor({ state: "visible", timeout: 10000 });
check("accusé de réception affiché", true);
const mine = await (await ctx.request.get(`${origin}/api/atlas/submissions`)).json();
const mapItem = (mine.items ?? []).find((m) => m.title === title);
check("API auteur : carte pending enregistrée", mapItem?.status === "pending");
await ctx.close();

// ------------------------------------------------------- prefers-reduced-motion
const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await rmCtx.addCookies(cookies("fr", [["atlas_session", sessionToken]]));
const rmPage = await rmCtx.newPage();
await rmPage.emulateMedia({ reducedMotion: "reduce" });
await rmPage.goto(`${origin}/submit`, { waitUntil: "networkidle" });
await rmPage.locator("form.atlas-form").waitFor({ state: "visible", timeout: 20000 });
await rmPage.locator('input[name="title"]').fill(`RM ${stamp}`);
await rmPage.getByRole("button", { name: "Continuer" }).click();
check(
  "reduced-motion : aucune animation, état final direct (étape 2 visible)",
  (await rmPage.locator(stepPanel(2)).isVisible()) &&
    (await rmPage.evaluate(
      () => document.querySelector('.sw-panel[data-step="2"]')?.getAnimations().length ?? 99,
    )) === 0,
);
await rmCtx.close();

// ----------------------------------------------------------------- i18n en / zh
for (const [locale, count, next] of [
  ["en", "Step 1 of 5", "Continue"],
  ["zh", "第 1 步，共 5 步", "下一步"],
]) {
  const i18nCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await i18nCtx.addCookies(cookies(locale, [["atlas_session", sessionToken]]));
  const i18nPage = await i18nCtx.newPage();
  await i18nPage.goto(`${origin}/submit`, { waitUntil: "networkidle" });
  await i18nPage.locator("form.atlas-form").waitFor({ state: "visible", timeout: 20000 });
  const progress = await textOf(i18nPage, ".sw-progress");
  check(
    `i18n ${locale} : compteur + libellés + bouton`,
    progress.includes(count) && progress.includes(locale === "en" ? "Name & author" : "命名与署名") &&
      (await i18nPage.getByRole("button", { name: next }).count()) >= 1,
  );
  await i18nCtx.close();
}

// ---------------------------------------------------------------- mobile 375 px
const mobCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
await mobCtx.addCookies(cookies("fr", [["atlas_session", sessionToken]]));
const mobPage = await mobCtx.newPage();
await mobPage.goto(`${origin}/submit`, { waitUntil: "networkidle" });
await mobPage.locator("form.atlas-form").waitFor({ state: "visible", timeout: 20000 });
// NB : la page elle-même déborde de ~6 px à 375 px pour un visiteur
// connecté — en-tête historique (.atlas-nav-toggle poussé par le menu
// compte), présent AVANT l'assistant et hors périmètre de cette mission.
// Ici on prouve que l'ASSISTANT ne déborde pas.
const mob = await mobPage.evaluate(() => {
  const doc = document.documentElement;
  const parts = [...document.querySelectorAll(".sw-progress, .sw-steps, .sw-panel, .sw-footer, .sw-recap, form.atlas-form")];
  const offenders = parts.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.right > doc.clientWidth + 1 || r.left < -1;
  });
  return {
    offenders: offenders.map((el) => el.className),
    inputs16: [...document.querySelectorAll(".sw-panel input, .sw-panel textarea")].every(
      (el) => parseFloat(getComputedStyle(el).fontSize) >= 16,
    ),
  };
});
check(
  "mobile 375 px : l'assistant ne déborde pas, inputs ≥ 16 px",
  mob.offenders.length === 0 && mob.inputs16,
  JSON.stringify(mob.offenders),
);
check(
  "mobile : libellés d'étapes masqués, boutons pleine largeur du pied",
  (await mobPage.evaluate(() => {
    const label = document.querySelector(".sw-step-label");
    const footer = document.querySelector(".sw-footer");
    const button = document.querySelector(".sw-footer .button");
    return (
      !!label && getComputedStyle(label).display === "none" &&
      !!footer && !!button &&
      Math.abs(button.getBoundingClientRect().width - footer.clientWidth) < 4
    );
  })),
);
await mobCtx.close();

// ---------------------------------------------------------------- mod /submit/mod
const modCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await modCtx.addCookies(cookies("fr", [["atlas_session", sessionToken]]));
const modPage = await modCtx.newPage();
const modPosts = [];
modPage.on("request", (r) => {
  if (r.method() === "POST" && r.url().endsWith("/api/mods")) modPosts.push(r.url());
});
await modPage.goto(`${origin}/submit/mod`, { waitUntil: "networkidle" });
await modPage.locator("form.map-editor").waitFor({ state: "visible", timeout: 20000 });
check(
  "mod : étape 1 (nom + auteur), étapes 2-5 masquées",
  (await modPage.locator(`${stepPanel(1)} input[name="title"]`).isVisible()) &&
    (await modPage.locator(stepPanel(3)).isHidden()),
);
const modTitle = `QA mod wizard ${stamp}`;
await modPage.locator('input[name="title"]').fill(modTitle);
await modPage.locator('input[name="author"]').fill(author.displayName);
await modPage.getByRole("button", { name: "Continuer" }).click();
check("mod : étape 2 = type + état d'utilisation", await modPage.locator(`${stepPanel(2)} button[role="combobox"]`).first().isVisible());
await modPage.getByRole("button", { name: "Continuer" }).click();
await modPage.locator('textarea[name="summary"]').fill("Mod de test de l'assistant local.");
await modPage
  .locator('textarea[name="description"]')
  .fill("Donnée de test locale : validation du parcours étape par étape du formulaire de Mod.");
await modPage.getByRole("button", { name: "Continuer" }).click();
check("mod : étape 4 = codes + source + licence + fichier", (await modPage.locator('textarea[name="mod_code"]').isVisible()) && (await modPage.locator('input[name="source_url"]').isVisible()));
await modPage.locator('textarea[name="mod_code"]').fill(`mod-${String(stamp).slice(-8)}`);
await modPage.getByRole("button", { name: "Continuer" }).click();
const modRecap = await textOf(modPage, `${stepPanel(5)} .sw-recap`);
check(
  "mod : récapitulatif (titre, auteur, 1 code)",
  modRecap.includes(modTitle) && modRecap.includes(author.displayName) && /1 code/.test(modRecap),
);
const modResp = modPage.waitForResponse(
  (r) => r.url().endsWith("/api/mods") && r.request().method() === "POST",
);
await modPage.locator('.check-line.rights [role="checkbox"]').click();
await modPage.locator('button[type="submit"]').click();
const mr = await modResp;
check("mod : soumission via l'assistant → même API (POST /api/mods)", mr.status() < 300, `(${mr.status()})`);
await modPage.waitForURL(/\/submissions$/, { timeout: 10000 });
check("mod : redirection vers « Mes soumissions »", true);
await modCtx.close();

await browser.close();
console.log(`\nOK — ${report.length} contrôles assistant de soumission passés`);

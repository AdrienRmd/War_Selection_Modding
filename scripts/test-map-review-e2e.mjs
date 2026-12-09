#!/usr/bin/env node
/** E2E modération des cartes — bouton « Approuver et publier » (09/12/2026).
 *  Incident : l'admin cliquait sur un bouton désactivé sans savoir pourquoi
 *  (garde SB5-c/D6 : 4 vérifications + avis ≥ 5 caractères). Ce script prouve
 *  que la garde tient ET qu'elle est désormais expliquée par un indice vivant.
 *
 *   1. auteur (session seedée dans la D1 scratch) soumet une carte par CODE
 *      SEUL via le vrai formulaire /submit → pending, invisible en public ;
 *   2. /admin (admin local __sites_local_auth=1, dev uniquement) : la carte
 *      pending est listée ; bouton inerte (disabled, aucun dialog, aucun
 *      PATCH) et indice role=status/aria-live visible, mis à jour à chaque
 *      case cochée et à chaque saisie de l'avis ;
 *   3. 4 cases + avis → indice « prêt », bouton actif → dialog FR complet →
 *      « Confirmer la publication » → PATCH 200 ;
 *   4. statut approved via l'API publique ET page /maps/{id} anonyme ;
 *   5. indice traduit en/zh.
 *
 *  Serveur : dev vinext lancé depuis une COPIE dont la .wrangler/state est
 *  une base scratch (sur le VPS, ~/war_selecion/.wrangler/state = PROD).
 *  Usage : E2E_STATE_DIR=<scratch> [E2E_CHROMIUM=<binaire>] [E2E_SHOT_DIR=<dir>] \
 *          node scripts/test-map-review-e2e.mjs [origin] */
import { chromium } from "playwright";
import { seedTestSession } from "./lib/test-session.mjs";

const origin = process.argv[2] || "http://127.0.0.1:5199";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error("Tests are restricted to a local, non-production origin.");
const shotDir = process.env.E2E_SHOT_DIR || "/tmp";

const report = [];
const check = (name, ok, detail = "") => {
  if (!ok) throw new Error(`FAIL ${name} ${detail}`);
  report.push(name);
  console.log("PASS", name, detail);
};

const stamp = Date.now();
const title = `QA review e2e ${stamp}`;
const author = seedTestSession({
  email: `qa-review-${stamp}@ws-atlas.test`,
  displayName: `QA Review ${stamp}`,
});
const [, sessionToken] = author.cookie.split("=");
check("session auteur seedée (D1 scratch)", !!sessionToken);

// E2E_CHROMIUM : binaire Chromium explicite si la révision attendue par la
// version de Playwright n'est pas dans ~/.cache/ms-playwright.
const browser = await chromium.launch(
  process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {},
);
const cookies = (locale, extra = []) => [
  { name: "atlas_locale", value: locale, url: origin },
  ...extra.map(([name, value]) => ({ name, value, url: origin })),
];

// ---------------------------------------------------------------- 1. soumission
const authorCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await authorCtx.addCookies(cookies("fr", [["atlas_session", sessionToken]]));
let page = await authorCtx.newPage();
await page.goto(`${origin}/submit`, { waitUntil: "networkidle" });
const form = page.locator("form.atlas-form");
await form.waitFor({ state: "visible", timeout: 15000 });
await form.locator('input[name="title"]').fill(title);
await form.locator('input[name="author"]').fill(`QA Review ${stamp}`);
await form.locator('input[name="game_version"]').fill("QA-local");
await form.locator('input[name="map_code"]').fill(`map-${String(stamp).slice(-8)}`);
await form.locator('[name="summary"]').fill("Carte de test locale pour la modération.");
await form
  .locator('[name="description"]')
  .fill("Donnée de test locale uniquement : vérifie le flux d'approbation admin.");
await form.locator('.check-line.rights [role="checkbox"]').click();
const submitResp = page.waitForResponse(
  (r) => r.url().endsWith("/api/atlas/submissions") && r.request().method() === "POST",
);
await form.locator('button[type="submit"]').click();
const sr = await submitResp;
check("soumission code seul via le formulaire", sr.status() < 300, `(${sr.status()})`);
await page.getByText("SOUMISSION REÇUE").waitFor({ state: "visible", timeout: 10000 });
check("accusé de réception affiché", true);

const mine = await (await authorCtx.request.get(`${origin}/api/atlas/submissions`)).json();
const mapItem = (mine.items ?? []).find((m) => m.title === title);
check("API auteur : carte pending, revision 0", mapItem?.status === "pending" && mapItem.revision === 0);
const mapId = mapItem.id;

const anonApi = await browser.newContext();
let pub = await anonApi.request.get(`${origin}/api/atlas/maps/${mapId}`);
check("anonyme : carte pending non publiée (404)", pub.status() === 404, `(${pub.status()})`);

// ---------------------------------------------------------------- 2. /admin, garde
const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await adminCtx.addCookies(cookies("fr", [["__sites_local_auth", "1"]]));
page = await adminCtx.newPage();
const reviewPatches = [];
page.on("request", (r) => {
  if (r.method() === "PATCH" && r.url().includes("/api/atlas/review/")) reviewPatches.push(r.url());
});
await page.goto(`${origin}/admin`, { waitUntil: "networkidle" });
// Le bureau s'ouvre sur l'onglet Mods (creation-tabs.tsx) : ouvrir Cartes.
await page.getByRole("tab", { name: "Cartes" }).click();
const card = page.locator("article.submission-card", { hasText: title });
await card.waitFor({ state: "visible", timeout: 15000 });
check("/admin : la carte pending est listée", (await card.getAttribute("data-status")) === "pending");

const publish = card.getByRole("button", { name: "Approuver et publier" });
const hint = card.locator(".review-hint");
const boxes = card.locator('.checklist [role="checkbox"]');
const feedback = card.locator(".review-controls textarea");
check("4 cases de vérification présentes", (await boxes.count()) === 4);
check("bouton désactivé au départ", await publish.isDisabled());
check(
  "indice visible, role=status + aria-live=polite",
  (await hint.isVisible()) &&
    (await hint.getAttribute("role")) === "status" &&
    (await hint.getAttribute("aria-live")) === "polite",
);
check(
  "bouton relié à l'indice (aria-describedby)",
  (await publish.getAttribute("aria-describedby")) === (await hint.getAttribute("id")),
);
let text = await hint.innerText();
check(
  "indice FR initial : 0/4 + avis à rédiger",
  text.includes("Pour publier") && text.includes("vérifications 0/4") && text.includes("avis à rédiger"),
  `« ${text} »`,
);

await publish.click({ force: true });
await page.waitForTimeout(400);
check(
  "clic sur bouton désactivé : aucun dialog, aucun PATCH",
  (await page.getByRole("alertdialog").count()) === 0 && reviewPatches.length === 0,
);

await boxes.nth(0).click();
await boxes.nth(1).click();
text = await hint.innerText();
check("indice vivant : 2/4 après 2 cases", text.includes("vérifications 2/4"), `« ${text} »`);
check("toujours inerte à 2/4", await publish.isDisabled());

await boxes.nth(2).click();
await boxes.nth(3).click();
text = await hint.innerText();
check(
  "4/4 mais avis vide : inerte, indice pointe l'avis",
  (await publish.isDisabled()) && text.includes("vérifications 4/4") && text.includes("avis à rédiger"),
  `« ${text} »`,
);
await feedback.fill("abc");
text = await hint.innerText();
check(
  "avis trop court (3) : inerte, compteur affiché",
  (await publish.isDisabled()) && text.includes("3 actuellement"),
  `« ${text} »`,
);
await card.locator(".review-controls").screenshot({ path: `${shotDir}/review-hint-incomplet-fr.png` });

// Décocher une case repasse en non-prêt (la garde suit l'état réel).
await feedback.fill("Testée en QA-local : démarrage et partie OK.");
await boxes.nth(3).click();
text = await hint.innerText();
check("décocher une case → 3/4, inerte", (await publish.isDisabled()) && text.includes("3/4"), `« ${text} »`);
await boxes.nth(3).click();

text = await hint.innerText();
check(
  "prêt : indice neutre « publication possible », data-ready=true",
  text.includes("publication possible") && (await hint.getAttribute("data-ready")) === "true",
  `« ${text} »`,
);
check("bouton actif", await publish.isEnabled());
await card.locator(".review-controls").screenshot({ path: `${shotDir}/review-hint-pret-fr.png` });

// ---------------------------------------------------------------- 3. dialog + publication
await publish.click();
const dialog = page.getByRole("alertdialog");
await dialog.waitFor({ state: "visible", timeout: 5000 });
const dialogText = await dialog.innerText();
check(
  "dialog FR complet (titre, boutons) sans chinois",
  dialogText.includes(`Publier « ${title} » ?`) &&
    dialogText.includes("Revérifier") &&
    dialogText.includes("Confirmer la publication") &&
    !/[一-鿿]/.test(dialogText),
  `« ${dialogText.replace(/\s+/g, " ")} »`,
);
const patchResp = page.waitForResponse(
  (r) => r.url().includes(`/api/atlas/review/${mapId}`) && r.request().method() === "PATCH",
);
await dialog.getByRole("button", { name: "Confirmer la publication" }).click();
const pr = await patchResp;
check("PATCH /api/atlas/review → 200", pr.status() === 200, `(${pr.status()})`);
check("un seul PATCH émis (après confirmation)", reviewPatches.length === 1);

// ---------------------------------------------------------------- 4. publié
pub = await anonApi.request.get(`${origin}/api/atlas/maps/${mapId}`);
const pubData = await pub.json();
// La route publique ne sert que status = 'approved' (publicMap n'expose pas
// le statut) : 200 + même id = publiée. Statut exact lu côté auteur.
check(
  "API publique anonyme : carte servie (200, SELECT … status = 'approved')",
  pub.status() === 200 && pubData.id === mapId,
  `(${pub.status()})`,
);
const after = await (await authorCtx.request.get(`${origin}/api/atlas/submissions`)).json();
const afterItem = (after.items ?? []).find((m) => m.id === mapId);
check(
  "API auteur : statut approved, revision 1, avis enregistré",
  afterItem?.status === "approved" && afterItem.revision === 1 && !!afterItem.feedback,
  `(${afterItem?.status}, rev ${afterItem?.revision})`,
);
const anonPage = await anonApi.newPage();
const fiche = await anonPage.goto(`${origin}/maps/${mapId}`, { waitUntil: "networkidle" });
check(
  "fiche /maps/{id} visible par un anonyme",
  fiche.status() === 200 && (await anonPage.content()).includes(title),
  `(${fiche.status()})`,
);

// ---------------------------------------------------------------- 5. en / zh
for (const [locale, expected] of [
  ["en", ["Before publishing:", "checks 0/4", "review notes"]],
  ["zh", ["发布前还需：", "检查项 0/4"]],
]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(cookies(locale, [["__sites_local_auth", "1"]]));
  const p = await ctx.newPage();
  await p.goto(`${origin}/admin`, { waitUntil: "networkidle" });
  await p.locator('[role="tab"][data-tab="maps"]').click();
  // Filtre « all » : la carte est maintenant approved (vue par défaut = pending).
  const all = p.locator(".dashboard-summary button[data-status='approved']");
  await all.click();
  const c = p.locator("article.submission-card", { hasText: title });
  await c.waitFor({ state: "visible", timeout: 15000 });
  // L'avis enregistré est pré-rempli : on le vide pour revoir l'indice complet.
  await c.locator(".review-controls textarea").fill("");
  const t = await c.locator(".review-hint").innerText();
  check(`indice traduit (${locale})`, expected.every((e) => t.includes(e)), `« ${t} »`);
  await ctx.close();
}

await browser.close();
console.log(`\nOK — ${report.length} contrôles e2e modération des cartes (carte ${mapId})`);

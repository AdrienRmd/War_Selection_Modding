#!/usr/bin/env node
/** E2E « Mes créations » + visibilité privé/public (migration 0024, 10/12/2026).
 *
 *  Cartes (UI auteur réelle sur /submissions) :
 *   1. auteur (session seedée, D1 scratch) soumet une carte par code via le
 *      vrai formulaire /submit → pending, invisible anonyme ;
 *   2. admin (__sites_local_auth=1, dev seulement) approuve → visible anonyme ;
 *   3. /submissions (fr) : carte listée (scope owner), puces « En ligne » +
 *      « Accès public » → « Passer en privé » (dialogue de confirmation) →
 *      PATCH 200 ; anonyme : API 404, page 404, absente de la liste ; auteur :
 *      page 200 + bandeau privé ; tiers : 404 ;
 *   4. « Passer en public » → anonyme 200 ;
 *   5. édition (API éditeur) → pending (anonyme 404), bascule refusée (409),
 *      UI sans bouton de bascule ; ré-approbation admin → anonyme 200.
 *  Mods : même cycle par l'API + bascule depuis l'UI (onglet Mods).
 *  Scope : un admin ne voit QUE ses créations dans « Mes créations ».
 *  i18n : aucun caractère chinois dans la zone « Mes créations » en fr/en.
 *
 *  Usage : E2E_STATE_DIR=<scratch> [E2E_CHROMIUM=<binaire>] [E2E_SHOT_DIR=<dir>] \
 *          node scripts/test-visibility-e2e.mjs [origin] */
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { seedTestSession } from "./lib/test-session.mjs";

const origin = process.argv[2] || "http://127.0.0.1:5199";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error("Tests are restricted to a local, non-production origin.");
const shotDir = process.env.E2E_SHOT_DIR || "/tmp";

let passed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) throw new Error(`FAIL ${name} ${detail}`);
  passed += 1;
  console.log("PASS", name, detail);
};
const CJK = /[㐀-鿿]/;

const stamp = Date.now();
const mapTitle = `QA visibility map ${stamp}`;
const modTitle = `QA visibility mod ${stamp}`;
const author = seedTestSession({ email: `qa-vis-${stamp}@ws-atlas.test`, displayName: `QA Vis ${stamp}` });
const other = seedTestSession({ email: `qa-vis-other-${stamp}@ws-atlas.test`, displayName: `QA Other ${stamp}` });
const token = (s) => s.cookie.split("=")[1];
check("sessions auteur + tiers seedées (D1 scratch)", !!token(author) && !!token(other));

const browser = await chromium.launch(
  process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {},
);
const ctx = async (locale, extra = []) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await c.addCookies([
    { name: "atlas_locale", value: locale, url: origin },
    ...extra.map(([name, value]) => ({ name, value, url: origin })),
  ]);
  return c;
};
const authorCtx = await ctx("fr", [["atlas_session", token(author)]]);
const otherCtx = await ctx("fr", [["atlas_session", token(other)]]);
const adminCtx = await ctx("fr", [["__sites_local_auth", "1"]]);
const anon = await ctx("fr");
const H = { Origin: origin };
const status = async (c, path) => (await c.request.get(origin + path)).status();

// ------------------------------------------------------------ 1. soumission carte
let page = await authorCtx.newPage();
await page.goto(`${origin}/submit`, { waitUntil: "networkidle" });
const form = page.locator("form.atlas-form");
await form.waitFor({ state: "visible", timeout: 20000 });
await form.locator('input[name="title"]').fill(mapTitle);
await form.locator('input[name="author"]').fill(`QA Vis ${stamp}`);
await form.locator('input[name="map_code"]').fill(`map-${String(stamp).slice(-8)}`);
await form.locator('[name="summary"]').fill("Carte de test locale pour la visibilité.");
await form.locator('[name="description"]').fill("Donnée de test locale uniquement : cycle privé / public / édition.");
await form.locator('.check-line.rights [role="checkbox"]').click();
const submitResp = page.waitForResponse(
  (r) => r.url().endsWith("/api/atlas/submissions") && r.request().method() === "POST",
);
await form.locator('button[type="submit"]').click();
const sr = await submitResp;
check("soumission carte via /submit", sr.status() < 300, `(${sr.status()})`);
const mine = await (await authorCtx.request.get(`${origin}/api/atlas/submissions`)).json();
const mapItem = (mine.items ?? []).find((m) => m.title === mapTitle);
check("API auteur : carte pending, visibilité public", mapItem?.status === "pending" && mapItem.visibility === "public");
const mapId = mapItem.id;
check("anonyme : carte pending → 404", (await status(anon, `/api/atlas/maps/${mapId}`)) === 404);

// ------------------------------------------------------------ 2. approbation admin
const approveMap = async (revision) =>
  adminCtx.request.patch(`${origin}/api/atlas/review/${mapId}`, {
    headers: H,
    data: { status: "approved", feedback: "Vérifié en local (e2e)", revision, checks: ["ownership", "files", "gameplay", "description"] },
  });
let r = await approveMap(0);
check("admin approuve la carte", r.status() === 200, `(${r.status()})`);
check("anonyme : carte approuvée publique → 200", (await status(anon, `/api/atlas/maps/${mapId}`)) === 200);

// ------------------------------------------------------------ 3. UI auteur → privé
await page.goto(`${origin}/submissions`, { waitUntil: "networkidle" });
await page.getByRole("tab", { name: "Cartes" }).click();
let card = page.locator("article.mc-card", { hasText: mapTitle });
await card.waitFor({ state: "visible", timeout: 20000 });
check(
  "/submissions : carte listée, statut + visibilité",
  (await card.getAttribute("data-status")) === "approved" &&
    (await card.getAttribute("data-visibility")) === "public" &&
    (await card.locator(".adm-status").innerText()).includes("En ligne") &&
    (await card.locator(".mc-vis").innerText()).includes("Accès public"),
);
check(
  "actions contextuelles (approuvée) : Modifier, Voir la page, Passer en privé, Retirer",
  (await card.getByRole("link", { name: "Modifier" }).count()) === 1 &&
    (await card.getByRole("link", { name: "Voir la page" }).count()) === 1 &&
    (await card.getByRole("button", { name: "Passer en privé" }).count()) === 1 &&
    (await card.getByRole("button", { name: "Retirer" }).count()) === 1,
);
await page.screenshot({ path: `${shotDir}/vis-1-public.png`, fullPage: false });
await card.getByRole("button", { name: "Passer en privé" }).click();
const dialog = page.getByRole("alertdialog");
await dialog.waitFor({ state: "visible" });
check("dialogue de confirmation nommé", (await dialog.innerText()).includes(`Passer « ${mapTitle} » en privé ?`));
const visResp = page.waitForResponse((x) => x.url().includes(`/api/atlas/visibility/${mapId}`) && x.request().method() === "PATCH");
await dialog.getByRole("button", { name: "Passer en privé" }).click();
check("PATCH visibilité privé 200", (await visResp).status() === 200);
card = page.locator("article.mc-card", { hasText: mapTitle });
await page.locator(`article.mc-card[data-visibility="private"]`, { hasText: mapTitle }).waitFor({ timeout: 10000 });
check("UI : puce « Accès privé » + annonce", (await card.locator(".mc-vis").innerText()).includes("Accès privé") &&
  (await page.locator(".mc-notice").first().innerText()).includes("en privé"));
await page.screenshot({ path: `${shotDir}/vis-2-private.png`, fullPage: false });

check("anonyme : API détail 404", (await status(anon, `/api/atlas/maps/${mapId}`)) === 404);
check("anonyme : page /maps/{id} 404", (await status(anon, `/maps/${mapId}`)) === 404);
const list = await (await anon.request.get(`${origin}/api/atlas/maps`)).json();
check("anonyme : absente de la liste publique", !(list.items ?? []).some((m) => m.id === mapId));
check("tiers connecté : API 404", (await status(otherCtx, `/api/atlas/maps/${mapId}`)) === 404);
r = await otherCtx.request.patch(`${origin}/api/atlas/visibility/${mapId}`, { headers: H, data: { visibility: "public", revision: 2 } });
check("tiers : bascule refusée (404), aucune écriture", r.status() === 404);
check("auteur : API détail 200", (await status(authorCtx, `/api/atlas/maps/${mapId}`)) === 200);
const authorPage = await authorCtx.newPage();
await authorPage.goto(`${origin}/maps/${mapId}`, { waitUntil: "networkidle" });
check("auteur : page détail + bandeau privé", (await authorPage.locator('[data-visibility="private"]').innerText()).includes("Carte privée"));
await authorPage.close();

// ------------------------------------------------------------ 4. → public
await card.getByRole("button", { name: "Passer en public" }).click();
await dialog.waitFor({ state: "visible" });
const pubResp = page.waitForResponse((x) => x.url().includes(`/api/atlas/visibility/${mapId}`));
await dialog.getByRole("button", { name: "Passer en public" }).click();
check("PATCH visibilité public 200", (await pubResp).status() === 200);
await page.locator(`article.mc-card[data-visibility="public"]`, { hasText: mapTitle }).waitFor({ timeout: 10000 });
check("anonyme : de nouveau visible (200)", (await status(anon, `/api/atlas/maps/${mapId}`)) === 200);

// ------------------------------------------------------------ 5. édition → re-pending
let item = (await (await authorCtx.request.get(`${origin}/api/atlas/submissions`)).json()).items.find((m) => m.id === mapId);
r = await authorCtx.request.patch(`${origin}/api/editor/${mapId}`, {
  headers: H,
  multipart: {
    title: mapTitle,
    author: `QA Vis ${stamp}`,
    summary: "Carte de test locale, version modifiée.",
    description: "Donnée de test locale uniquement : version 2 après approbation.",
    game_version: "",
    players: "8",
    category: "历史战役",
    mods: "",
    map_code: `map-${String(stamp).slice(-8)}`,
    revision: String(item.revision),
  },
});
check("édition auteur enregistrée", r.status() === 200, `(${r.status()})`);
item = (await (await authorCtx.request.get(`${origin}/api/atlas/submissions`)).json()).items.find((m) => m.id === mapId);
check("édition → status pending (ré-approbation obligatoire)", item.status === "pending");
check("anonyme : version éditée invisible (404)", (await status(anon, `/api/atlas/maps/${mapId}`)) === 404);
r = await authorCtx.request.patch(`${origin}/api/atlas/visibility/${mapId}`, { headers: H, data: { visibility: "public", revision: item.revision } });
check("bascule refusée sur pending (409 not_published)", r.status() === 409 && (await r.json()).code === "not_published");
await page.getByRole("button", { name: "Actualiser" }).click();
card = page.locator('article.mc-card[data-status="pending"]', { hasText: mapTitle });
await card.waitFor({ timeout: 10000 });
check(
  "UI pending : pas de bascule, Modifier + Retirer présents",
  (await card.getByRole("button", { name: /Passer en/ }).count()) === 0 &&
    (await card.getByRole("link", { name: "Modifier" }).count()) === 1 &&
    (await card.getByRole("button", { name: "Retirer" }).count()) === 1,
);
r = await approveMap(item.revision);
check("ré-approbation admin", r.status() === 200);
check("anonyme : version ré-approuvée visible (200)", (await status(anon, `/api/atlas/maps/${mapId}`)) === 200);

// ------------------------------------------------------------ 6. mods
const modId = randomUUID();
const modFields = (summary, revision) => ({
  title: modTitle,
  title_en: modTitle,
  author: `QA Vis ${stamp}`,
  summary,
  summary_en: summary,
  description: "Donnée de test locale uniquement : cycle privé / public d'un mod.",
  description_en: "",
  instructions: "",
  instructions_en: "",
  compatibility: "",
  compatibility_en: "",
  game_version: "",
  mod_code: `QA mod-${String(stamp).slice(-8)}`,
  source_url: "",
  license: "",
  map_slug: "",
  kind: "gameplay",
  usage_status: "testing",
  rights: "true",
  revision: String(revision),
});
r = await authorCtx.request.post(`${origin}/api/mods`, {
  headers: { ...H, "x-submission-id": modId },
  multipart: modFields("Mod de test local pour la visibilité.", 0),
});
check("soumission mod", r.status() === 201, `(${r.status()})`);
check("anonyme : mod pending → 404", (await status(anon, `/api/mods/${modId}`)) === 404);
const approveMod = async (revision) =>
  adminCtx.request.patch(`${origin}/api/mods/review/${modId}`, {
    headers: H,
    data: { status: "approved", feedback: "Vérifié en local (e2e)", revision, checks: ["ownership", "files", "gameplay", "description"] },
  });
r = await approveMod(0);
check("admin approuve le mod", r.status() === 200, `(${r.status()})`);
check("anonyme : mod public → 200", (await status(anon, `/api/mods/${modId}`)) === 200);

await page.getByRole("tab", { name: "Mods" }).click();
let modCard = page.locator("article.mc-card", { hasText: modTitle });
await modCard.waitFor({ state: "visible", timeout: 15000 });
check("onglet Mods : uniquement les mods de l'auteur", (await page.locator('[data-kind="mod"] article.mc-card').count()) === 1);
await modCard.getByRole("button", { name: "Passer en privé" }).click();
await dialog.waitFor({ state: "visible" });
const modVis = page.waitForResponse((x) => x.url().includes(`/api/mods/visibility/${modId}`));
await dialog.getByRole("button", { name: "Passer en privé" }).click();
check("mod : PATCH privé 200", (await modVis).status() === 200);
await page.locator('article.mc-card[data-visibility="private"]', { hasText: modTitle }).waitFor({ timeout: 10000 });
check("anonyme : mod privé → 404 (API + page)", (await status(anon, `/api/mods/${modId}`)) === 404 && (await status(anon, `/mods/${modId}`)) === 404);
const mods = await (await anon.request.get(`${origin}/api/mods`)).json();
check("anonyme : mod privé absent du listing", !(mods.items ?? []).some((m) => m.id === modId));
check("auteur : mod privé visible (200)", (await status(authorCtx, `/api/mods/${modId}`)) === 200);
await page.screenshot({ path: `${shotDir}/vis-3-mod-private.png`, fullPage: false });
const cur = (await (await authorCtx.request.get(`${origin}/api/mods/submissions`)).json()).items.find((m) => m.id === modId);
r = await authorCtx.request.patch(`${origin}/api/mods/${modId}`, { headers: H, multipart: modFields("Mod de test local, version modifiée.", cur.revision) });
check("mod : édition enregistrée", r.status() === 200, `(${r.status()})`);
const edited = (await (await authorCtx.request.get(`${origin}/api/mods/submissions`)).json()).items.find((m) => m.id === modId);
check("mod : édition → pending, reste privé", edited.status === "pending" && edited.visibility === "private");
r = await approveMod(edited.revision);
check("mod : ré-approbation admin", r.status() === 200);
check("anonyme : mod ré-approuvé mais privé → 404", (await status(anon, `/api/mods/${modId}`)) === 404);
r = await authorCtx.request.patch(`${origin}/api/mods/visibility/${modId}`, { headers: H, data: { visibility: "public", revision: edited.revision + 1 } });
check("mod : → public", r.status() === 200);
check("anonyme : mod public → 200", (await status(anon, `/api/mods/${modId}`)) === 200);

// ------------------------------------------------------------ 7. scope admin
const adminMods = (await (await adminCtx.request.get(`${origin}/api/mods/submissions`)).json()).items;
const adminScope = (await (await adminCtx.request.get(`${origin}/api/mods/submissions?scope=admin`)).json()).items;
check(
  "admin : « Mes créations » = ses seuls mods (0), vue globale sur ?scope=admin",
  adminMods.length === 0 && adminScope.length > 20,
  `(mes=${adminMods.length}, admin=${adminScope.length})`,
);
const adminPage = await adminCtx.newPage();
await adminPage.goto(`${origin}/submissions`, { waitUntil: "networkidle" });
await adminPage.getByRole("tab", { name: "Mods" }).click();
await adminPage.locator('[data-kind="mod"] .adm-empty').waitFor({ timeout: 15000 });
check("admin /submissions onglet Mods : état vide (plus « Tous (23) »)", (await adminPage.locator("article.mc-card").count()) === 0);
await adminPage.close();

// ------------------------------------------------------------ 8. i18n
for (const locale of ["fr", "en"]) {
  const c = await ctx(locale, [["atlas_session", token(author)]]);
  const p = await c.newPage();
  await p.goto(`${origin}/submissions`, { waitUntil: "networkidle" });
  for (const tab of locale === "fr" ? ["Cartes", "Mods"] : ["Maps", "Mods"]) {
    await p.getByRole("tab", { name: tab, exact: false }).first().click();
    const board = p.locator("section.mc-board").first();
    await board.locator("article.mc-card").first().waitFor({ timeout: 15000 });
    const text = await board.innerText();
    check(`i18n ${locale}/${tab} : aucun caractère chinois`, !CJK.test(text), CJK.test(text) ? `« ${text.match(/.{0,30}[㐀-鿿].{0,30}/)?.[0]} »` : "");
  }
  await c.close();
}
const zh = await ctx("zh", [["atlas_session", token(author)]]);
const pz = await zh.newPage();
await pz.goto(`${origin}/submissions`, { waitUntil: "networkidle" });
await pz.getByRole("tab", { name: "地图" }).click();
await pz.locator("article.mc-card").first().waitFor({ timeout: 15000 });
check("i18n zh : libellés chinois (设为私密 / 已发布)", (await pz.locator("section.mc-board").first().innerText()).includes("设为私密"));
await zh.close();

await browser.close();
console.log(`\nOK — ${passed} vérifications passées.`);

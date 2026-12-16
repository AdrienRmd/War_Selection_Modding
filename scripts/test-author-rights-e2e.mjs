#!/usr/bin/env node
/** E2E procédure correction/retrait auteurs (finitions 01/11, chantier 8) :
 *  lien vers le formulaire /feedback + rappel du code sur une fiche carte (FR) + section « Droits des
 *  créateurs » sur /legal (3 locales). Usage : [origin] */
import { chromium } from "playwright";

const origin = process.argv[2] || "http://localhost:5173";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  throw new Error("Tests are restricted to a local, non-production origin.");

const report = [];
const check = (name, ok, detail = "") => {
  if (!ok) throw new Error(`FAIL ${name} ${detail}`);
  report.push(name);
  console.log("PASS", name, detail);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
await page.context().addCookies([{ name: "atlas_locale", value: "fr", url: origin }]);

// Fiche FR : lien vers le formulaire du site (demande RGPD 16/12/2026 :
// plus de mailto nominatif) + rappel du code de carte à mentionner.
await page.goto(origin + "/maps/map-00200088", { waitUntil: "networkidle" });
const link = page.locator(".map-author-rights a");
await link.waitFor({ state: "visible", timeout: 10000 });
const href = (await link.getAttribute("href")) ?? "";
check(
  "fiche : lien « Signaler / demander une correction ou un retrait » visible",
  (await link.innerText()).includes("Signaler / demander une correction"),
);
check("fiche : lien vers le formulaire /feedback", /\/feedback$/.test(href), href);
check("fiche : aucun mailto", (await page.locator('.map-author-rights a[href^="mailto:"]').count()) === 0);
check(
  "fiche : rappel du code de carte",
  (await page.locator(".map-author-rights").innerText()).includes("map-00200088"),
);

// /legal : section « Droits des créateurs » présente dans les 3 locales.
for (const [loc, heading] of [
  ["fr", "Droits des créateurs"],
  ["en", "Creators' rights"],
  ["zh", "创作者权利"],
]) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "atlas_locale", value: loc, url: origin }]);
  await page.goto(origin + "/legal", { waitUntil: "networkidle" });
  const h = page.getByRole("heading", { name: heading });
  check(`/legal ${loc} : section « ${heading} »`, (await h.count()) === 1);
}

await page.close();
await browser.close();
console.log(`\nOK — ${report.length} contrôles e2e droits des créateurs`);

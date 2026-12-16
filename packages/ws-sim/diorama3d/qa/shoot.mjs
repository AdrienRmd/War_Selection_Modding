/* Captures 1440 + 390 de l'assistant « Composer la bataille » (compose-v2).
 * URL=… OUT=dossier node packages/ws-sim/diorama3d/qa/shoot.mjs */
import { createRequire } from "node:module";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const URL = process.env.URL || "http://127.0.0.1:8793/lab/battle-table.html";
const OUT = process.env.OUT;
const b = await chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const w of [1440, 390]) {
  const p = await b.newPage({ viewport: { width: w, height: w === 390 ? 844 : 900 }, hasTouch: w === 390 });
  await p.goto(URL);
  await p.waitForFunction(() => window.__compose && !document.querySelector("[data-compose]").hidden, null, { timeout: 90000 });
  const shot = (n) => p.screenshot({ path: `${OUT}/${w}_${n}.png` });
  await p.locator('label.w-card:has(input[value="charge-piques"])').click();
  await shot("etape-1-bataille");
  await p.evaluate(() => window.__compose.goTo(2)); await shot("etape-2-armees");
  await p.locator('[data-add="A"]').click(); await p.locator("[data-w-q]").fill("mous");
  await p.locator('[data-u="WarSelection/3/ew/musketeer"]').click(); await shot("etape-2-armees_tiroir");
  await p.keyboard.press("Escape");
  await p.locator('[data-s="B"][data-i="0"]').first().waitFor();
  await p.evaluate(() => { document.querySelector("[data-w-cap]").click(); });
  const inp = p.locator("[data-w-budget]"); await inp.fill("30"); await inp.press("Enter"); await shot("etape-2-armees_erreur");
  await inp.fill("40"); await inp.press("Enter");
  await p.evaluate(() => window.__compose.goTo(3)); await p.waitForTimeout(200); await shot("etape-3-terrain");
  /* glisser en cours : archers longs rouges vers l'avant (distance affichée) */
  const key = "B:WarSelection/3/ew/longbow";
  await p.evaluate((k) => document.querySelector(`.w-troop[data-key="${k}"]`).scrollIntoView({ block: "center", inline: "center" }), key);
  const g = await p.evaluate((k) => { const f = document.querySelector("[data-w-field]").getBoundingClientRect(), c = window.__compose, bx = c.box(k); return { l: f.left, t: f.top, k: c.kpx(), pad: c.pad, x: bx.x, z: bx.z, g: c.g() }; }, key);
  const cx = g.l + (g.x + g.pad) * g.k, cy = g.t + g.z * g.k;
  await p.mouse.move(cx, cy); await p.mouse.down();
  const tx = g.l + (g.g - 50 + g.pad) * g.k;
  for (let i = 1; i <= 8; i++) await p.mouse.move(cx + ((tx - cx) * i) / 8, cy);
  await shot("etape-3-terrain_distance");
  /* puis dans le no man's land : refus ambre */
  const nx = g.l + (g.g / 2 + g.pad) * g.k;
  for (let i = 1; i <= 6; i++) await p.mouse.move(tx + ((nx - tx) * i) / 6, cy);
  await shot("etape-3-terrain_refus");
  await p.mouse.up(); await p.waitForTimeout(150);
  await p.evaluate(() => window.__compose.goTo(4)); await p.waitForTimeout(200); await shot("etape-4-pret");
  await p.locator("[data-w-adv] summary").click(); await p.locator("[data-w-adv]").scrollIntoViewIfNeeded(); await shot("etape-4-pret_avance");
  await p.close();
}
await b.close();
console.log("captures OK");

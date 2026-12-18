/* Banc m31-diorama : détails par unité + terrain vivant.
 *   HTML=chemin.html OUT=dossier TAG=avant|apres node qa/m31-diorama.mjs
 * Captures (vue d'accueil, mêlée, gros plans par type, galeries) + sondes
 * perf (draw calls, triangles à la vue d'accueil et en gros plan) + erreurs
 * JS. Rendu SwiftShader : les fps ne sont PAS significatifs ici. */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const HTML = process.env.HTML, OUT = process.env.OUT, TAG = process.env.TAG || "x";
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const b = await chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const url = "file://" + HTML;
const out = { tag: TAG, perf: {}, errs: [] };
async function open(hash, vp = { width: 1440, height: 900 }) {
  const p = await b.newPage({ viewport: vp });
  p.on("pageerror", (e) => out.errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") out.errs.push(m.text()); });
  await p.goto(url + hash);
  await p.waitForFunction(() => window.__lab, null, { timeout: 120000 });
  await p.evaluate(() => window.__lab.pause());
  return p;
}
const settle = (p, ms = 900) => p.waitForTimeout(ms);
const want = (n) => !ONLY || ONLY.some((o) => n.startsWith(o));

/* Galeries : les types les plus joués, face à face, petites troupes. */
const GAL = {
  melee: "#s=5&b=0&A=3/ee/pikeman*16,3/ew/longbow*12,3/ew/musketeer*12,3/ew/halberdier*10,2/e/archer*10,3/aw/janissary*10&B=3/ew/knight*8,3/ee/cuirassier*8,2/a/mounted_archer*8,3/ee/husaria*6,3/aw/sipah*6,3/ee/crossbow*10",
  lourds: "#s=6&b=0&A=3/aw/elephant*3,3/aw/elephant_archer*2,3/ew/cannon/elevation*3,3/ee/catapult*2,3/ew/bombard/elevation*2&B=3/ew/onager*2,3/aw/ballista*2,4/it/howitzer*2,5/squadron_cannon*2,3/ee/dragoon*8,3/ee/cossack*8",
};
const shots = [];
if (want("ref")) {
  const p = await open("");
  const REF = await p.evaluate(() => window.__lab.hash);
  await p.close();
  const q = await open(REF);
  await q.evaluate(() => window.__lab.seek(0)); await settle(q, 1500);
  await q.screenshot({ path: `${OUT}/${TAG}-01-accueil.png` });
  out.perf.accueil = await q.evaluate(() => window.__lab.perf());
  out.decor = await q.evaluate(() => (window.__lab.decor ? window.__lab.decor() : null));
  if (out.decor) { // ventilation : sans décor, puis tous détails forcés (pire cas)
    await q.evaluate(() => window.__lab.decorShow(false)); await settle(q, 500);
    out.perf.accueilSansDecor = await q.evaluate(() => window.__lab.perf());
    await q.evaluate(() => window.__lab.decorShow(true)); await q.evaluate(() => window.__lab.lodForce(true)); await settle(q, 500);
    out.perf.accueilDetailsForces = await q.evaluate(() => window.__lab.perf());
    await q.evaluate(() => window.__lab.lodForce(false)); await settle(q, 300);
  }
  const T = await q.evaluate(() => window.__lab.total);
  await q.evaluate((t) => window.__lab.seek(t), T * 0.45); await settle(q);
  await q.screenshot({ path: `${OUT}/${TAG}-02-melee.png` });
  out.perf.melee = await q.evaluate(() => window.__lab.perf());
  /* vue rasante latérale : horizon, montagnes, bosquets */
  await q.evaluate(() => window.__lab.lookAt(0, 0, 120, 0.2, 1.3)); await settle(q);
  await q.screenshot({ path: `${OUT}/${TAG}-03-horizon.png` });
  out.perf.horizon = await q.evaluate(() => window.__lab.perf());
  await q.evaluate(() => window.__lab.lookAt(0, 0, 150, 2.6, 1.05)); await settle(q);
  await q.screenshot({ path: `${OUT}/${TAG}-04-revers.png` });
  out.forms = await q.evaluate(() => window.__lab.formations().map((f) => f.key + "×" + f.total));
  await q.close();
  /* mobile portrait + prefers-reduced-motion */
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
  m.on("pageerror", (e) => out.errs.push(String(e)));
  await m.goto(url + REF);
  await m.waitForFunction(() => window.__lab, null, { timeout: 120000 });
  await m.evaluate(() => window.__lab.pause()); await settle(m, 1500);
  await m.screenshot({ path: `${OUT}/${TAG}-05-mobile-reduit.png` });
  out.reducedMotion = await m.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  await m.close();
}
for (const [g, hash] of Object.entries(GAL)) {
  if (!want(g)) continue;
  const p = await open(hash);
  await p.evaluate(() => window.__lab.seek(0)); await settle(p, 1500);
  await p.screenshot({ path: `${OUT}/${TAG}-g-${g}-accueil.png` });
  out.perf["g-" + g] = await p.evaluate(() => window.__lab.perf());
  const forms = await p.evaluate(() => window.__lab.formTypes().map((f) => ({ key: f.key, type: f.type, v: f.variant, kind: f.kind })));
  for (const f of forms) {
    const [side, id] = [f.key[0], f.key.slice(2)];
    const last = id.split("/").pop(), name = /elevation|wheels/.test(last) ? f.kind : last;
    const big = /elephant|cannon|catapult|bombard|onager|ballista|howitzer/.test(id);
    await p.evaluate(([n, s, r]) => window.__lab.look(n, s, r, 0.75, 1.02), [name, side, big ? 15 : 9]);
    await settle(p, 700);
    await p.screenshot({ path: `${OUT}/${TAG}-z-${(f.type || name).replace(/\./g, "_")}${f.v ? "-" + f.v : ""}-${side}.png` });
    if (!out.perf.zoomMax || (await p.evaluate(() => window.__lab.perf().triangles)) > out.perf.zoomMax.triangles) out.perf.zoomMax = { ...(await p.evaluate(() => window.__lab.perf())), at: f.key };
  }
  await p.close();
}
await b.close();
writeFileSync(`${OUT}/${TAG}-bench.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));

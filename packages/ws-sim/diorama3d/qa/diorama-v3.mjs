/* Banc diorama-v3 : fps (SwiftShader, RELATIF), draw calls, captures, et
 * sonde « morts au sol » (un soldat tombé ne bouge plus, au scrub comme au
 * rejeu).
 *   HTML=chemin.html OUT=dossier TAG=avant|apres MODE=fps|shots|dead node qa/diorama-v3.mjs
 * Aucun fichier hors OUT (pas de /tmp). */
import { createRequire } from "node:module";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const HTML = process.env.HTML;
const OUT = process.env.OUT;
const TAG = process.env.TAG || "x";
const MODE = process.env.MODE || "fps";
/* Galerie d'artillerie (toutes les pièces du roster face à de l'infanterie). */
/* 8 troupes max par camp : deux galeries. */
const ARTI = "#s=7&b=0&A=3/ee/catapult*2,3/ew/onager*2,3/aw/ballista*2,3/ae/springald*2,3/ee/ram*2,3/ew/bombard/elevation*2,3/ew/cannon/elevation*2,3/ae/cannon/elevation*2" +
  "&B=3/ae/rocket_dragon*2,4/ps/camel_cannon*2,4/de/cannon/big_bertha*1,4/it/howitzer*2,4/tutu/mortus/elevation*2,4/chn/mortar*3,4/tutu/cannon/elevation*2,5/squadron_cannon*2";
const ARTI2 = "#s=9&b=0&A=5/plu/cannon/elevation*2,5/plu/rocketlauncher/wheels*1,4/it/semovente*1,4/gb/tank_mark*1,4/pl/tank_light*2,5/trench_mortar*2,4/it/grenadetrower*2,5/chn/cannon*2" +
  "&B=3/aw/janissary*20,3/ee/pikeman*20,3/ew/longbow*12";
const b = await chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const url = "file://" + HTML;
async function open(hash, vp = { width: 1440, height: 900 }) {
  const p = await b.newPage({ viewport: vp });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(url + hash);
  await p.waitForFunction(() => window.__lab, null, { timeout: 120000 });
  if (hash && !(await p.evaluate(() => window.__lab.fromLink))) errs.push("LIEN REFUSÉ " + hash.slice(0, 60));
  return { p, errs };
}
const ref0 = await open("");
const REF = await ref0.p.evaluate(() => window.__lab.hash);
await ref0.p.close();

if (MODE === "fps") {
  for (const [name, hash] of [["reference", REF], ["artillerie", ARTI]]) {
    const { p, errs } = await open(hash);
    await p.evaluate(() => window.__lab.seek(0));
    const samples = [];
    const total = await p.evaluate(() => window.__lab.total);
    // lecture réelle 1× pendant 24 s, un échantillon par seconde
    for (let i = 0; i < 24; i++) {
      await p.waitForTimeout(1000);
      samples.push(await p.evaluate(() => ({ fps: window.__fps, ...window.__lab.perf() })));
    }
    // pics de draw calls au fil de la bataille (scrub, pause)
    const calls = [];
    for (let k = 0; k <= 20; k++) {
      await p.evaluate((t) => { window.__lab.seek(t); }, (total * k) / 20);
      await p.waitForTimeout(120);
      calls.push(await p.evaluate(() => window.__lab.perf().calls));
    }
    /* coût CPU d'un état (renderAt via seek, sans rendu GPU) : 400 instants */
    const cpu = await p.evaluate(() => { const T = window.__lab.total; const t0 = performance.now(); for (let k = 0; k < 400; k++) window.__lab.seek((T * k) / 400); return (performance.now() - t0) / 400; });
    const fps = samples.slice(4).map((s) => s.fps);
    const med = [...fps].sort((a, c) => a - c)[Math.floor(fps.length / 2)];
    console.log(JSON.stringify({ tag: TAG, bataille: name, fpsMed: med, fpsMin: Math.min(...fps), fpsMax: Math.max(...fps), prFin: samples.at(-1).pixelRatio, callsMax: Math.max(...calls), cpuMsParEtat: Math.round(cpu * 100) / 100, callsMed: [...calls].sort((a, c) => a - c)[10], tris: samples.at(-1).triangles, errs }));
    await p.close();
  }
}

if (MODE === "shots") {
  /* 1) référence : fin de bataille (morts au sol), vue d'ensemble */
  {
    const { p, errs } = await open(REF);
    await p.evaluate(() => { if (window.__lab.pause) window.__lab.pause(); window.__lab.seek(window.__lab.total - 0.1); });
    await p.waitForTimeout(600);
    if (await p.evaluate(() => window.__lab.reportOpen())) await p.evaluate(() => document.querySelector("[data-report-btn], [data-bilan]") ? document.querySelector("[data-report-btn], [data-bilan]").click() : null);
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/${TAG}_01_fin-reference.png` });
    // gros plan avant le bandeau : arbalétriers bleus (12 tombés, la troupe a
    // ensuite bougé de 11 m — cas choisi par deadProbe) ; même caméra avant/après
    await p.evaluate(() => { const fin = window.__lab.phases.find((x) => x.t === "fin"); window.__lab.seek(fin.t0 - 0.4); window.__lab.look("crossbow", "A", 34, 0.9, 0.85); });
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${OUT}/${TAG}_02_morts-au-sol.png` });
    console.log(TAG, "shots ref errs", errs);
    await p.close();
  }
  /* 2) galerie d'artillerie : début (pièces au repos) + volée en vol */
  {
    const { p, errs } = await open(ARTI);
    await p.evaluate(() => { if (window.__lab.pause) window.__lab.pause(); window.__lab.seek(0.5); });
    await p.waitForTimeout(400);
    await p.evaluate(() => { const v = window.__lab.view(); window.__lab.look("catapult", "A", 70, 0.55, 0.85); });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${TAG}_03_artillerie-A.png` });
    await p.evaluate(() => { window.__lab.look("big_bertha", "B", 70, 0.55, 0.85); });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${TAG}_04_artillerie-B.png` });
    // premier instant où des obus/boulets volent : chercher le max de projectiles visibles
    const total = await p.evaluate(() => window.__lab.total);
    let best = { n: -1, t: 0 };
    for (let t = 2; t < Math.min(total, 40); t += 0.25) {
      const n = await p.evaluate((x) => { window.__lab.seek(x); return JSON.parse(window.__sceneinfo()).arrowsVisible; }, t);
      if (n > best.n) best = { n, t };
    }
    await p.evaluate((x) => { window.__lab.seek(x); }, best.t);
    await p.evaluate(() => { window.__lab.look("howitzer", "B", 95, 0.2, 0.62); });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${TAG}_05_projectiles.png` });
    console.log(TAG, "shots arti errs", errs, "best", best);
    await p.close();
  }
  /* 3) gros plans : obus en vol + explosion (galerie 1), roquettes (galerie 2) */
  for (const [hash, nm, minBoom] of [[ARTI, "07_explosion-obus", 1], [ARTI2, "08_roquettes", 0.5]]) {
    const { p, errs } = await open(hash);
    if (!(await p.evaluate(() => !!window.__lab.fx))) { await p.close(); continue; } // version sans sonde fx (avant)
    await p.evaluate(() => window.__lab.pause());
    const fx = await p.evaluate(() => window.__lab.fx());
    const b = fx.booms.find((x) => x.boom >= minBoom) || fx.booms[0];
    await p.evaluate(([t, x, z]) => { window.__lab.seek(t + 0.18); window.__lab.lookAt(x, z, 34, 0.7, 1.12); }, [b.t, b.x, b.z]);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${TAG}_${nm}.png` });
    console.log(TAG, nm, JSON.stringify({ ...fx, booms: fx.booms.length }), await p.evaluate(() => JSON.stringify(window.__lab.fx().shapes)), errs);
    await p.close();
  }
  {
    const { p, errs } = await open(ARTI2);
    await p.evaluate(() => { window.__lab.seek(0.5); window.__lab.look("semovente", "A", 60, 0.55, 0.85); });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${TAG}_06_artillerie-moderne.png` });
    console.log(TAG, "shots arti2 errs", errs);
    await p.close();
  }
}

if (MODE === "dead") {
  /* Sonde : pour chaque soldat tombé, sa position monde ne bouge plus
     entre sa chute (+ FALL) et la fin ; vérifié sur la référence et la
     galerie, au scrub avant ET arrière. */
  for (const [name, hash] of [["reference", REF], ["artillerie", ARTI], ["artillerie2", ARTI2]]) {
    const { p, errs } = await open(hash);
    const res = await p.evaluate(() => window.__lab.deadProbe ? window.__lab.deadProbe() : { absent: true });
    console.log(JSON.stringify({ tag: TAG, bataille: name, ...res, errs }));
    await p.close();
  }
}
if (MODE === "models") {
  /* Planche contact : gros plan de chaque pièce (OUT/models_<kind>.png). */
  for (const hash of [ARTI, ARTI2]) {
    const { p, errs } = await open(hash);
    await p.evaluate(() => window.__lab.seek(0.2));
    const forms = await p.evaluate(() => window.__lab.formations());
    for (const f of forms) {
      const side = f.key[0];
      await p.evaluate(([k, sd]) => { window.__lab.look(k, sd, 11, 1.1, 1.05); }, [f.kind, side]);
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${OUT}/models_${f.kind}.png`, clip: { x: 420, y: 200, width: 600, height: 500 } });
    }
    console.log("models", forms.map((f) => f.kind).join(" "), errs);
    await p.close();
  }
}
await b.close();

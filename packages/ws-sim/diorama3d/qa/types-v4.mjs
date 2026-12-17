/* Banc diorama-v4 (§4 du contrat) — sous-ensemble par famille.
 *   HTML=battle-table.html HTML_V3=battle-table-v3.html OUT=dossier FAM=inf node qa/types-v4.mjs
 * HTML_V3 = même build avec DIO_OFF=1 (repli v3 intégral) pour F5/E4.
 * Aucun fichier hors OUT (pas de /tmp). */
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const { HTML, HTML_V3, OUT } = process.env;
const FAM = (process.env.FAM || "inf").split(",");
mkdirSync(OUT, { recursive: true });
const MAP = JSON.parse(readFileSync(join(HERE, "..", "compose", "types-map.json"), "utf8"));
const OPP = "3/aw/janissary*20,3/ee/pikeman*20,3/ew/longbow*12";
const b = await chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const allErrs = [];
async function open(html, hash = "") {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto("file://" + html + hash);
  await p.waitForFunction(() => window.__lab, null, { timeout: 120000 });
  if (hash && !(await p.evaluate(() => window.__lab.fromLink))) errs.push("LIEN REFUSÉ " + hash.slice(0, 80));
  return { p, errs, done: async (tag) => { allErrs.push(...errs.map((e) => tag + " : " + e)); await p.close(); } };
}
const R = { at: new Date().toISOString(), fam: FAM };

/* ── 4.2 vitrines ── */
const vp = await open(HTML);
const types = (await vp.p.evaluate(() => window.__lab.types())).filter((t) => FAM.some((f) => t.type.startsWith(f + ".")));
const stats = await vp.p.evaluate(() => window.__lab.typeStats());
const VIEWS = ["profil", "trois-quarts"];
const px = {}, keys = [];
const grab = (type, v, view) => vp.p.evaluate(([t, v, w]) => window.__lab.vitrine(t, v, w), [type, v, view]).then((s) => Buffer.from(s, "base64"));
for (const t of types) {
  const vars = [null, ...new Set(t.ids.map((x) => x.split(":")[1]).filter(Boolean))];
  for (const v of vars) {
    const k = t.type + (v ? ":" + v : "");
    keys.push({ k, type: t.type, v });
    px[k] = {};
    for (const w of VIEWS) px[k][w] = await grab(t.type, v, w);
  }
}
const det = {}; // P2
for (const t of types) { const a = await grab(t.type, null, "profil"); det[t.type] = a.equals(px[t.type].profil) ? 0 : 1; }
const BG = px[keys[0].k].profil.subarray(0, 4); // coin = fond uni
const mask = (buf) => { const m = new Uint8Array(buf.length / 4); for (let i = 0; i < m.length; i++) m[i] = Math.max(Math.abs(buf[i * 4] - BG[0]), Math.abs(buf[i * 4 + 1] - BG[1]), Math.abs(buf[i * 4 + 2] - BG[2])) > 12 ? 1 : 0; return m; };
const masks = {};
for (const { k } of keys) masks[k] = Object.fromEntries(VIEWS.map((w) => [w, mask(px[k][w])]));
function D(a, c) {
  let best = 0, bestN = 0;
  for (const w of VIEWS) {
    const A = px[a][w], B = px[c][w], ma = masks[a][w], mb = masks[c][w];
    let u = 0, d = 0;
    for (let i = 0; i < ma.length; i++) {
      if (!(ma[i] || mb[i])) continue;
      u++;
      if (Math.max(Math.abs(A[i * 4] - B[i * 4]), Math.abs(A[i * 4 + 1] - B[i * 4 + 1]), Math.abs(A[i * 4 + 2] - B[i * 4 + 2])) > 24) d++;
    }
    const s = u ? d / u : 0;
    if (s > best) { best = s; bestN = d; }
  }
  return [Math.round(best * 1000) / 1000, bestN];
}
const base = keys.filter((x) => !x.v && x.type.startsWith("inf."));
const pairs = [];
for (let i = 0; i < base.length; i++) for (let j = i + 1; j < base.length; j++) { const [d, n] = D(base[i].k, base[j].k); pairs.push({ a: base[i].k, b: base[j].k, D: d, n }); }
pairs.sort((x, y) => x.D - y.D);
const p1fail = pairs.filter((p) => p.D < 0.1 || p.n < 400);
const p4 = [];
for (const x of keys.filter((x) => x.v && x.type.startsWith("inf."))) {
  let mn = { D: 9 };
  for (const y of base) if (y.type !== x.type) { const [d, n] = D(x.k, y.k); if (d < mn.D) mn = { D: d, n, vs: y.k }; }
  p4.push({ k: x.k, ...mn });
}
const p3 = Object.fromEntries(keys.filter((x) => !x.v).map(({ k, type }) => [k, Math.max(...VIEWS.map((w) => masks[k][w].reduce((s, v) => s + v, 0)))]));
const BUD = (t) => (t.startsWith("inf.") ? 900 : /elephant|camel/.test(t) ? 2600 : t.startsWith("mon.") ? 1800 : 4000);
const p5 = Object.entries(stats).filter(([k]) => FAM.some((f) => k.startsWith(f + "."))).map(([k, n]) => ({ k, tris: n, max: BUD(k), ok: n <= BUD(k) }));
R.vitrine = {
  types: base.length, pairs: pairs.length, P1_fail: p1fail, P1_min10: pairs.slice(0, 10), P1_ok: p1fail.length === 0,
  P2_ok: Object.values(det).every((x) => x === 0), P3: p3, P3_ok: Object.entries(p3).every(([k, n]) => n >= (k.startsWith("inf.") ? 600 : 1500)),
  P4: p4, P4_under: p4.filter((x) => x.D < 0.08), P5_ok: p5.every((x) => x.ok), P5_max: p5.sort((a, c) => c.tris - a.tris).slice(0, 5),
};
writeFileSync(join(OUT, "scores.json"), JSON.stringify({ pairs, p4 }, null, 1));
/* Planche contact (PNG via canvas de la page). */
const sheet = async (list, name) => {
  const data = list.map(({ k }) => [k, px[k].profil.toString("base64"), px[k]["trois-quarts"].toString("base64")]);
  const png = await vp.p.evaluate((data) => {
    const cols = 6, W = 256, cv = document.createElement("canvas");
    cv.width = cols * W * 2 / 2 * 2 / 2 * 1; cv.width = cols * 2 * 128; cv.height = Math.ceil(data.length / cols) * 148;
    const g = cv.getContext("2d"); g.fillStyle = "#111"; g.fillRect(0, 0, cv.width, cv.height);
    const tmp = document.createElement("canvas"); tmp.width = W; tmp.height = W; const tg = tmp.getContext("2d");
    data.forEach(([k, a, c], i) => {
      [a, c].forEach((b64, j) => {
        const bin = atob(b64), arr = new Uint8ClampedArray(bin.length);
        for (let q = 0; q < bin.length; q++) arr[q] = bin.charCodeAt(q);
        const id = new ImageData(W, W);
        for (let y = 0; y < W; y++) id.data.set(arr.subarray((W - 1 - y) * W * 4, (W - y) * W * 4), y * W * 4); // flip Y (readPixels)
        tg.putImageData(id, 0, 0);
        g.drawImage(tmp, (i % cols) * 256 + j * 128, Math.floor(i / cols) * 148, 128, 128);
      });
      g.fillStyle = "#eee"; g.font = "11px sans-serif"; g.fillText(k, (i % cols) * 256 + 4, Math.floor(i / cols) * 148 + 142);
    });
    return cv.toDataURL("image/png").split(",")[1];
  }, data);
  writeFileSync(join(OUT, name), Buffer.from(png, "base64"));
};
await sheet(keys.filter((x) => x.type.startsWith("inf.")), "vitrine-infanterie.png");
await sheet(keys.filter((x) => !x.type.startsWith("inf.")), "vitrine-exemples.png");
await vp.done("vitrine");

/* ── 4.3 galeries d'effets : 8 types max par bataille, 1er id ── */
const fxTypes = types.map((t) => t.type);
const FIRST = (t) => MAP[t][2].split(":")[0];
const COUNT = (t) => (t.startsWith("inf.") ? 10 : t.startsWith("mon.") ? 4 : 2);
const fxRes = {};
mkdirSync(join(OUT, "fx"), { recursive: true });
/* repli : adversaire de contact (cavalerie + choc) pour que les tireurs
   soient rattrapés et que leurs primitives de mêlée soient émises. */
const OPP_CAV = "3/ew/knight*16,3/ee/husaria*8,3/ew/landsknecht*30";
const ONLY = process.env.TYPES ? process.env.TYPES.split(",") : null;
for (const [seed, opp] of [[7, OPP], [8, OPP], [9, OPP], [7, OPP_CAV], [8, OPP_CAV]]) {
  const todo = fxTypes.filter((t) => (!ONLY || ONLY.includes(t)) && (!fxRes[t] || !fxRes[t].ok));
  if (!todo.length) break;
  for (let i = 0; i < todo.length; i += 8) {
    const grp = todo.slice(i, i + 8);
    const hash = "#s=" + seed + "&b=0&A=" + grp.map((t) => FIRST(t) + "*" + COUNT(t)).join(",") + "&B=" + opp;
    const g = await open(HTML, hash);
    const total = await g.p.evaluate(() => window.__lab.total);
    await g.p.evaluate((T) => window.__lab.seek(T), total);
    const log = await g.p.evaluate(() => window.__lab.fxLog());
    const half = total / 2;
    await g.p.evaluate((T) => window.__lab.seek(T), half);
    const direct = JSON.stringify(await g.p.evaluate(() => window.__lab.fxLog()));
    await g.p.evaluate((T) => window.__lab.seek(T), total);
    await g.p.evaluate((T) => window.__lab.seek(T), half);
    const back = JSON.stringify(await g.p.evaluate(() => window.__lab.fxLog()));
    for (const t of grp) {
      const L = log[t] || { launch: 0, impact: 0, muzzle: 0, melee: 0, extra: 0, prims: {} };
      const def = await g.p.evaluate((t) => { const d = window.__lab.types().find((x) => x.type === t); return d; }, t);
      const F = await g.p.evaluate((t) => JSON.parse(JSON.stringify(window.__lab.fxDef(t))), t);
      const P1 = ["dust", "sparks", "splinters", "smoke", "flash", "boom", "crater", "shake", "ring", "slash", "fire", "stream"];
      const declared = [...new Set([...(F.impact || []), ...(F.melee || []), ...((F.muzzle && F.muzzle.prims) || [])].map((x) => x.p).concat(F.muzzle && F.muzzle.flash ? ["flash"] : [], F.muzzle && F.muzzle.smoke ? ["smoke"] : []))].filter((p) => P1.includes(p));
      const shooter = !!F.proj, acted = L.launch + L.melee > 0;
      const missing = declared.filter((p) => !(L.prims[p] >= 1));
      const ok = acted && (!shooter || (L.launch >= 1 && L.impact >= 1) || L.melee >= 1) && (!F.muzzle || L.muzzle >= 1 || !L.launch) && missing.length === 0;
      const prev = fxRes[t];
      if (prev) { for (const k of ["launch", "impact", "muzzle", "melee", "extra"]) L[k] += prev[k]; for (const [p, n] of Object.entries(prev.prims || {})) L.prims[p] = (L.prims[p] || 0) + n; }
      const missing2 = declared.filter((p) => !(L.prims[p] >= 1));
      const ok2 = (L.launch + L.melee > 0) && (!F.muzzle || L.muzzle >= 1 || !L.launch) && missing2.length === 0;
      fxRes[t] = { seed, hash, ...L, shooter, declared, missing: missing2, ok: ok2, cap: !!(prev && prev.cap), scrubOk: direct === back && (!prev || prev.scrubOk), };
      // capture à l'impact du premier projectile / premier contact
      const t0 = await g.p.evaluate((t) => window.__lab.fxFirst(t), t);
      if (t0 != null && !(prev && prev.cap)) {
        fxRes[t].cap = true;
        const id = FIRST(t).split("/").pop();
        await g.p.evaluate(([id]) => window.__lab.look(id, "A", 16), [id]);
        const dt = L.launch ? 0.55 : 0.12;
        await g.p.evaluate((T) => window.__lab.seek(T), t0 + dt);
        await g.p.waitForTimeout(150);
        await g.p.screenshot({ path: join(OUT, "fx", t.replace(".", "_") + ".png") });
      }
    }
    await g.done("galerie s" + seed + " " + grp.join(","));
  }
}
R.fx = fxRes;
R.F_ok = Object.values(fxRes).every((x) => x.ok);
R.F6_ok = Object.values(fxRes).every((x) => x.scrubOk);

/* ── F5 / E4 : référence (hash par défaut) v4 vs v3 ── */
if (HTML_V3) {
  const a = await open(HTML), c = await open(HTML_V3);
  const pick = async (p) => { const T = await p.evaluate(() => window.__lab.total); await p.evaluate((T) => window.__lab.seek(T), T); return p.evaluate(() => ({ arrows: window.__lab.arrows(), form: window.__lab.formations().map((f) => [f.key, f.laneZ, f.total]) })); };
  const A = await pick(a.p), C = await pick(c.p);
  R.F5 = { v4: { planHit: A.arrows.planHit, planMiss: A.arrows.planMiss, extra: A.arrows.extra }, v3: { planHit: C.arrows.planHit, planMiss: C.arrows.planMiss }, ok: A.arrows.planHit === C.arrows.planHit && A.arrows.planMiss === C.arrows.planMiss };
  R.E4 = { ok: JSON.stringify(A.form) === JSON.stringify(C.form) };
  await a.done("ref v4"); await c.done("ref v3");
}
R.E1 = { errors: allErrs, ok: allErrs.length === 0 };
writeFileSync(join(OUT, "types-v4.json"), JSON.stringify(R, null, 1));
console.log(JSON.stringify({ P1_ok: R.vitrine.P1_ok, P1_fail: R.vitrine.P1_fail.length, min: R.vitrine.P1_min10.slice(0, 5), P2: R.vitrine.P2_ok, P3: R.vitrine.P3_ok, P4_under: R.vitrine.P4_under, P5: R.vitrine.P5_ok, P5_max: R.vitrine.P5_max, F_ok: R.F_ok, F6: R.F6_ok, Ffail: Object.entries(fxRes).filter(([, x]) => !x.ok).map(([t, x]) => [t, x.launch, x.melee, x.missing]), F5: R.F5, E4: R.E4, E1: allErrs.slice(0, 8) }, null, 1));
await b.close();

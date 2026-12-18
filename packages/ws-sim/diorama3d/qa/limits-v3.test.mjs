/* Tests d'interaction Playwright — lane limits-v3 : troupes illimitées
 * (avertissements non bloquants) + doublons d'unités. Même harnais que
 * compose-v2.test.mjs (cas nommés OK / KO, erreurs JS comptées).
 *
 *   URL=http://127.0.0.1:8797/lab/battle-table.html node packages/ws-sim/diorama3d/qa/limits-v3.test.mjs
 *
 * Playwright : celui d'~/AEIC + chromium_headless_shell-1255 (cf. RECETTES). */
import { createRequire } from "node:module";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const URL = process.env.URL || "http://127.0.0.1:8797/lab/battle-table.html";
const EXE = process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";

const browser = await chromium.launch({ executablePath: EXE, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const jsErrors = [];
const perf = [];
async function t(name, fn) {
  try { await fn(); results.push([true, name]); console.log("OK  ", name); }
  catch (e) { results.push([false, name, e.message]); console.log("KO  ", name, "→", e.message.split("\n")[0]); }
}
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };
async function open(hash = "", w = 1440) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w <= 400 ? 844 : 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => jsErrors.push(w + " " + e.message));
  page.on("console", (m) => { if (m.type() === "error") jsErrors.push(w + " " + m.text()); });
  const t0 = Date.now();
  await page.goto(URL + hash);
  await page.waitForFunction(() => window.__lab, null, { timeout: 120000 });
  return { page, ms: Date.now() - t0 };
}
const C = (page, expr, arg) => page.evaluate(expr, arg);
const draft = (page) => C(page, () => window.__compose.draft());
const step = (page) => C(page, () => window.__compose.step());

/* Liens de bataille : 200 contre 200 et 400 contre 400, avec doublons. */
const EU = ["3/ee/pikeman", "3/ee/crossbow", "3/ew/longbow", "3/ee/cuirassier", "3/ee/grenadier", "3/ee/catapult"];
const AS = ["3/aw/janissary", "3/aw/azap", "3/aw/sarbaz", "3/aw/oglan", "3/aw/mamluk", "3/aw/ballista"];
const armyStr = (ids, total, stacks) => {
  const base = Math.floor(total / stacks);
  return Array.from({ length: stacks }, (_, i) => ids[i % ids.length] + "*" + (base + (i < total - base * stacks ? 1 : 0))).join(",");
};
const link = (n, stacks) => `#s=18&b=0&A=${armyStr(EU, n, stacks)}&B=${armyStr(AS, n, stacks)}`;

/* ══ 1. Composeur : doublons + avertissements ══ */
let { page } = await open();
await t("01 étape 2 : jauge « Taille » par armée, pas d'avertissement sur la grande bataille", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 2, "étape");
  ok((await page.locator("[data-w-size]").count()) === 2, "jauges taille");
  ok((await page.locator(".w-meter.w-size.warn").count()) === 0, "averti à tort");
  ok((await page.locator("[data-w-warn]").count()) === 0, "phrase d'avertissement à tort");
});
await t("02 « + » sur une ligne : doublon inséré juste après, nommé n°1 / n°2, même effectif", async () => {
  const before = await draft(page);
  const u = before.A[0];
  await page.locator('[data-dup="A"][data-i="0"]').click();
  const d = await draft(page);
  ok(d.A.length === before.A.length + 1, "pas de nouvelle troupe");
  ok(d.A[1].id === u.id && d.A[1].count === u.count, "doublon mal formé");
  const names = await page.locator(".w-col.A .w-tr .nm").allInnerTexts();
  ok(/n°1/.test(names[0]) && /n°2/.test(names[1]), names.slice(0, 2).join(" | "));
  ok((await page.locator("[data-w-toast]").innerText()).includes("n°2"), "toast");
  ok((await page.locator("[data-w-err]").count()) === 0, "erreur bloquante (doublon refusé ?)");
});
await t("03 catalogue : « + Nouvelle troupe » réutilisable sur une unité déjà présente ; « Renforcer » fusionne", async () => {
  const id = (await draft(page)).B[0].id;
  await page.locator('[data-add="B"]').click();
  await page.locator(`[data-u="${id}"]`).click();
  ok((await page.locator(".w-ucard [data-addu]:not([data-merge])").innerText()).includes("Nouvelle troupe"), "libellé");
  const n0 = (await draft(page)).B.length;
  await page.locator(".w-ucard [data-addu]:not([data-merge])").click();
  await page.locator(".w-ucard [data-addu]:not([data-merge])").click();
  let d = await draft(page);
  ok(d.B.length === n0 + 2 && d.B.filter((x) => x.id === id).length === 3, "2 nouvelles troupes attendues");
  const c0 = d.B[0].count;
  await page.locator(".w-ucard [data-merge]").click();
  d = await draft(page);
  ok(d.B.length === n0 + 2 && d.B[0].count === c0 + 12, "renfort");
  await page.keyboard.press("Escape");
});
await t("04 au-delà de 200 soldats : jauge ambre + phrase claire, Suivant NON bloqué", async () => {
  const inp = page.locator('input[data-s="A"][data-i="0"][data-n]');
  await inp.fill("300");
  await inp.press("Enter");
  ok((await page.locator('.w-meter.w-size.warn[data-w-size="A"]').count()) === 1, "jauge non ambre");
  const w = await page.locator('[data-w-warn="A"]').first().innerText();
  ok(/Au-delà de 200 soldats par armée, performance et lisibilité dégradées/.test(w), w);
  const col = await page.locator('.w-meter.w-size.warn[data-w-size="A"] .fill').evaluate((e) => getComputedStyle(e).backgroundColor);
  ok(/245, 158, 11/.test(col), "couleur " + col);
  ok((await page.locator("[data-w-next]").getAttribute("aria-disabled")) !== "true", "Suivant bloqué");
  ok((await page.locator("[data-w-err]").count()) === 0, "erreur bloquante");
});
await t("05 seuil technique : 1 001 par troupe ramené à 1 000 (borne dure)", async () => {
  const inp = page.locator('input[data-s="A"][data-i="0"][data-n]');
  await inp.fill("1001");
  await inp.press("Enter");
  ok((await draft(page)).A[0].count === 1000, "borne dure");
  await page.locator('input[data-s="A"][data-i="0"][data-n]').fill("30");
  await page.locator('input[data-s="A"][data-i="0"][data-n]').press("Enter");
});
await t("06 étape 3 : clés distinctes A:id / A:id#2, rectangles sans chevauchement", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 3, "étape 3");
  const keys = await page.locator(".w-troop").evaluateAll((els) => els.map((e) => e.dataset.key));
  ok(new Set(keys).size === keys.length, "clés en double : " + keys.join(","));
  ok(keys.some((k) => /^A:.*#2$/.test(k)) && keys.some((k) => /^B:.*#3$/.test(k)), keys.join(","));
  const overl = await C(page, () => {
    const c = window.__compose, ks = [...document.querySelectorAll(".w-troop")].map((e) => e.dataset.key), bx = ks.map((k) => c.box(k));
    for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
      const a = bx[i], b = bx[j];
      if (!(a.x1 + 0.4 <= b.x0 || b.x1 + 0.4 <= a.x0 || a.z1 + 0.4 <= b.z0 || b.z1 + 0.4 <= a.z0)) return ks[i] + " × " + ks[j];
    }
    return null;
  });
  ok(overl === null, "chevauchement " + overl);
});
await t("07 Lancer : la bataille avec doublons se joue, bilan « n°2 » distinct par troupe", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 4, "étape 4");
  ok((await page.locator(".lab-compose table").allInnerTexts()).join(" ").includes("n°2"), "récap sans n°2");
  await Promise.all([page.waitForEvent("load", { timeout: 120000 }).catch(() => null), page.locator("[data-c-launch]").click()]);
  await page.waitForFunction(() => window.__lab && window.__lab.fromLink, null, { timeout: 120000 });
  const rep = await C(page, () => window.__lab.report());
  const dupRows = rep.filter((r) => r.copies > 1);
  ok(dupRows.length >= 5, "lignes doublons " + dupRows.length);
  ok(new Set(rep.map((r) => r.key)).size === rep.length, "clés de bilan en double");
  const fm = await C(page, () => window.__lab.formations());
  ok(fm.length === rep.length && new Set(fm.map((f) => f.key)).size === fm.length, "formations 3D");
  await C(page, () => window.__lab.seek(window.__lab.total));
  await page.waitForTimeout(400);
  const html = await page.locator("[data-report]").innerHTML();
  ok(/n°2/.test(html), "bilan sans « n°2 »");
});
await page.context().close();

/* ══ 2. Grandes batailles par lien : 200v200 (sans avertissement) et 400v400 ══ */
for (const [n, stacks] of [[200, 12], [400, 16]]) {
  await t(`${n === 200 ? "08" : "09"} lien ${n} contre ${n} (${stacks} troupes, doublons) : simulé, joué, cohérent`, async () => {
    const o = await open(link(n, stacks));
    const p = o.page;
    const info = await C(p, () => ({ from: window.__lab.fromLink, rounds: window.__lab.rounds, total: window.__lab.total, f: window.__lab.formations() }));
    ok(info.from, "lien non simulé (refusé ?)");
    ok(info.f.length === 2 * stacks, "formations " + info.f.length);
    ok(info.f.filter((f) => f.key[0] === "A").reduce((s, f) => s + f.total, 0) === n, "soldats A");
    const t0 = Date.now();
    await C(p, () => { for (let i = 0; i <= 40; i++) window.__lab.seek((window.__lab.total * i) / 40); });
    const seekMs = Date.now() - t0;
    const heap = await C(p, () => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    await p.locator("[data-open-compose]").click();
    await p.locator("[data-w-next]").click();
    const warned = await p.locator(".w-meter.w-size.warn").count();
    ok(n === 200 ? warned === 0 : warned === 2, "avertissements " + warned);
    perf.push({ n, stacks, loadMs: o.ms, rounds: info.rounds, seek41Ms: seekMs, heapMo: heap });
    await p.context().close();
  });
}

/* ══ 3. Mineurs v3 : rappel au récap, message visible avec de grandes troupes ══ */
await t("10 récap étape 4 : rappel de l'avertissement > 200 (armée concernée seulement)", async () => {
  const o = await open(`#s=18&b=0&A=${armyStr(EU, 250, 6)}&B=${armyStr(AS, 120, 6)}`);
  const p = o.page;
  await p.locator("[data-open-compose]").click();
  for (let i = 0; i < 3; i++) await p.locator("[data-w-next]").click();
  ok((await step(p)) === 4, "étape 4");
  ok((await p.locator(".w-checks li").count()) >= 2, "vérifications ✓ absentes");
  const w = p.locator('.w-recap [data-w-warn4="A"]');
  ok((await w.count()) === 1, "rappel bleu absent du récapitulatif");
  const txt = await w.innerText();
  ok(/Armée bleue/.test(txt) && /200 soldats par armée/.test(txt) && /250 ici/.test(txt) && /reste jouable/.test(txt), txt);
  ok((await p.locator('.w-recap [data-w-warn4="B"]').count()) === 0, "rappel rouge à tort (120 soldats)");
  ok((await p.locator("[data-c-launch]").getAttribute("aria-disabled")) !== "true", "Lancer bloqué");
  await p.context().close();
});
await t("11 étape 3, 150 archers en ligne dispersée : message de rectification visible (au-dessus de la barre)", async () => {
  const o = await open("", 1440);
  const p = o.page;
  await p.locator("[data-w-next]").click();
  const d = await draft(p), i = d.A.findIndex((u) => /longbow/.test(u.id));
  ok(i >= 0, "archers longs absents du preset");
  const inp = p.locator(`input[data-s="A"][data-i="${i}"][data-n]`);
  await inp.fill("150"); await inp.press("Enter");
  await p.locator("[data-w-next]").click();
  ok((await step(p)) === 3, "étape 3");
  const key = "A:" + d.A[i].id;
  await p.locator(`[data-pick="${key}"]`).evaluate((e) => e.click()); // liste latérale : peut passer sous la barre .w-nav
  await p.locator('input[name=w-form][value="loose_line"]').evaluate((e) => { e.checked = true; e.dispatchEvent(new Event("change", { bubbles: true })); });
  const vis = () => C(p, () => {
    const l = document.querySelector("[data-w-live]").getBoundingClientRect(), n = document.querySelector(".w-nav").getBoundingClientRect(), v = document.querySelector("[data-w-vp]").getBoundingClientRect();
    return { txt: document.querySelector("[data-w-live]").textContent, top: l.top, bot: l.bottom, nav: n.top, vpH: v.height, vpMax: parseFloat(getComputedStyle(document.querySelector("[data-w-vp]")).maxHeight), ih: innerHeight };
  });
  let v = await vis();
  /* m30 : étape 3 en plein écran (≥ 721 px) — la vue n'a plus de max-height,
     elle couvre toute la fenêtre : c'est le pire cas pour la barre du bas. */
  ok(Number.isNaN(v.vpMax) ? v.vpH >= v.ih - 1 : v.vpH >= v.vpMax - 1, `terrain pas à sa hauteur max (${v.vpH} / ${v.vpMax} / ${v.ih}) : cas non reproduit`);
  ok(/Ligne dispersée/.test(v.txt), "message : " + v.txt);
  ok(v.top >= 0 && v.bot <= v.nav, `message hors écran (${Math.round(v.top)}–${Math.round(v.bot)}, barre à ${Math.round(v.nav)})`);
  // refus : décaler vers le bas jusqu'au bord du terrain
  await p.locator(`.w-troop[data-key="${key}"]`).focus();
  for (let k = 0; k < 80 && !/^Refusé/.test((await vis()).txt); k++) await p.keyboard.press("Shift+ArrowDown");
  v = await vis();
  ok(/^Refusé/.test(v.txt), "pas de refus : " + v.txt);
  ok(v.top >= 0 && v.bot <= v.nav, `refus hors écran (${Math.round(v.top)}–${Math.round(v.bot)}, barre à ${Math.round(v.nav)})`);
  await p.context().close();
});

console.log("\nperf navigateur :", JSON.stringify(perf));
const pass = results.filter((r) => r[0]).length;
console.log(`\n${pass}/${results.length} OK · erreurs JS : ${jsErrors.length}`);
for (const e of jsErrors.slice(0, 10)) console.log("  JS:", e);
await browser.close();
process.exit(pass === results.length && jsErrors.length === 0 ? 0 : 1);

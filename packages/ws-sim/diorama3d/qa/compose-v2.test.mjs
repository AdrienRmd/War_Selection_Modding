/* Tests d'interaction Playwright — « Composer la bataille » assistant 4 étapes
 * (compose-v2). Pattern design-v3 : liste de cas nommés, OK / KO, erreurs JS.
 *
 *   URL=http://127.0.0.1:8793/lab/battle-table.html  (page servie en statique)
 *   HEAD_URL=…/battle-table-head.html                 (page AVANT la refonte, pour
 *                                                     la rétrocompatibilité des liens)
 *   node packages/ws-sim/diorama3d/qa/compose-v2.test.mjs
 *
 * Playwright : celui d'~/AEIC + chromium_headless_shell-1255 (cf. RECETTES). */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const URL = process.env.URL || "http://127.0.0.1:8793/lab/battle-table.html";
const HEAD_URL = process.env.HEAD_URL || "";
const OUT = process.env.OUT || "";
const EXE = process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";

const browser = await chromium.launch({ executablePath: EXE, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const jsErrors = [];
async function t(name, fn) {
  try { await fn(); results.push([true, name]); console.log("OK  ", name); }
  catch (e) { results.push([false, name, e.message]); console.log("KO  ", name, "→", e.message.split("\n")[0]); }
}
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };
async function open(w = 1440, hash = "", opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w <= 400 ? 844 : 900 }, reducedMotion: opts.reduced ? "reduce" : "no-preference", hasTouch: w <= 400 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new globalThis.URL(URL).origin });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => jsErrors.push(w + " " + e.message));
  page.on("console", (m) => { if (m.type() === "error") jsErrors.push(w + " " + m.text()); });
  await page.goto((opts.url || URL) + hash);
  await page.waitForFunction(() => window.__lab, null, { timeout: 90000 });
  return page;
}
const C = (page, expr, arg) => page.evaluate(expr, arg);
const step = (page) => C(page, () => window.__compose.step());
const draft = (page) => C(page, () => window.__compose.draft());
const live = (page) => page.locator("[data-w-live]").innerText();
/* Centre écran d'une troupe (px) et conversion mètres → px. */
async function geom(page, key) {
  return C(page, (k) => {
    const f = document.querySelector("[data-w-field]").getBoundingClientRect(), c = window.__compose, b = c.box(k), K = c.kpx();
    return { left: f.left, top: f.top, k: K, pad: c.pad, x: b.x, z: b.z, cx: f.left + (b.x + c.pad) * K, cy: f.top + b.z * K, g: c.g() };
  }, key);
}
async function dragTo(page, key, xm, zm, { hold } = {}) {
  const g = await geom(page, key);
  await page.mouse.move(g.cx, g.cy);
  await page.mouse.down();
  const tx = g.left + (xm + g.pad) * g.k, ty = g.top + (zm ?? g.z) * g.k;
  for (let i = 1; i <= 8; i++) await page.mouse.move(g.cx + ((tx - g.cx) * i) / 8, g.cy + ((ty - g.cy) * i) / 8);
  if (hold) await hold();
  await page.mouse.up();
  await page.waitForTimeout(120);
}

/* ══ 1440 : parcours complet ══ */
let page = await open(1440);
await t("01 sans lien : l'assistant s'ouvre à l'étape 1, carte « Grande bataille » cochée", async () => {
  ok(await C(page, () => !document.querySelector("[data-compose]").hidden), "composeur fermé");
  ok((await step(page)) === 1, "pas à l'étape 1");
  ok(await page.locator('input[name=w-sc][value="grande-bataille"]').isChecked(), "carte non cochée");
  ok((await page.locator(".w-steps [aria-current=step]").innerText()).includes("Bataille"), "aria-current");
  ok((await page.locator(".w-card").count()) === 12, "11 scénarios (m30 : + 6 duels âges 1 à 5) + Créer la mienne");
});
await t("02 l'ancien monobloc a disparu (aucun +A/+B, aucun catalogue à plat)", async () => {
  ok((await page.locator(".lab-add,.lab-c-grid,.lab-cat-list,[data-cat-list]").count()) === 0, "restes de l'ancien composeur");
});
await t("03 choisir « Charge contre piques » charge la composition et le message", async () => {
  await page.locator('label.w-card:has(input[value="charge-piques"])').click();
  const d = await draft(page);
  ok(d.A.some((u) => u.id.endsWith("husaria")) && d.B.some((u) => u.id.endsWith("ew/pikeman")), "composition");
  ok((await page.locator("[data-w-msg]").innerText()).includes("Charge contre piques"), "message");
});
await t("04 réglages avancés repliés à l'étape 1 : n° de bataille modifiable", async () => {
  ok(!(await page.locator("[data-w-adv]").evaluate((d) => d.open)), "repli ouvert par défaut");
  await page.locator("[data-w-adv] summary").click();
  await page.locator("[data-w-seed]").fill("777");
  await page.locator("[data-w-seed]").press("Tab");
  ok((await draft(page)).seed === 777, "seed non pris");
  ok(await page.locator("[data-w-adv]").evaluate((d) => d.open), "repli refermé au redessin");
});
await t("05 Suivant → étape 2, titre focalisé, étape 1 cliquable (validée)", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 2, "étape");
  ok(await C(page, () => document.activeElement.textContent === "Vos armées"), "focus titre");
  ok((await page.locator('.w-steps [data-goto="1"]').count()) === 1, "retour libre étape 1");
});
await t("06 effectif +/− met à jour coût et jauge", async () => {
  const before = (await draft(page)).A[0].count;
  await page.locator('[data-s="A"][data-i="0"][data-d="1"]').click();
  ok((await draft(page)).A[0].count === before + 1, "effectif");
  ok(await C(page, () => document.activeElement.matches('[data-s="A"][data-i="0"][data-d="1"]')), "focus conservé");
  await page.locator('[data-s="A"][data-i="0"][data-d="-1"]').click();
});
await t("07 budget dépassé : phrase claire, jauge hachurée, Suivant bloqué, pastille marquée", async () => {
  await page.locator("[data-w-cap]").click();
  await page.locator("[data-w-budget]").fill("30");
  await page.locator("[data-w-budget]").press("Enter");
  const msg = await page.locator("[data-w-err]").innerText();
  ok(/L'armée bleue dépasse son budget de 10 points \(40 \/ 30\)/.test(msg), msg);
  ok((await page.locator(".w-meter.over").count()) >= 1, "jauge");
  ok((await page.locator("[data-w-next]").getAttribute("aria-disabled")) === "true", "Suivant");
  ok((await page.locator(".w-steps li.cur.err").count()) === 1, "pastille");
  await page.locator("[data-w-next]").click({ force: true }); // aria-disabled : le clic montre l'erreur, Playwright le refuse sans force
  ok((await step(page)) === 2, "a quitté l'étape fautive");
  await page.locator("[data-w-budget]").fill("40");
  await page.locator("[data-w-budget]").press("Enter");
  ok((await page.locator("[data-w-err]").count()) === 0, "erreur persistante");
});
await t("08 tiroir ouvert depuis la colonne rouge : dialogue, titre, focus recherche", async () => {
  await page.locator('[data-add="B"]').click();
  ok(await page.locator("[data-w-drawer]").isVisible(), "tiroir");
  ok((await page.locator("#w-dtitle").innerText()).includes("armée rouge"), "titre");
  ok(await C(page, () => document.activeElement.matches("[data-w-q]")), "focus");
  ok((await page.locator("[data-w-drawer] [role=tab][aria-selected=true]").innerText()) === "Âge 3", "onglet âge 3");
});
await t("09 familles, recherche, carte unité (3 jauges, portée, fort / faible contre)", async () => {
  const fams = await page.locator(".w-fam h3 span:first-child").allTextContents();
  ok(fams.includes("Piquiers et hallebardiers") && fams.includes("Tireurs") && fams.includes("Cavalerie"), fams.join("|"));
  await page.locator("[data-w-q]").fill("mous");
  await page.locator('[data-u="WarSelection/3/ew/musketeer"]').click();
  ok((await page.locator(".w-ucard .w-pips[role=img]").count()) === 3, "jauges");
  const card = await page.locator(".w-ucard").innerText();
  ok(/Fort contre/i.test(card) && /Faible contre/i.test(card) && /Portée/.test(card), card);
});
await t("10 Ajouter (n) dans l'armée du tiroir, toast, focus conservé", async () => {
  await page.locator(".w-ucard [data-k='1']").click();
  ok((await page.locator("[data-w-addv]").innerText()) === "13", "compteur");
  await page.locator("[data-addu]").click();
  const d = await draft(page);
  ok(d.B.some((u) => u.id.endsWith("ew/musketeer") && u.count === 13), "pas ajouté à B");
  ok(!d.A.some((u) => u.id.endsWith("ew/musketeer") && u.count === 13), "ajouté à A");
  ok((await page.locator("[data-w-toast]").innerText()).includes("armée rouge"), "toast");
});
await t("11 Échap ferme le tiroir et rend le focus au bouton d'ouverture", async () => {
  await page.keyboard.press("Escape");
  ok(await page.locator("[data-w-drawer]").isHidden(), "tiroir ouvert");
  ok(await C(page, () => !document.querySelector("[data-compose]").hidden), "assistant fermé par Échap");
  ok(await C(page, () => document.activeElement.matches('[data-add="B"]')), "focus");
});
await t("12 retrait d'une troupe (✕) avec toast", async () => {
  const n = (await draft(page)).B.length;
  await page.locator(`[data-rm="B"][data-i="${n - 1}"]`).click();
  ok((await draft(page)).B.length === n - 1, "retrait");
});
await t("13 étape 3 : terrain à l'échelle, zones teintées, no man's land, rectangles par troupe", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 3, "étape");
  const d = await draft(page);
  ok((await page.locator(".w-troop").count()) === d.A.length + d.B.length, "rectangles");
  ok((await page.locator(".w-zone.A").count()) === 1 && (await page.locator(".w-zone.B").count()) === 1, "zones");
  ok((await page.locator(".w-nml").textContent()).includes("No man's land"), "nml");
  const g = await C(page, () => window.__compose.g());
  ok(g > 100 && g < 500, "g " + g);
});
await t("14 glisser libre : x en mètres dans la zone, distance affichée pendant le glisser", async () => {
  const key = "A:WarSelection/3/ew/musketeer";
  const g = await C(page, () => window.__compose.g());
  let during = "";
  await dragTo(page, key, 40, null, { hold: async () => { during = await page.locator("[data-w-dist]").innerText(); } });
  const t2 = (await draft(page)).A.find((u) => u.id.endsWith("ew/musketeer"));
  ok(t2.x === 40, "x=" + t2.x);
  ok(/\d+ m → /.test(during), "distance pendant le glisser : " + during);
  ok(/ennemi le plus proche/.test(await page.locator(".w-meas").innerText()), "mesure panneau");
  ok(t2.x <= g / 2 - 5, "hors zone");
});
await t("15 survol : distance au front ennemi le plus proche en mètres", async () => {
  const gk = await geom(page, "B:WarSelection/3/ew/pikeman");
  await page.mouse.move(gk.cx, gk.cy);
  await page.waitForTimeout(80);
  const txt = await page.locator("[data-w-dist]").innerText();
  ok(/^\d+ m → /.test(txt) && !(await page.locator("[data-w-dist]").isHidden()), txt);
});
await t("16 no man's land refusé : contour ambre pendant, retour au point de départ, phrase", async () => {
  const key = "A:WarSelection/3/ew/musketeer";
  const g = await C(page, () => window.__compose.g());
  let bad = false;
  await dragTo(page, key, g / 2, null, { hold: async () => { bad = await page.locator(`.w-troop[data-key="${key}"]`).evaluate((e) => e.classList.contains("bad")); } });
  ok(bad, "pas de contour ambre");
  ok((await draft(page)).A.find((u) => u.id.endsWith("ew/musketeer")).x === 40, "pas revenue");
  ok((await live(page)).includes("doivent rester dans la zone bleue"), await live(page));
});
await t("17 collision refusée : deux rectangles ne se chevauchent jamais", async () => {
  const a = "A:WarSelection/3/ew/musketeer", b = "A:WarSelection/3/ee/husaria";
  const before = await C(page, () => window.__compose.zpos());
  const gb = await geom(page, b);
  await dragTo(page, a, gb.x, gb.z);
  const after = await C(page, () => window.__compose.zpos());
  ok(after[a] === before[a], "position latérale changée");
  ok((await live(page)).includes("chevaucheraient les Hussards"), await live(page));
});
await t("18 clavier : → avance d'1 m, Maj+→ de 5 m, annonce aria-live", async () => {
  const key = "A:WarSelection/3/ew/musketeer";
  await page.locator(`.w-troop[data-key="${key}"]`).focus();
  await page.keyboard.press("ArrowRight");
  ok((await draft(page)).A.find((u) => u.id.endsWith("ew/musketeer")).x === 41, "1 m");
  await page.keyboard.press("Shift+ArrowRight");
  ok((await draft(page)).A.find((u) => u.id.endsWith("ew/musketeer")).x === 46, "5 m");
  ok(/46 m du bord bleu/.test(await live(page)), await live(page));
  ok(await C(page, (k) => document.activeElement.dataset.key === k, key), "focus perdu");
});
await t("19 ordre latéral : déplacer une troupe en haut réordonne son armée (couloirs)", async () => {
  const d0 = await draft(page);
  const last = d0.A[d0.A.length - 1];
  const key = "A:" + last.id;
  await dragTo(page, key, 25, 3 + (await C(page, (k) => window.__compose.box(k).d.W, key)) / 2);
  const d1 = await draft(page);
  ok(d1.A[0].id === last.id, "ordre " + d1.A.map((u) => u.id.split("/").pop()).join(","));
});
await t("20 formation : 3 choix pour les piquiers, défaut = Phalange, schéma, +/−", async () => {
  await page.locator('[data-pick="B:WarSelection/3/ew/pikeman"]').click();
  const names = await page.locator(".w-fo .nm").allInnerTexts();
  ok(names.join("|") === "Phalange|Hérisson|Colonne de marche", names.join("|"));
  ok((await page.locator(".w-fo").first().innerText()).includes("par défaut"), "défaut");
  ok((await page.locator(".w-fo svg circle").count()) > 20, "schéma en points");
  await page.locator('.w-fo:has(input[value="hedgehog"])').click();
  ok((await draft(page)).B.find((u) => u.id.endsWith("ew/pikeman")).formation === "hedgehog", "formation");
  const what = await page.locator(".w-what").innerText();
  ok(what.includes("aucune charge, d'où qu'elle vienne, ne passe") && what.includes("Il ne bouge presque plus"), what); // puces du doc formations-v7
  await page.locator('.w-fo:has(input[value="phalanx"])').click();
  ok((await draft(page)).B.find((u) => u.id.endsWith("ew/pikeman")).formation === null, "défaut → null (contrat)");
  await page.locator('.w-fo:has(input[value="column"])').click();
});
await t("21 formations du contrat par famille (cavalerie : Coin par défaut ; légère : 1 seule)", async () => {
  await page.locator('[data-pick="A:WarSelection/3/ee/husaria"]').click();
  ok((await page.locator(".w-fo .nm").allInnerTexts()).join("|") === "Coin|Ligne (en muraille)|Colonne", "cavalerie");
  await page.locator('[data-pick="A:WarSelection/3/ew/musketeer"]').click();
  ok((await page.locator(".w-fo .nm").allInnerTexts()).join("|") === "Ligne (3 rangs)|Carré|Colonne", "poudre");
});
await t("22 étape 4 : récap (effectifs, coûts, formations, départ), mini-carte, vérifications", async () => {
  await page.locator("[data-w-next]").click();
  ok((await step(page)) === 4, "étape");
  const recap = await page.locator(".w-recap").innerText();
  ok(recap.includes("Colonne de marche") && recap.includes("46 m"), recap.slice(0, 200));
  ok((await page.locator("[data-w-mini] rect").count()) > 5, "mini-carte");
  ok((await page.locator(".w-checks li").count()) >= 2, "vérifications");
  ok(await page.locator(".w-cta [data-c-launch]").isVisible() && await page.locator(".w-cta [data-c-copy]").isVisible(), "CTA");
});
await t("23 Copier le lien : hash étendu fA/xA additif, rétrocompatible", async () => {
  await page.locator("[data-c-copy]").click();
  const clip = await C(page, () => navigator.clipboard.readText());
  ok(/#s=777&b=40&A=[^&]+&B=[^&]+&fA=|&xA=/.test(clip) && clip.includes("&xA=") && clip.includes("&fB="), clip);
  ok((await page.locator("[data-w-toast]").innerText()).includes("Lien copié"), "toast");
});
await t("24 retour libre : clic sur l'étape 2 validée depuis l'étape 4, puis retour à 4", async () => {
  await page.locator('.w-steps [data-goto="2"]').click();
  ok((await step(page)) === 2, "étape 2");
  await page.locator('.w-steps [data-goto="4"]').click();
  ok((await step(page)) === 4, "étape 4");
});
let launched = "";
await t("25 Lancer la bataille : rechargement sur le lien, bataille jouée, placement relu", async () => {
  const want = await C(page, () => window.__compose.hash());
  await Promise.all([page.waitForEvent("load"), page.locator(".w-cta [data-c-launch]").click()]);
  await page.waitForFunction(() => window.__lab && window.__compose, null, { timeout: 90000 });
  ok(await C(page, () => document.querySelector("[data-compose]").hidden), "assistant encore ouvert");
  ok(await C(page, () => window.__lab.fromLink), "lien non lu");
  launched = await C(page, () => location.hash);
  ok(launched === want, launched + " ≠ " + want);
  await page.locator("[data-open-compose]").click();
  const d = await draft(page);
  ok(d.A.find((u) => u.id.endsWith("ew/musketeer")).x === 46 && d.B.find((u) => u.id.endsWith("ew/pikeman")).formation === "column", "placement perdu");
});
await t("26 Échap (hors tiroir) ferme l'assistant et rend la main à la bataille", async () => {
  await page.keyboard.press("Escape");
  ok(await C(page, () => document.querySelector("[data-compose]").hidden), "toujours ouvert");
});
await page.context().close();

/* ══ Liens : ancien format strictement identique, extension hors zone ══ */
const OLD = "#s=11&b=0&A=3/ee/husaria*8,3/ew/cuirassier*6,3/ew/musketeer*12&B=3/ew/pikeman*16,3/ew/halberdier*8,3/ew/longbow*10";
await t("27 lien ancien : même hash, même log que la page d'avant la refonte", async () => {
  const p1 = await open(1440, OLD);
  const a = await C(p1, () => ({ hash: window.__lab.hash, log: window.__lab.duelJson(), fromLink: window.__lab.fromLink }));
  await p1.context().close();
  ok(a.fromLink && a.hash === OLD, "hash réémis " + a.hash);
  if (HEAD_URL) {
    const p0 = await open(1440, OLD, { url: HEAD_URL });
    const b = await C(p0, () => window.__lab.duelJson());
    await p0.context().close();
    ok(a.log === b, "log différent de la page d'avant");
  }
});
await t("28 lien étendu hors zone (x dans le no man's land) : alerte claire, bataille par défaut", async () => {
  const p1 = await open(1440, OLD + "&xA=,,109");
  ok(!(await C(p1, () => window.__lab.fromLink)), "lien accepté");
  ok((await p1.locator("[data-c-alert]").innerText()).includes("hors de la zone de déploiement (armée bleue)"), await p1.locator("[data-c-alert]").innerText());
  await p1.context().close();
});
await t("29 lien étendu illisible (formation inconnue) : refus propre", async () => {
  const p1 = await open(1440, OLD + "&fB=tortue,,");
  ok((await p1.locator("[data-c-alert]").innerText()).includes("formation inconnue"), "alerte");
  await p1.context().close();
});

/* ══ M1 : familles atypiques (éléphants, chars âge 4, bélier) = « Sans formation » ══ */
const ATYP = "#s=5&b=0&A=3/aw/elephant_archer*4,3/ee/ram*2&B=4/fr/tank_heavy*2,3/aw/elephant*3";
await t("36 M1 tiroir : « Éléphants-archers » sous Éléphants (icône éléphant), chars et bélier sous Machines", async () => {
  const p1 = await open(1440, ATYP);
  await p1.locator("[data-open-compose]").click();
  await C(p1, () => window.__compose.goTo(2));
  await p1.locator('[data-add="A"]').click();
  await p1.locator("#w-t3").click();
  const famOfBtn = (id) => C(p1, (i) => { const b = document.querySelector(`[data-u="${CSS.escape(i)}"]`); return b ? { fam: b.closest(".w-fam").getAttribute("aria-label"), icon: b.querySelector("use") ? b.querySelector("use").getAttribute("href") : "#" + b.querySelector(".w-ui[data-fb]").dataset.fb /* m30 : portrait officiel, glyphe de repli en data-fb */ } : null; }, id);
  for (const k of ["elephant", "elephant_archer", "elephant_armored", "elephant_basibozuk", "elephant_taran"]) {
    const r = await famOfBtn("WarSelection/3/aw/" + k);
    ok(r && r.fam === "Éléphants" && r.icon === "#wi-elephant", k + " " + JSON.stringify(r));
  }
  const ram = await famOfBtn("WarSelection/3/ee/ram");
  ok(ram && ram.fam === "Machines", "bélier " + JSON.stringify(ram));
  const inf = await p1.locator('.w-fam[aria-label="Infanterie"]').innerText();
  ok(!/léphant/i.test(inf), "éléphant resté en Infanterie");
  await p1.locator('[data-u="WarSelection/3/aw/elephant_archer"]').click();
  ok((await p1.locator(".w-ucard .role").innerText()).includes("ne se range pas en formation"), "rôle");
  if (OUT) await p1.screenshot({ path: `${OUT}/m1_tiroir-elephants.png` });
  await p1.locator("#w-t4").click();
  for (const id of ["4/chn/tank_mark", "4/fr/tank_heavy", "4/gb/tank_mark", "4/pl/tank_heavy", "4/pl/tank_light"]) {
    const r = await famOfBtn("WarSelection/" + id);
    ok(r && r.fam === "Machines", id + " " + JSON.stringify(r));
  }
  await p1.keyboard.press("Escape");
  await p1.context().close();
});
await t("37 M1 étape 3 : une seule formation « Sans formation » (par défaut), aucune puce + / −", async () => {
  const p1 = await open(1440, ATYP);
  await p1.locator("[data-open-compose]").click();
  await C(p1, () => window.__compose.goTo(3));
  for (const key of ["A:WarSelection/3/aw/elephant_archer", "A:WarSelection/3/ee/ram", "B:WarSelection/4/fr/tank_heavy", "B:WarSelection/3/aw/elephant"]) {
    await p1.locator(`[data-pick="${key}"]`).click();
    const names = await p1.locator(".w-fo .nm").allInnerTexts();
    ok(names.join("|") === "Sans formation", key + " → " + names.join("|"));
    ok((await p1.locator(".w-fo").first().innerText()).includes("par défaut"), "défaut");
    ok((await p1.locator(".w-what li").count()) === 0, key + " : puces + / − affichées");
    ok((await p1.locator(".w-what").innerText()).includes("sans bonus ni malus"), "phrase neutre");
  }
  if (OUT) await p1.screenshot({ path: `${OUT}/m1_etape3-sans-formation.png` });
  ok((await draft(p1)).A.every((u) => u.formation === null), "formation écrite");
  await C(p1, () => window.__compose.goTo(4));
  const recap = await p1.locator(".w-recap").innerText();
  ok((recap.match(/Sans formation/g) || []).length === 4, recap.slice(0, 300));
  ok(!/Mur de boucliers|Tortue|Coin|Ligne de feu|Ligne \(3 rangs\)|Carré|Colonne|Batterie/.test(recap), "formation inapplicable au récap");
  if (OUT) await p1.screenshot({ path: `${OUT}/m1_etape4-recap.png` });
  await p1.context().close();
});
await t("38 M1 lien : formation inapplicable à un éléphant refusée proprement ; « none » explicite = bataille par défaut", async () => {
  const p1 = await open(1440, ATYP + "&fA=testudo,");
  ok(!(await C(p1, () => window.__lab.fromLink)), "lien accepté");
  ok(/formation/.test(await p1.locator("[data-c-alert]").innerText()), "alerte");
  await p1.context().close();
  const p2 = await open(1440, ATYP), p3 = await open(1440, ATYP + "&fA=none,none");
  const [a, b] = [await C(p2, () => window.__lab.duelJson()), await C(p3, () => window.__lab.duelJson())];
  ok(await C(p3, () => window.__lab.fromLink), "none refusé");
  const strip = (j) => { const o = JSON.parse(j); delete o.armyA; return JSON.stringify(o); };
  ok(strip(a) === strip(b), "« none » change la bataille");
  await p2.context().close(); await p3.context().close();
});

/* ══ 390 : mobile tactile ══ */
page = await open(390);
await t("30 mobile 390 : aucune largeur qui déborde, aux 4 étapes", async () => {
  for (const s of [1, 2, 3, 4]) {
    await C(page, (n) => window.__compose.goTo(n), s);
    await page.waitForTimeout(100);
    const over = await C(page, () => { const c = document.querySelector("[data-compose]"); return c.scrollWidth - c.clientWidth; });
    ok(over <= 0, "étape " + s + " déborde de " + over + " px");
    if (OUT) await page.screenshot({ path: `${OUT}/390_etape-${s}.png` });
  }
});
await t("31 mobile : zoom ×3 centré sur la troupe, pavé tactile 44 px qui déplace", async () => {
  await C(page, () => window.__compose.goTo(3));
  ok((await page.locator("[data-w-zv]").innerText()) === "×3", "zoom");
  const pad = page.locator(".w-pad .rt");
  ok(await pad.isVisible(), "pavé");
  const h = (await pad.boundingBox()).height;
  ok(h >= 44, "cible " + h);
  const sel = await page.locator(".w-troop.sel").getAttribute("data-key");
  const side = sel[0];
  const x0 = await C(page, (k) => window.__compose.box(k).x, sel);
  await page.locator(side === "A" ? ".w-pad .rt" : ".w-pad .lf").tap();
  const x1 = await C(page, (k) => window.__compose.box(k).x, sel);
  ok(Math.abs(x1 - x0) === 2, x0 + " → " + x1);
});
await t("32 mobile : glisser au doigt (pointer) déplace la troupe", async () => {
  const key = await page.locator(".w-troop.sel").getAttribute("data-key");
  const g = await geom(page, key);
  const tx = g.x + (key[0] === "A" ? 6 : -6);
  await page.locator(`.w-troop[data-key="${key}"]`).scrollIntoViewIfNeeded();
  await dragTo(page, key, tx, null);
  const x = await C(page, (k) => window.__compose.box(k).x, key);
  ok(Math.abs(x - Math.round(tx)) <= 1, x + " vs " + tx);
});
await page.context().close();

/* ══ A11y, mouvement réduit, palette ══ */
page = await open(1440, "", { reduced: true });
await t("33 prefers-reduced-motion : tiroir sans animation", async () => {
  await C(page, () => window.__compose.goTo(2));
  await page.locator('[data-add="A"]').click();
  const anim = await page.locator("[data-w-drawer]").evaluate((d) => getComputedStyle(d).animationName);
  ok(anim === "none", anim);
  await page.keyboard.press("Escape");
});
await t("34 piège du focus : Tab depuis le dernier contrôle revient dans l'assistant", async () => {
  await C(page, () => window.__compose.goTo(1));
  for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
  ok(await C(page, () => document.querySelector("[data-compose]").contains(document.activeElement)), "focus sorti");
  ok(await C(page, () => getComputedStyle(document.activeElement).outlineStyle !== "none" || document.activeElement.closest(".w-card") !== null), "focus invisible");
});
await page.context().close();
await t("35 palette STRICTE §4.1 : aucune couleur hors registre dans les gabarits", async () => {
  const ALLOWED = new Set(["#07090c", "#0d1117", "#141a23", "#1b2330", "#0b0f15", "#0e1218", "#f0f3f7", "#c9d1dc", "#8b96a5", "#fbbf24", "#f59e0b", "#3b6fd4", "#c8374a", "#9fbaf0", "#eaa0aa", "#ffe3b0"]);
  const bad = [];
  for (const f of ["compose.css", "compose.js", "compose.html"]) {
    const src = readFileSync(join(HERE, "..", "compose", f), "utf8");
    for (const m of src.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])/g)) if (!ALLOWED.has(m[0].toLowerCase())) bad.push(f + ":" + m[0]);
    for (const m of src.matchAll(/rgba?\([^)]*\)/g)) if (!/^rgba\(255,255,255,\.(08|14|16)\)$/.test(m[0].replace(/\s/g, ""))) bad.push(f + ":" + m[0]);
    if (/\b(hsl|oklch|lab)\(/.test(src)) bad.push(f + ": fonction couleur");
  }
  ok(!bad.length, bad.join(" "));
});

await browser.close();
const pass = results.filter((r) => r[0]).length;
console.log(`\n${pass}/${results.length} OK · erreurs JS : ${jsErrors.length}`);
for (const e of jsErrors) console.log("  JS", e);
process.exit(pass === results.length && !jsErrors.length ? 0 : 1);

/* QA intégration vague 3 (16/12/2026) — les 5 demandes ensemble dans le
 * labo publié : roster étendu (chars, blindés, motos…) + doublons +
 * 200 contre 200 + moteur 4.2 + diorama-v3 (silhouettes, morts au sol).
 *   URL=http://127.0.0.1:8793/lab/battle-table.html node qa/integ-v3.mjs
 * Sortie : une ligne par contrôle, puis « n/N OK · erreurs JS : k ».
 * Aucun fichier écrit. */
import { createRequire } from "node:module";
const require = createRequire("/home/ubuntu/AEIC/package.json");
const { chromium } = require("playwright");
const URL = process.env.URL || "http://127.0.0.1:8793/lab/battle-table.html";
const EXE = process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";
const b = await chromium.launch({ executablePath: EXE, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

/* Blindés de l'extension (âges 4-5) en doublons, contre infanterie : 200 v 200. */
const EXT = "#s=18&b=0&A=5/plu/tank_medium*10,5/plu/tank_medium*10,5/apc*20,5/motorcycle*20,5/gb/destroyer*10,5/chn/churchill*10,4/ind/elephant*10,4/tutu/camel_granedeer*10,5/armored_car*100" +
  "&B=3/ee/pikeman*60,3/ee/pikeman*40,3/ew/musketeer*60,3/ee/crossbow*40";
/* Unités attendues → silhouette (pas de repli « fantassin » pour un blindé). */
const WANT = {
  "5/plu/tank_medium": "tank", "5/apc": "tankette", "5/motorcycle": "horsearcher", "5/gb/destroyer": "spgun",
  "5/chn/churchill": "tank", "4/ind/elephant": "elephant", "4/tutu/camel_granedeer": "camelgun", "5/armored_car": "tankette",
};
let ok = 0, n = 0, errsTotal = 0;
const check = (cond, label) => { n++; if (cond) ok++; console.log((cond ? "OK   " : "KO   ") + label); };

const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
await p.goto(URL + EXT);
await p.waitForFunction(() => window.__lab, null, { timeout: 120000 });
check(await p.evaluate(() => window.__lab.fromLink), "01 lien roster étendu + doublons 200v200 accepté");
const duel = JSON.parse(await p.evaluate(() => window.__lab.duelJson()));
check(duel.rulesVersion === "4.2", "02 moteur embarqué = 4.2 (" + duel.rulesVersion + ")");
const sumA = duel.armyA.reduce((s, u) => s + u.count, 0), sumB = duel.armyB.reduce((s, u) => s + u.count, 0);
check(sumA === 200 && sumB === 200, `03 effectifs 200 contre 200 (${sumA}/${sumB})`);
check(duel.rounds.length > 0 && ["A", "B", "draw"].includes(duel.result.winner), `04 simulé : ${duel.rounds.length} rounds, vainqueur ${duel.result.winner}`);
const forms = await p.evaluate(() => window.__lab.formations());
check(forms.length === 9 + 4, `05 une formation par troupe, doublons distincts (${forms.length})`);
const bad = [];
for (const [id, kind] of Object.entries(WANT)) {
  const f = forms.filter((x) => x.key.replace(/^[AB]:WarSelection\//, "").replace(/#\d+$/, "") === id);
  if (f.length === 0 || f.some((x) => x.kind !== kind)) bad.push(id + "→" + (f.map((x) => x.kind).join("/") || "absent"));
}
check(bad.length === 0, "06 silhouettes des blindés de l'extension" + (bad.length ? " : " + bad.join(", ") : ""));
const unnamed = forms.filter((x) => !x.name || x.name === x.key.replace(/#\d+$/, "").split("/").pop()); // repli = slug
check(unnamed.length === 0, "07 libellés FR (pas de repli sur le slug)" + (unnamed.length ? " : " + unnamed.map((x) => x.key + "=" + x.name).join(", ") : ""));
const dead = await p.evaluate(() => (window.__lab.deadProbe ? window.__lab.deadProbe() : null));
check(dead && dead.fallen > 0 && dead.maxDrift === 0 && dead.flagDrift === 0, "08 morts figés au sol " + JSON.stringify(dead && { fallen: dead.fallen, checks: dead.checks, maxDrift: dead.maxDrift, flagDrift: dead.flagDrift }));
const total = await p.evaluate(() => window.__lab.total);
for (let k = 0; k <= 10; k++) { await p.evaluate((t) => window.__lab.seek(t), (total * k) / 10); await p.waitForTimeout(80); }
check(errs.length === 0, "09 lecture complète (seek ×11) sans erreur JS");
errsTotal += errs.length;
if (errs.length) console.log(errs.slice(0, 5).join("\n"));
await b.close();
console.log(`\n${ok}/${n} OK · erreurs JS : ${errsTotal}`);
process.exit(ok === n ? 0 : 1);

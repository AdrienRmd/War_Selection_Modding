/** LABORATOIRE DE BATAILLE (BÊTA, 16/12/2026) — page publique du site :
 *  en-tête + retour stats, composeur d'armées (catalogue du dataset,
 *  effectifs, budget, placement latéral, presets, seed), simulation v4 DANS
 *  le navigateur (moteur inliné via lab/entry.ts), lien de partage (hash),
 *  inspection d'une formation au clic (fiche + état au round affiché),
 *  bilan de fin par escouade + courbe d'effectifs, raccourcis clavier.
 *
 *  v4 « précision & tirailleurs » : chaque formation suit SA position du
 *  log (pos par stack, interpolée entre rounds) — les archers tiennent leur
 *  distance de fiabilité et reculent en tirant (même marche, sens inverse) ;
 *  volées = exactement `hits` flèches qui touchent + `misses` flèches à
 *  côté plantées au sol (restent ~10 s ; en repli : teinte ambre, tir
 *  tendu) ; journal halte / volée (touches, à côté) / repli / débordés /
 *  acculés ; survol = arc de portée + arcs de la zone de fiabilité.
 *
 *  BATTLE FIELD 3D — refonte temps réel de la visualisation Battle Lab
 *  (réveil 7A : squelette complet, spec utilisateur à la lettre).
 *
 *  - Fichier HTML AUTONOME (aucune ressource distante) : Three.js r187
 *    épinglé, bundlé+minifié par esbuild, inliné via blob import.
 *  - Terrain : texture PROCÉDURALE en code (dégradé brun-vert, bruit,
 *    boue, zones piétinées), herbe InstancedMesh, accessoires aux bords
 *    (lances plantées, flèches, casque, bouclier, carquois), bords fondus
 *    en brume sombre (fog), lumière chaude rasante + ombres douces.
 *  - Caméra orbitale maison : rotation/zoom/pan souris ET tactile,
 *    limites (jamais sous le sol), damping doux, Recentrer (600 ms),
 *    « Suivre l'action » opt-in (bouton ; tout geste le coupe),
 *    tremblement de choc (hook camShake, au-dessus de la vue).
 *  - Armées : chaque unité du moteur = une FORMATION de soldats low-poly
 *    (InstancedMesh), fanion/écusson/barre de vie en billboard (canvas).
 *  - Piloté par le log data/duel.json (RIEN en dur : marche avec une
 *    autre seed) — état statique initial (animations = réveil 7B).
 *  Usage : node build.mjs  →  battle-field.html. */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/* DUEL_JSON / OUT_HTML : surcharge pour vérification (défaut = log du diorama). */
const DUEL = JSON.parse(readFileSync(process.env.DUEL_JSON || join(HERE, "..", "diorama", "data", "duel.json"), "utf8"));
const OUT = process.env.OUT_HTML || join(HERE, "battle-field.html");

/* Bundles esbuild lus sur sa SORTIE STANDARD (compose-v2) : plus aucun
   fichier intermédiaire dans /tmp (règle L21) ; contenu identique à
   l'ancien --outfile. */
const esbuild = (entry) =>
  execFileSync("npx", ["esbuild", entry, "--bundle", "--minify", "--format=esm"], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });

/* Three.js r187 (épinglé : node_modules du repo) → bundle ESM minifié. */
const THREE_SRC = esbuild(join(HERE, "..", "..", "..", "node_modules/three/build/three.module.js"));

/* Couleurs de la spec (registre) : A bleu #3b6fd4, B rouge #c8374a. */
const CAMP_A = "#3b6fd4";
const CAMP_B = "#c8374a";

/* m31 — palette de scène du DÉCOR (terrain vivant + chemin du sol) : source
   UNIQUE, hex → rôle ; injectée telle quelle dans la scène (__SCENE_PAL__).
   Aucune de ces teintes ne doit réapparaître en dur dans SCENE. */
const SCENE_PAL = {
  tronc: "#4e3d2a", //          troncs (pin, chêne, peuplier) + hampe du fanion de camp
  troncMort: "#5d5248", //      arbre calciné
  pinBas: "#2c4a30", //         pin, étage bas
  pinMilieu: "#31523a", //      pin, étage médian
  pinHaut: "#365a3b", //        pin, cime
  pinLoin: "#36573b", //        pin de forêt lointaine
  cheneCoeur: "#4c6a33", //     chêne, houppier central
  cheneClair: "#557638", //     chêne, lobe éclairé
  cheneOmbre: "#46632f", //     chêne, lobe ombré
  feuLoin: "#4a6632", //        feuillu de forêt lointaine
  peuplier: "#5a7a3a", //       peuplier
  buisson: "#4f6534", //        buisson, masse
  buissonClair: "#5b7039", //   buisson, lobe éclairé
  colline: "#7f8452", //        collines, prairie
  collineBois: "#3f5232", //    collines, zones boisées
  collineSec: "#8a7f55", //     collines, zones sèches
  montRoche: "#5d6470", //      montagnes, roche
  montForet: "#3c4a40", //      montagnes, forêt basse
  montNeige: "#c9c6bd", //      montagnes, sommets
  rocher: "#77736a", //         rochers épars
  touffe: "#6f7d3e", //         touffes d'herbe
  touffeSeche: "#8a8a4a", //    touffes sèches
  touffeSombre: "#56683a", //   touffes sombres
  fleurClaire: "#d6cfbf", //    fleurs claires (= MAT bone)
  fleurJaune: "#d9b84a", //     fleurs jaunes
  fleurMauve: "#b9a3c4", //     fleurs mauves
  tente: "#cfc6b0", //          tentes de camp
  fanion: "#ffffff", //         fanion de camp (blanc, teinté par le camp)
  chemin: "#604e34", //         chemin de terre, bande large (= rgb 96,78,52)
  cheminClair: "#705c3e", //    chemin, bande centrale (= rgb 112,92,62)
  orniere: "#3c2e1e", //        ornières (= rgb 60,46,30)
};

/* Laboratoire de bataille (BÊTA) : moteur v4 TEL QUEL + roster + briques
   page (lab/battle-lab.ts : lien de partage, bilan, état vivant, presets),
   bundlés par esbuild et inlinés comme Three — la page re-simule dans le
   navigateur la composition du hash d'URL (déterministe : même lien, même
   bataille). */
const ENGINE_SRC = esbuild(join(HERE, "..", "lab", "entry.ts"));

/* Composer la bataille — assistant 4 étapes (compose-v2) : gabarits
   séparés (le JS n'est PAS dans le String.raw de la scène : gabarits de
   chaîne autorisés), injectés tels quels dans la page. */
const COMPOSE_JS = readFileSync(join(HERE, "compose", "compose.js"), "utf8");

const COMPOSE_CSS = readFileSync(join(HERE, "compose", "compose.css"), "utf8");
const COMPOSE_HTML = readFileSync(join(HERE, "compose", "compose.html"), "utf8");

/* Noms FR officiels (index du site, lib/units-index.json), nation et
   libellés de tags, pour les SEULES unités du roster de simulation. */
const UNITS_SRC = readFileSync(join(HERE, "..", "src", "data", "units.ts"), "utf8").split("\n").find((l) => l.startsWith("export const UNITS"));
/* roster-v3 : + les 44 unités de l'extension (src/data/units-ext.ts,
   UNITS_EXT) — sinon chars, blindés, motos… sans nom FR ni nation. */
const EXT_SRC = readFileSync(join(HERE, "..", "src", "data", "units-ext.ts"), "utf8").split("\n").find((l) => l.startsWith("export const UNITS_EXT"));
const ALL_UNITS = [UNITS_SRC, EXT_SRC].flatMap((src) => JSON.parse(src.slice(src.indexOf("["), src.lastIndexOf("]") + 1)));
const INDEX = JSON.parse(readFileSync(join(HERE, "..", "..", "..", "lib", "units-index.json"), "utf8"));
const byIndexId = new Map(INDEX.units.map((u) => [u.id, u]));
const CATALOG = {};
for (const u of ALL_UNITS) {
  const k = u.id.replace(/^WarSelection\//, "");
  const e = byIndexId.get(k) || byIndexId.get(k.replace(/\/(elevation|wheels)$/, ""));
  CATALOG[u.id] = [((e && e.names.fr) || k.split("/").pop()).trim(), ((INDEX.nations[u.nation] || {}).fr || "").trim()];
}
const TAGS_FR = {};
for (const t of new Set(ALL_UNITS.flatMap((u) => u.tags))) {
  const e = INDEX.tags["<*unitTag#" + t + ">"];
  if (e && e.fr) TAGS_FR[t] = e.fr;
}
const COUNT_A = DUEL.armyA.reduce((s, u) => s + u.count, 0);
const COUNT_B = DUEL.armyB.reduce((s, u) => s + u.count, 0);

/* ═══ diorama-v4 (S0) : registre DIO + primitives FX + modules par famille
   (compose/units/*.js, compose/fx/*.js : fragments de script, ordre
   alphabétique, absents tolérés), validés ici dans un vm puis injectés
   dans SCENE avant MODELS (__DIO_JS__). ═══ */
const DIO_DIR = join(HERE, "compose");
const dioList = (sub) => { if (process.env.DIO_OFF === "1") return []; /* banc : repli v3 intégral */ try { return readdirSync(join(DIO_DIR, sub)).filter((f) => f.endsWith(".js") && !f.startsWith("_")).sort().map((f) => join(DIO_DIR, sub, f)); } catch { return []; } };
const DIO_FILES = [join(DIO_DIR, "registry.js"), join(DIO_DIR, "fx", "_core.js"), ...dioList("units"), ...(process.env.DIO_DETAILS_OFF === "1" ? [] : dioList("details")), ...dioList("fx")].filter((f) => existsSync(f));
const DIO_JS = DIO_FILES.map((f) => "/* ── " + f.slice(HERE.length + 1) + " ── */\n" + readFileSync(f, "utf8")).join("\n");
{
  const ctx = { console };
  vm.runInNewContext(DIO_JS + "\n;globalThis.__DIO = DIO; globalThis.__FXCORE = FXCORE;", ctx, { filename: "dio-modules.js" });
  const D = ctx.__DIO, errs = [...D.errors];
  const roster = new Set(ALL_UNITS.map((u) => u.id.replace(/^WarSelection\//, "")));
  const ids = Object.keys(D.BYID);
  for (const id of ids) if (!roster.has(id)) errs.push("id hors roster : " + id);
  const orphans = [...roster].filter((id) => !D.BYID[id]);
  /* mapping = compose/types-map.json (copie du contrat) pour les types déclarés */
  let mapDiff = [];
  try {
    const MAP = JSON.parse(readFileSync(join(DIO_DIR, "types-map.json"), "utf8"));
    for (const [t, d] of Object.entries(D.TYPES)) {
      const want = MAP[t] ? MAP[t].slice(2).slice().sort().join(",") : null;
      const got = d.ids.slice().sort().join(",");
      if (want !== got) mapDiff.push(t + " : " + got + " ≠ contrat " + want);
    }
  } catch (e) { mapDiff.push("types-map.json illisible : " + e.message); }
  errs.push(...mapDiff);
  /* effets : classes, primitives, jetons, signatures P1 uniques (§2.0) */
  const P1 = new Set(D.PRIMS_P1), PALL = new Set([...D.PRIMS_P1, ...D.PRIMS_P2]);
  const tok = (c, where) => { if (c != null && !D.TOKENS[c]) errs.push(where + " : jeton inconnu " + c); };
  const sigOf = (f) => {
    const pj = f.proj || {};
    const prims = (l) => (l || []).filter((x) => P1.has(x.p)).map((x) => x.p + (x.n ? "×" + x.n : "") + (x.dir ? ":" + x.dir : "") + (x.axis ? ":" + x.axis : "") + (x.d ? "⌀" + x.d : "") + (x.r ? "r" + x.r : "") + (x.color ? "/" + x.color : "")).sort().join("+");
    return [f.cls, pj.shape || "-", pj.trail || "-", f.muzzle ? "m" + (f.muzzle.smoke || 0) + "/" + (f.muzzle.flash || 0) : "-", pj.perShot || 1, Math.round(pj.arc ?? 0), Math.round((pj.slow ?? 1) * 10), prims(f.impact), prims(f.melee)].join("|");
  };
  const sigs = {};
  for (const [t, f] of Object.entries(D.FX)) {
    if (!D.TYPES[t]) errs.push("fx sans type : " + t);
    if (!D.CLASSES.includes(f.cls)) errs.push(t + " : classe inconnue " + f.cls);
    if (!f.melee) errs.push(t + " : melee absent");
    if (f.proj) { if (!D.SHAPES.includes(f.proj.shape)) errs.push(t + " : forme " + f.proj.shape); tok(f.proj.color, t + ".proj"); }
    for (const it of [...(f.impact || []), ...(f.melee || []), ...((f.muzzle && f.muzzle.prims) || [])]) { if (!PALL.has(it.p)) errs.push(t + " : primitive inconnue " + it.p); tok(it.color, t + "." + it.p); }
    /* diorama-v4b : effets de marche (roll : dust | smoke) et projectile secondaire (proj.alt) */
    for (const it of f.roll || []) { if (it.p !== "dust" && it.p !== "smoke") errs.push(t + " : roll.p ∉ {dust, smoke} : " + it.p); tok(it.color, t + ".roll"); }
    if (f.proj && f.proj.alt) { if (!D.SHAPES.includes(f.proj.alt.shape)) errs.push(t + " : alt.forme " + f.proj.alt.shape); tok(f.proj.alt.color, t + ".proj.alt"); }
    (sigs[sigOf(f)] ||= []).push(t);
  }
  for (const [t, d] of Object.entries(D.TYPES)) if (!D.FX[t]) errs.push(t + " : aucun effet");
  /* m31 : couche de détails — uniquement sur des types déclarés */
  for (const t of Object.keys(D.DETAILS)) if (!D.TYPES[t]) errs.push("détails sans type : " + t);
  const dupSig = Object.values(sigs).filter((l) => l.length > 1);
  for (const l of dupSig) errs.push("signature d'effet partagée : " + l.join(", "));
  const report = { files: DIO_FILES.map((f) => f.slice(HERE.length + 1)), types: Object.keys(D.TYPES).length, covered: ids.filter((id) => roster.has(id)).length, roster: roster.size, orphans: orphans.length, fx: Object.keys(D.FX).length, details: Object.keys(D.DETAILS).length, signatures: Object.keys(sigs).length, errors: errs };
  if (process.env.DIO_REPORT === "1") process.stderr.write(JSON.stringify({ ...report, orphanIds: orphans }, null, 1) + "\n");
  if (errs.length) process.stderr.write("[DIO] " + errs.length + " erreur(s) :\n  " + errs.join("\n  ") + "\n");
  if (process.env.DIO_STRICT === "1" && (errs.length || orphans.length)) { process.stderr.write("[DIO] STRICT : échec (" + orphans.length + " orphelin(s))\n"); process.exit(1); }
}

/* ═══ La scène (module : blob-import de three, puis tout en code) ═══ */
const SCENE = String.raw`
const blobImport = (id) => import(URL.createObjectURL(new Blob([document.getElementById(id).textContent], { type: "text/javascript" })));
const [THREE, ENGINE] = await Promise.all([blobImport("three-src"), blobImport("engine-src")]);

/* ═══ LABORATOIRE DE BATAILLE : quelle bataille jouer ? ═══
   Hash d'URL valide (lien de partage / composeur) → simulateV4 dans le
   navigateur (moteur v4 inchangé, déterministe) ; sinon le duel embarqué
   (grande bataille v5, seed 18). */
const DEFAULT_DUEL = __DUEL__;
const CATALOG = __CATALOG__; // id → [nom FR officiel, nation]
const TAGS_FR = __TAGS__;
const UNIT = Object.fromEntries(ENGINE.roster.map((u) => [u.id, u])); // fiches dataset (×1000)
const SUPPLY = (id) => (UNIT[id] ? UNIT[id].supply : undefined);
const roleOfUnit = (id) => (UNIT[id] ? ENGINE.rangeBandV4(UNIT[id]).role : "melee");
const linked = ENGINE.decodeLab(location.hash, SUPPLY);
let DUEL = DEFAULT_DUEL, LAB_ERROR = linked.ok ? null : linked.error, FROM_LINK = false;
/* compose-v2 : positions / formations du lien hors règles (x hors de la
   zone du camp pour l'ouverture g de CES armées, formation d'une autre
   famille) → traité comme un lien illisible : bataille par défaut + alerte.
   Vérifié AVANT de simuler (intégration sim-form-v2) : le moteur lève
   désormais invalid-position / invalid-formation, l'UI garde sa phrase
   claire. g = openingGapV4 (mm), indépendant de x et des formations. */
if (linked.ok) {
  let issue = null;
  try {
    const input = ENGINE.toSimInput(linked.lab, ENGINE.RULES_VERSION_V4);
    issue = ENGINE.checkPlacement(linked.lab, ENGINE.openingGapV4(input.armyA, input.armyB) / 1000, (id) => (UNIT[id] ? ENGINE.familyOf(UNIT[id], roleOfUnit(id)) : undefined));
  } catch { issue = null; } // erreur d'armée : laissée au moteur ci-dessous
  if (issue) LAB_ERROR = issue.why === "zone" ? "position hors de la zone de déploiement (armée " + (issue.side === "A" ? "bleue" : "rouge") + ")" : "formation inconnue pour une troupe (armée " + (issue.side === "A" ? "bleue" : "rouge") + ")";
  else {
    try { DUEL = ENGINE.simulateV4(ENGINE.toSimInput(linked.lab, ENGINE.RULES_VERSION_V4)); FROM_LINK = true; }
    catch (e) { LAB_ERROR = "simulation impossible : " + (e && e.message ? e.message : e); }
  }
}
/* Placement latéral (ordre des couloirs, haut → bas) : celui du lien, sinon
   le placement auto (mêlée/choc au centre, tireurs, siège aux ailes). */
const PLACEMENT = FROM_LINK
  ? linked.lab
  : { ...ENGINE.labOfLog(DUEL), A: ENGINE.autoPlacement(DUEL.armyA, roleOfUnit), B: ENGINE.autoPlacement(DUEL.armyB, roleOfUnit) };
const CURRENT_HASH = ENGINE.encodeLab(PLACEMENT);
/* limits-v3 — DOUBLONS : la n-ième troupe d'une même unité est la stack
   « id#n » du log (src/stacks.ts : src, tgt, moves, clés « A:id#n »). Ses
   fiches (roster, catalogue) sont des ALIAS de l'unité (stats partagées) ;
   son nom reçoit « n°k » dès que l'unité figure plusieurs fois dans le camp. */
const DUP_TAG = {};
for (const [army, side] of [[DUEL.armyA, "A"], [DUEL.armyB, "B"]]) {
  const sids = ENGINE.stackIdsOf(army), copies = {};
  for (const u of army) copies[u.id] = (copies[u.id] || 0) + 1;
  army.forEach((u, i) => {
    const sid = sids[i];
    if (copies[u.id] > 1) DUP_TAG[side + ":" + sid] = " n°" + ENGINE.stackOrdinalOf(sid);
    if (sid !== u.id) { UNIT[sid] = UNIT[u.id]; if (CATALOG[u.id]) CATALOG[sid] = CATALOG[u.id]; }
  });
}
const dupTag = (id, side) => DUP_TAG[side + ":" + id] || "";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
/* garde-fou maison (components/motion/use-motion-ok.ts) : coupé sous
   reduced-motion OU html[data-motion="off"] — lu à chaque appel. */
const motionOff = () => REDUCED || document.documentElement.dataset.motion === "off";
const CAMP = { A: __CA__, B: __CB__ };
const SCENE_PAL = __SCENE_PAL__; // palette du décor (m31), définie en tête de build.mjs
const GAP0 = 120, GAP = 14;
const rng = (seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(DUEL.seed);

/* ── Renderer / scène / brume ────────────────────────────────────────── */
const stage = document.querySelector(".stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
/* v5 : RÉSOLUTION ADAPTATIVE — si le rendu tombe sous 28 fps (2 s de
   suite), le pixel ratio descend par paliers de 0,25 jusqu'à 0,75 (jamais
   ne remonte) : on réduit le détail, jamais la fidélité au log. */
const PR_MAX = Math.min(devicePixelRatio, 2), PR_MIN = 0.75;
let pixelRatio = PR_MAX, slowSecs = 0;
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r187 : PCFSoft retiré
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.55; // journée nuageuse : image moyenne ~40-50 % de gris
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const MIST = new THREE.Color("#8f8b80"); // ciel couvert (journée nuageuse)
scene.background = MIST;
scene.fog = new THREE.Fog(MIST, 200, 420); // lointaine : n'atteint jamais les armées

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);

/* ── Lumière chaude et rasante + ombres douces ────────────────────────── */
const sun = new THREE.DirectionalLight(0xffd9a6, 2.0);
sun.position.set(-42, 26, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0008;
sun.shadow.radius = 4; // ombres douces
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xd8cdb0, 0x6b5a3c, 1.0));

/* ── TERRAIN : texture procédurale (canvas), relief léger ────────────── */
function noise2(x, y, seed) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = noise2(xi, yi, seed), b = noise2(xi + 1, yi, seed);
  const c = noise2(xi, yi + 1, seed), d = noise2(xi + 1, yi + 1, seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}
function terrainTexture() {
  const w = 1024, h = 768;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  for (let py = 0; py < h; py += 4) {
    for (let px = 0; px < w; px += 4) {
      // Coordonnées monde ~ terrain 260x180 → bruit grande échelle.
      const wx = (px / w) * 9, wy = (py / h) * 6.5;
      const n = vnoise(wx, wy, 3) * 0.55 + vnoise(wx * 2.7, wy * 2.7, 7) * 0.3 + vnoise(wx * 8, wy * 8, 11) * 0.15;
      const distCenter = Math.hypot((px / w - 0.5) * 2.4, (py / h - 0.5) * 1.7);
      const battle = Math.max(0, 1 - distCenter * 1.1); // zone piétinée : plus brune
      // Albédo relevé au réveil 8 (même teinte brun-vert, ~×2 plus clair).
      // m31 : prairies plus vertes / zones sèches hors du centre (bruit pur, sans rng())
      const out = 1 - battle, mead = vnoise(wx * 0.55 + 5, wy * 0.55, 13), dry = Math.max(0, 0.36 - mead) * 2.6 * out, lush = Math.max(0, mead - 0.58) * 2.8 * out;
      const r = 104 + n * 52 + battle * 30 - lush * 26 + dry * 18;
      const gg = 112 + n * 58 - battle * 22 + lush * 6 + dry * 8;
      const b = 70 + n * 30 - battle * 12 - lush * 8 - dry * 6;
      g.fillStyle = "rgb(" + (r | 0) + "," + (gg | 0) + "," + (b | 0) + ")";
      g.fillRect(px, py, 4, 4);
    }
  }
  // Traces de boue : ellipses sombres orientées, seedées.
  for (let i = 0; i < 26; i++) {
    const ex = rng() * w, ey = 80 + rng() * (h - 160);
    const rx = 12 + rng() * 34, ry = 5 + rng() * 10;
    g.save();
    g.translate(ex, ey);
    g.rotate(rng() * Math.PI);
    g.fillStyle = "rgba(58,46,30," + (0.12 + rng() * 0.16).toFixed(2) + ")";
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  /* m31 : chemin de terre sinueux au fond du champ (ornières), sans rng(). */
  const zOf = (wxm) => -64 + 7 * Math.sin(wxm * 0.025 + 0.7) + 3 * Math.sin(wxm * 0.061);
  const toPx = (wxm, wzm) => [(wxm / TERRAIN_W + 0.5) * w, (wzm / TERRAIN_D + 0.5) * h];
  /* fondu aux deux bouts : le chemin naît et meurt dans l'herbe, pas au bord du champ */
  const fade = (hex, a) => { const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(","); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "rgba(" + rgb + ",0)"); gr.addColorStop(0.14, "rgba(" + rgb + "," + a + ")"); gr.addColorStop(0.86, "rgba(" + rgb + "," + a + ")"); gr.addColorStop(1, "rgba(" + rgb + ",0)"); return gr; };
  for (const [width, color, off] of [[15, fade(SCENE_PAL.chemin, 0.36), 0], [9, fade(SCENE_PAL.cheminClair, 0.32), 0], [1.6, fade(SCENE_PAL.orniere, 0.4), -2.6], [1.6, fade(SCENE_PAL.orniere, 0.4), 2.6]]) {
    g.beginPath();
    for (let wxm = -TERRAIN_W / 2; wxm <= TERRAIN_W / 2; wxm += 4) { const [px, py] = toPx(wxm, zOf(wxm)); if (wxm === -TERRAIN_W / 2) g.moveTo(px, py + off); else g.lineTo(px, py + off); }
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = "round"; g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const TERRAIN_W = 260, TERRAIN_D = 180;
const groundGeo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, 48, 32);
// Relief très léger : ondulations douces, centre plat (bataille).
{
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const d = Math.hypot(x, y);
    const rim = Math.min(1, Math.max(0, (d - 55) / 60));
    pos.setZ(i, Math.sin(x * 0.05 + 1.2) * 1.4 * rim + vnoise(x * 0.08 + 9, y * 0.08, 21) * 2.2 * rim);
  }
  groundGeo.computeVertexNormals();
}
const ground = new THREE.Mesh(
  groundGeo,
  new THREE.MeshStandardMaterial({ map: terrainTexture(), roughness: 0.96, metalness: 0 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

/* ── Herbe instanciée (touffes), hors de la zone de bataille ──────────── */
{
  const bladeGeo = new THREE.ConeGeometry(0.09, 0.6, 4);
  bladeGeo.translate(0, 0.3, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }); // teinte = couleur d'instance
  const COUNT = 1100; // v5 : herbe allégée (≈ 2× plus de soldats)
  const grass = new THREE.InstancedMesh(bladeGeo, mat, COUNT);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    let x, z;
    do {
      x = (rng() - 0.5) * (TERRAIN_W - 24);
      z = (rng() - 0.5) * (TERRAIN_D - 16);
    } while (Math.abs(x) < 46 && Math.abs(z) < 30); // pas au centre
    const s = 0.7 + rng() * 0.9;
    m.makeRotationY(rng() * Math.PI * 2);
    m.scale(new THREE.Vector3(s, s * (0.8 + rng() * 0.7), s));
    m.setPosition(x, 0, z);
    grass.setMatrixAt(i, m);
    col.setHSL(0.24 + rng() * 0.05, 0.32 + rng() * 0.2, 0.3 + rng() * 0.14);
    grass.setColorAt(i, col);
  }
  grass.instanceMatrix.needsUpdate = true;
  scene.add(grass);
}

/* ── Accessoires aux bords (peu, jamais au centre) ───────────────────── */
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b4630, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x7d838c, roughness: 0.55, metalness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x33362e, roughness: 0.95 });
  const place = (mesh, x, z, ry) => {
    mesh.position.set(x, 0, z);
    mesh.rotation.y = ry;
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(mesh);
  };
  for (let i = 0; i < 6; i++) {
    // Lances plantées, inclinées, en bord de champ.
    const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.6, 5), wood);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 5), steel);
    tip.position.y = 1.45;
    lance.add(tip);
    const a = rng() * Math.PI * 2;
    const r = 62 + rng() * 34;
    lance.rotation.set(0.18 + rng() * 0.22, a, 0.15 + rng() * 0.2);
    place(lance, Math.cos(a) * r, Math.sin(a) * r * 0.7, rng() * Math.PI);
  }
  // Casque posé, bouclier au sol, carquois couché, flèches ratées.
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), steel);
  helmet.scale.y = 0.75;
  place(helmet, -74, -34, 1.2);
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.07, 12), dark);
  shield.rotation.set(Math.PI / 2 + 0.08, 0, 0.4);
  place(shield, 78, 30, 0);
  const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.8, 7), wood);
  quiver.rotation.z = Math.PI / 2 - 0.15;
  quiver.position.y = 0.12;
  place(quiver, -68, 38, 0.8);
  for (let i = 0; i < 7; i++) {
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 4), wood);
    arrow.rotation.set(Math.PI / 2 - 0.06, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
    arrow.position.set(58 + rng() * 26, 0.03, (rng() - 0.5) * 60);
    arrow.castShadow = true;
    scene.add(arrow);
  }
}

/* ═══ v5 « GRANDE BATAILLE » : chaque unité du moteur = une formation de
   soldats ; SILHOUETTE PAR TYPE (géométries fusionnées par matériau →
   une poignée d'InstancedMesh par formation, une matrice par soldat). ═══ */
const BAND = DUEL.bands || {};
const base = (id) => ENGINE.unitIdOf(id).split("/").pop(); // « …/longbow#2 » → « longbow »
const roleOf = (id) => (BAND[id] || {}).role || "melee";
function kindOf(id) {
  const b = base(id), s = id.toLowerCase();
  if (s.includes("elephant")) return "elephant";
  if (/oglan|mounted_archer|mounted_crossbow|dragoon/.test(s)) return "horsearcher";
  /* diorama-v3 : CHAQUE pièce d'artillerie a sa silhouette (cf. MODELS). */
  const art = artilleryKind(s);
  if (art) return art;
  if (/camel_machinegun|horse_archer|tachanka|motorcycle/.test(s)) return "horsearcher";
  if (/pike/.test(b)) return "pikeman";
  if (/azap|yari|asigaru/.test(b)) return "spear";
  if (/crossbow|chokonu/.test(b)) return "crossbow";
  if (/grenadier/.test(b)) return "grenadier";
  if (/musket|arquebus|strelets|sarbaz|basibozuk/.test(b)) return "musket";
  if (/cuirassier|husaria|cossack/.test(b)) return "cuirassier";
  if (/knight|mamluk|sipah|horseman|samurai_mounted/.test(b)) return "knight";
  if (/halberd|janissary|landsknecht|morgenstern|pernatch|militia|samurai|mace|warrior/.test(b)) return "halberd";
  if (/bow|archer|sling/.test(b)) return "longbow";
  const u = UNIT[id];
  if (u && u.age >= 4) return u.cls === "cavalry" ? "cuirassier" : u.cls === "siege" && !/faust/.test(s) ? "fieldgun" : "musket"; // âges 4-5 : fusils
  return u ? ({ cavalry: "knight", siege: "catapult", ranged: "longbow" }[u.cls] || "halberd") : "halberd";
}
/* Pièce d'artillerie / engin → silhouette (id complet en minuscules).
   Ordre : du plus spécifique au plus générique. */
function artilleryKind(s) {
  if (/(^|\/)ram$/.test(s)) return "ram";
  if (/onager/.test(s)) return "onager";
  if (/catapult/.test(s)) return "catapult";
  if (/springald/.test(s)) return "springald";
  if (/ballista/.test(s)) return "ballista";
  if (/rocket_dragon/.test(s)) return "rocketcart";
  if (/rocketlauncher|rocket/.test(s)) return "katyusha";
  if (/camel_cannon/.test(s)) return "camelgun";
  if (/big_bertha/.test(s)) return "bertha";
  if (/howitzer|\/5\/cannon$|\/5\/chn\/cannon$/.test(s)) return "howitzer";
  if (/mortus/.test(s)) return "mortar";
  if (/mortar|grenadetrower/.test(s)) return "lightmortar";
  if (/semovente/.test(s)) return "spgun";
  /* roster-v3 (intégration vague 3) : blindés de l'extension, sinon
     rendus en fantassins (repli âges 4-5 = fusils). Approximations par
     silhouette existante : chasseurs de chars / canons d'assaut → automoteur,
     chars lourds → char, blindés à roues / APC → tankette. */
  if (/destroyer|zrinyi|hu\/tank$/.test(s)) return "spgun";
  if (/churchill|gephest/.test(s)) return "tank";
  if (/apc|armored_car|aad_truck|tank_wheeled/.test(s)) return "tankette";
  if (/handram/.test(s)) return "ram";
  if (/camel_granedeer/.test(s)) return "camelgun";
  if (/tank_light|pl\/tank_heavy/.test(s)) return "tankette";
  if (/tank/.test(s)) return "tank";
  if (/bombard/.test(s)) return "bombard";
  if (/plu\/cannon/.test(s)) return "volleygun";
  if (/squadron_cannon/.test(s)) return "fieldgun";
  if (/\/[45]\/[a-z]+\/cannon/.test(s)) return "lightgun";
  if (/\/ae\/cannon/.test(s)) return "handcannon";
  if (/cannon/.test(s)) return "cannon";
  return null;
}
/* Noms FR (singulier, pluriel, féminin) — par unité, sinon par silhouette. */
const NAMES = {
  pikeman: ["piquier", "piquiers"], crossbow: ["arbalétrier", "arbalétriers"], longbow: ["archer long", "archers longs"],
  cuirassier: ["cuirassier", "cuirassiers"], catapult: ["catapulte", "catapultes", 1], grenadier: ["grenadier", "grenadiers"],
  janissary: ["janissaire", "janissaires"], azap: ["azap", "azaps"], sarbaz: ["sarbaz", "sarbaz"],
  oglan: ["archer monté", "archers montés"], mamluk: ["mamelouk", "mamelouks"], elephant: ["éléphant", "éléphants"],
  ballista: ["baliste", "balistes", 1], knight: ["chevalier", "chevaliers"], halberdier: ["hallebardier", "hallebardiers"],
  musketeer: ["mousquetaire", "mousquetaires"], onager: ["onagre", "onagres"], mounted_archer: ["archer monté", "archers montés"],
  landsknecht: ["lansquenet", "lansquenets"], sipah: ["sipahi", "sipahis"], husaria: ["hussard ailé", "hussards ailés"],
};
const KIND_NAMES = {
  pikeman: ["piquier", "piquiers"], spear: ["lancier", "lanciers"], halberd: ["fantassin", "fantassins"],
  crossbow: ["arbalétrier", "arbalétriers"], longbow: ["archer", "archers"], musket: ["mousquetaire", "mousquetaires"],
  grenadier: ["grenadier", "grenadiers"], cuirassier: ["cuirassier", "cuirassiers"], knight: ["chevalier", "chevaliers"],
  horsearcher: ["archer monté", "archers montés"], elephant: ["éléphant", "éléphants"], catapult: ["catapulte", "catapultes", 1],
  ballista: ["baliste", "balistes", 1], cannon: ["canon", "canons"],
  onager: ["onagre", "onagres"], springald: ["espringale", "espringales", 1], ram: ["bélier", "béliers"],
  bombard: ["bombarde", "bombardes", 1], handcannon: ["canon à main", "canons à main"], rocketcart: ["canon à fusées", "canons à fusées"],
  lightmortar: ["mortier léger", "mortiers légers"], mortar: ["mortier", "mortiers"], howitzer: ["obusier", "obusiers"],
  bertha: ["grosse Bertha", "grosses Bertha", 1], fieldgun: ["canon", "canons"], lightgun: ["canon léger", "canons légers"],
  volleygun: ["canon à tubes", "canons à tubes"], katyusha: ["lance-roquettes", "lance-roquettes"], camelgun: ["canon à dos de chameau", "canons à dos de chameau"],
  spgun: ["canon automoteur", "canons automoteurs"], tank: ["char", "chars"], tankette: ["tankette", "tankettes", 1],
};
/* Sinon : nom FR officiel du dataset (minuscule en phrase), pluriel par mot
   (sauf après une préposition), féminin pour quelques engins. */
const PREP = new Set(["à", "de", "des", "du", "d'", "en", "la", "au"]);
const plWord = (w) => (/[sxz]$/i.test(w) ? w : w.replace(/al$/, "aux").replace(/([^x])$/, "$1s"));
function catalogName(id) {
  const c = CATALOG[id];
  if (!c) return null;
  const sg = /^.[a-zà-ÿ]/.test(c[0]) ? c[0].charAt(0).toLowerCase() + c[0].slice(1) : c[0]; // sigles (BM-13) intacts
  const words = sg.split(" ");
  // pluriel : 1er mot, puis adjectifs en minuscule (pas les noms propres,
  // sigles ni mots après une préposition) ; composés : parties de ≥ 4 lettres
  const afterPrep = (i) => words.slice(0, i).some((x) => PREP.has(x.toLowerCase()) || /^d'/.test(x));
  const plural = (w, i) =>
    PREP.has(w.toLowerCase()) || /^d'/.test(w) || (i > 0 && (afterPrep(i) || !/^[a-zà-ÿ]/.test(w) || /^(longue|portée)$/.test(w))) || /[\d.]/.test(w)
      ? w
      : w.split("-").map((x) => (x.length >= 4 ? plWord(x) : x)).join("-");
  const pl = words.map(plural).join(" ");
  return [sg, pl, /^(catapulte|baliste|bombarde|espringale|artillerie|grosse|tankette|faux)/.test(sg) ? 1 : 0];
}
const nameOf = (id) => NAMES[base(id)] || catalogName(id) || KIND_NAMES[kindOf(id)];
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);

/* Gabarit par silhouette : espacement (x = profondeur, z = largeur),
   rapport largeur/profondeur du bloc, ombre, chute, hauteur du fanion. */
const MAN = { tilt: Math.PI / 2 + 0.06, lift: 0.2, twist: 1 };
const HORSE = { tilt: Math.PI / 2, lift: 0.34, twist: 0.4 };
const KIND = {
  pikeman: { sx: 1.25, sz: 1.3, aspect: 2.2, sh: [0.42, 0.42], ...MAN, flag: 6.2 },
  spear: { sx: 1.25, sz: 1.3, aspect: 2.2, sh: [0.42, 0.42], ...MAN, flag: 5.6 },
  halberd: { sx: 1.25, sz: 1.3, aspect: 2.2, sh: [0.42, 0.42], ...MAN, flag: 5.6 },
  crossbow: { sx: 1.5, sz: 1.4, aspect: 2, sh: [0.42, 0.42], ...MAN, flag: 5.4 },
  longbow: { sx: 1.6, sz: 1.45, aspect: 2, sh: [0.42, 0.42], ...MAN, flag: 5.6 },
  musket: { sx: 1.5, sz: 1.4, aspect: 2, sh: [0.42, 0.42], ...MAN, flag: 5.4 },
  grenadier: { sx: 1.5, sz: 1.4, aspect: 2, sh: [0.42, 0.42], ...MAN, flag: 5.6 },
  cuirassier: { sx: 2.7, sz: 1.8, aspect: 1.5, sh: [1.15, 0.5], ...HORSE, flag: 6.6 },
  knight: { sx: 2.7, sz: 1.8, aspect: 1.5, sh: [1.15, 0.5], ...HORSE, flag: 6.6 },
  horsearcher: { sx: 2.5, sz: 1.7, aspect: 1.5, sh: [1.0, 0.45], ...HORSE, flag: 6.2 },
  elephant: { sx: 5.6, sz: 4.0, aspect: 0.6, sh: [2.0, 1.15], tilt: Math.PI / 2, lift: 0.9, twist: 0.2, flag: 8.2 },
  catapult: { sx: 5.4, sz: 4.4, aspect: 0.6, sh: [1.8, 1.05], tilt: 0.42, lift: -0.3, twist: 0.5, flag: 6.4 },
  ballista: { sx: 4.8, sz: 3.8, aspect: 0.6, sh: [1.5, 0.9], tilt: 0.42, lift: -0.3, twist: 0.5, flag: 6.0 },
  cannon: { sx: 4.6, sz: 3.6, aspect: 0.6, sh: [1.5, 0.8], tilt: 0.42, lift: -0.3, twist: 0.5, flag: 5.6 },
};
/* diorama-v3 : gabarits des nouvelles silhouettes. EMPRISE (sx, sz,
   aspect) IDENTIQUE à l'ancienne silhouette commune (catapulte / baliste /
   canon) : le composeur et le placement ne changent pas d'un centimètre. */
const ENGINE_G = (from, sh, flag, extra) => ({ ...KIND[from], sh, flag, ...extra });
Object.assign(KIND, {
  onager: ENGINE_G("catapult", [1.6, 0.9], 6.0),
  ram: ENGINE_G("catapult", [1.7, 1.0], 6.0),
  springald: ENGINE_G("ballista", [1.2, 0.9], 5.8),
  bombard: ENGINE_G("cannon", [1.6, 0.8], 5.6),
  handcannon: ENGINE_G("cannon", [0.9, 0.6], 5.4),
  rocketcart: ENGINE_G("cannon", [1.3, 0.8], 5.6),
  lightmortar: ENGINE_G("cannon", [0.8, 0.6], 5.2),
  mortar: ENGINE_G("cannon", [1.1, 0.9], 5.4),
  howitzer: ENGINE_G("cannon", [1.6, 0.9], 5.8),
  bertha: ENGINE_G("cannon", [2.1, 1.3], 7.2),
  fieldgun: ENGINE_G("cannon", [1.8, 0.8], 5.6),
  lightgun: ENGINE_G("cannon", [1.3, 0.7], 5.4),
  volleygun: ENGINE_G("cannon", [1.3, 0.8], 5.4),
  katyusha: ENGINE_G("cannon", [2.2, 0.9], 6.4, { tilt: 0.3 }),
  camelgun: ENGINE_G("cannon", [1.2, 0.5], 6.2, { tilt: Math.PI / 2, lift: 0.5, twist: 0.4 }),
  spgun: ENGINE_G("cannon", [2.2, 0.9], 6.0, { tilt: 0.25 }),
  tank: ENGINE_G("cannon", [2.2, 1.0], 6.4, { tilt: 0.22 }),
  tankette: ENGINE_G("cannon", [1.4, 0.8], 5.4, { tilt: 0.3 }),
});

/* ── Fabrique de géométrie low-poly (repère SOLDAT : sol y = 0, regard +x) */
const _E = new THREE.Euler(), _Q = new THREE.Quaternion(), _S = new THREE.Vector3(), _P = new THREE.Vector3();
function part(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return geo.applyMatrix4(new THREE.Matrix4().compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(sx, sy, sz)));
}
const box = (w, h, d, x, y, z, rx, ry, rz) => part(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const cyl = (r0, r1, h, x, y, z, rx, ry, rz, seg = 6) => part(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz);
const cone = (r, h, x, y, z, rx, ry, rz) => part(new THREE.ConeGeometry(r, h, 6), x, y, z, rx, ry, rz);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => part(new THREE.SphereGeometry(r, 8, 6), x, y, z, 0, 0, 0, sx, sy, sz);
/* Arc (demi-tore) : rz = −π/2 → C ouvert vers l'arrière ; sy aplatit le ventre. */
const arc = (R, tube, x, y, z, rx, ry, rz, sy = 1) => part(new THREE.TorusGeometry(R, tube, 4, 12, Math.PI), x, y, z, rx, ry, rz, 1, sy, 1);
function merge(list) {
  let n = 0, ni = 0;
  for (const g of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = new Uint32Array(ni);
  let o = 0, oi = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    const c = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + o;
    else for (let i = 0; i < c; i++) idx[oi++] = i + o;
    o += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}
/* Emplacements de matériau : w* = ARMES (lâchées à mi-chute). */
const SLOTS = ["camp", "dark", "skin", "hide", "grey", "bone", "wood", "steel", "wwood", "wsteel"];
const newParts = () => Object.fromEntries(SLOTS.map((s) => [s, []]));
/* Fantassin : jambes, torse + bras (couleur de CAMP), tête. y0 = assise. */
function man(o, y0 = 0, rider = false, raiseRight = false) {
  if (!rider) o.dark.push(box(0.28, 0.62, 0.42, 0, 0.31, 0));
  o.camp.push(box(0.34, 0.92, 0.54, 0, y0 + 1.08, 0));
  o.camp.push(raiseRight ? box(0.18, 0.62, 0.16, -0.02, y0 + 1.86, 0.36) : box(0.2, 0.62, 0.16, 0.05, y0 + 1.12, 0.36));
  o.camp.push(box(0.2, 0.62, 0.16, 0.05, y0 + 1.12, -0.36));
  o.skin.push(box(0.28, 0.3, 0.28, 0, y0 + 1.72, 0));
}
/* Cheval (s = échelle ; caparison = drap de camp). Selle à y ≈ 1,57·s. */
function horse(o, s = 1, caparison = false) {
  const H = [], D = [], C = [];
  H.push(box(1.75, 0.7, 0.62, 0, 1.25, 0));
  H.push(box(0.36, 0.78, 0.34, 0.86, 1.62, 0, 0, 0, -0.55));
  H.push(box(0.64, 0.28, 0.28, 1.2, 1.96, 0, 0, 0, -0.35));
  for (const [x, z] of [[0.66, 0.2], [0.66, -0.2], [-0.66, 0.2], [-0.66, -0.2]]) H.push(box(0.16, 0.95, 0.16, x, 0.47, z));
  D.push(cyl(0.04, 0.1, 0.62, -0.98, 1.2, 0, 0, 0, 0.6));
  D.push(box(0.5, 0.1, 0.66, -0.05, 1.62, 0)); // selle
  if (caparison) C.push(box(1.9, 0.42, 0.7, -0.05, 1.12, 0));
  const S = new THREE.Matrix4().makeScale(s, s, s);
  for (const g of H) o.hide.push(g.applyMatrix4(S));
  for (const g of D) o.dark.push(g.applyMatrix4(S));
  for (const g of C) o.camp.push(g.applyMatrix4(S));
}
function wheels(o, xs, zs, r = 0.48) {
  for (const x of xs) for (const z of zs) o.dark.push(cyl(r, r, 0.14, x, r, z, Math.PI / 2, 0, 0, 10));
}
__DIO_JS__
const MODELS = {
  pikeman(o) { // pique OBLIQUE (≈ 4,6 de long) + morion
    man(o);
    const a = 0.55, gx = 0.15, gy = 1.15, z = 0.36;
    o.wwood.push(cyl(0.035, 0.035, 4.6, gx + Math.sin(a) * 0.9, gy + Math.cos(a) * 0.9, z, 0, 0, -a, 5));
    o.wsteel.push(cone(0.07, 0.34, gx + Math.sin(a) * 3.3, gy + Math.cos(a) * 3.3, z, 0, 0, -a));
    o.steel.push(cyl(0.2, 0.25, 0.14, 0, 1.94, 0), box(0.56, 0.04, 0.3, 0, 1.88, 0));
  },
  spear(o) { // lance droite arc-boutée + bouclier rond de camp
    man(o);
    o.wwood.push(cyl(0.035, 0.035, 2.9, 0.28, 1.55, 0.36, 0, 0, -0.14, 5));
    o.wsteel.push(cone(0.07, 0.3, 0.48, 3.08, 0.36, 0, 0, -0.14));
    o.camp.push(cyl(0.36, 0.36, 0.06, 0.24, 1.18, -0.36, Math.PI / 2, 0, 0, 12));
    o.steel.push(cone(0.18, 0.3, 0, 2.02, 0));
  },
  halberd(o) { // hallebarde (fût + fer) + haut bonnet
    man(o);
    o.wwood.push(cyl(0.035, 0.035, 2.6, 0.22, 1.3, 0.36, 0, 0, 0, 5));
    o.wsteel.push(box(0.34, 0.26, 0.04, 0.38, 2.36, 0.36), cone(0.05, 0.3, 0.22, 2.75, 0.36));
    o.bone.push(cyl(0.12, 0.16, 0.5, -0.04, 2.1, 0, 0, 0, 0.18));
  },
  crossbow(o) { // arbalète en T (fût + arc transversal) + chapel de fer
    man(o);
    o.wwood.push(box(0.86, 0.09, 0.09, 0.48, 1.32, 0.12));
    o.wsteel.push(box(0.07, 0.06, 0.96, 0.86, 1.34, 0.12));
    o.steel.push(cyl(0.12, 0.17, 0.12, 0, 1.93, 0, 0, 0, 0, 8), cyl(0.3, 0.3, 0.03, 0, 1.88, 0, 0, 0, 0, 10));
    o.wood.push(box(0.14, 0.4, 0.14, -0.1, 0.85, -0.32));
  },
  longbow(o) { // grand arc en C (plus haut que l'archer) + carquois
    man(o);
    o.wwood.push(arc(1.0, 0.055, 0.02, 1.3, 0.34, 0, 0, -Math.PI / 2, 0.52));
    o.wood.push(box(0.14, 0.66, 0.14, -0.24, 1.35, 0.12, 0.3, 0, 0));
    o.dark.push(box(0.32, 0.1, 0.32, 0, 1.92, 0));
  },
  musket(o) { // mousquet à l'épaule + turban
    man(o);
    o.wsteel.push(cyl(0.035, 0.035, 1.5, 0.78, 1.52, 0.22, 0, 0, -Math.PI / 2 + 0.08, 5));
    o.wwood.push(box(0.42, 0.11, 0.08, 0.06, 1.47, 0.22));
    o.bone.push(ball(0.2, 0, 1.94, 0, 1, 0.65, 1));
  },
  grenadier(o) { // bras levé + grenade, mitre haute de camp, fusil en bandoulière
    man(o, 0, false, true);
    o.dark.push(ball(0.14, -0.02, 2.28, 0.36));
    o.camp.push(cyl(0.04, 0.18, 0.5, 0.02, 2.1, 0, 0, 0, -0.12));
    o.wsteel.push(cyl(0.03, 0.03, 1.3, -0.2, 1.2, 0, 0.9, 0, 0, 5));
  },
  cuirassier(o) { // cheval + cuirasse, casque à CIMIER de camp, sabre levé
    horse(o, 1);
    man(o, 0.95, true);
    o.steel.push(box(0.4, 0.52, 0.6, 0, 1.84, 0), ball(0.2, 0, 2.72, 0));
    o.camp.push(box(0.5, 0.14, 0.06, -0.05, 2.92, 0));
    o.wsteel.push(box(0.06, 0.95, 0.05, 0.32, 2.62, 0.42, 0, 0, -0.5));
  },
  knight(o) { // cheval caparaçonné + lance couchée + écu de camp + heaume conique
    horse(o, 1, true);
    man(o, 0.95, true);
    o.steel.push(cone(0.2, 0.42, 0, 2.86, 0));
    o.wwood.push(cyl(0.04, 0.05, 3.4, 0.95, 2.05, 0.4, 0, 0, -Math.PI / 2 + 0.12, 5));
    o.wsteel.push(cone(0.07, 0.3, 2.68, 2.26, 0.4, 0, 0, -Math.PI / 2 + 0.12));
    o.camp.push(cyl(0.34, 0.3, 0.06, 0.05, 1.95, -0.46, Math.PI / 2, 0, 0, 3));
  },
  horsearcher(o) { // cheval léger + arc + carquois, bonnet de fourrure
    horse(o, 0.86);
    man(o, 0.74, true);
    o.wwood.push(arc(0.66, 0.05, 0.2, 2.0, 0.38, 0, 0, -Math.PI / 2, 0.55));
    o.wood.push(box(0.14, 0.6, 0.14, -0.26, 2.05, -0.2, -0.3, 0, 0));
    o.dark.push(cyl(0.17, 0.2, 0.2, 0, 2.62, 0, 0, 0, 0, 8));
  },
  elephant(o) { // gabarit massif : corps, pattes, trompe, défenses, oreilles, TOUR
    o.grey.push(box(3.0, 1.8, 1.7, 0, 2.5, 0));
    for (const [x, z] of [[1.05, 0.55], [1.05, -0.55], [-1.05, 0.55], [-1.05, -0.55]]) o.grey.push(cyl(0.38, 0.34, 1.7, x, 0.85, z, 0, 0, 0, 7));
    o.grey.push(box(1.0, 1.15, 1.05, 1.75, 2.85, 0));
    o.grey.push(cyl(0.2, 0.11, 1.8, 2.3, 1.7, 0, 0, 0, 0.22, 7));
    o.grey.push(box(0.12, 1.0, 0.85, 1.42, 2.95, 0.78), box(0.12, 1.0, 0.85, 1.42, 2.95, -0.78));
    o.grey.push(cyl(0.05, 0.1, 0.6, -1.6, 2.4, 0, 0, 0, 0.5));
    o.bone.push(cyl(0.035, 0.08, 1.0, 2.55, 2.2, 0.3, 0, 0, -1.15), cyl(0.035, 0.08, 1.0, 2.55, 2.2, -0.3, 0, 0, -1.15));
    o.camp.push(box(1.7, 0.08, 1.9, -0.2, 3.44, 0)); // tapis de camp
    o.wood.push(box(1.5, 0.7, 1.5, -0.3, 3.82, 0)); // tour (howdah)
    for (const [x, z] of [[0.35, 0.65], [0.35, -0.65], [-0.95, 0.65], [-0.95, -0.65]]) o.wood.push(cyl(0.05, 0.05, 0.9, x, 4.6, z, 0, 0, 0, 4));
    o.camp.push(box(1.8, 0.14, 1.75, -0.3, 5.1, 0)); // dais de camp
    o.camp.push(box(0.3, 0.55, 0.42, 1.25, 3.75, 0)); // cornac
    o.skin.push(box(0.24, 0.26, 0.24, 1.25, 4.18, 0));
  },
  catapult(o) { // châssis, montants, BRAS + CONTREPOIDS, roues, panneaux de camp
    o.wood.push(box(2.9, 0.22, 0.22, 0, 0.62, 0.62), box(2.9, 0.22, 0.22, 0, 0.62, -0.62));
    o.wood.push(box(0.22, 0.22, 1.46, 1.15, 0.62, 0), box(0.22, 0.22, 1.46, -1.15, 0.62, 0));
    o.wood.push(box(0.22, 1.6, 0.22, 0.25, 1.4, 0.55), box(0.22, 1.6, 0.22, 0.25, 1.4, -0.55));
    o.dark.push(cyl(0.08, 0.08, 1.3, 0.25, 2.1, 0, Math.PI / 2, 0, 0));
    o.wwood.push(box(3.5, 0.17, 0.17, 0.25, 2.1, 0, 0, 0, 0.5));
    o.dark.push(box(0.62, 0.62, 0.72, 1.62, 2.55, 0)); // contrepoids
    o.dark.push(cyl(0.22, 0.14, 0.22, -1.28, 1.25, 0, 0, 0, 0, 8)); // cuiller
    wheels(o, [0.95, -0.95], [0.78, -0.78]);
    o.camp.push(box(1.3, 0.42, 0.05, 0, 0.92, 0.75), box(1.3, 0.42, 0.05, 0, 0.92, -0.75));
    o.wood.push(cyl(0.03, 0.03, 1.4, -1.15, 1.35, 0.62, 0, 0, 0, 4));
    o.camp.push(box(0.5, 0.3, 0.03, -0.88, 1.88, 0.62));
  },
  ballista(o) { // affût sur roues, fût, ARC HORIZONTAL, carreau, mantelet de camp
    o.wood.push(box(2.3, 0.2, 0.2, 0, 0.62, 0.45), box(2.3, 0.2, 0.2, 0, 0.62, -0.45));
    o.wood.push(box(0.26, 0.95, 0.26, 0, 1.05, 0));
    o.wood.push(box(2.5, 0.18, 0.28, 0.1, 1.58, 0));
    o.wwood.push(arc(1.15, 0.06, 0.5, 1.62, 0, Math.PI / 2, 0, -Math.PI / 2, 0.35));
    o.wsteel.push(cyl(0.05, 0.05, 1.9, 0.6, 1.74, 0, 0, 0, -Math.PI / 2, 5));
    wheels(o, [0.8, -0.8], [0.6, -0.6], 0.42);
    o.camp.push(box(0.12, 0.8, 1.1, 1.25, 1.0, 0));
  },
  cannon(o) { // canon de campagne de l'époque : grandes roues, flasques en pente jusqu'au sol, fût fondu + bouton de culasse
    wheel(o.wood, 0.62, 0, 0.58, 0.12, 10);
    wheel(o.wood, 0.62, 0, -0.58, 0.12, 10);
    o.dark.push(cyl(0.07, 0.07, 1.3, 0, 0.62, 0, Math.PI / 2, 0, 0, 6)); // essieu
    for (const z of [0.2, -0.2]) o.wood.push(box(2.2, 0.2, 0.14, -0.75, 0.58, z, 0, 0, 0.36));
    barrel(o.dark, 0.21, 0.15, 2.2, -0.55, 0.95, 0, 0.07, 10);
    o.dark.push(ball(0.11, -0.66, 0.94, 0));
    o.wood.push(cyl(0.03, 0.03, 1.3, -1.1, 1.3, 0.3, 0, 0, 0, 4));
    o.camp.push(box(0.5, 0.3, 0.03, -0.84, 1.78, 0.3));
  },
  /* ── diorama-v3 : UNE silhouette par pièce (low-poly, mêmes matériaux) ── */
  onager(o) { // traîneau bas, écheveau de torsion, bras quasi vertical + fronde, butoir rembourré
    for (const z of [0.55, -0.55]) o.wood.push(box(2.6, 0.24, 0.24, 0, 0.12, z), box(0.2, 1.5, 0.2, 0.55, 0.85, z));
    for (const x of [1.1, -1.1]) o.wood.push(box(0.24, 0.24, 1.34, x, 0.12, 0));
    o.dark.push(cyl(0.24, 0.24, 1.0, -0.55, 0.38, 0, Math.PI / 2, 0, 0, 8)); // écheveau
    o.hide.push(box(0.32, 0.3, 1.3, 0.55, 1.6, 0)); // butoir
    const a = 0.42, L = 1.95; // bras penché vers l'avant (au repos sur le butoir)
    o.wood.push(box(0.16, L, 0.16, -0.55 + Math.sin(a) * L / 2, 0.38 + Math.cos(a) * L / 2, 0, 0, 0, -a));
    o.dark.push(ball(0.17, -0.55 + Math.sin(a) * L, 0.38 + Math.cos(a) * L, 0, 1, 0.8, 1)); // fronde chargée
    for (const z of [0.68, -0.68]) o.camp.push(box(1.3, 0.3, 0.05, -0.2, 0.42, z));
  },
  springald(o) { // cadre vertical carré, 2 écheveaux, bras rentrants, glissière + carreau
    for (const [x, z] of [[0.7, 0.5], [0.7, -0.5], [-0.7, 0.5], [-0.7, -0.5]]) o.wood.push(box(0.14, 0.5, 0.14, x, 0.25, z));
    o.wood.push(box(1.8, 0.2, 1.2, 0, 0.55, 0));
    for (const z of [0.55, -0.55]) o.wood.push(box(0.18, 1.7, 0.18, 0.35, 1.45, z));
    o.wood.push(box(0.2, 0.2, 1.3, 0.35, 2.3, 0), box(0.2, 0.2, 1.3, 0.35, 0.75, 0));
    for (const z of [0.3, -0.3]) {
      o.dark.push(cyl(0.11, 0.11, 1.45, 0.35, 1.5, z, 0, 0, 0, 7));
      o.wood.push(box(0.95, 0.1, 0.1, -0.05, 1.5, z * 1.55, 0, -Math.sign(z) * 0.55, 0));
    }
    o.wood.push(box(2.3, 0.14, 0.22, 0.25, 1.5, 0));
    o.steel.push(cyl(0.04, 0.04, 1.5, 0.65, 1.6, 0, 0, 0, -Math.PI / 2, 5), cone(0.07, 0.2, 1.48, 1.6, 0, 0, 0, -Math.PI / 2));
    o.camp.push(box(0.1, 0.5, 1.25, 1.0, 0.85, 0));
  },
  ram(o) { // abri roulant à toit en bâtière (peaux), poutre-bélier à tête de fer suspendue
    wheels(o, [0.95, -0.95], [0.82, -0.82], 0.4);
    for (const z of [0.7, -0.7]) o.wood.push(box(2.9, 0.2, 0.2, 0, 0.55, z));
    for (const [x, z] of [[1.2, 0.7], [1.2, -0.7], [-1.2, 0.7], [-1.2, -0.7]]) o.wood.push(box(0.18, 1.5, 0.18, x, 1.35, z));
    for (const z of [0.42, -0.42]) o.hide.push(box(3.0, 0.08, 1.0, 0, 2.3, z, Math.sign(z) * 0.62, 0, 0));
    o.wood.push(box(3.0, 0.14, 0.14, 0, 2.62, 0));
    o.wood.push(cyl(0.2, 0.2, 3.3, 0.35, 1.3, 0, 0, 0, -Math.PI / 2, 8));
    o.dark.push(cyl(0.16, 0.27, 0.45, 2.15, 1.3, 0, 0, 0, -Math.PI / 2, 8));
    for (const x of [-0.5, 0.9]) o.dark.push(cyl(0.025, 0.025, 1.0, x, 1.85, 0, 0, 0, 0, 4));
    for (const z of [0.79, -0.79]) o.camp.push(box(2.5, 0.55, 0.04, 0, 1.25, z));
  },
  bombard(o) { // fût ÉNORME cerclé de fer sur un lit de poutres, sans roues, coin de pointage
    o.wood.push(box(2.7, 0.42, 1.1, -0.15, 0.21, 0), box(0.6, 0.7, 1.1, -1.25, 0.55, 0, 0, 0, -0.35));
    for (const z of [0.62, -0.62]) o.dark.push(cyl(0.05, 0.05, 1.1, -1.55, 0.4, z, 0, 0, 0.25, 4));
    const a = 0.09, px = -1.1, py = 0.85;
    barrel(o.dark, 0.42, 0.42, 1.0, px, py, 0, a, 12); // chambre
    barrel(o.dark, 0.56, 0.6, 1.9, px + Math.cos(a) * 0.95, py + Math.sin(a) * 0.95, 0, a, 12); // volée
    for (const d of [0.3, 1.15, 1.75, 2.35, 2.8]) {
      const r = d < 1 ? 0.46 : 0.64;
      o.steel.push(cyl(r, r, 0.1, px + Math.cos(a) * d, py + Math.sin(a) * d, 0, 0, 0, -Math.PI / 2 + a, 12));
    }
    for (const z of [0.57, -0.57]) o.camp.push(box(2.0, 0.28, 0.04, -0.2, 0.25, z));
  },
  handcannon(o) { // tireur + petit tube de bronze sur une fourche, coffret de poudre
    man(o);
    barrel(o.dark, 0.09, 0.07, 0.95, 0.3, 1.38, 0.3, 0.12, 8);
    o.wood.push(box(0.75, 0.08, 0.08, -0.05, 1.3, 0.3, 0, 0, 0.12));
    o.wood.push(cyl(0.04, 0.04, 1.35, 1.05, 0.68, 0.3, 0, 0, 0, 4), box(0.05, 0.22, 0.2, 1.05, 1.42, 0.3));
    o.wood.push(box(0.55, 0.4, 0.45, -0.6, 0.2, -0.5));
    o.dark.push(cone(0.22, 0.32, 0, 2.02, 0));
  },
  rocketcart(o) { // charrette à 2 roues, caisson incliné hérissé de fusées, brancards
    wheel(o.wood, 0.5, -0.15, 0.62, 0.1, 10);
    wheel(o.wood, 0.5, -0.15, -0.62, 0.1, 10);
    o.wood.push(box(1.8, 0.14, 0.95, 0, 0.75, 0));
    for (const z of [0.4, -0.4]) o.wood.push(box(1.4, 0.08, 0.08, -1.45, 0.55, z, 0, 0, -0.25));
    const a = 0.55;
    o.wood.push(box(1.0, 0.85, 1.0, 0.1, 1.38, 0, 0, 0, a));
    for (const z of [0.53, -0.53]) o.camp.push(box(0.85, 0.65, 0.04, 0.1, 1.38, z, 0, 0, a));
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const u = (i - 1.5) * 0.2, z = (j - 1.5) * 0.22; // face avant du caisson
      const fx = 0.1 + Math.cos(a) * 0.5 - Math.sin(a) * u, fy = 1.38 + Math.sin(a) * 0.5 + Math.cos(a) * u;
      o.dark.push(cyl(0.035, 0.035, 0.55, fx + Math.cos(a) * 0.2, fy + Math.sin(a) * 0.2, z, 0, 0, -Math.PI / 2 + a, 4));
    }
  },
  lightmortar(o) { // servant agenouillé + tube court très relevé sur plaque de base, bipied
    o.dark.push(box(0.55, 0.26, 0.45, -0.12, 0.13, 0)); // jambes repliées
    man(o, -0.5, true);
    o.steel.push(cyl(0.2, 0.24, 0.16, 0, 1.38, 0, 0, 0, 0, 8));
    o.dark.push(box(0.55, 0.06, 0.5, 0.95, 0.03, 0));
    barrel(o.dark, 0.075, 0.075, 1.0, 0.8, 0.1, 0, 1.0, 8);
    for (const z of [0.2, -0.2]) o.dark.push(cyl(0.025, 0.025, 0.75, 1.35, 0.35, z, Math.sign(z) * 0.25, 0, 0.3, 4));
    o.wood.push(box(0.4, 0.28, 0.3, 0.3, 0.14, -0.55));
  },
  mortar(o) { // mortier lourd : fût TRAPU dressé à ~60°, affût-bloc sans roues, boulets empilés
    o.wood.push(box(1.5, 0.5, 1.15, 0, 0.25, 0));
    for (const z of [0.42, -0.42]) o.wood.push(box(1.2, 0.6, 0.16, -0.05, 0.75, z));
    const a = 1.05;
    barrel(o.dark, 0.36, 0.48, 1.15, -0.2, 0.75, 0, a, 12);
    o.steel.push(cyl(0.52, 0.52, 0.1, -0.2 + Math.cos(a) * 1.08, 0.75 + Math.sin(a) * 1.08, 0, 0, 0, -Math.PI / 2 + a, 12));
    o.dark.push(cyl(0.08, 0.08, 1.1, -0.2, 0.8, 0, Math.PI / 2, 0, 0, 6)); // tourillons
    for (const [x, z, y] of [[0.95, 0.75, 0.17], [1.2, 0.75, 0.17], [1.07, 0.75, 0.43]]) o.dark.push(ball(0.17, x, y, z));
    for (const z of [0.51, -0.51]) o.camp.push(box(0.9, 0.32, 0.04, -0.05, 0.8, z));
  },
  howitzer(o) { // obusier : bouclier, fût COURT et épais relevé ~35°, frein de recul, flèche ouverte
    wheel(o.dark, 0.62, 0, 0.72, 0.16, 12);
    wheel(o.dark, 0.62, 0, -0.72, 0.16, 12);
    o.dark.push(cyl(0.07, 0.07, 1.5, 0, 0.62, 0, Math.PI / 2, 0, 0, 6));
    for (const z of [0.3, -0.3]) o.steel.push(box(2.3, 0.14, 0.14, -1.15, 0.42, z * 1.4, 0, Math.sign(z) * 0.14, 0.34));
    o.steel.push(box(0.08, 1.05, 1.35, 0.32, 1.15, 0, 0, 0, -0.08));
    o.steel.push(box(0.9, 0.26, 0.36, -0.15, 0.95, 0));
    const a = 0.6;
    barrel(o.dark, 0.22, 0.18, 1.7, -0.45, 1.1, 0, a, 10);
    barrel(o.steel, 0.1, 0.1, 1.1, -0.4, 0.95, 0, a, 6);
    o.camp.push(box(0.04, 0.3, 1.05, 0.38, 1.4, 0));
    o.camp.push(box(0.5, 0.06, 0.5, -2.2, 0.08, 0));
  },
  bertha(o) { // Grosse Bertha : roues géantes à patins, affût caisson, fût massif relevé ~43°, grand bouclier, plate-forme
    for (const z of [1.0, -1.0]) {
      wheel(o.dark, 1.0, -0.2, z, 0.36, 14);
      for (let k = 0; k < 8; k++) { const q = (k / 8) * Math.PI * 2; o.steel.push(box(0.36, 0.08, 0.42, -0.2 + Math.cos(q) * 1.02, 1.0 + Math.sin(q) * 1.02, z, 0, 0, q + Math.PI / 2)); }
    }
    o.steel.push(box(2.5, 0.75, 1.3, -0.6, 1.25, 0));
    o.wood.push(box(1.8, 0.2, 2.3, -2.0, 0.1, 0));
    o.steel.push(box(1.6, 0.25, 0.4, -1.6, 0.4, 0, 0, 0, 0.3));
    const a = 0.75;
    barrel(o.steel, 0.55, 0.5, 1.1, -0.9, 1.85, 0, a, 12); // berceau
    barrel(o.dark, 0.44, 0.38, 3.1, -0.75, 1.95, 0, a, 12);
    o.steel.push(box(0.12, 1.5, 2.1, 0.45, 2.15, 0, 0, 0, -0.12));
    o.camp.push(box(0.04, 0.42, 1.7, 0.53, 2.45, 0, 0, 0, -0.12), box(2.0, 0.3, 0.04, -0.6, 1.25, 0.67), box(2.0, 0.3, 0.04, -0.6, 1.25, -0.67));
  },
  fieldgun(o) { // canon de campagne moderne : fût LONG et fin + frein de bouche, bouclier, flèche ouverte longue
    wheel(o.dark, 0.55, 0, 0.62, 0.14, 12);
    wheel(o.dark, 0.55, 0, -0.62, 0.14, 12);
    o.dark.push(cyl(0.06, 0.06, 1.3, 0, 0.55, 0, Math.PI / 2, 0, 0, 6));
    for (const z of [0.3, -0.3]) o.steel.push(box(2.6, 0.12, 0.12, -1.35, 0.4, z * 1.4, 0, Math.sign(z) * 0.12, 0.28));
    o.steel.push(box(0.06, 0.9, 1.25, 0.3, 1.0, 0, 0, 0, -0.06));
    const a = 0.16;
    barrel(o.dark, 0.13, 0.1, 3.3, -0.75, 1.0, 0, a, 8);
    barrel(o.dark, 0.16, 0.16, 0.26, -0.75 + Math.cos(a) * 3.3, 1.0 + Math.sin(a) * 3.3, 0, a, 8);
    barrel(o.steel, 0.08, 0.08, 1.4, -0.7, 0.86, 0, a, 6);
    o.camp.push(box(0.04, 0.26, 1.0, 0.35, 1.25, 0));
  },
  lightgun(o) { // canon léger : petit bouclier, fût court horizontal, petites roues, flèche simple
    wheel(o.dark, 0.44, 0, 0.5, 0.12, 10);
    wheel(o.dark, 0.44, 0, -0.5, 0.12, 10);
    o.wood.push(box(1.7, 0.16, 0.2, -0.85, 0.38, 0, 0, 0, 0.3));
    o.steel.push(box(0.05, 0.6, 0.9, 0.25, 0.85, 0));
    barrel(o.dark, 0.1, 0.08, 1.45, -0.45, 0.78, 0, 0.04, 8);
    o.camp.push(box(0.04, 0.2, 0.72, 0.29, 1.0, 0));
  },
  volleygun(o) { // canon à tubes (orgue) : 7 canons côte à côte bridés, roues, manivelle
    wheel(o.wood, 0.55, -0.2, 0.68, 0.12, 10);
    wheel(o.wood, 0.55, -0.2, -0.68, 0.12, 10);
    o.wood.push(box(1.9, 0.18, 0.22, -0.95, 0.45, 0, 0, 0, 0.3), box(0.9, 0.2, 1.0, -0.1, 0.85, 0));
    for (let i = 0; i < 7; i++) barrel(o.dark, 0.055, 0.05, 1.7, -0.6, 1.05, (i - 3) * 0.14, 0.04, 6);
    for (const x of [-0.45, 0.95]) o.steel.push(box(0.1, 0.22, 1.08, x, 1.06 + (x + 0.6) * 0.04, 0));
    o.dark.push(box(0.05, 0.3, 0.05, -0.7, 1.15, 0.6));
    for (const z of [0.56, -0.56]) o.camp.push(box(0.8, 0.18, 0.04, -0.1, 0.85, z));
  },
  katyusha(o) { // lance-roquettes sur camion : cabine + capot de camp, 6 roues, rampe de rails relevée
    o.dark.push(box(4.0, 0.3, 1.3, -0.1, 0.72, 0));
    wheels(o, [1.75, -0.7, -1.5], [0.64, -0.64], 0.42);
    o.camp.push(box(1.0, 1.0, 1.3, 1.05, 1.37, 0), box(0.85, 0.6, 1.1, 1.95, 1.15, 0));
    o.dark.push(box(0.04, 0.38, 1.1, 1.56, 1.62, 0));
    o.dark.push(box(1.6, 0.3, 1.2, -0.95, 1.02, 0));
    const a = 0.32, px = -1.75, py = 1.3;
    for (let i = 0; i < 8; i++) {
      const z = (i - 3.5) * 0.15;
      o.steel.push(box(3.1, 0.05, 0.07, px + Math.cos(a) * 1.55, py + Math.sin(a) * 1.55, z, 0, 0, a));
      if (i % 2 === 0) barrel(o.dark, 0.06, 0.06, 1.5, px + Math.cos(a) * 0.9 - Math.sin(a) * 0.08, py + Math.sin(a) * 0.9 + Math.cos(a) * 0.08, z, a, 6);
    }
  },
  camelgun(o) { // zamburak : chameau (bosse, long cou), selle de camp, cavalier, pierrier sur fourche
    o.hide.push(box(1.6, 0.7, 0.6, 0, 1.75, 0), ball(0.42, -0.15, 2.15, 0, 1.15, 0.75, 0.85));
    for (const [x, z] of [[0.6, 0.2], [0.6, -0.2], [-0.6, 0.2], [-0.6, -0.2]]) o.hide.push(box(0.14, 1.45, 0.14, x, 0.72, z));
    o.hide.push(box(0.24, 1.05, 0.24, 1.0, 2.15, 0, 0, 0, -0.75), box(0.55, 0.24, 0.24, 1.42, 2.6, 0));
    o.camp.push(box(1.0, 0.14, 0.78, -0.15, 2.18, 0));
    man(o, 1.15, true);
    o.dark.push(cyl(0.03, 0.03, 0.45, 0.45, 2.55, 0, 0, 0, 0, 4));
    barrel(o.dark, 0.08, 0.065, 1.05, 0.05, 2.82, 0, 0.06, 8);
  },
  spgun(o) { // automoteur : chenilles, caisse de camp, LONG canon relevé, masque
    for (const z of [0.66, -0.66]) o.dark.push(box(3.4, 0.7, 0.48, 0, 0.36, z));
    o.camp.push(box(3.0, 0.62, 1.0, 0, 0.96, 0));
    o.steel.push(box(0.9, 0.7, 1.1, -0.25, 1.6, 0), box(0.06, 0.6, 1.2, 0.22, 1.6, 0, 0, 0, -0.2));
    barrel(o.dark, 0.16, 0.12, 3.4, -0.4, 1.7, 0, 0.3, 8);
  },
  tank(o) { // char rhomboïdal : chenilles qui font le tour, nez relevé, caisse de camp, tourelles latérales
    for (const z of [0.78, -0.78]) {
      o.dark.push(box(2.9, 1.25, 0.42, -0.15, 0.9, z));
      o.dark.push(box(1.25, 0.5, 0.42, 1.55, 1.2, z, 0, 0, 0.72), box(0.8, 0.45, 0.42, -1.75, 0.65, z, 0, 0, -0.55));
      o.steel.push(box(0.75, 0.55, 0.26, -0.1, 1.05, z * 1.4));
      barrel(o.dark, 0.06, 0.06, 0.6, 0.2, 1.08, z * 1.42, 0, 6);
    }
    o.camp.push(box(3.0, 0.95, 1.14, -0.1, 1.2, 0));
    o.steel.push(box(0.6, 0.35, 0.6, 0.35, 1.85, 0));
  },
  tankette(o) { // tankette : petite caisse basse sur chenilles, tourelle ronde, canon court
    for (const z of [0.52, -0.52]) o.dark.push(box(2.2, 0.5, 0.34, 0, 0.27, z));
    o.camp.push(box(2.0, 0.55, 0.74, 0, 0.72, 0), cyl(0.36, 0.42, 0.38, -0.15, 1.18, 0, 0, 0, 0, 8));
    barrel(o.dark, 0.06, 0.05, 1.0, 0.15, 1.2, 0, 0.02, 6);
  },
};
/* Fût : de la culasse (px, py, pz) vers l'avant, relevé de a (rad). */
function barrel(arr, rB, rM, len, px, py, pz, a, seg = 10) {
  arr.push(cyl(rM, rB, len, px + Math.cos(a) * len / 2, py + Math.sin(a) * len / 2, pz, 0, 0, -Math.PI / 2 + a, seg));
}
/* Roue pleine (axe z) + moyeu. */
function wheel(arr, r, x, z, w = 0.14, seg = 10) {
  arr.push(cyl(r, r, w, x, r, z, Math.PI / 2, 0, 0, seg), cyl(r * 0.22, r * 0.22, w * 1.6, x, r, z, Math.PI / 2, 0, 0, 6));
}
const GEO = {};
const geoOf = (kind) => {
  if (!GEO[kind]) {
    const o = newParts();
    MODELS[kind](o);
    GEO[kind] = Object.fromEntries(SLOTS.filter((s) => o[s].length).map((s) => [s, merge(o[s])]));
  }
  return GEO[kind];
};
const stdMat = (color, rough, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const MATS = {
  camp: { A: stdMat(0xffffff, 0.75), B: stdMat(0xffffff, 0.75) }, // teinte = couleur d'instance (diorama-v3)
  dark: stdMat(0x30343b, 0.5, 0.35), skin: stdMat(0x8a7a66, 0.9), hide: stdMat(0x5c4430, 0.85),
  grey: stdMat(0x928b80, 0.95), bone: stdMat(0xd6cfbf, 0.8), wood: stdMat(0x6b5335, 0.9), steel: stdMat(0x9aa0a8, 0.4, 0.6),
};
const matOf = (slot, side) => (slot === "camp" ? MATS.camp[side] : MATS[slot.replace(/^w(?=wood|steel)/, "")]);
/* diorama-v3 — MORTS AU SOL : teinte du camp DÉSATURÉE (color-mix 55 %
   vers l'encre #8b96a5 de la palette §4.1 — aucune couleur nouvelle). */
const CAMP_COL = { A: new THREE.Color(CAMP.A), B: new THREE.Color(CAMP.B) };
const DEAD_COL = { A: new THREE.Color(CAMP.A).lerp(new THREE.Color("#8b96a5"), 0.55), B: new THREE.Color(CAMP.B).lerp(new THREE.Color("#8b96a5"), 0.55) };

/* ÉCUSSONS : pictogramme par silhouette (viewBox 14, traits blancs) —
   le même tracé sert au fanion 3D (Path2D) et aux icônes du journal. */
const GLYPH = {
  pikeman: "M3 12 L11 2 M9 2 L11 2 L11 4",
  spear: "M7 1.5 V12.5 M5.5 3.5 L7 1.5 L8.5 3.5 M4 8 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0",
  halberd: "M6 1.5 V12.5 M6 3 H10 V6.5 H6",
  crossbow: "M2 7 H12 M9.5 2.5 V11.5",
  longbow: "M5 1.5 Q13 7 5 12.5 M5 1.5 V12.5 M3 7 H10",
  musket: "M2 10.5 L12 4 M3 12 L5.5 9.5",
  grenadier: "M7 8.5 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 M8.5 6 L10.5 2.5",
  cuirassier: "M3.5 12 V7 Q7 2 10.5 7 V12 M7 3.5 L11 1.5",
  knight: "M1.5 12 L12.5 3 M3 6.5 V11 Q5 12.5 7 11 V6.5 Z",
  horsearcher: "M2 12 H12 M6 2 Q12 6.5 6 11 M6 2 V11",
  elephant: "M2 11 V6 Q2 3 6 3 H9 Q12.5 3 12.5 7 V12 M5 11 V12.5 M9.5 9 V12.5",
  catapult: "M1.5 11.5 H12.5 M4 11.5 L10.5 3 M9.5 2 H12 V4.5",
  ballista: "M2 7 H12.5 M8 2 Q4.5 7 8 12 M10.5 5 L12.5 7 L10.5 9",
  cannon: "M2 9 L12 5 M4.5 11 m-1.5 0 a1.5 1.5 0 1 0 3 0 a1.5 1.5 0 1 0 -3 0",
  /* diorama-v3 : pictogrammes des nouvelles pièces */
  onager: "M1.5 11.5 H12.5 M5 11.5 L7 2.5 M9.5 11.5 V5.5 H6.2",
  springald: "M3 3 V11 H11 V3 Z M3 7 H13",
  ram: "M2 5 L7 2 L12 5 M3 8.5 H12.5 M3 11.5 H11",
  bombard: "M2 10 L11 6.5 M10 4 L12.5 9 M3 12 H8",
  handcannon: "M2 9 L12 6 M9 7 V12.5 M7.5 12.5 H10.5",
  rocketcart: "M3 12 L11 3 M11 3 L8.5 3.5 M11 3 L10.5 5.5 M2 8.5 L6 12.5",
  lightmortar: "M5 11.5 L9 3 M3 12 H10 M9 12 L11 8",
  mortar: "M4 11 L9 3 M2.5 12 H11.5 M8 2.5 L10.5 3.8",
  howitzer: "M2 11 L11 4 M4 12 m-1.5 0 a1.5 1.5 0 1 0 3 0 M8 7 V12",
  bertha: "M1.5 11 L12 2.5 M4.5 10.5 m-2.5 0 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0",
  fieldgun: "M1.5 8 L13 5.5 M4 11 m-1.5 0 a1.5 1.5 0 1 0 3 0 M6 5 V10",
  lightgun: "M3 8 L10.5 7 M5 10.5 m-1.5 0 a1.5 1.5 0 1 0 3 0",
  volleygun: "M2 5 H12 M2 7.5 H12 M2 10 H12 M4 12.5 V3",
  katyusha: "M1.5 11 H12.5 M3 9 L11 3.5 M5 9 L12.5 5",
  camelgun: "M2 12 V8 Q4 5 7 7 Q9 3 11 6 V12 M8 4 L13 3",
  spgun: "M1.5 11 H11 M2.5 8.5 H10 V11 M6 8.5 L13 4",
  tank: "M1.5 9 L3.5 5 H10.5 L12.5 9 L10.5 12 H3.5 Z M5 5 V3.5 H8 V5",
  tankette: "M2 12 H12 M2.5 9.5 H11.5 V12 M5 9.5 V7.5 H8 V9.5 M8 8.5 H12.5",
};
const glyphSvg = (kind, side) =>
  '<svg viewBox="0 0 14 14" width="14" height="14"><circle cx="7" cy="7" r="7" fill="' + CAMP[side] + '"/>' +
  '<path d="' + GLYPH[kind] + '" fill="none" stroke="#f0f3f7" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ═══ GÉOMÉTRIE DES FORMATIONS — SOURCE UNIQUE (form-visuelles, 16/12/2026)
   Partagée par la scène 3D (mise en rang des soldats à t = 0) ET le
   composeur (aperçu à l'échelle de l'étape 3, schémas, dimsOf), inliné
   plus bas dans ce même module. Arbitrage : la géométrie VISUELLE est
   celle du composeur ; FormationParams.ranks du moteur (1D, informatif)
   n'est PAS utilisé pour le dessin. Clés = contrat (ENGINE.FORMATIONS).
   lay : ligne (r = rangs) | plein (bloc carré) | creux (carré vide) |
   coin (triangle, pointe vers l'ennemi) | colonne (f = front) ;
   sp = espacement × (latéral ET profondeur). ═══ */
const FORM_GEO = {
  pike: { phalanx: { nom: "Phalange", lay: "ligne", r: 4 }, hedgehog: { nom: "Hérisson", lay: "plein" }, column: { nom: "Colonne de marche", lay: "colonne", f: 2 } },
  archer: { loose_line: { nom: "Ligne dispersée", lay: "ligne", r: 1, sp: 1.8 }, deep_ranks: { nom: "Rangs serrés", lay: "ligne", r: 4 } },
  gunpowder: { fire_line: { nom: "Ligne (3 rangs)", lay: "ligne", r: 3 }, square: { nom: "Carré", lay: "creux" }, assault_column: { nom: "Colonne", lay: "colonne", f: 3 } },
  melee: { shield_wall: { nom: "Mur de boucliers", lay: "ligne", r: 2 }, testudo: { nom: "Tortue", lay: "plein" }, wedge: { nom: "Coin", lay: "coin" } },
  cavalry: { wedge: { nom: "Coin", lay: "coin" }, cavalry_line: { nom: "Ligne (en muraille)", lay: "ligne", r: 2 }, column: { nom: "Colonne", lay: "colonne", f: 2 } },
  light_cav: { skirmish: { nom: "Harcèlement dispersé", lay: "ligne", r: 1, sp: 1.8 } },
  siege: { battery_grouped: { nom: "Batterie groupée", lay: "ligne", r: 1 }, battery_spread: { nom: "Batterie dispersée", lay: "ligne", r: 1, sp: 2.2 } },
  /* Atypiques (éléphants, chars, bélier) : formation unique, neutre au moteur. */
  unformed: { none: { nom: "Sans formation", lay: "ligne", r: 1 } },
};
/* Rangs du rectangle « Sans formation » = ceux de l'ancienne formation de
   rôle (mur de boucliers 2, ligne de feu 3, batterie 1) : emprise au sol
   inchangée, donc placements des liens existants toujours valides. */
const FORM_NONE_RANKS = { elephant: 2, tank: 3, ram: 1 };
const formFamilyOf = (id) => (UNIT[id] ? ENGINE.familyOf(UNIT[id], roleOfUnit(id)) : "melee");
/* Géométrie d'une troupe : id d'UNITÉ (sans #n) + clé de formation (null =
   défaut de la famille, clé inconnue = 1re de la famille). */
function formGeoOf(id, formation) {
  const fam = formFamilyOf(id), T = FORM_GEO[fam] || FORM_GEO.melee;
  const key = formation && T[formation] ? formation : T[ENGINE.defaultFormation(fam)] ? ENGINE.defaultFormation(fam) : Object.keys(T)[0];
  const G0 = T[key];
  const atyp = fam === "unformed" && UNIT[id] ? ENGINE.atypicalKindOf(UNIT[id]) : null;
  return { fam, key, ...(fam === "unformed" ? { ...G0, r: FORM_NONE_RANKS[atyp] || 1 } : G0) };
}
/* Front (soldats de front, latéral) × rangs (profondeur) pour n soldats. */
function formGrid(F, count) {
  const n = Math.max(1, count);
  let front, ranks;
  if (F.lay === "ligne") { ranks = Math.min(F.r, n); front = Math.ceil(n / ranks); }
  else if (F.lay === "plein") { front = Math.ceil(Math.sqrt(n)); ranks = Math.ceil(n / front); }
  else if (F.lay === "creux") { front = Math.ceil(n / 4) + 1; ranks = front; }
  else if (F.lay === "coin") { ranks = 1; while ((ranks * (ranks + 1)) / 2 < n) ranks++; front = ranks; }
  else { front = Math.min(F.f, n); ranks = Math.ceil(n / front); }
  return { front, ranks };
}
/* Emplacements des soldats [colonne, rang] (rang 0 = premier rang, face à
   l'ennemi ; colonne en unités de front, fractionnaire pour le coin et les
   rangs incomplets, centrés). ORDRE = premier rang d'abord : l'ordre des
   chutes (index croissants) éclaircit l'avant, le front reste lisible. */
function formSlots(F, count) {
  const { front, ranks } = formGrid(F, count), out = [], n = Math.max(0, count);
  if (F.lay === "creux") {
    const s = front, cells = [];
    for (let c = 0; c < s; c++) cells.push([c, 0]); // face avant
    for (let r = 1; r < s - 1; r++) { cells.push([0, r]); cells.push([s - 1, r]); } // flancs
    for (let c = 0; c < s; c++) cells.push([c, s - 1]); // face arrière
    for (let i = 0; i < n; i++) out.push(cells[i] || [i % s, Math.floor(i / s)]);
  } else if (F.lay === "coin") {
    let i = 0;
    for (let r = 0; r < ranks && i < n; r++) {
      const cnt = Math.min(r + 1, n - i);
      for (let j = 0; j < cnt; j++, i++) out.push([(front - 1) / 2 + j - (cnt - 1) / 2, r]);
    }
  } else {
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / front), cnt = Math.min(front, n - r * front);
      out.push([(i % front) + (front - cnt) / 2, r]);
    }
  }
  return { front, ranks, slots: out };
}
/* Emprise au sol en mètres : W = largeur du front (latéral, z), D =
   profondeur (axe de la bataille, x) ; pas des soldats = KIND × sp. */
function formBox(id, formation, count) {
  const F = formGeoOf(id, formation), k = KIND[kindOf(id)] || KIND.halberd, m = F.sp || 1;
  const { front, ranks } = formGrid(F, count);
  return { F, front, ranks, sp: m, W: front * k.sz * m, D: ranks * k.sx * m };
}
/* Libellé d'inspection : « Hérisson — bloc 8×8 ». */
function formLabel(F, front, ranks) {
  const tail = F.lay === "plein" ? "bloc " + front + "×" + ranks
    : F.lay === "creux" ? "carré creux de " + front + " de côté"
    : F.lay === "coin" ? "coin de " + ranks + " rang" + (ranks > 1 ? "s" : "") + ", pointe en avant"
    : F.lay === "colonne" ? "colonne de " + front + " de front sur " + ranks + " rang" + (ranks > 1 ? "s" : "")
    : ranks <= 1 ? "ligne de " + front + " de front" : ranks + " rangs de " + front;
  return F.nom + " — " + tail + (F.sp && F.sp > 1 ? ", espacée" : "");
}

/* ── Formations : couloirs (z) par camp, mêlée ET choc au centre (les
   chocs du log se lisent face à face), tireurs puis siège vers les
   ailes ; bloc ∝ effectif. ─────────────────────────────────────────── */
const ROLE_ORDER = { melee: 0, shock: 0, shooter: 1, siege: 2 };
const formations = [];
for (const [units, side] of [[DUEL.armyA, "A"], [DUEL.armyB, "B"]]) {
  const sids = ENGINE.stackIdsOf(units); // doublons : id#n (limits-v3)
  units.forEach((u0, ui) => {
    const unit = { ...u0, id: sids[ui] };
    const kind = kindOf(unit.id);
    /* form-visuelles : mise en rang PAR FORMATION (table partagée avec le
       composeur) — u0.formation absent/null = formation par défaut. */
    const fb = formBox(ENGINE.unitIdOf(unit.id), u0.formation ?? null, unit.count);
    const lay = formSlots(fb.F, unit.count);
    const dt = DIO.typeOf(unit.id); // diorama-v4 : type + variante (kind v3 conservé : emprise, sondes)
    formations.push({ id: unit.id, side, key: side + ":" + unit.id, count: unit.count, kind, type: dt && DIO.TYPES[dt.type] ? dt.type : null, variant: dt ? dt.variant : null, role: roleOf(unit.id), ui,
      form: fb.F, front: fb.front, ranks: fb.ranks, sp: fb.sp, slots: lay.slots, width: fb.W, depth: fb.D });
  });
}
const LANE_GAP = 3.2;
/* Couloirs (z) : ordre du PLACEMENT (composeur / lien), du haut (−z, loin de
   la caméra d'accueil) vers le bas (+z), centrés. Présentation pure : le
   moteur v4 est 1D, toutes les stacks d'un camp partent de la même ligne. */
for (const side of ["A", "B"]) {
  const order = ENGINE.stackIdsOf(PLACEMENT[side]);
  const list = formations.filter((f) => f.side === side).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const tot = list.reduce((s2, f) => s2 + f.width, 0) + LANE_GAP * Math.max(0, list.length - 1);
  let z = -tot / 2;
  for (const f of list) { f.laneZ = z + f.width / 2; z += f.width + LANE_GAP; }
}
const soldiers = {};
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Vector3(0, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0), AX_X = new THREE.Vector3(1, 0, 0), AX_Z = new THREE.Vector3(0, 0, 1);
/* Matrice d'un soldat : debout (e = 0) → couché (e = 1), balancement de marche. */
function soldierMatrix(f, i, e, bob, out, dx = 0, dz = 0, pitch = 0, yaw = 0) {
  const sp = f.spots[i], k = f.k;
  _q.setFromAxisAngle(AX_Y, sp.ry + yaw);
  if (pitch) _q.multiply(_q2.setFromAxisAngle(AX_Z, pitch)); // diorama-v4b : tangage (recul / bras d'engin)
  if (e > 0) {
    _q.multiply(_q2.setFromAxisAngle(AX_X, k.tilt * e * sp.fallSide));
    _q.multiply(_q2.setFromAxisAngle(AX_Y, sp.fallAngle * e * k.twist));
  }
  return out.compose(_v.set(sp.x + dx, bob + k.lift * e, sp.z + dz), _q, ONE);
}
const shadowGeo = new THREE.CircleGeometry(1, 16);
shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });

const EMPTY_GEO = new THREE.BufferGeometry();
EMPTY_GEO.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));
function buildFormation(f) {
  const k = KIND[f.kind];
  const face = f.side === "A" ? 1 : -1; // regarde l'ennemi
  const group = new THREE.Group();
  const spots = [];
  const sx = k.sx * f.sp, sz = k.sz * f.sp; // pas de la formation (sp)
  for (let i = 0; i < f.count; i++) {
    const [col, row] = f.slots[i];
    const x = -face * row * sx + (rng() - 0.5) * 0.2 * k.sx;
    const z = f.laneZ + (col - (f.front - 1) / 2) * sz + (rng() - 0.5) * 0.22 * k.sz;
    spots.push({ x, z, ry: (rng() - 0.5) * 0.24 + (f.side === "A" ? 0 : Math.PI), fallAngle: (rng() - 0.5) * 0.9, fallSide: rng() < 0.5 ? 1 : -1, walk: rng() * Math.PI * 2, row });
  }
  const api = { ...f, k, group, spots, face, total: f.count };
  const geos = f.type ? DIO.model(f.type, f.variant) : geoOf(f.kind);
  /* m31 — LOD des petits détails : niveau bas = modèle v4 seul (mêmes
     slots ; un slot absent du bas = géométrie vide, 0 triangle). La bascule
     (updateDetailLod) ne fait que changer mesh.geometry. Au loin : coût
     identique à v4 (slots propres aux détails masqués) ; de près : + les
     slots que les détails ajoutent (0 à 3 par formation proche). */
  const low = f.type && DIO.DETAILS[f.type] ? DIO.model(f.type, f.variant, 0) : null;
  api.lodHi = true;
  api.slots = Object.entries(geos).map(([slot, geo]) => {
    const mesh = new THREE.InstancedMesh(geo, matOf(slot, f.side), f.count);
    if (low) { mesh.userData.geoHi = geo; mesh.userData.geoLo = low[slot] || EMPTY_GEO; }
    mesh.castShadow = false;
    for (let i = 0; i < f.count; i++) mesh.setMatrixAt(i, soldierMatrix(api, i, 0, 0, _m));
    if (slot === "camp") for (let i = 0; i < f.count; i++) mesh.setColorAt(i, CAMP_COL[f.side]);
    group.add(mesh);
    return { mesh, weapon: slot[0] === "w", camp: slot === "camp" };
  });
  // Ombre : ellipse au sol sous chaque soldat (étirée pour chevaux/engins).
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, f.count);
  api.shadowScale = new THREE.Vector3(k.sh[0], 1, k.sh[1]);
  for (let i = 0; i < f.count; i++) {
    const sp = spots[i];
    _q.setFromAxisAngle(AX_Y, sp.ry);
    shadows.setMatrixAt(i, _m.compose(_v.set(sp.x, 0.02, sp.z), _q, api.shadowScale));
  }
  group.add(shadows);
  /* diorama-v4b : effets de MARCHE du type (fx.roll) — poussière de roulage,
     fumée d'échappement ; émis seulement quand la formation marche. */
  const dfx = f.type ? DIO.fxOf(f.type, f.variant) : null;
  api.rear = !!(dfx && dfx.proj && dfx.proj.rear);
  if (dfx && dfx.roll) FXCORE.roller(dfx.roll, {
    n: f.count, face,
    walking: () => !!api.walkNow,
    pos: (i, t, out) => {
      if (soldiers[api.key][i].fallT <= t) return false;
      const sp = spots[i];
      out.x = group.position.x + sp.x; out.z = group.position.z + sp.z;
      return true;
    },
  });

  /* Billboard : hampe + fanion du camp + ÉCUSSON (pictogramme du type)
     + barre de vie (canvas régénérable). */
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 320;
  const glyph = new Path2D((f.type && DIO.TYPES[f.type].glyph) || GLYPH[f.kind]);
  const draw = (alive, total) => {
    const g = cv.getContext("2d");
    g.clearRect(0, 0, 256, 320);
    g.strokeStyle = "#c9d1dc";
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(128, 40); g.lineTo(128, 300); g.stroke();
    g.fillStyle = CAMP[f.side];
    g.beginPath(); g.moveTo(128, 44); g.lineTo(224, 62); g.lineTo(128, 92); g.closePath(); g.fill();
    // écusson de camp + pictogramme blanc du type
    g.fillStyle = CAMP[f.side];
    g.strokeStyle = "#f0f3f7";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(80, 104); g.lineTo(176, 104); g.lineTo(176, 166);
    g.quadraticCurveTo(176, 206, 128, 220); g.quadraticCurveTo(80, 206, 80, 166);
    g.closePath(); g.fill(); g.stroke();
    g.save();
    g.translate(128 - 42, 118);
    g.scale(6, 6);
    g.lineWidth = 1.5;
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = "#f0f3f7";
    g.stroke(glyph);
    g.restore();
    const w = 150, hpx = 16, x0 = 53, y0 = 252;
    g.fillStyle = "rgba(11,13,18,.8)";
    g.fillRect(x0 - 4, y0 - 4, w + 8, hpx + 8);
    g.fillStyle = "#f0f3f7";
    g.fillRect(x0, y0, w * (alive / total), hpx);
  };
  draw(f.count, f.count);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  const cx = spots.reduce((s, p) => s + p.x, 0) / spots.length;
  sprite.position.set(cx, k.flag, f.laneZ);
  sprite.scale.set(3.4, 4.25, 1);
  group.add(sprite);
  scene.add(group);
  return Object.assign(api, { shadows, sprite, tex, draw });
}
const built = formations.map(buildFormation);
const keyOf = (f) => f.key;
for (const f of built) soldiers[f.key] = f.spots.map(() => ({ fallT: Infinity }));
const formOfId = (id, side) => built.find((f) => f.id === id && f.side === side);
const formOfKey = (key) => built.find((f) => f.key === key);
const other = (side) => (side === "A" ? "B" : "A");

/* ═══ LECTEUR DE BATAILLE — l'état de la scène est une FONCTION DU TEMPS t,
   calculée depuis un calendrier précalculé à partir du log (rien en dur,
   RNG seedé consommé une seule fois à l'init) : scrub avant/arrière exact,
   vitesse 0,5×/1×/2×, pas de boucle à la fin. ═══ */
const ROUNDS = DUEL.rounds;
const fem = (id) => !!nameOf(id)[2];
/* L2 : armées nommées par leur couleur (« les piquiers rouges »), plus
   par une lettre — accord en genre et en nombre. */
const armyAdj = (id, side, pl) => (side === "A" ? "bleu" + (fem(id) ? "e" : "") : "rouge") + (pl ? "s" : "");
const nom = (id, side) => nameOf(id)[1] + " " + armyAdj(id, side, true) + dupTag(id, side);
const nom1 = (id, side) => nameOf(id)[0] + " " + armyAdj(id, side, false) + dupTag(id, side);
const ARMY = { A: "armée bleue", B: "armée rouge" };
/* Portée en mots — mêmes bornes que unitProfile (lab/battle-lab.ts). */
const reachWord = (max) => (max < ENGINE.REACH_SHORT_MAX ? "courte" : max < ENGINE.REACH_MEDIUM_MAX ? "moyenne" : "longue");
const plural = (n, id) => n + " " + (n > 1 ? nameOf(id)[1] : nameOf(id)[0]) + (n > 1 ? " tombent" : " tombe");
const article = (id) => (fem(id) ? "aucune" : "aucun");

/* Pertes par round (ordre déterministe des index, par formation). */
const fallenByRound = [];
{
  const next = {};
  for (let r = 0; r < ROUNDS.length; r++) {
    const ids = [];
    for (const [key, lost] of Object.entries(ROUNDS[r].losses)) {
      // v4 : clé « A:id » (v3 : id seul → camp de la formation qui le porte)
      const f = key[1] === ":" ? formOfKey(key) : built.find((x) => x.id === key);
      if (!f) continue;
      next[f.key] = next[f.key] || 0;
      for (let i = 0; i < lost; i++) ids.push({ f, idx: next[f.key]++ });
    }
    fallenByRound.push(ids);
  }
}

/* ── Calendrier v5 (secondes à 1×) : un round = MOUVEMENT puis COMBAT
   (volées, choc, mêlée simultanés comme dans le moteur). La durée d'un
   round est pondérée par sa NOUVEAUTÉ (première volée d'un type, premier
   choc, repli…), puis tout est mis à l'échelle pour ~60-90 s au total.
   SEUL le timing est choisi ici ; positions, actes, cibles, touches et
   pertes viennent du log. ─────────────────────────────────────────── */
const LOG_W0 = (DUEL.openingGap || 120000) / 1000;
const START = DUEL.start || {};
let xLo = Infinity, xHi = -Infinity;
for (const v of Object.values(START)) { xLo = Math.min(xLo, v); xHi = Math.max(xHi, v); }
for (const R of ROUNDS) for (const v of Object.values(R.pos || {})) { xLo = Math.min(xLo, v); xHi = Math.max(xHi, v); }
if (!isFinite(xLo)) { xLo = 0; xHi = DUEL.openingGap || 120000; }
const X_MID = (xLo + xHi) / 2000;
const KW = Math.min(0.9, (built.length > 4 ? 105 : 125) / Math.max(40, (xHi - xLo) / 1000)); // v5 : grande bataille un peu plus compacte
const worldX = (posLog) => (posLog / 1000 - X_MID) * KW;
const fmtD = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
const FALL_DUR = 0.9, BAR_TWEEN = 0.3, MISS_STAY = 10;
const TARGET_TOTAL = 78, IDLE = 3.5, FIN = 3;
const SHOT = new Set(["tir", "tir-repli", "a-cote"]);
const grp = (c) => (SHOT.has(c) ? "tir" : c === "choc" || c === "choc-tenu" ? "choc" : "melee");
const posBefore = (r, key) => (r === 0 ? START[key] : ROUNDS[r - 1].pos[key]);
const plan = [];
{
  const seen = new Set();
  for (let r = 0; r < ROUNDS.length; r++) {
    const R = ROUNDS[r];
    const acts = R.acts || [];
    const movers = new Set((R.moves || []).filter((m) => m.from !== m.to).map((m) => m.side + ":" + m.id));
    const stops = (R.moves || []).some((m) => m.kind === "halte" || m.kind === "accule");
    let novelty = 0;
    for (const a of acts) { const tag = grp(a.cause) + a.side + a.src; if (!seen.has(tag)) { seen.add(tag); novelty++; } }
    for (const m of R.moves || []) if (m.kind !== "avance") { const tag = m.kind + m.side + m.id; if (!seen.has(tag)) { seen.add(tag); novelty++; } }
    const has = (g) => acts.some((a) => grp(a.cause) === g);
    const lossN = Object.values(R.losses).reduce((s, x) => s + x, 0);
    plan.push({
      r, movers, stops, has,
      close: movers.size || R.phase === "approche" ? (R.phase === "approche" ? 1.8 : 1.3) : stops ? 0.8 : 0,
      fight: acts.length ? 1.6 + 0.55 * Math.min(novelty, 4) + (has("choc") ? 1.6 : 0) + 0.06 * Math.min(lossN, 10) : 0,
    });
  }
}
const RAW = plan.reduce((s, p) => s + p.close + p.fight, 0) || 1;
const SCALE_T = Math.min(1.5, Math.max(0.5, (TARGET_TOTAL - IDLE - FIN) / RAW));
const phases = [];
let acc = 0;
const addPhase = (p) => { p.t0 = acc; acc += p.ms; p.t1 = acc; phases.push(p); return p; };
/* L2 : statut EN PHRASES (plus de « distance 0,5 », ni de règles/seed). */
addPhase({ t: "idle", ms: IDLE, label: "Les deux armées se font face, encore hors de portée" });
for (const pl of plan) {
  const R = ROUNDS[pl.r];
  const head = "Round " + (pl.r + 1) + " · ";
  if (pl.close) {
    const kiting = (R.moves || []).some((m) => m.kind === "repli");
    const what = R.phase === "approche" ? "les armées marchent l'une vers l'autre" : !pl.movers.size ? "les tireurs s'arrêtent pour viser" : kiting ? "des tireurs reculent en tirant" : "les troupes se déplacent";
    addPhase({ t: "close", ms: pl.close * SCALE_T, movers: pl.movers, round: pl.r, label: head + what });
  }
  if (pl.fight) {
    const tir = pl.has("tir"), choc = pl.has("choc"), mel = pl.has("melee");
    const what = choc
      ? "la cavalerie charge" + (tir ? ", les tireurs continuent de tirer" : "")
      : mel
        ? "les deux armées se battent au contact" + (tir ? ", les tireurs continuent de tirer" : "")
        : "échange de tirs à distance";
    addPhase({ t: choc ? "charge" : mel ? "melee" : "volley", ms: pl.fight * SCALE_T, round: pl.r, label: head + what });
  }
}
const VERDICT = DUEL.result.winner === "draw" ? "Match nul" : "Victoire de l'" + ARMY[DUEL.result.winner];
const finPhase = addPhase({ t: "fin", ms: FIN, label: "Fin de la bataille" }); // le verdict est dans le bandeau (un seul endroit)
const TOTAL = acc;

/* Position (log, fixe ×1000) d'une stack à l'instant t : départ, puis
   interpolation (ease) pendant la phase de mouvement de chaque round. */
const ease = (q) => (q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2);
function posLogAt(key, t) {
  let x = START[key] ?? 0;
  for (const p of phases) {
    if (p.t !== "close") continue;
    const to = ROUNDS[p.round].pos[key];
    if (to === undefined) continue;
    if (t >= p.t1) { x = to; continue; }
    if (t > p.t0) x = x + (to - x) * ease((t - p.t0) / p.ms);
    break;
  }
  return x;
}
const distAt = (t) => t;
/* Bord avant LOCAL (côté ennemi) posé sur la position du log. */
for (const f of built) f.frontLocal = f.side === "A" ? Math.max(...f.spots.map((s) => s.x)) : Math.min(...f.spots.map((s) => s.x));
/* diorama-v3 : une troupe anéantie (effectif 0) FIGE à l'instant de sa
   dernière perte (f.tEnd, calculé après le calendrier) — le log continue
   d'émettre des positions pour une stack vide, la scène ne les suit plus. */
for (const f of built) f.tEnd = Infinity;
const offsetX = (f, t) => worldX(posLogAt(keyOf(f), Math.min(t, f.tEnd))) - f.frontLocal;
function setFronts(t) { for (const f of built) { f.group.position.x = offsetX(f, t); f.group.position.z = offsetZ(f, t); } }
const spotWorld = (f, i, d, y) => new THREE.Vector3(f.spots[i].x + offsetX(f, d), y, f.spots[i].z + offsetZ(f, d));
const centroid = (f, d, y) => new THREE.Vector3(
  f.spots.reduce((s, x) => s + x.x, 0) / f.spots.length + offsetX(f, d), y,
  f.spots.reduce((s, x) => s + x.z, 0) / f.spots.length + offsetZ(f, d));
const frontEdge = (f, d) => f.frontLocal + offsetX(f, d);
/* Mêlée LISIBLE : au contact, une formation de mêlée/choc glisse
   latéralement (z — présentation pure, le moteur est 1D) vers le couloir
   de sa cible du round ; deux mêlées qui se visent se rejoignent à
   mi-chemin ; plusieurs assaillants d'une même cible se rangent côte à
   côte. Les x restent EXACTEMENT ceux du log. */
const zKeys = new Map(built.map((f) => [f, []]));
{
  const cur = new Map(built.map((f) => [f, 0]));
  for (const p of phases) {
    if (p.round === undefined || p.t === "close") continue;
    const R = ROUNDS[p.round];
    const tgtOf = new Map();
    for (const a of R.acts) {
      if (grp(a.cause) === "tir" || a.cause === "melee-tireur") continue;
      const f = formOfId(a.src, a.side), tf = formOfId(a.tgt, other(a.side));
      if (f && tf && (f.role === "melee" || f.role === "shock") && !tgtOf.has(f)) tgtOf.set(f, tf);
    }
    if (!tgtOf.size) continue;
    const want = new Map();
    for (const [f, tf] of tgtOf) {
      const zt = tf.laneZ + cur.get(tf), zf = f.laneZ + cur.get(f);
      want.set(f, tgtOf.get(tf) === f ? (zt + zf) / 2 : zt);
    }
    const byT = new Map();
    for (const [f, tf] of tgtOf) { if (tgtOf.get(tf) === f) continue; if (!byT.has(tf)) byT.set(tf, []); byT.get(tf).push(f); }
    for (const [, list] of byT) {
      if (list.length < 2) continue;
      const tot = list.reduce((sum, f) => sum + f.width, 0) + LANE_GAP * (list.length - 1);
      let z = want.get(list[0]) - tot / 2;
      for (const f of list) { want.set(f, z + f.width / 2); z += f.width + LANE_GAP; }
    }
    // glisse pendant la marche du round, sinon au tout début du combat
    const mv = phases.find((x) => x.t === "close" && x.round === p.round);
    const t0 = mv ? mv.t0 : p.t0, t1 = mv ? mv.t1 : p.t0 + p.ms * 0.35;
    for (const [f, z] of want) {
      const to = z - f.laneZ;
      if (Math.abs(to - cur.get(f)) < 0.05) continue;
      zKeys.get(f).push({ t0, t1, from: cur.get(f), to });
      cur.set(f, to);
    }
  }
}
function offsetZ(f, t) {
  t = Math.min(t, f.tEnd);
  let z = 0;
  for (const k of zKeys.get(f)) {
    if (t >= k.t1) { z = k.to; continue; }
    if (t > k.t0) z = k.from + (k.to - k.from) * ease((t - k.t0) / (k.t1 - k.t0));
    break;
  }
  return z;
}

/* Projectiles PAR ARME (diorama-v3) — forme, trajectoire, impact :
   - flèche : volée parabolique ; carreau d'arbalète : plus tendu ;
   - carreau de baliste / espringale : long, RAPIDE et TENDU ;
   - pierre (catapulte, onagre) : bloc irrégulier qui TOURNE, cloche haute,
     poussière à l'impact, reste au sol ;
   - BOULET (canons de l'époque, bombarde) : sphère de fer, trajectoire
     TENDUE, impact SEC (poussière + éclat bref), REBONDIT s'il manque puis
     reste au sol ;
   - OBUS (obusier, Grosse Bertha, mortiers) : ogive orientée sur la
     trajectoire, courbe HAUTE (mortier : quasi verticale), TRAÎNÉE de
     fumée, EXPLOSION à l'impact (boule de feu, gerbe de terre, fumée qui
     monte) et CRATÈRE qui reste ; canons modernes à tir tendu : obus tendu ;
   - ROQUETTE (BM-13, canon à fusées) : traînée de feu + fumée, explosion ;
   - balle (traceur), grenade : inchangées.
   Couleurs : matériaux de la scène + encre #8b96a5 (fumée) + ambre
   #fbbf24/#f59e0b pour le FEU seulement (lumière d'impact, jamais un camp). */
const PROJ = {
  arrow: { shape: "shaft", len: 0.9, thick: 0.022, arc: 6, slow: 1, color: 0xe8dfc8, stay: true },
  bolt: { shape: "shaft", len: 0.6, thick: 0.03, arc: 3.2, slow: 0.85, color: 0xb9bec6, stay: true },
  ball: { shape: "shaft", len: 0.55, thick: 0.018, arc: 1.2, slow: 0.6, color: 0xfff2c8, stay: false },
  grenade: { shape: "sphere", len: 0.15, arc: 4.5, slow: 1, color: 0x30343b, stay: false },
  stone: { shape: "rock", len: 0.3, arc: 15, slow: 1.35, color: 0x6e6a62, stay: true, y0: 2.6, spin: 7, dust: 0.9 },
  /* Carreau lourd (mineurs-v3) : 2 m × 0,06 gris #9aa0a8 = luminance du
     terrain (contraste ~1,1:1), ~10 × 1 px au cadrage par défaut → fer
     sombre #30343b (palette des boulets, ~4:1), trait épaissi et allongé
     (lisibilité, comme les obus). Trajectoire et calendrier inchangés. */
  heavy: { shape: "shaft", len: 3.2, thick: 0.16, arc: 1.3, slow: 0.68, color: 0x30343b, stay: true, y0: 1.7 },
  cannonball: { shape: "sphere", len: 0.21, arc: 1.4, slow: 0.7, color: 0x30343b, stay: true, bounce: 1, y0: 1.05, dust: 0.75 },
  bigball: { shape: "sphere", len: 0.34, arc: 2.2, slow: 0.8, color: 0x30343b, stay: true, bounce: 0.7, y0: 1.2, dust: 1.1 },
  smallball: { shape: "sphere", len: 0.12, arc: 1.0, slow: 0.62, color: 0x30343b, stay: true, bounce: 0.6, y0: 1.45, dust: 0.45 },
  shell: { shape: "shell", len: 0.52, thick: 0.13, arc: 19, slow: 1.55, color: 0x9aa0a8, stay: false, trail: "smoke", boom: 1, crater: 1.5, y0: 2.0 },
  bigshell: { shape: "shell", len: 0.95, thick: 0.23, arc: 27, slow: 1.75, color: 0x9aa0a8, stay: false, trail: "smoke", boom: 1.8, crater: 2.6, y0: 3.6 },
  mortarshell: { shape: "shell", len: 0.42, thick: 0.13, arc: 32, slow: 1.7, color: 0x30343b, stay: false, trail: "smoke", boom: 0.95, crater: 1.3, y0: 1.7 },
  lightshell: { shape: "shell", len: 0.28, thick: 0.08, arc: 20, slow: 1.4, color: 0x30343b, stay: false, trail: "smoke", boom: 0.55, crater: 0.8, y0: 0.9 },
  flatshell: { shape: "shell", len: 0.42, thick: 0.1, arc: 2.2, slow: 0.75, color: 0x9aa0a8, stay: false, trail: "smoke", boom: 0.75, crater: 1, y0: 1.2 },
  rocket: { shape: "shell", len: 1.1, thick: 0.1, arc: 9, slow: 1.1, color: 0x30343b, stay: false, trail: "fire", boom: 1, crater: 1.2, y0: 2.3, wobble: 0.6 },
  firearrow: { shape: "shaft", len: 1.0, thick: 0.035, arc: 5, slow: 0.9, color: 0x6b5335, stay: true, trail: "fire", y0: 1.7, wobble: 0.35 },
};
const PROJ_OF = {
  crossbow: PROJ.bolt, musket: PROJ.ball, grenadier: PROJ.grenade,
  catapult: PROJ.stone, onager: PROJ.stone, ballista: PROJ.heavy, springald: PROJ.heavy,
  cannon: PROJ.cannonball, bombard: PROJ.bigball, handcannon: PROJ.smallball, camelgun: { ...PROJ.smallball, y0: 2.8 }, volleygun: PROJ.ball,
  howitzer: PROJ.shell, bertha: PROJ.bigshell, mortar: PROJ.mortarshell, lightmortar: PROJ.lightshell,
  fieldgun: PROJ.flatshell, lightgun: { ...PROJ.flatshell, len: 0.32, thick: 0.08, boom: 0.6, crater: 0.8, y0: 0.85 },
  spgun: { ...PROJ.flatshell, y0: 2.0 }, tank: { ...PROJ.flatshell, y0: 1.1 }, tankette: { ...PROJ.flatshell, len: 0.3, thick: 0.07, boom: 0.5, crater: 0.7 },
  katyusha: PROJ.rocket, rocketcart: PROJ.firearrow,
};
const projOf = (kind) => PROJ_OF[kind] || PROJ.arrow;
/* Aléa DÉTERMINISTE sans consommer le RNG seedé (le reste du calendrier
   reste identique) : hachage entier → [0, 1). */
const hrand = (a, b = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
const REPLI_COLOR = 0xf0b25a; // tir en repli : ambre, trajectoire tendue

/* Événements datés : journal, chutes, projectiles, éclats. */
const events = [];
const arrowsPlan = [];
const bursts = [];
const flashes = [];
const logAt = (t, text, icon, strong) => events.push({ t, text, icon, strong: !!strong });
const fall = (f, idx, t) => {
  const sd = soldiers[f.key][idx];
  if (sd && sd.fallT === Infinity) sd.fallT = t;
};
const standingAt = (t) => {
  let a = 0, b = 0;
  for (const f of built) {
    const n = soldiers[f.key].filter((x) => x.fallT > t).length;
    if (f.side === "A") a += n; else b += n;
  }
  return { a, b };
};
const iconOf = (f) => (f ? f.side + "-" + f.kind : null);
/* diorama-v4 : un tir du log → muzzle à t0 (source), impact[] à l'arrivée,
   et perShot − 1 projectiles VISUELS en plus (extra : hors planHit /
   planMiss ; aléa haché, le RNG seedé n'est pas consommé). */
function dioShot(sf, F, pj, a, tf) {
  const T0 = sf.type;
  if (sf.firstShotT == null || a.t0 < sf.firstShotT) sf.firstShotT = a.t0;
  /* diorama-v4b : départs déplacés SANS tirage RNG (le log ne bouge pas).
     launchSpread "front" : volée tirée du premier rang ; rear : MG à l'arrière
     de l'engin retourné, donc côté ennemi. */
  if (pj.launchSpread === "front") a.from.x += sf.face * (0.4 + 0.5 * (sf.depth || 2));
  if (pj.rear) a.from.x += sf.face * 1.0;
  FXCORE.log(T0, "launch", a.t0);
  FXCORE.log(T0, "impact", a.t0 + a.dur);
  if (F.muzzle) {
    FXCORE.log(T0, "muzzle", a.t0);
    const m = F.muzzle, at = a.from;
    if (m.flash) FXCORE.emit("flash", { scale: m.flash }, a.t0, at, at, T0);
    if (m.smoke) FXCORE.emit("smoke", { at: "from", n: m.smoke, size: m.size || 0.6, life: m.life || 1.5, drift: m.drift, line: m.line }, a.t0, a.to, at, T0);
    FXCORE.play(m.prims, a.t0, a.to, a.from, T0, 1, sf); // at:"from" → bouche ; sf : recoil (P2)
  }
  FXCORE.play(F.impact, a.t0 + a.dur, a.to, a.from, T0);
  const n = (pj.perShot || 1) - 1, ai = arrowsPlan.length;
  for (let k = 1; k <= n; k++) {
    const t0 = a.t0 + k * (pj.gap || 0.05), sp = pj.spread || 1;
    const to = a.to.clone(); to.x += (hrand(ai, k * 3) - 0.5) * sp; to.z += (hrand(ai, k * 3 + 1) - 0.5) * sp * 2; to.y = pj.shape === "sphere" || pj.shape === "pellet" ? pj.len : 0.05;
    arrowsPlan.push({ t0, dur: a.dur, from: a.from.clone(), to, hit: null, miss: true, extra: true, repli: a.repli, arc: a.arc, rz: (hrand(ai, k * 3 + 2) - 0.5) * 0.3, pj });
    FXCORE.log(T0, "extra", t0);
    if (F.muzzle && F.muzzle.flash && F.muzzle.each) FXCORE.emit("flash", { scale: F.muzzle.flash }, t0, a.from, a.from, T0);
    FXCORE.play((F.impact || []).filter((x) => x.p !== "boom" || pj.boom), t0 + a.dur, to, a.from, T0, 0.5);
  }
  /* diorama-v4b : arme secondaire (proj.alt, ex. MG de caisse du char
     rhomboïdal) — rafale VISUELLE en plus du coup du log (extra). */
  const alt = pj.alt;
  if (alt) {
    const apj = pj.altPj || (pj.altPj = { shape: "tracer", len: 0.4, thick: 0.014, arc: 0.2, slow: 0.4, y0: pj.y0, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, ...alt, impact: undefined, dioType: pj.dioType, dioVariant: pj.dioVariant, color: new THREE.Color(DIO.TOKENS[alt.color] || DIO.TOKENS.tracer).getHex() });
    for (let k = 0; k < (alt.perShot || 1); k++) {
      const t0 = a.t0 + (alt.delay || 0.15) + k * (alt.gap || 0.06), sp = alt.spread || 2;
      const to = a.to.clone(); to.x += (hrand(ai + 50021, k * 3) - 0.5) * sp; to.z += (hrand(ai + 50021, k * 3 + 1) - 0.5) * sp * 2; to.y = 0.05;
      const from = a.from.clone(); from.y = alt.y0 ?? from.y; from.z += (hrand(ai + 50021, k * 3 + 2) - 0.5) * 0.8;
      arrowsPlan.push({ t0, dur: a.dur * (alt.slow || 0.4) / (pj.slow || 1), from, to, hit: null, miss: true, extra: true, repli: a.repli, arc: alt.arc ?? 0.2, rz: 0, pj: apj });
      FXCORE.log(T0, "extra", t0);
      if (alt.impact) FXCORE.play(alt.impact, t0 + a.dur * (alt.slow || 0.4) / (pj.slow || 1), to, from, T0, 1);
    }
  }
}
/* diorama-v4 : frappe propre au type source (×1,5 sous un choc) — effet
   seul, aucun tirage du RNG seedé. */
function dioMelee(t0, at, srcF, mul = 1) {
  if (!srcF || !srcF.type) return;
  const M = DIO.melee(srcF.type, srcF.variant);
  if (!M) return;
  FXCORE.log(srcF.type, "melee", t0);
  const from = at.clone(); from.x -= (srcF.face || (srcF.side === "A" ? 1 : -1)) * 2.5;
  FXCORE.play(M, t0, at, from, srcF.type, mul, srcF); // srcF : recoil / lunge (P2)
}
function makeBurst(t0, at, kind, srcF) {
  dioMelee(t0, at, srcF, kind === "choc" ? 1.5 : 1);
  const strong = kind === "choc";
  const n = strong ? 120 : 36;
  const vel = [], jit = [];
  for (let i = 0; i < n; i++) {
    const sp = strong ? 1.6 : 1;
    vel.push(new THREE.Vector3((rng() - 0.5) * 7 * sp, (4 + rng() * 6) * sp, (rng() - 0.5) * 7 * sp));
    jit.push([(rng() - 0.5) * 2.4 * sp, (rng() - 0.5) * 2.4 * sp]);
  }
  bursts.push({ t0, at, vel, jit, n, size: strong ? 0.8 : 0.45, color: strong ? 0xffc46b : 0xffe9a6, shake: strong ? [7.5, 480] : [1.6, 160], ring: strong });
  flashes.push({ t0, at, scale: strong ? 3.2 : 1.1 });
}
/* Contre réel fort du dataset (dps ciblé ≥ 2 × dps de base), libellé. */
function counterOf(srcId, tgtId) {
  const a = UNIT[srcId], d = UNIT[tgtId];
  if (!a || !d) return null;
  for (const tag of d.tags) {
    const v = a.dpsByTag[String(tag)];
    if (v !== undefined && v >= a.dps * 2) return tag === 25 ? "anti-cavalerie" : "contre";
  }
  return null;
}
/* Pertes du round réparties entre causes au prorata des dégâts reçus,
   PAR FORMATION visée. */
function splitKills(r) {
  const R = ROUNDS[r];
  const out = { tir: [], choc: [], melee: [] };
  const byForm = new Map();
  for (const x of fallenByRound[r]) { if (!byForm.has(x.f)) byForm.set(x.f, []); byForm.get(x.f).push(x); }
  for (const [f, list] of byForm) {
    const dm = { tir: 0, choc: 0, melee: 0 };
    for (const a of R.acts) if (a.tgt === f.id && a.side !== f.side) dm[grp(a.cause)] += a.dmg;
    const tot = dm.tir + dm.choc + dm.melee || 1;
    const nT = Math.round((list.length * dm.tir) / tot);
    const nC = Math.min(list.length - nT, Math.round((list.length * dm.choc) / tot));
    out.tir.push(...list.slice(0, nT));
    out.choc.push(...list.slice(nT, nT + nC));
    out.melee.push(...list.slice(nT + nC));
  }
  return out;
}
const take = (arr, f) => {
  const got = arr.filter((x) => x.f === f);
  for (const x of got) arr.splice(arr.indexOf(x), 1);
  return got;
};
const deadText = (dead) => {
  const byF = new Map();
  for (const x of dead) byF.set(x.f, (byF.get(x.f) || 0) + 1);
  const parts = [...byF].map(([f, n]) => n + " " + (n > 1 ? nameOf(f.id)[1] : nameOf(f.id)[0]));
  if (!parts.length) return "";
  return " — " + parts.join(", ") + (dead.length > 1 ? " tombent" : " tombe");
};
const firstShot = new Set(), shooterInMelee = new Set(), absorbLogged = new Set();
const haltLogged = new Set(), retreatLogged = new Set(), cornerLogged = new Set(), overrun = new Set();
const shotTotals = { hits: 0, misses: 0 };
for (const p of phases) {
  const r = p.round;
  const R = r === undefined ? null : ROUNDS[r];
  const acts = R ? R.acts : [];
  const T = (q) => p.t0 + q * p.ms;
  if (p.t === "idle") logAt(0, "Les deux armées se font face, encore hors de portée");
  if (p.t === "close" && R.phase === "approche" && r === 0) {
    logAt(p.t0, "Les armées marchent l'une vers l'autre");
  }
  if (p.t === "close") {
    // halte à la zone de fiabilité, repli en tirant, acculés (par formation).
    for (const m of R.moves || []) {
      const f = formOfId(m.id, m.side);
      if (!f) continue;
      const foes = built.filter((x) => x.side !== m.side && R.pos[keyOf(x)] !== undefined && soldiers[x.key].some((sd) => sd.fallT > p.t0));
      const near = (key, posMap) => foes.reduce((b, x) => { const dd = Math.abs(posMap[keyOf(x)] - posMap[key]); return !b || dd < b.d ? { f: x, d: dd } : b; }, null);
      const icon = iconOf(f);
      if (m.kind === "halte" && !haltLogged.has(keyOf(f))) {
        haltLogged.add(keyOf(f));
        if (f.role === "siege") logAt(T(0.8), "Les " + nom(m.id, m.side) + " s'immobilisent pour tirer — " + (fem(m.id) ? "elles" : "ils") + " ne bougeront plus", icon, true);
        else logAt(T(0.8), "Les " + nom(m.id, m.side) + " s'arrêtent à bonne distance pour tirer juste", icon, true);
      }
      if (m.kind === "repli" && !retreatLogged.has(keyOf(f))) {
        retreatLogged.add(keyOf(f));
        const prev = {};
        for (const x of built) prev[keyOf(x)] = posBefore(r, keyOf(x));
        const threats = foes.filter((x) => x.role === "melee" || x.role === "shock");
        const th = threats.reduce((b, x) => { const dd = Math.abs(prev[keyOf(x)] - prev[keyOf(f)]); return !b || dd < b.d ? { f: x, d: dd } : b; }, null);
        logAt(T(0.15), (th ? "Les " + nom(th.f.id, th.f.side) + " approchent — l" : "L") + "es " + nom(m.id, m.side) + " replient en tirant", icon, true);
      }
      if (m.kind === "accule" && !cornerLogged.has(keyOf(f))) {
        cornerLogged.add(keyOf(f));
        logAt(T(0.15), "Les " + nom(m.id, m.side) + " sont " + (fem(m.id) ? "acculées" : "acculés") + " au bord du champ et ne peuvent plus reculer", icon, true);
      }
    }
    continue;
  }
  if (!R) {
    if (p.t === "fin") {
      const w = DUEL.result.winner, surv = (DUEL.outcome && DUEL.outcome[w] && DUEL.outcome[w].survivors) || [];
      const n = surv.reduce((s, u) => s + u.count, 0);
      const list = surv.map((u) => u.count + " " + (u.count > 1 ? nameOf(u.id)[1] : nameOf(u.id)[0])).join(", ");
      /* L2 : le verdict est dans le bandeau ; la carte dit COMMENT ça finit. */
      const how = w === "draw" ? "Temps écoulé, aucune armée ne l'emporte" : DUEL.result.reason === "timeout" ? "Temps écoulé après " + DUEL.stats.rounds + " rounds : l'" + ARMY[w] + " garde le plus de soldats" : "L'" + ARMY[other(w)] + " est entièrement détruite en " + DUEL.stats.rounds + " rounds";
      logAt(p.t0, how + (n ? " — " + n + (n > 1 ? " soldats encore debout : " : " soldat encore debout : ") + list : ""), null, true);
    }
    continue;
  }
  // ── Phase de COMBAT (volées, choc, mêlée du même round) ──
  const kills = splitKills(r);
  const d = p.t0 + 0.01;
  const shots = acts.filter((x) => SHOT.has(x.cause));
  const agg = { A: { h: 0, m: 0, dead: [], src: [] }, B: { h: 0, m: 0, dead: [], src: [] } };
  const hitsOn = new Map();
  shots.forEach((a, ai) => {
    const sf = formOfId(a.src, a.side), tf = formOfId(a.tgt, other(a.side));
    if (!sf || !tf) return;
    const dead = take(kills.tir, tf);
    // EXACTEMENT le log : « hits » projectiles qui touchent, « misses » à côté.
    const nHit = a.hits ?? (a.dmg > 0 ? Math.max(1, dead.length) : 0);
    const nMiss = a.misses ?? 0;
    hitsOn.set(tf, (hitsOn.get(tf) || 0) + nHit);
    const order = [];
    for (let i = 0; i < nHit; i++) order.push(true);
    for (let i = 0; i < nMiss; i++) order.splice(Math.floor(rng() * (order.length + 1)), 0, false);
    const pj = (sf.type && DIO.proj(sf.type, sf.variant)) || projOf(sf.kind);
    const sfx = sf.type ? DIO.fxOf(sf.type, sf.variant) : null; // diorama-v4 : effets du type
    const c = centroid(sf, p.t0, 1.6);
    const tc = centroid(tf, p.t0, 0.05);
    const alive = tf.spots.map((_, i) => i).filter((i) => soldiers[tf.key][i].fallT > p.t0 && !dead.some((x) => x.idx === i));
    let hi = 0;
    const launch = T(0.04 + ((pj.launchWindow ?? 0.22) * ai) / Math.max(1, shots.length - 1));
    const gap = Math.min(0.08, (0.22 * p.ms) / Math.max(1, order.length));
    const flight = Math.min(1.35, Math.max(0.55, p.ms * 0.42)) * pj.slow;
    order.forEach((isHit, i) => {
      const t0 = launch + i * gap;
      const dur = (a.repli ? flight * 0.75 : flight) * (0.9 + rng() * 0.2);
      const from = new THREE.Vector3(c.x + (rng() - 0.5) * 3, pj.y0 ?? 1.6, c.z + (rng() - 0.5) * Math.min(6, sf.width));
      let to, hit = null;
      if (isHit) {
        const y = tf.kind === "elephant" ? 2.6 : tf.role === "shock" ? 1.8 : 1.2;
        if (hi < dead.length) {
          to = spotWorld(tf, dead[hi].idx, t0 + dur, y);
          hit = { idx: dead[hi].idx };
          fall(tf, dead[hi].idx, t0 + dur);
        } else {
          const idx = alive.length ? alive[Math.floor(rng() * alive.length)] : 0;
          to = spotWorld(tf, idx, t0 + dur, y);
          hit = { idx, wound: true };
        }
        hi++;
      } else {
        // À CÔTÉ : au sol devant / derrière / sur le flanc de la cible.
        const zone = rng();
        const tcx = centroid(tf, t0 + dur, 0).x;
        const dx = zone < 0.45 ? tf.face * (2 + rng() * 5) : zone < 0.8 ? -tf.face * (4 + rng() * 6) : (rng() - 0.5) * 4;
        const dz = zone < 0.8 ? (rng() - 0.5) * Math.max(8, tf.width) : (rng() < 0.5 ? -1 : 1) * (tf.width / 2 + 2 + rng() * 4);
        to = new THREE.Vector3(tcx + dx, pj.shape === "sphere" || pj.shape === "rock" ? pj.len : 0.05, tc.z + dz);
      }
      arrowsPlan.push({ t0, dur, from, to, hit, miss: !isHit, repli: !!a.repli, arc: a.repli ? pj.arc * 0.45 : pj.arc, rz: (rng() - 0.5) * 0.3, pj });
      if (pj.dust || pj.boom) flashes.push({ t0: t0 + dur, at: to, scale: pj.boom ? 1.2 + pj.boom * 1.4 : isHit ? 1.5 : 0.9 });
      if (sfx) dioShot(sf, sfx, pj, arrowsPlan[arrowsPlan.length - 1], tf);
    });
    shotTotals.hits += nHit;
    shotTotals.misses += nMiss;
    const score = nHit + (nHit > 1 ? " touches" : " touche") + ", " + nMiss + " à côté";
    const how = a.repli ? " en reculant" : "";
    if (!firstShot.has(sf.key)) {
      firstShot.add(sf.key);
      if (sf.role === "siege") {
        const many = sf.total > 1;
        logAt(launch, (many ? "Les " + nom(a.src, a.side) + " ouvrent le feu" : (fem(a.src) ? "La " : "Le ") + nom1(a.src, a.side) + " ouvre le feu") + " — " + score + deadText(dead), iconOf(sf), true);
      } else {
        logAt(launch, "Les " + nom(a.src, a.side) + " tirent pour la première fois" + how + " — " + score + deadText(dead), iconOf(sf), true);
      }
    } else {
      const g = agg[a.side];
      g.h += nHit; g.m += nMiss; g.dead.push(...dead);
      if (!g.src.includes(sf)) g.src.push(sf);
    }
  });
  for (const side of ["A", "B"]) {
    const g = agg[side];
    if (!g.dead.length) continue; // volées sans perte : visibles, non journalisées
    logAt(T(0.5), "Tirs de l'" + ARMY[side] + " (" + g.src.map((f) => nameOf(f.id)[1]).join(", ") + ") : " + g.h + (g.h > 1 ? " touches, " : " touche, ") + g.m + " à côté" + deadText(g.dead), iconOf(g.src[0]));
  }
  // Gros gabarit qui ENCAISSE : ≥ 4 touches dans le round, aucune perte.
  for (const [tf, h] of hitsOn) {
    if (h < 4 || absorbLogged.has(tf.key) || fallenByRound[r].some((x) => x.f === tf)) continue;
    if (tf.kind !== "elephant" && tf.role !== "siege") continue;
    absorbLogged.add(tf.key);
    logAt(T(0.62), "Les " + nom(tf.id, tf.side) + " encaissent les volées — " + h + " touches, " + article(tf.id) + " ne tombe", iconOf(tf), true);
  }
  // Débordés : premier coup au contact (mêlée/choc) sur une stack de tireurs.
  for (const a of acts.filter((x) => grp(x.cause) === "choc" || x.cause === "melee")) {
    const role = roleOf(a.tgt);
    if ((role !== "shooter" && role !== "siege") || overrun.has(a.side + a.tgt)) continue;
    overrun.add(a.side + a.tgt);
    logAt(T(0.12), "Les " + nom(a.src, a.side) + " rattrapent les " + nom(a.tgt, other(a.side)) + " : les tireurs sont débordés", iconOf(formOfId(a.src, a.side)), true);
  }
  for (const a of acts.filter((x) => grp(x.cause) === "choc")) {
    const tf = formOfId(a.tgt, other(a.side));
    if (!tf) continue;
    const at = centroid(tf, d, 1.2);
    at.x = frontEdge(tf, d);
    const dead = take(kills.choc, tf);
    dead.forEach((x, j) => fall(tf, x.idx, T(0.14) + j * 0.12));
    const src = formOfId(a.src, a.side);
    if (a.cause === "choc") {
      makeBurst(T(0.08), at, "choc", src);
      logAt(T(0.08), "Charge ! Les " + nom(a.src, a.side) + " percutent les " + nom(a.tgt, tf.side) + (dead.length ? " — " + plural(dead.length, a.tgt) : ""), iconOf(src), true);
    } else {
      makeBurst(T(0.08), at, "melee", src);
      logAt(T(0.08), "Les " + nom(a.tgt, tf.side) + " tiennent le choc — la charge des " + nom(a.src, a.side) + " se brise sur les piques", iconOf(tf), true);
    }
  }
  let firstMelee = true;
  const meleeFx = new Set(); // diorama-v4 : 1 frappe de type par formation source et par round
  const meleeActs = acts.filter((x) => grp(x.cause) === "melee");
  meleeActs.forEach((a) => {
    const tf = formOfId(a.tgt, other(a.side));
    if (!tf) return;
    const icon = iconOf(formOfId(a.src, a.side));
    const sF = formOfId(a.src, a.side);
    if (firstMelee && a.cause !== "melee-tireur") {
      const at = centroid(tf, d, 1.2); at.x = frontEdge(tf, d);
      makeBurst(T(0.28), at, "melee", sF);
      firstMelee = false;
      if (sF) meleeFx.add(sF.key);
    } else if (sF && sF.type && !meleeFx.has(sF.key)) {
      meleeFx.add(sF.key);
      const at = centroid(tf, d, 1.2); at.x = frontEdge(tf, d);
      dioMelee(T(0.3), at, sF);
    }
    if (a.cause === "melee-tireur") {
      if (!shooterInMelee.has(a.side + a.src)) {
        shooterInMelee.add(a.side + a.src);
        logAt(T(0.35), "Au contact, les " + nom(a.src, a.side) + " ne tirent plus — " + (fem(a.src) ? "elles se défendent" : "ils se battent") + " mal en mêlée", icon);
      }
      return;
    }
    const dead = take(kills.melee, tf);
    dead.forEach((x, j) => fall(tf, x.idx, T(0.32 + (0.55 * j) / Math.max(1, dead.length))));
    if (!dead.length) return;
    const bs = BAND[a.src], bt = BAND[a.tgt];
    const charged = acts.some((x) => grp(x.cause) === "choc");
    const ctr = counterOf(a.src, a.tgt);
    const bracing = charged && bs && bt && bs.role === "melee" && bt.role === "shock";
    const outreach = bs && bt && bt.role !== "shooter" && bt.role !== "siege" && Math.abs((R.pos[a.side + ":" + a.src] ?? 0) - (R.pos[tf.side + ":" + a.tgt] ?? 0)) > bt.max;
    if (ctr === "anti-cavalerie") logAt(T(0.34), "Les " + nom(a.src, a.side) + " embrochent les " + nom(a.tgt, tf.side) + ", leurs armes sont faites contre les chevaux — " + plural(dead.length, a.tgt), icon, true);
    else if (outreach) logAt(T(0.34), "Les " + nom(a.src, a.side) + " frappent les premiers grâce à leurs longues armes — " + plural(dead.length, a.tgt), icon, true);
    else if (bracing) logAt(T(0.34), "Les " + nom(a.src, a.side) + " tiennent le choc — " + plural(dead.length, a.tgt), icon, true);
    else logAt(T(0.34), "Corps à corps : les " + nom(a.src, a.side) + " frappent les " + nom(a.tgt, tf.side) + (ctr ? ", avec l'avantage" : "") + " — " + plural(dead.length, a.tgt), icon);
  });
  // Pertes non attribuées (report de dégâts) : tombent aussi.
  for (const g of ["tir", "choc", "melee"]) kills[g].forEach((x, j) => fall(x.f, x.idx, T(0.6) + j * 0.15));
}
/* Garde-fou : toute perte du log non encore planifiée tombe en fin de round. */
for (let r = 0; r < ROUNDS.length; r++) {
  const ps = phases.filter((p) => p.round === r);
  const end = ps.reduce((m, p) => Math.max(m, p.t1), 0);
  const last = ps[ps.length - 1];
  for (const x of fallenByRound[r]) fall(x.f, x.idx, end - (last ? 0.1 * last.ms : 0.3));
}
/* diorama-v3 — MORTS AU SOL : chaque soldat tombé reste à l'endroit EXACT
   de sa chute (offset de sa formation à fallT), quoi que fasse ensuite sa
   troupe (avance, repli, halte) — au scrub comme au rejeu (état = f(t)). */
for (const f of built) {
  const sds = soldiers[f.key];
  for (const sd of sds) if (isFinite(sd.fallT)) { sd.dx = offsetX(f, sd.fallT); sd.dz = offsetZ(f, sd.fallT); }
  if (sds.every((sd) => isFinite(sd.fallT))) f.tEnd = Math.max(...sds.map((sd) => sd.fallT));
}
/* L2 : plus de carte « Bilan round » — le score en direct (haut droite)
   porte déjà les effectifs (une information = un endroit). */
/* Formation ANÉANTIE : au dernier soldat tombé (pertes du log). */
for (const f of built) {
  const ts = soldiers[f.key].map((x) => x.fallT);
  if (!ts.every(isFinite)) continue;
  const t = Math.max(...ts) + 0.25;
  logAt(Math.min(t, finPhase.t0 - 0.05), (f.total > 1 ? "Les " + nom(f.id, f.side) + " sont " + (fem(f.id) ? "anéanties" : "anéantis") : (fem(f.id) ? "La " : "Le ") + nom1(f.id, f.side) + " est " + (fem(f.id) ? "détruite" : "abattu")), iconOf(f), true);
}
events.sort((a, b) => a.t - b.t);

/* Point d'action (pour « Suivre l'action », opt-in). */
function actionAt(t) {
  const p = phases.find((x) => t < x.t1) || finPhase;
  const b = bursts.find((x) => x.t0 >= p.t0 && x.t0 < p.t1);
  if (b) return new THREE.Vector3(b.at.x, 1.5, b.at.z);
  const live = built.filter((f) => soldiers[f.key].some((x) => x.fallT > t));
  if (!live.length) return new THREE.Vector3(0, 1.5, 0);
  const xs = live.map((f) => frontEdge(f, t));
  return new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 1.5, 0);
}

/* ── Journal (overlay, 3 dernières cartes — L2 —, UNE par événement) ─── */
const journal = document.querySelector("[data-journal]");
const fmtT = (t) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
function journalRow(ev) {
  const row = document.createElement("div");
  row.className = "lab-j-row" + (ev.strong ? " lab-j-strong" : "");
  /* QA R1 n°15 : pas d'emplacement vide (36 px) pour les événements sans
     icône (bilans de round, verdict) — l'icône n'est ajoutée que si elle
     existe, le texte ne perd plus de largeur sur mobile. */
  if (ev.icon) {
    const icon = document.createElement("span");
    icon.className = "lab-j-icon";
    const side = ev.icon[0] === "B" ? "B" : "A";
    icon.innerHTML = glyphSvg(ev.icon.slice(2), side);
    row.append(icon);
  }
  const txt = document.createElement("span");
  txt.textContent = fmtT(ev.t) + " · " + ev.text;
  row.append(txt);
  return row;
}
let journalShown = -1;
function renderJournal(t) {
  let n = 0;
  while (n < events.length && events[n].t <= t) n++;
  if (n === journalShown) return;
  const grew = n === journalShown + 1;
  journalShown = n;
  journal.replaceChildren(...events.slice(Math.max(0, n - 3), n).map(journalRow));
  if (!grew) for (const row of journal.children) row.style.animation = "none";
}
/* Légende des types (panneau « ? ») : pictogramme + nom + effectif. */
{
  const leg = document.querySelector("[data-legend]");
  if (leg) {
    for (const f of built) {
      const row = document.createElement("div");
      row.className = "lab-leg-row";
      row.innerHTML = glyphSvg(f.kind, f.side);
      row.append(" " + f.count + " " + (f.count > 1 ? nom(f.id, f.side) : nom1(f.id, f.side)));
      leg.append(row);
    }
  }
}

/* diorama-v4b : proj.rear (tachanka, MG tournée vers l'arrière) — la
   formation fait demi-tour (0,8 s) juste avant son PREMIER tir du plan et
   reste en batterie ensuite : f(t) seulement (scrub exact). */
const REAR_TURN = 0.8;
function rearYaw(f, t) {
  const t1 = f.firstShotT;
  if (t1 == null || t <= t1 - REAR_TURN) return 0;
  const u = Math.min(1, (t - (t1 - REAR_TURN)) / REAR_TURN);
  return Math.PI * u * u * (3 - 2 * u);
}
/* ── Rendu des soldats à l'instant t ─────────────────────────────────── */
function renderSoldiers(t, movers) {
  for (const f of built) {
    // seule une formation qui bouge marche (avance OU repli : même pas)
    const walking = !!movers && movers.has(keyOf(f));
    f.walkNow = walking; // diorama-v4b : effets de marche (FXCORE.roller)
    /* diorama-v4b : recul / balancier / bras (recoil) et pas en avant (lunge), f(t) */
    const AN = FXCORE.hasAnim(f.key) ? FXCORE.anim(f.key, t) : null;
    const yawNow = f.rear ? rearYaw(f, t) : 0;
    const amp = f.kind === "elephant" ? 0.18 : f.role === "shock" || f.kind === "horsearcher" ? 0.16 : f.role === "siege" ? 0.04 : 0.12;
    const freq = f.kind === "elephant" ? 3.2 : 6.4;
    const gx = f.group.position.x, gz = f.group.position.z;
    let tint = false;
    for (let i = 0; i < f.spots.length; i++) {
      const sd = soldiers[f.key][i];
      const down = t >= sd.fallT;
      const q = Math.min(1, Math.max(0, (t - sd.fallT) / FALL_DUR));
      const e = 1 - Math.pow(1 - q, 3);
      const bob = walking && !down ? Math.abs(Math.sin(t * freq + f.spots[i].walk)) * amp : 0;
      // tombé : figé à sa position de mort (monde) → décalage local vs formation
      let dx = down ? sd.dx - gx : 0, pitch = 0;
      const dz = down ? sd.dz - gz : 0;
      if (AN && !down) { dx += f.face * (AN.dx + (AN.lunge && f.spots[i].row < AN.ranks ? AN.lunge : 0)); pitch = AN.pitch; }
      soldierMatrix(f, i, e, bob, _m, dx, dz, pitch, f.rear ? (down ? rearYaw(f, sd.fallT) : yawNow) : 0);
      for (const s of f.slots) {
        // armes : lâchées à mi-chute
        if (s.weapon && e > 0.5) s.mesh.setMatrixAt(i, _m2.compose(ZERO, _q.identity(), ZERO));
        else s.mesh.setMatrixAt(i, _m);
        if (s.camp && sd.tint !== e) s.mesh.setColorAt(i, _tint.copy(CAMP_COL[f.side]).lerp(DEAD_COL[f.side], e));
      }
      if (sd.tint !== e) { sd.tint = e; tint = true; }
      // ombre au sol : suit le corps (figée avec lui)
      if (down || sd.shadowShift) {
        const sp = f.spots[i];
        _q.setFromAxisAngle(AX_Y, sp.ry);
        f.shadows.setMatrixAt(i, _m.compose(_v.set(sp.x + dx, 0.02, sp.z + dz), _q, f.shadowScale));
        sd.shadowShift = down;
        f.shadows.instanceMatrix.needsUpdate = true;
      }
    }
    for (const s of f.slots) {
      s.mesh.instanceMatrix.needsUpdate = true;
      if (tint && s.camp) s.mesh.instanceColor.needsUpdate = true;
    }
  }
}
const _m2 = new THREE.Matrix4(), _tint = new THREE.Color();

/* Barres de vie : se vident en 300 ms (tween déterministe en t). */
const barShown = new Map();
function renderBars(t) {
  for (const f of built) {
    let v = 0;
    for (const sd of soldiers[f.key]) v += 1 - Math.min(1, Math.max(0, (t - sd.fallT) / BAR_TWEEN));
    v = Math.round(v * 10) / 10;
    if (barShown.get(f) === v) continue;
    barShown.set(f, v);
    f.draw(v, f.total);
    f.tex.needsUpdate = true;
  }
}

/* Projectiles (diorama-v3) : QUATRE InstancedMesh par FORME — trait
   (flèche, carreau, traceur, fusée-flèche), sphère (boulet, grenade),
   pierre (bloc irrégulier qui tourne), ogive (obus, roquette) — couleur par
   instance (ambre = tir en repli). Ratés : flèches/carreaux plantés
   MISS_STAY s ; boulets (après rebond) et pierres restent au sol. */
const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 4);
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
const shellGeo = merge([cyl(1, 1, 0.62, 0, -0.12, 0, 0, 0, 0, 8), part(new THREE.ConeGeometry(1, 0.42, 8), 0, 0.4, 0)]); // ogive : axe +y, longueur 1
const projMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const PMESH = {};
/* diorama-v4 : + pellet (sphère 6 segments) et tracer (trait additif). */
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
for (const [shape, geo] of [["shaft", shaftGeo], ["sphere", sphereGeo], ["rock", rockGeo], ["shell", shellGeo], ["pellet", new THREE.SphereGeometry(1, 6, 4)], ["tracer", shaftGeo]]) {
  const n = arrowsPlan.filter((a) => a.pj.shape === shape).length;
  const mesh = new THREE.InstancedMesh(geo, shape === "tracer" ? tracerMat : projMat, Math.max(1, n));
  mesh.setColorAt(0, new THREE.Color(0xffffff));
  mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false;
  scene.add(mesh);
  PMESH[shape] = mesh;
}
const _col = new THREE.Color(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _sc = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), Y_UP = new THREE.Vector3(0, 1, 0);
const BOUNCE_DUR = 0.55, TRAIL_LIFE = 1.6, TRAIL_STEP = 0.03;
/* Impacts : explosions (obus, roquettes), poussière (boulets, pierres). */
const booms = [], dusts = [], quakes = [];
arrowsPlan.forEach((a, ai) => {
  const pj = a.pj;
  a.ai = ai;
  a.hdir = new THREE.Vector3(a.to.x - a.from.x, 0, a.to.z - a.from.z).normalize();
  const tImp = a.t0 + a.dur;
  // boulet qui manque : RICOCHET vers l'avant puis repos au sol
  if (pj.bounce && a.miss) a.bTo = a.to.clone().addScaledVector(a.hdir, (3 + 4 * hrand(ai, 1)) * pj.bounce);
  const rest = a.bTo || a.to;
  if (pj.shape === "shaft" || pj.shape === "tracer" || pj.shape === "none") {
    _qa.setFromEuler(new THREE.Euler(Math.PI / 2 - 0.08, 0, a.rz));
    a.groundM = new THREE.Matrix4().compose(rest, _qa, _sc.set(pj.thick, pj.len, pj.thick));
  } else {
    if (pj.shape === "rock") a.spinAxis = new THREE.Vector3(hrand(ai, 2) - 0.5, hrand(ai, 3) - 0.5, hrand(ai, 4) - 0.5).normalize();
    a.rockSc = new THREE.Vector3(1, 0.75 + 0.3 * hrand(ai, 5), 0.85 + 0.3 * hrand(ai, 6));
    _qa.setFromAxisAngle(a.spinAxis || Y_UP, (pj.spin || 0) * a.dur);
    a.groundM = new THREE.Matrix4().compose(rest, _qa, _sc.copy(pj.shape === "rock" ? a.rockSc : ONE).multiplyScalar(pj.len));
  }
  const ground = new THREE.Vector3(a.to.x, 0.05, a.to.z);
  if (pj.boom) {
    booms.push({ t: tImp, at: ground, boom: pj.boom, crater: pj.crater, i: ai });
    if (pj.boom >= 1.5) quakes.push({ t: tImp, amp: 2.4, ms: 300 }); // Grosse Bertha : la terre tremble
  }
  if (pj.dust) {
    dusts.push({ t: tImp, at: ground, size: pj.dust, i: ai });
    if (a.bTo) dusts.push({ t: tImp + BOUNCE_DUR, at: new THREE.Vector3(a.bTo.x, 0.05, a.bTo.z), size: pj.dust * 0.6, i: ai + 7919 });
  }
  a.visible = false;
});
FXCORE.flush(booms, quakes); // diorama-v4 : boom / cratère / tremblement des types
booms.sort((x, y) => x.t - y.t);
/* Position sur la trajectoire (q ∈ [0, 1]) : cloche (arc), roquette qui
   ondule légèrement ; et direction (orientation des traits et ogives). */
const _dive = new THREE.Vector3();
function trajAt(a, q, out) {
  out.copy(a.from).lerp(a.to, q);
  /* diorama-v4b : proj.dive (mortier lourd) — l'avance horizontale ralentit en
     fin de vol : l'obus arrive au-dessus de la cible puis PIQUE presque à la
     verticale. Même départ, même arrivée, même durée (calendrier inchangé). */
  if (a.pj.dive) { const h = 1 - Math.pow(1 - q, 1 + 4 * a.pj.dive); out.x = a.from.x + (a.to.x - a.from.x) * h; out.z = a.from.z + (a.to.z - a.from.z) * h; }
  out.y += Math.sin(Math.PI * q) * a.arc;
  if (a.pj.wobble) { const w = Math.sin(q * 11 + a.ai) * a.pj.wobble * 4 * q * (1 - q); out.x += -a.hdir.z * w; out.z += a.hdir.x * w; }
  return out;
}
function renderArrows(t) {
  const n = { shaft: 0, sphere: 0, rock: 0, shell: 0, pellet: 0, tracer: 0 };
  for (const a of arrowsPlan) {
    if (a.pj.shape === "none") continue;
    const q = (t - a.t0) / a.dur;
    const pj = a.pj;
    a.visible = false;
    if (q < 0) continue;
    const bouncing = a.bTo && q >= 1 && t < a.t0 + a.dur + BOUNCE_DUR;
    const keep = pj.shape === "sphere" || pj.shape === "rock" || pj.shape === "pellet"; // boulets et pierres restent au sol
    if (q >= 1 && !bouncing && (a.hit || !pj.stay || (!keep && t - a.t0 - a.dur > MISS_STAY))) continue;
    a.visible = true;
    const mesh = PMESH[pj.shape];
    const k = n[pj.shape]++;
    if (bouncing) {
      const s = (t - a.t0 - a.dur) / BOUNCE_DUR;
      _p.copy(a.to).lerp(a.bTo, 1 - (1 - s) * (1 - s));
      _p.y = pj.len + Math.sin(Math.PI * s) * 0.9 * pj.bounce;
      mesh.setMatrixAt(k, _m.compose(_p, _qa.identity(), _sc.setScalar(pj.len)));
    } else if (q >= 1) mesh.setMatrixAt(k, a.groundM);
    else {
      trajAt(a, q, _p);
      if (pj.shape === "shaft" || pj.shape === "shell" || pj.shape === "tracer") {
        if (pj.dive) { const q2 = Math.min(1, q + 0.01); trajAt(a, q2, _d).sub(trajAt(a, q2 - 0.01, _dive)); } // tangente réelle (piqué)
        else { _d.copy(a.to).sub(a.from); _d.y += Math.cos(Math.PI * q) * a.arc * Math.PI; }
        _qb.setFromUnitVectors(Y_UP, _d.normalize());
        mesh.setMatrixAt(k, _m.compose(_p, _qb, _sc.set(pj.thick, pj.len, pj.thick)));
      } else if (pj.shape === "rock") {
        _qb.setFromAxisAngle(a.spinAxis, pj.spin * (t - a.t0)); // la pierre TOURNE en vol
        mesh.setMatrixAt(k, _m.compose(_p, _qb, _sc.copy(a.rockSc).multiplyScalar(pj.len)));
      } else mesh.setMatrixAt(k, _m.compose(_p, _qa.identity(), _sc.setScalar(pj.len)));
    }
    mesh.setColorAt(k, _col.setHex(a.repli ? REPLI_COLOR : pj.color));
  }
  for (const shape in PMESH) {
    const mesh = PMESH[shape];
    mesh.count = n[shape];
    mesh.visible = n[shape] > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  renderFx(t);
}

/* ── Fumée, feu, terre (diorama-v3) : UN nuage de points à taille et
   opacité par point (un seul draw call), état = f(t) (aléa haché, aucun
   RNG) : traînées des obus/roquettes, boule de feu + gerbe de terre +
   fumée montante aux explosions, poussière des boulets/pierres. ── */
const FX_N = 9000; // diorama-v4 : + primitives des types
const fxGeo = new THREE.BufferGeometry();
const fxPos = new Float32Array(FX_N * 3), fxCol = new Float32Array(FX_N * 3), fxA = new Float32Array(FX_N), fxS = new Float32Array(FX_N);
fxGeo.setAttribute("position", new THREE.BufferAttribute(fxPos, 3));
fxGeo.setAttribute("fxColor", new THREE.BufferAttribute(fxCol, 3));
fxGeo.setAttribute("fxAlpha", new THREE.BufferAttribute(fxA, 1));
fxGeo.setAttribute("fxSize", new THREE.BufferAttribute(fxS, 1));
const fxMat = new THREE.ShaderMaterial({
  uniforms: { uScale: { value: 400 } },
  vertexShader: [
    "attribute vec3 fxColor; attribute float fxAlpha; attribute float fxSize;",
    "uniform float uScale; varying vec3 vColor; varying float vAlpha;",
    "void main() { vColor = fxColor; vAlpha = fxAlpha;",
    "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
    "  gl_PointSize = min(320.0, fxSize * uScale / max(0.1, -mv.z));",
    "  gl_Position = projectionMatrix * mv; }",
  ].join("\n"),
  fragmentShader: [
    "varying vec3 vColor; varying float vAlpha;",
    "void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;",
    "  gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.12, d));",
    "#include <colorspace_fragment>",
    "}",
  ].join("\n"),
  transparent: true, depthWrite: false,
});
const fxPts = new THREE.Points(fxGeo, fxMat);
fxPts.frustumCulled = false;
fxPts.renderOrder = 2;
scene.add(fxPts);
const FX = {
  smoke: new THREE.Color("#8b96a5"), smokeDark: new THREE.Color(0x30343b), fire: new THREE.Color("#fbbf24"), fire2: new THREE.Color("#f59e0b"),
  earth: new THREE.Color(0x5c4430), dust: new THREE.Color(0x6b5335).lerp(new THREE.Color("#8b96a5"), 0.4),
};
let fxN = 0;
const _fc = new THREE.Color(), _fv = new THREE.Vector3(), _bufSize = new THREE.Vector2();
function fx(x, y, z, col, alpha, size) {
  if (fxN >= FX_N || alpha <= 0.01) return;
  fxPos[fxN * 3] = x; fxPos[fxN * 3 + 1] = y; fxPos[fxN * 3 + 2] = z;
  fxCol[fxN * 3] = col.r; fxCol[fxN * 3 + 1] = col.g; fxCol[fxN * 3 + 2] = col.b;
  fxA[fxN] = alpha; fxS[fxN] = size; fxN++;
}
/* Cratères : disques sombres (fond #0b0f15 en opacité) posés à l'impact,
   jamais nettoyés — matrices fixées une fois, seul le compte varie. */
const craterMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0f15, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), Math.max(1, booms.length));
booms.forEach((b, k) => {
  const r = b.crater * (0.85 + 0.3 * hrand(b.i, 9));
  craterMesh.setMatrixAt(k, _m.compose(_fv.set(b.at.x, 0.03, b.at.z), _qa.setFromAxisAngle(Y_UP, hrand(b.i, 10) * Math.PI), _sc.set(r, 1, r * (0.75 + 0.25 * hrand(b.i, 11)))));
});
craterMesh.count = 0; craterMesh.visible = false; craterMesh.frustumCulled = false;
scene.add(craterMesh);
function renderFx(t) {
  fxN = 0;
  // 1) traînées (obus : fumée ; roquettes : feu puis fumée)
  for (const a of arrowsPlan) {
    const pj = a.pj;
    if (!pj.trail) continue;
    const tImp = a.t0 + a.dur;
    if (t < a.t0 || t > tImp + TRAIL_LIFE) continue;
    const fire = pj.trail === "fire", w = Math.max(0.35, pj.shape === "shell" ? pj.thick * 5 : 0.35);
    for (let tk = Math.ceil(Math.max(a.t0, t - TRAIL_LIFE) / TRAIL_STEP) * TRAIL_STEP; tk <= Math.min(t, tImp); tk += TRAIL_STEP) {
      const age = t - tk, j = Math.round(tk / TRAIL_STEP);
      trajAt(a, (tk - a.t0) / a.dur, _fv);
      const sp = 0.12 + age * 0.5;
      _fv.x += (hrand(a.ai, j) - 0.5) * sp; _fv.y += age * 0.35 + (hrand(a.ai, j + 1) - 0.5) * sp; _fv.z += (hrand(a.ai, j + 2) - 0.5) * sp;
      if (fire && age < 0.14) fx(_fv.x, _fv.y, _fv.z, age < 0.06 ? FX.fire : FX.fire2, 0.95, w * 0.9);
      else fx(_fv.x, _fv.y, _fv.z, _fc.copy(FX.smoke).lerp(FX.smokeDark, 0.35 * hrand(a.ai, j + 3)), 0.55 * (1 - age / TRAIL_LIFE), w * (1.3 + age * 2.6));
    }
  }
  // 2) explosions : boule de feu, gerbe de terre, fumée qui monte
  let nCrater = 0;
  for (const b of booms) {
    const s = t - b.t;
    if (s < 0) break;
    nCrater++;
    if (s > 3.4) continue;
    const B = b.boom;
    if (s < 0.55) for (let k = 0; k < 9; k++) {
      const r = (0.35 + s * 2.6) * B;
      fx(b.at.x + (hrand(b.i, k) - 0.5) * r, 0.5 * B + s * 1.6 * B + hrand(b.i, k + 20) * r * 0.6, b.at.z + (hrand(b.i, k + 40) - 0.5) * r,
        k % 3 ? FX.fire : FX.fire2, 1 - s / 0.55, B * (1.3 + s * 5));
    }
    if (s < 1.2) for (let k = 0; k < 16; k++) {
      const vx = (hrand(b.i, k + 60) - 0.5) * 9 * B, vz = (hrand(b.i, k + 80) - 0.5) * 9 * B, vy = (5 + 5 * hrand(b.i, k + 100)) * Math.sqrt(B);
      fx(b.at.x + vx * s, Math.max(0.06, vy * s - 9.8 * s * s), b.at.z + vz * s, FX.earth, 1 - s / 1.2, 0.18 + 0.16 * B);
    }
    for (let k = 0; k < 12; k++) {
      const r = (0.5 + s * 0.9) * B;
      const a0 = Math.min(1, s / 0.18) * (1 - s / 3.4);
      fx(b.at.x + (hrand(b.i, k + 120) - 0.5) * r * 2, 0.6 * B + s * (0.7 + 0.8 * hrand(b.i, k + 140)) * B, b.at.z + (hrand(b.i, k + 160) - 0.5) * r * 2,
        _fc.copy(FX.smoke).lerp(FX.smokeDark, 0.5 * hrand(b.i, k + 180)), 0.6 * a0, B * (1.5 + s * 1.7));
    }
  }
  craterMesh.count = nCrater;
  craterMesh.visible = nCrater > 0;
  // 3) poussière sèche (boulets, pierres, rebonds)
  for (const d of dusts) {
    const s = t - d.t;
    if (s < 0 || s > 1.3) continue;
    for (let k = 0; k < 8; k++) {
      const r = (0.3 + s * 1.4) * d.size;
      fx(d.at.x + (hrand(d.i, k + 200) - 0.5) * r * 2, 0.15 + s * 0.7 * d.size * hrand(d.i, k + 220), d.at.z + (hrand(d.i, k + 240) - 0.5) * r * 2, FX.dust, 0.55 * (1 - s / 1.3), d.size * (0.6 + s * 1.5));
    }
  }
  FXCORE.render(t); // diorama-v4 : seul point d'appel par image
  fxGeo.setDrawRange(0, fxN);
  fxPts.visible = fxN > 0;
  for (const k of ["position", "fxColor", "fxAlpha", "fxSize"]) fxGeo.attributes[k].needsUpdate = true;
  renderer.getDrawingBufferSize(_bufSize);
  fxMat.uniforms.uScale.value = _bufSize.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

/* Éclats (particules analytiques, 3 gerbes simultanées max) + onde de choc. */
const PART_N = 120; // max (choc) ; mêlée ordinaire : 36
const PART_LIFE = 0.7;
const partPool = [0, 1, 2].map(() => {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(PART_N * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffe9a6, size: 0.55, transparent: true, opacity: 0, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.visible = false;
  pts.frustumCulled = false;
  scene.add(pts);
  return { geo, pos, mat, pts };
});
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
const ringGeo = new THREE.RingGeometry(0.85, 1.25, 48);
ringGeo.rotateX(-Math.PI / 2);
const shockRing = new THREE.Mesh(ringGeo, ringMat);
shockRing.visible = false;
scene.add(shockRing);
const RING_LIFE = 0.8;
function renderParticles(t) {
  const life = (x) => (x.ring ? PART_LIFE * 1.4 : PART_LIFE);
  const rb = bursts.find((x) => x.ring && t >= x.t0 && t < x.t0 + RING_LIFE);
  if (rb) {
    const q = (t - rb.t0) / RING_LIFE;
    shockRing.position.set(rb.at.x, 0.06, rb.at.z);
    const sc = 1 + 9 * (1 - Math.pow(1 - q, 3));
    shockRing.scale.set(sc, 1, sc);
    ringMat.opacity = 0.75 * (1 - q);
    shockRing.visible = true;
  } else shockRing.visible = false;
  const active = bursts.filter((x) => t >= x.t0 && t < x.t0 + life(x)).slice(-partPool.length);
  partPool.forEach((P, k) => {
    const b = active[k];
    if (!b) { P.pts.visible = false; return; }
    const s = t - b.t0;
    P.geo.setDrawRange(0, b.n);
    P.mat.size = b.size;
    P.mat.color.setHex(b.color);
    for (let i = 0; i < b.n; i++) {
      P.pos[i * 3] = b.at.x + b.jit[i][0] + b.vel[i].x * s;
      P.pos[i * 3 + 1] = Math.max(0.05, b.at.y + 0.4 + b.vel[i].y * s - 11 * s * s);
      P.pos[i * 3 + 2] = b.at.z + b.jit[i][1] + b.vel[i].z * s;
    }
    P.geo.attributes.position.needsUpdate = true;
    P.mat.opacity = Math.max(0, 1 - s / life(b));
    P.pts.visible = true;
  });
}
/* Flash : disque à dégradé radial — 4 simultanés max (impacts récents). */
const flashTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,250,235,1)");
  grd.addColorStop(0.35, "rgba(255,226,160,.75)");
  grd.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const flashPool = [0, 1, 2, 3, 4, 5].map(() => { // diorama-v3 : 6 (explosions en salve)
  const mat = new THREE.SpriteMaterial({ map: flashTex, color: 0xfff2c8, transparent: true, opacity: 0, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.visible = false;
  scene.add(s);
  return { s, mat };
});
const FLASH_LIFE = 0.35;
const allFlashes = flashes.concat(arrowsPlan.filter((a) => a.hit && !a.hit.wound).map((a) => ({ t0: a.t0 + a.dur, at: a.to, scale: 0.5 }))).sort((a, b) => a.t0 - b.t0);
function renderFlash(t) {
  const live = [];
  for (const x of allFlashes) { if (x.t0 > t) break; if (t < x.t0 + FLASH_LIFE) live.push(x); }
  const show = live.slice(-flashPool.length);
  flashPool.forEach((F, k) => {
    const f = show[k];
    if (!f) { F.s.visible = false; return; }
    F.s.position.set(f.at.x, f.at.y + 0.8, f.at.z);
    F.s.scale.set(2.4 * f.scale, 2.4 * f.scale, 1);
    F.mat.opacity = 1 - (t - f.t0) / FLASH_LIFE;
    F.s.visible = true;
  });
}

/* ── Compteurs / statut / bandeau ─────────────────────────────────────── */
const countA = DUEL.armyA.reduce((s, u) => s + u.count, 0);
const countB = DUEL.armyB.reduce((s, u) => s + u.count, 0);
const counterA = document.querySelector("[data-count-a]");
const counterB = document.querySelector("[data-count-b]");
const status = document.querySelector("[data-status]");
const banner = document.querySelector("[data-banner]");
const bannerText = banner.querySelector("span");
bannerText.textContent = VERDICT;
/* L2 : SCORE EN DIRECT — une barre d'effectif par armée (soldats debout
   / effectif de départ) + le nombre ; c'est le seul endroit des effectifs
   de camp (la carte « Bilan round » du journal a disparu). */
const scoreBarA = document.querySelector("[data-score-bar-a]");
const scoreBarB = document.querySelector("[data-score-bar-b]");
let lastCounters = "";
const setCounters = (a, b) => {
  const key = a + "/" + b;
  if (key === lastCounters) return;
  lastCounters = key;
  counterA.textContent = String(a);
  counterB.textContent = String(b);
  scoreBarA.style.width = ((100 * a) / Math.max(1, countA)).toFixed(1) + "%";
  scoreBarB.style.width = ((100 * b) / Math.max(1, countB)).toFixed(1) + "%";
};
setCounters(countA, countB);
let lastStatus = "";
function renderStatus(t) {
  const p = phases.find((x) => t < x.t1) || finPhase;
  /* L2 : une ligne EN PHRASES ; règles et n° de bataille restent dans le
     composeur et le lien de partage (QA R1 n°22 : plus de troncature). */
  if (p.label !== lastStatus) {
    lastStatus = p.label;
    status.textContent = p.label;
  }
}
function renderVictory(t) {
  const won = t >= finPhase.t0;
  if (won !== banner.hasAttribute("open")) {
    if (won) banner.setAttribute("open", ""); else banner.removeAttribute("open");
  }
  for (const f of built) {
    const alive = soldiers[f.key].some((x) => x.fallT === Infinity);
    const k = won && alive ? Math.min(1, (t - finPhase.t0) / 1.2) : 0;
    f.sprite.position.y = f.k.flag + (1 - Math.pow(1 - k, 3)) * 0.8;
  }
}

/* Rendu complet de l'état à t (utilisé à chaque frame ET au scrub). */
function renderAt(t) {
  const d = distAt(t);
  setFronts(d);
  const p = phases.find((x) => t < x.t1);
  renderSoldiers(t, p && p.t === "close" ? p.movers : null);
  renderBars(t);
  renderArrows(t);
  renderParticles(t);
  renderFlash(t);
  renderJournal(t);
  renderStatus(t);
  renderVictory(t);
  labRender(t);
  renderArcs(d);
  const s = standingAt(t);
  setCounters(s.a, s.b);
}

/* ── CAMÉRA orbitale libre (souris + tactile + clavier, inertie douce) ── */
const home = { theta: 0.62, phi: 0.8, radius: 104, target: new THREE.Vector3(-6, 2, 2) };
const cloneView = (v) => ({ theta: v.theta, phi: v.phi, radius: v.radius, target: v.target.clone() });
const orb = cloneView(home);   // vue affichée
const goal = cloneView(home);  // vue visée (gestes) — orb la rejoint en douceur
let velTheta = 0, velPhi = 0;
let followAction = false; // OPT-IN : seul le bouton l'active
let recentring = null; // {t0, from}
let shake = null;
const clampPhi = (p) => Math.min(1.35, Math.max(0.22, p));
/* QA R1 n°12 : le cadrage auto peut reculer jusqu'à 300 (réserve HUD) —
   l'utilisateur garde la même marge de zoom. */
const clampRadius = (r) => Math.min(300, Math.max(10, r));
const LIM_X = TERRAIN_W / 2 - 10, LIM_Z = TERRAIN_D / 2 - 10;
function clampTarget(v) {
  v.x = Math.max(-LIM_X, Math.min(LIM_X, v.x));
  v.z = Math.max(-LIM_Z, Math.min(LIM_Z, v.z));
  v.y = Math.max(0.5, Math.min(30, v.y));
  return v;
}
const keys = new Set();
const groundRight = (th) => new THREE.Vector3(Math.cos(th), 0, -Math.sin(th));
const groundFwd = (th) => new THREE.Vector3(-Math.sin(th), 0, -Math.cos(th));

function applyCamera(dt, t) {
  if (recentring) {
    const q = Math.min(1, (performance.now() - recentring.t0) / 600);
    const e = 1 - Math.pow(1 - q, 3);
    const a = recentring.from;
    orb.theta = a.theta + (home.theta - a.theta) * e;
    orb.phi = a.phi + (home.phi - a.phi) * e;
    orb.radius = a.radius + (home.radius - a.radius) * e;
    orb.target.lerpVectors(a.target, home.target, e);
    Object.assign(goal, cloneView(orb));
    if (q >= 1) recentring = null;
  } else {
    // fling de rotation (inertie)
    goal.theta += velTheta * dt;
    goal.phi = clampPhi(goal.phi + velPhi * dt);
    const decay = Math.pow(0.02, dt);
    velTheta *= decay; velPhi *= decay;
    // clavier : déplacement continu (vitesse ∝ distance)
    if (keys.size) {
      const sp = goal.radius * 0.55 * dt;
      const r = groundRight(goal.theta), f = groundFwd(goal.theta);
      if (keys.has("KeyA") || keys.has("ArrowLeft")) goal.target.addScaledVector(r, -sp);
      if (keys.has("KeyD") || keys.has("ArrowRight")) goal.target.addScaledVector(r, sp);
      if (keys.has("KeyW") || keys.has("ArrowUp")) goal.target.addScaledVector(f, sp);
      if (keys.has("KeyS") || keys.has("ArrowDown")) goal.target.addScaledVector(f, -sp);
      if (keys.has("KeyE") || keys.has("PageUp")) goal.target.y += sp * 0.6;
      if (keys.has("KeyQ") || keys.has("PageDown")) goal.target.y -= sp * 0.6;
    }
    if (followAction) goal.target.lerp(actionAt(t), Math.min(1, dt * 1.5));
    clampTarget(goal.target);
    const k = 1 - Math.exp(-dt * 9);
    orb.theta += (goal.theta - orb.theta) * k;
    orb.phi += (goal.phi - orb.phi) * k;
    orb.radius += (goal.radius - orb.radius) * k;
    orb.target.lerp(goal.target, k);
  }
  const sp = Math.sin(orb.phi), cp = Math.cos(orb.phi);
  camera.position.set(Math.sin(orb.theta) * sp, cp, Math.cos(orb.theta) * sp).multiplyScalar(orb.radius).add(orb.target);
  camera.position.y = Math.max(2.2, camera.position.y); // jamais sous le sol
  camera.lookAt(orb.target);
  if (shake) {
    const q = (performance.now() - shake.t0) / shake.dur;
    if (q >= 1) shake = null;
    else {
      const amp = shake.amp * (1 - q) * (1 - q);
      camera.position.x += Math.sin(performance.now() * 0.09) * amp;
      camera.position.y += Math.sin(performance.now() * 0.13) * amp * 0.7;
    }
  }
}
window.camShake = (amp, dur) => { if (motionOff()) return; shake = { t0: performance.now(), amp: amp || 3.4, dur: dur || 200 }; };

const dom = renderer.domElement;
let btnFollow = null;
function syncFollowBtn() {
  if (!btnFollow) return;
  btnFollow.setAttribute("aria-pressed", String(followAction));
  btnFollow.classList.toggle("lab-on", followAction);
}
/* Tout geste caméra : le suivi s'arrête IMMÉDIATEMENT et ne revient
   jamais seul (seul le bouton le réactive) ; le recentrage est annulé. */
let camTouched = false; // un geste caméra fige la vue : le recadrage auto ne l'écrase plus
const userGesture = () => {
  camTouched = true;
  if (followAction) { followAction = false; syncFollowBtn(); }
  if (recentring) { recentring = null; Object.assign(goal, cloneView(orb)); }
};
const ray = new THREE.Raycaster();
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/* Zoom vers un point écran : homothétie centrée sur le point du sol visé
   (le point sous le curseur reste sous le curseur). */
function zoomAt(clientX, clientY, factor) {
  const before = goal.radius;
  goal.radius = clampRadius(goal.radius * factor);
  const s = goal.radius / before;
  if (s === 1) return;
  const rect = dom.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1)), camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(GROUND, hit)) return;
  hit.x = Math.max(-LIM_X, Math.min(LIM_X, hit.x));
  hit.z = Math.max(-LIM_Z, Math.min(LIM_Z, hit.z));
  goal.target.sub(hit).multiplyScalar(s).add(hit);
  clampTarget(goal.target);
}
function panBy(dx, dy) {
  const scale = goal.radius * 0.0016;
  goal.target.addScaledVector(groundRight(goal.theta), -dx * scale).addScaledVector(groundFwd(goal.theta), dy * scale);
  clampTarget(goal.target);
}

let drag = null;
dom.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") return; // tactile géré à part
  userGesture();
  velTheta = velPhi = 0;
  drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.button === 1 || e.shiftKey, tm: performance.now(), vx: 0, vy: 0 };
  dom.setPointerCapture(e.pointerId);
});
dom.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const now = performance.now();
  const el = Math.max(8, now - drag.tm);
  drag.x = e.clientX; drag.y = e.clientY; drag.tm = now;
  if (drag.pan) panBy(dx, dy);
  else {
    goal.theta -= dx * 0.0034;
    goal.phi = clampPhi(goal.phi - dy * 0.0032);
    drag.vx = (-dx * 0.0034) / (el / 1000);
    drag.vy = (-dy * 0.0032) / (el / 1000);
  }
});
dom.addEventListener("pointerup", () => {
  if (drag && !drag.pan && performance.now() - drag.tm < 90) {
    velTheta = Math.max(-3, Math.min(3, drag.vx * 0.35));
    velPhi = Math.max(-2, Math.min(2, drag.vy * 0.35));
  }
  drag = null;
});
dom.addEventListener("contextmenu", (e) => e.preventDefault());
dom.addEventListener("wheel", (e) => {
  e.preventDefault();
  userGesture();
  zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0011));
}, { passive: false });

/* Clavier (touches PHYSIQUES via e.code : WASD QWERTY = ZQSD AZERTY) ;
   E monte, A (AZERTY) / Q (QWERTY) descend ; flèches ; PageUp/PageDown. */
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "PageUp", "PageDown"]); // ←/→ : scrub (raccourcis du labo)
window.addEventListener("keydown", (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!MOVE_KEYS.has(e.code)) return;
  e.preventDefault();
  userGesture();
  keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

/* Tactile : 1 doigt = tourner ; 2 doigts = pincer (zoom vers les doigts) + déplacer. */
let touch = null;
dom.addEventListener("touchstart", (e) => {
  userGesture();
  if (e.touches.length === 1) {
    touch = { mode: "rot", x: e.touches[0].clientX, y: e.touches[0].clientY };
  } else if (e.touches.length >= 2) {
    const [a, b] = e.touches;
    touch = { mode: "pan", x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  }
}, { passive: true });
dom.addEventListener("touchmove", (e) => {
  if (!touch) return;
  e.preventDefault();
  if (touch.mode === "rot" && e.touches.length === 1) {
    const t = e.touches[0];
    goal.theta -= (t.clientX - touch.x) * 0.0034;
    goal.phi = clampPhi(goal.phi - (t.clientY - touch.y) * 0.0032);
    touch.x = t.clientX; touch.y = t.clientY;
  } else if (touch.mode === "pan" && e.touches.length >= 2) {
    const [a, b] = e.touches;
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
    panBy(cx - touch.x, cy - touch.y);
    zoomAt(cx, cy, touch.d / Math.max(1, d));
    touch.d = d; touch.x = cx; touch.y = cy;
  }
}, { passive: false });
dom.addEventListener("touchend", (e) => { touch = e.touches.length ? null : null; });

/* ═══ SURVOL D'UNE FORMATION → BANDE DE PORTÉE DU TYPE (log v3) ═══
   Arc discret au sol, orienté vers l'ennemi depuis le bord avant de la
   formation : trait plein = portée MAX, tireté = portée MIN (zone où le
   type ne tire plus), voile très léger entre les deux ; v4 : ZONE DE
   FIABILITÉ [relLo, relHi] = deux arcs en pointillé fin + voile un peu
   plus dense. Échelle = celle
   des distances du log (même KW que l'approche). Désactivé en
   reduced-motion (spec). */
const ARC_SPAN = 0.62; // demi-ouverture (rad)
const CONTACT_W = 0;   // v4 : le bord avant EST la position du log
const arcOf = new Map();
function arcLine(radius, dashed, color, opacity, dash = [1.2, 0.9]) {
  const pts = [];
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const a = -ARC_SPAN + (2 * ARC_SPAN * i) / N;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.08, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: dash[0], gapSize: dash[1], depthWrite: false })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const line = new THREE.Line(geo, mat);
  if (dashed) line.computeLineDistances();
  return line;
}
if (!motionOff() && DUEL.bands) {
  for (const f of built) {
    const band = DUEL.bands[f.id];
    if (!band) continue;
    const g = new THREE.Group();
    const col = new THREE.Color(CAMP[f.side]).lerp(new THREE.Color(0xffffff), 0.45);
    const rMax = CONTACT_W + (band.max / 1000) * KW;
    const rMin = band.min > 0 ? CONTACT_W + (band.min / 1000) * KW : 0;
    const veil = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.5, rMin), rMax, 64, 1, -ARC_SPAN, 2 * ARC_SPAN),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide }),
    );
    veil.rotation.x = Math.PI / 2; // anneau posé au sol (même sens d'angle que les lignes)
    veil.position.y = 0.05;
    g.add(veil, arcLine(rMax, false, col, 0.7));
    if (rMin > 0) g.add(arcLine(rMin, true, col, 0.55));
    const rel = band.relHi > band.relLo && (band.role === "shooter" || band.role === "siege");
    if (rel) {
      const rLo = CONTACT_W + (band.relLo / 1000) * KW, rHi = CONTACT_W + (band.relHi / 1000) * KW;
      const relVeil = new THREE.Mesh(
        new THREE.RingGeometry(rLo, rHi, 64, 1, -ARC_SPAN * 0.8, 2 * ARC_SPAN * 0.8),
        new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide }),
      );
      relVeil.rotation.x = Math.PI / 2;
      relVeil.position.y = 0.055;
      g.add(relVeil, arcLine(rLo, true, 0xffe3a0, 0.5, [0.25, 0.6]), arcLine(rHi, true, 0xffe3a0, 0.5, [0.25, 0.6]));
    }
    g.rotation.y = f.side === "A" ? 0 : Math.PI; // ouvert vers l'ennemi
    g.visible = false;
    scene.add(g);
    /* L2 : infobulle en mots (valeurs brutes : fiche › Détails techniques). */
    const role = { melee: "infanterie", shock: "cavalerie de choc", shooter: "tireurs", siege: "engin de siège" }[band.role] || band.role;
    const range = band.min > 0 || band.role === "shooter" || band.role === "siege" ? "portée " + reachWord(band.max) : "au contact";
    arcOf.set(f, { g, text: cap(nom(f.id, f.side)) + " · " + role + " · " + range });
  }
}
let hovered = null;
let selected = null; // formation inspectée (clic / tap)
const tip = document.querySelector("[data-tip]");
function renderArcs(d) {
  for (const [f, a] of arcOf) {
    a.g.visible = (f === hovered || f === selected) && soldiers[f.key].some((x) => x.fallT > simT);
    if (!a.g.visible) continue;
    a.g.position.set(frontEdge(f, d), 0, centroid(f, d, 0).z);
  }
}
/* Survol par EMPRISE AU SOL : rayon → plan y = 0,8 ; la formation dont
   le rectangle de soldats debout (+ marge) contient le point est visée. */
const PICK_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
function pickFormation(clientX, clientY) {
  const rect = dom.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1)), camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(PICK_PLANE, hit)) return null;
  const d = distAt(simT);
  let best = null, bestD = Infinity;
  for (const f of built) {
    const up = f.spots.filter((_, i) => soldiers[f.key][i].fallT > simT);
    if (!up.length) continue;
    const ox = offsetX(f, d), oz = offsetZ(f, d), M = 1.6;
    const x0 = Math.min(...up.map((s) => s.x)) + ox - M, x1 = Math.max(...up.map((s) => s.x)) + ox + M;
    const z0 = Math.min(...up.map((s) => s.z)) + oz - M, z1 = Math.max(...up.map((s) => s.z)) + oz + M;
    if (hit.x < x0 || hit.x > x1 || hit.z < z0 || hit.z > z1) continue;
    const dd = Math.hypot(hit.x - (x0 + x1) / 2, hit.z - (z0 + z1) / 2);
    if (dd < bestD) { best = f; bestD = dd; }
  }
  return best;
}
if (arcOf.size) {
  dom.addEventListener("pointermove", (e) => {
    if (drag || e.pointerType === "touch") return;
    const f = pickFormation(e.clientX, e.clientY);
    if (f !== hovered) { hovered = f; renderArcs(distAt(simT)); }
    if (tip) {
      if (f && arcOf.get(f)) {
        tip.textContent = arcOf.get(f).text;
        tip.style.transform = "translate(" + (e.clientX + 14) + "px," + (e.clientY + 12) + "px)";
        tip.hidden = false;
      } else tip.hidden = true;
    }
  });
  dom.addEventListener("pointerleave", () => { hovered = null; if (tip) tip.hidden = true; renderArcs(distAt(simT)); });
}

/* ═══ Lecture : temps de simulation, vitesse, pause, scrub ═══ */
let simT = 0;
let speedFactor = 1;
let paused = false;
const btnPause = document.querySelector("[data-pause]");
const btnReplay = document.querySelector("[data-replay]");
const btnCenter = document.querySelector("[data-center]");
btnFollow = document.querySelector("[data-follow]");
const btnHelp = document.querySelector("[data-help]");
const helpPanel = document.querySelector("[data-help-panel]");
const scrub = document.querySelector("[data-scrub]");
const speedSel = document.querySelector("[data-speed]");
/* QA R2 n°2 : le dégradé de la barre de contrôles (≤ 900 px) suit l'état
   réel du défilement — .lab-ctl-more tant qu'il reste du contenu à droite
   (au-delà de 4 px), .lab-ctl-less dès qu'on a défilé (dégradé gauche) ;
   disparition au bout : le dernier bouton ne paraît plus désactivé.
   Recalculé au scroll, au resize et à l'apparition/fermeture du bouton
   « Bilan » (renderReport). */
const ctl = document.querySelector("[data-controls]");
function syncCtlFade() {
  ctl.classList.toggle("lab-ctl-more", ctl.scrollLeft + ctl.clientWidth < ctl.scrollWidth - 4);
  ctl.classList.toggle("lab-ctl-less", ctl.scrollLeft > 4);
}
ctl.addEventListener("scroll", syncCtlFade, { passive: true });
window.addEventListener("resize", syncCtlFade);
syncCtlFade();
scrub.max = TOTAL.toFixed(1);
const timeOut = document.querySelector("[data-time]");
function syncScrubUI() {
  scrub.value = simT.toFixed(1);
  if (timeOut) timeOut.textContent = fmtT(simT) + " / " + fmtT(TOTAL);
}
const syncPauseBtn = () => {
  btnPause.setAttribute("aria-pressed", String(paused));
  btnPause.textContent = paused ? "Reprendre" : "Pause";
};
function seek(t) {
  simT = Math.max(0, Math.min(TOTAL, t));
  if (tip) tip.hidden = true; /* QA R1 n°10 : l'infobulle reste sinon figée à l'ancienne position après un saut */
  renderAt(simT);
  syncScrubUI();
}
scrub.addEventListener("input", () => seek(parseFloat(scrub.value) || 0));
speedSel.addEventListener("change", () => { speedFactor = parseFloat(speedSel.value) || 1; });
btnPause.addEventListener("click", () => { paused = !paused; syncPauseBtn(); });
btnReplay.addEventListener("click", () => { paused = false; syncPauseBtn(); seek(0); });
btnCenter.addEventListener("click", () => { recentring = { t0: performance.now(), from: cloneView(orb) }; velTheta = velPhi = 0; });
btnFollow.addEventListener("click", () => { followAction = !followAction; syncFollowBtn(); });
btnHelp.addEventListener("click", () => {
  const open = helpPanel.hasAttribute("open");
  if (open) helpPanel.removeAttribute("open"); else helpPanel.setAttribute("open", "");
  btnHelp.setAttribute("aria-expanded", String(!open));
});
syncFollowBtn();
syncPauseBtn();

/* ═══ m31 — TERRAIN VIVANT : bosquets, forêts et montagnes d'horizon,
   rochers, touffes, fleurs, petits camps à l'arrière des armées.
   - Placement HORS de l'emprise réelle de la bataille (positions du log ×
     couloirs, + marge ; marge élargie côté caméra d'accueil, +x et +z) :
     rien sur les lignes de tir, aucune troupe masquée en vue d'accueil.
   - RNG PROPRE au décor (drng) : le rng() seedé de la scène n'est pas
     consommé → soldats, flèches, effets identiques au tirage près.
   - Sélection / glisser inchangés : le pick passe par un plan au sol, le
     décor n'est jamais testé.
   - Perf : TOUT est instancié — 5 essences + rochers + touffes + fleurs +
     tentes + fanions = 10 draw calls (+ 3 d'ombre, arbres proches) ; un
     seul maillage d'horizon (≈ 24 k triangles, sans ombre). Les arbres
     lointains sont dans le même InstancedMesh (géométrie déjà basse).
   - Animation : léger balancement des feuillages (vertex shader) ; figé
     sous prefers-reduced-motion. ═══ */
const DECOR = (() => {
  let ds = 0x2f6b1d3 ^ 0x9e3779b9;
  const drng = () => { ds = (ds + 0x6d2b79f5) | 0; let t = Math.imul(ds ^ (ds >>> 15), 1 | ds); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  /* Emprise de la bataille (même calcul que le cadrage d'accueil). */
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const f of built) {
    const k = keyOf(f);
    const xs = [START[k] ?? 0, ...ROUNDS.map((R) => R.pos[k]).filter((v) => v !== undefined)].map(worldX);
    const depth = Math.max(...f.spots.map((sp) => Math.abs(sp.x - f.frontLocal))) + 1;
    for (const x of [Math.min(...xs) - f.face * depth, Math.max(...xs) - f.face * depth, Math.min(...xs), Math.max(...xs)]) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); }
    for (const sp of f.spots) { bz0 = Math.min(bz0, sp.z - 1); bz1 = Math.max(bz1, sp.z + 1); }
  }
  if (!isFinite(bx0)) { bx0 = -40; bx1 = 40; bz0 = -20; bz1 = 20; }
  /* distance (m) au rectangle de bataille, marge élargie côté caméra (+x, +z) */
  const gap = (x, z) => {
    const dx = x < bx0 ? bx0 - x : x > bx1 ? (x - bx1) * 0.6 : 0;
    const dz = z < bz0 ? bz0 - z : z > bz1 ? (z - bz1) * 0.6 : 0;
    return Math.hypot(dx, dz);
  };
  const HX = TERRAIN_W / 2, HZ = TERRAIN_D / 2;
  /* Sol du champ (même relief que groundGeo, repère monde). */
  const fieldY = (x, z) => {
    const d = Math.hypot(x, z), rim = Math.min(1, Math.max(0, (d - 55) / 60));
    return Math.sin(x * 0.05 + 1.2) * 1.4 * rim + vnoise(x * 0.08 + 9, -z * 0.08, 21) * 2.2 * rim;
  };
  const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  /* Collines hors du champ (talus de bord + collines boisées), r ≤ ~300. */
  const farH = (x, z) => {
    const dx = Math.max(0, Math.abs(x) - HX + 2), dz = Math.max(0, Math.abs(z) - HZ + 2), d = Math.hypot(dx, dz);
    if (d <= 0) return -3;
    const hills = sstep(0, 16, d) * (2.5 + vnoise(x * 0.03, z * 0.03, 5) * 4) + sstep(25, 140, d) * (4 + vnoise(x * 0.011 + 3, z * 0.011, 8) * 22);
    return -3 * (1 - sstep(0, 4, d)) + hills;
  };
  /* Fusion avec couleurs de sommet (copie de merge + attribut color). */
  const paint = (geo, hex) => {
    const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return geo;
  };
  const mergeC = (list) => {
    const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let n = 0; for (const g of parts) n += g.attributes.position.count;
    const out = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "color"]) {
      const arr = new Float32Array(n * 3); let o = 0;
      for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    out.computeBoundingSphere();
    return out;
  };
  const at = (g, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(sx, sy, sz)));
  const TRUNK = SCENE_PAL.tronc, TRUNK2 = SCENE_PAL.troncMort;
  /* 5 essences low-poly (hauteur de base ≈ 4-7 m ; soldat = 2 m). */
  const SPECIES = {
    pin: mergeC([
      paint(at(new THREE.CylinderGeometry(0.13, 0.2, 1.6, 5), 0, 0.8, 0), TRUNK),
      paint(at(new THREE.ConeGeometry(1.35, 2.4, 7), 0, 2.3, 0), SCENE_PAL.pinBas),
      paint(at(new THREE.ConeGeometry(1.0, 2.0, 7), 0, 3.4, 0), SCENE_PAL.pinMilieu),
      paint(at(new THREE.ConeGeometry(0.62, 1.6, 6), 0, 4.4, 0), SCENE_PAL.pinHaut),
    ]),
    chene: mergeC([
      paint(at(new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6), 0, 1.1, 0), TRUNK),
      paint(at(new THREE.IcosahedronGeometry(1.5, 0), 0, 3.2, 0, 1, 0.85, 1), SCENE_PAL.cheneCoeur),
      paint(at(new THREE.IcosahedronGeometry(1.1, 0), 0.85, 2.75, 0.45), SCENE_PAL.cheneClair),
      paint(at(new THREE.IcosahedronGeometry(1.0, 0), -0.75, 2.85, -0.35), SCENE_PAL.cheneOmbre),
    ]),
    peuplier: mergeC([
      paint(at(new THREE.CylinderGeometry(0.1, 0.15, 1.2, 5), 0, 0.6, 0), TRUNK),
      paint(at(new THREE.IcosahedronGeometry(0.85, 0), 0, 3.2, 0, 1, 2.9, 1), SCENE_PAL.peuplier),
    ]),
    buisson: mergeC([
      paint(at(new THREE.IcosahedronGeometry(0.75, 0), 0, 0.42, 0, 1.2, 0.7, 1), SCENE_PAL.buisson),
      paint(at(new THREE.IcosahedronGeometry(0.55, 0), 0.6, 0.32, 0.3, 1, 0.75, 1), SCENE_PAL.buissonClair),
    ]),
    mort: mergeC([ // arbre calciné de champ de bataille
      paint(at(new THREE.CylinderGeometry(0.1, 0.22, 3.6, 5), 0, 1.8, 0), TRUNK2),
      paint(at(new THREE.CylinderGeometry(0.04, 0.08, 1.5, 4), 0.45, 2.7, 0, 1, 1, 1, -0.8), TRUNK2),
      paint(at(new THREE.CylinderGeometry(0.03, 0.07, 1.2, 4), -0.35, 3.1, 0.1, 1, 1, 1, 0.7), TRUNK2),
    ]),
  };
  const uTime = { value: 0 };
  const swayMat = (amp) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    if (amp > 0) m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <begin_vertex>",
        "#include <begin_vertex>\n#ifdef USE_INSTANCING\nvec3 ip = instanceMatrix[3].xyz;\nfloat sw = max(0.0, position.y - 1.4) * " + amp.toFixed(3) + ";\ntransformed.x += sw * sin(uTime * 1.25 + ip.x * 0.31 + ip.z * 0.17);\ntransformed.z += sw * 0.6 * sin(uTime * 0.9 + ip.z * 0.27 + ip.x * 0.11);\n#endif");
    };
    return m;
  };
  const plan = { pin: [], chene: [], peuplier: [], buisson: [], mort: [] };
  const put = (sp, x, z, y, s) => plan[sp].push([x, y, z, s, drng() * Math.PI * 2, 0.82 + drng() * 0.3]);
  const onField = (x, z) => Math.abs(x) < HX - 3 && Math.abs(z) < HZ - 3;
  /* 1. Bosquets sur le champ, hors bataille (marge ≥ 9 m, ≥ 15 m côté caméra) */
  let clusters = 0;
  for (let tries = 0; tries < 400 && clusters < 18; tries++) {
    const cx = (drng() - 0.5) * (TERRAIN_W - 14), cz = (drng() - 0.5) * (TERRAIN_D - 12);
    if (gap(cx, cz) < 18) continue;
    clusters++;
    const dom = ["pin", "chene", "chene", "peuplier", "pin"][(drng() * 5) | 0], n = 3 + ((drng() * 7) | 0), R = 3 + drng() * 6;
    for (let i = 0; i < n; i++) {
      const a = drng() * Math.PI * 2, r = Math.sqrt(drng()) * R, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (!onField(x, z) || gap(x, z) < 9) continue;
      const sp = drng() < 0.72 ? dom : drng() < 0.5 ? "buisson" : drng() < 0.5 ? "mort" : "chene";
      put(sp, x, z, fieldY(x, z) - 0.1, 0.8 + drng() * 0.55);
    }
    for (let i = 0; i < 3; i++) { const x = cx + (drng() - 0.5) * R * 2.6, z = cz + (drng() - 0.5) * R * 2.6; if (onField(x, z) && gap(x, z) > 6) put("buisson", x, z, fieldY(x, z) - 0.05, 0.7 + drng() * 0.6); }
  }
  /* arbres isolés (dont calcinés) */
  for (let i = 0; i < 26; i++) {
    const x = (drng() - 0.5) * (TERRAIN_W - 8), z = (drng() - 0.5) * (TERRAIN_D - 8);
    if (gap(x, z) < 10) continue;
    put(drng() < 0.3 ? "mort" : drng() < 0.5 ? "buisson" : "chene", x, z, fieldY(x, z) - 0.1, 0.7 + drng() * 0.5);
  }
  /* 2. Forêts au-delà du champ : îlots denses (bruit à 2 octaves), en
     géométrie BASSE (cône / octaèdre, sans tronc, sans ombre) : ce sont
     des silhouettes à 80-300 m, le détail n'y serait pas visible. */
  const forest = { pinL: [], feuL: [] };
  for (let i = 0; i < 2600; i++) {
    const x = (drng() - 0.5) * 600, z = (drng() - 0.5) * 500;
    const dx = Math.abs(x) - HX, dz = Math.abs(z) - HZ;
    if (dx < 3 && dz < 3) continue;
    if (Math.hypot(x, z * 1.15) > 285) continue;
    const dens = vnoise(x * 0.02 + 11, z * 0.02, 17) * 0.7 + vnoise(x * 0.07, z * 0.07, 23) * 0.3;
    if (dens < 0.6) continue;
    const s = 0.9 + drng() * 0.7;
    forest[dens > 0.7 ? "pinL" : drng() < 0.6 ? "feuL" : "pinL"].push([x, farH(x, z) - 0.3, z, s, drng() * Math.PI * 2, 0.8 + drng() * 0.3]);
  }
  for (let i = 0; i < 260; i++) { // lisières : rangées d'arbres le long du bord du champ
    const side = (drng() * 4) | 0, t = drng() - 0.5;
    const x = side < 2 ? (side ? 1 : -1) * (HX + 4 + drng() * 10) : t * (TERRAIN_W + 20);
    const z = side < 2 ? t * (TERRAIN_D + 20) : (side === 2 ? 1 : -1) * (HZ + 4 + drng() * 10);
    if (vnoise(x * 0.04 + 2, z * 0.04, 29) < 0.45) continue;
    forest[drng() < 0.5 ? "feuL" : "pinL"].push([x, farH(x, z) - 0.3, z, 0.9 + drng() * 0.5, drng() * Math.PI * 2, 0.8 + drng() * 0.3]);
  }
  SPECIES.pinL = paint(at(new THREE.ConeGeometry(1.4, 4.8, 6, 1, true), 0, 2.8, 0), SCENE_PAL.pinLoin).toNonIndexed();
  SPECIES.feuL = paint(at(new THREE.OctahedronGeometry(1.6, 0), 0, 2.8, 0, 1, 1.15, 1), SCENE_PAL.feuLoin);
  Object.assign(plan, forest);
  const trees = [];
  for (const [sp, list] of Object.entries(plan)) {
    if (!list.length) continue;
    const low = sp === "pinL" || sp === "feuL";
    const mesh = new THREE.InstancedMesh(SPECIES[sp], swayMat(low || sp === "mort" ? 0 : sp === "buisson" ? 0.02 : sp === "peuplier" ? 0.05 : 0.035), list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    list.forEach(([x, y, z, s, ry, tint], i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(AX_Y, ry), new THREE.Vector3(s, s * (0.9 + 0.2 * ((i * 0.618) % 1)), s)));
      mesh.setColorAt(i, c.setRGB(tint, tint * (0.96 + 0.08 * ((i * 0.37) % 1)), tint * 0.95));
    });
    mesh.castShadow = !low && sp !== "buisson";
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    mesh.userData.decor = true;
    scene.add(mesh);
    trees.push(mesh);
  }
  /* 3a. Collines proches : un maillage éclairé, couleurs de sommet (pré →
     collines boisées), brume de la scène (fondu naturel au loin). */
  {
    const g = new THREE.PlaneGeometry(640, 540, 72, 60);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const cField = new THREE.Color(SCENE_PAL.colline), cWood = new THREE.Color(SCENE_PAL.collineBois), cDry = new THREE.Color(SCENE_PAL.collineSec);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = farH(x, z);
      pos.setY(i, h);
      const n = vnoise(x * 0.02 + 3, z * 0.02, 51);
      c.copy(cField).lerp(cDry, sstep(0.55, 0.8, vnoise(x * 0.01, z * 0.01, 61)) * 0.6).lerp(cWood, sstep(4, 18, h) * (0.35 + 0.65 * n));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const hills = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    hills.userData.decor = true;
    scene.add(hills);
  }
  /* 3b. Chaîne de montagnes lointaine (r 330-640) : anneau polaire NON
     éclairé, ombrage au soleil et perspective aérienne CUITS dans les
     couleurs (fondu vers la brume MIST, sans tone mapping → raccord exact
     avec le fond). Silhouettes calmes, jamais devant la bataille. */
  {
    const NA = 128, NR = 9, R0 = 330, R1 = 640, pos = [], col = [], idx = [];
    const sunDir = sun.position.clone().normalize(), c = new THREE.Color(), nrm = new THREE.Vector3();
    const hAt = (a, r) => {
      const u = Math.cos(a) * 3 + 10, v = Math.sin(a) * 3 + 10; // bruit sur le cercle (continu en a)
      const ridge = 1 - Math.abs(2 * vnoise(u * 1.6, v * 1.6, 71) - 1), t = (r - R0) / (R1 - R0);
      const prof = Math.sin(Math.min(1, t * 1.25) * Math.PI) * (t < 0.8 ? 1 : 1 - (t - 0.8) * 2);
      return Math.max(0, prof) * (35 + 95 * ridge * ridge + 25 * vnoise(u * 4, v * 4 + r * 0.01, 73)) * (1 + 0.3 * Math.max(0, -Math.cos(a - 0.3)));
    };
    const P = (i, j) => { const a = (i / NA) * Math.PI * 2, r = R0 + ((R1 - R0) * j) / NR; return [Math.cos(a) * r, hAt(a, r), Math.sin(a) * r * 0.85]; };
    for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) pos.push(...P(i, j));
    for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nA = g.attributes.normal, cRock = new THREE.Color(SCENE_PAL.montRoche), cForest = new THREE.Color(SCENE_PAL.montForet), cCap = new THREE.Color(SCENE_PAL.montNeige);
    for (let k = 0; k < pos.length / 3; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], r = Math.hypot(x, z / 0.85);
      nrm.fromBufferAttribute(nA, k);
      const lit = 0.55 + 0.55 * Math.max(0, nrm.dot(sunDir));
      c.copy(cForest).lerp(cRock, sstep(25, 70, y)).lerp(cCap, sstep(100, 135, y) * 0.85).multiplyScalar(lit);
      c.lerp(MIST, Math.min(0.88, 0.42 + 0.5 * sstep(R0, R1, r) + 0.1 * sstep(60, 140, y)));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mnt = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
    mnt.renderOrder = -1;
    mnt.userData.decor = true;
    scene.add(mnt);
  }
  /* 4. Rochers (groupes de 2-4), touffes d'herbe, fleurs — hors bataille */
  const scatter = (count, geo, mat, place) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    let n = 0;
    for (let t = 0; t < count * 6 && n < count; t++) { const r = place(); if (!r) continue; const [x, y, z, sx, sy, sz, ry, hex, l] = r; mesh.setMatrixAt(n, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(drng() * 0.3, ry, drng() * 0.3)), new THREE.Vector3(sx, sy, sz))); mesh.setColorAt(n, c.set(hex).multiplyScalar(l)); n++; }
    mesh.count = n;
    mesh.computeBoundingSphere();
    mesh.userData.decor = true;
    scene.add(mesh);
    return mesh;
  };
  const rockGeoD = new THREE.DodecahedronGeometry(1, 0);
  { const p = rockGeoD.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + 0.3 * noise2(i, 1, 3)), p.getY(i) * (0.85 + 0.3 * noise2(i, 2, 3)), p.getZ(i)); rockGeoD.computeVertexNormals(); }
  let rc = null;
  const rocks = scatter(70, rockGeoD, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true }), () => {
    if (!rc || drng() < 0.35) rc = [(drng() - 0.5) * 560, (drng() - 0.5) * 420];
    const x = rc[0] + (drng() - 0.5) * 8, z = rc[1] + (drng() - 0.5) * 8;
    if (Math.hypot(x, z * 1.2) > 220 || gap(x, z) < 6) return null;
    const on = Math.abs(x) < HX - 2 && Math.abs(z) < HZ - 2, s = (on ? 0.35 : 0.8) + drng() * (on ? 0.9 : 2.4);
    return [x, (on ? fieldY(x, z) : farH(x, z)) + s * 0.2, z, s * 1.2, s * 0.75, s, drng() * 6.3, SCENE_PAL.rocher, 0.8 + drng() * 0.35];
  });
  const tuftGeo = (() => { const l = []; for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.4; const b = new THREE.ConeGeometry(0.05, 0.5 + 0.15 * (i % 2), 3, 1, true); b.translate(0, 0.25, 0); b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35))); b.translate(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1); l.push(b); } return merge(l); })();
  scatter(1000, tuftGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), () => {
    const x = (drng() - 0.5) * (TERRAIN_W - 6), z = (drng() - 0.5) * (TERRAIN_D - 6);
    if (gap(x, z) < 2.5) return null;
    const s = 0.7 + drng() * 0.9;
    return [x, fieldY(x, z) - 0.05, z, s, s * (0.8 + drng() * 0.6), s, drng() * 6.3, drng() < 0.6 ? SCENE_PAL.touffe : drng() < 0.5 ? SCENE_PAL.touffeSeche : SCENE_PAL.touffeSombre, 0.75 + drng() * 0.4];
  });
  let fc = null;
  scatter(380, new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), () => {
    if (!fc || drng() < 0.08) fc = [(drng() - 0.5) * (TERRAIN_W - 20), (drng() - 0.5) * (TERRAIN_D - 20), [SCENE_PAL.fleurClaire, SCENE_PAL.fleurJaune, SCENE_PAL.fleurMauve][(drng() * 3) | 0]];
    const x = fc[0] + (drng() - 0.5) * 7, z = fc[1] + (drng() - 0.5) * 7;
    if (gap(x, z) < 4) return null;
    return [x, fieldY(x, z) + 0.22, z, 1, 1, 1, 0, fc[2], 0.85 + drng() * 0.25];
  });
  /* 5. Petits camps à l'arrière de chaque armée (tentes + fanion de camp) */
  {
    const spots = [];
    for (const [side, x] of [["A", bx0 - 16], ["B", bx1 + 16]]) {
      if (Math.abs(x) > HX - 6) continue;
      const zc = Math.max(-HZ + 12, Math.min(HZ - 12, (bz0 + bz1) / 2 - (bz1 - bz0) * 0.25));
      for (let i = 0; i < 4; i++) { const tx = x + (side === "A" ? -1 : 1) * (drng() * 6), tz = zc - 9 + i * 6 + (drng() - 0.5) * 2; if (gap(tx, tz) > 8) spots.push([side, tx, tz]); }
    }
    if (spots.length) {
      const tent = new THREE.InstancedMesh(paint(new THREE.ConeGeometry(1.7, 2.3, 4).translate(0, 1.15, 0), SCENE_PAL.tente).toNonIndexed(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), spots.length);
      const flag = new THREE.InstancedMesh(mergeC([paint(at(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 4), 0, 3.0, 0), SCENE_PAL.tronc), paint(at(new THREE.BoxGeometry(0.8, 0.45, 0.03), 0.42, 3.55, 0), SCENE_PAL.fanion)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), spots.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), w = new THREE.Color(1, 1, 1);
      spots.forEach(([side, x, z], i) => {
        const y = fieldY(x, z), ry = Math.PI / 4 + (drng() - 0.5) * 0.3;
        tent.setMatrixAt(i, m.compose(new THREE.Vector3(x, y - 0.05, z), q.setFromAxisAngle(AX_Y, ry), ONE));
        tent.setColorAt(i, w);
        flag.setMatrixAt(i, m.compose(new THREE.Vector3(x, y - 0.05, z), q.setFromAxisAngle(AX_Y, ry), ONE));
        flag.setColorAt(i, CAMP_COL[side]);
      });
      tent.castShadow = flag.castShadow = true;
      tent.computeBoundingSphere(); flag.computeBoundingSphere();
      tent.userData.decor = flag.userData.decor = true;
      scene.add(tent, flag);
    }
  }
  return { uTime, bounds: [bx0, bx1, bz0, bz1], counts: Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, v.length])) };
})();
function updateDecor(now) { if (!motionOff()) DECOR.uTime.value = now / 1000; }

/* ── Boucle : rendu + fps ────────────────────────────────────────────── */
/* v5 : CADRAGE AUTO de la vue d'accueil (« Recentrer ») — l'emprise de
   toute la bataille (étendue des positions du log × couloirs) tient dans
   l'écran, marges UI comprises, quel que soit le format (bureau, mobile
   portrait). Mêmes angles que v4, seul le rayon/centre s'adapte. */
function fitHome() {
  // emprise réelle : pour chaque formation, sa plage de positions du log
  // (départ + tous les rounds) × son couloir — pas de coins vides.
  const pts = [];
  for (const f of built) {
    const k = keyOf(f);
    const xs = [START[k] ?? 0, ...ROUNDS.map((R) => R.pos[k]).filter((v) => v !== undefined)].map(worldX);
    const depth = Math.max(...f.spots.map((sp) => Math.abs(sp.x - f.frontLocal))) + 1;
    const zA = Math.min(...f.spots.map((sp) => sp.z)) - 1, zB = Math.max(...f.spots.map((sp) => sp.z)) + 1;
    for (const x of [Math.min(...xs) - f.face * depth, Math.max(...xs) - f.face * depth, Math.min(...xs), Math.max(...xs)]) {
      for (const z of [zA, zB]) for (const y of [0, f.k.flag]) pts.push(new THREE.Vector3(x, y, z));
    }
  }
  const bx = pts.map((p) => p.x), bz = pts.map((p) => p.z);
  const c0 = new THREE.Vector3((Math.min(...bx) + Math.max(...bx)) / 2, 2, (Math.min(...bz) + Math.max(...bz)) / 2);
  // portrait (mobile) : l'axe de la bataille passe à la verticale de l'écran
  const portrait = camera.aspect < 0.85;
  home.theta = portrait ? 1.32 : 0.55;
  home.phi = portrait ? 0.86 : 0.74;
  // plus petit rayon qui cadre tout, cible glissée vers la caméra (dl) pour
  // équilibrer haut / bas de l'écran (perspective)
  const sp = Math.sin(home.phi), cp = Math.cos(home.phi), v = new THREE.Vector3(), t = new THREE.Vector3();
  const toCam = new THREE.Vector3(Math.sin(home.theta), 0, Math.cos(home.theta));
  // QA R1 n°12 — réserve écran du HUD : le cadrage ne doit pas glisser de
  // troupes sous les cartes translucides du journal (haut gauche, 4 lignes
  // max) ni sous le compteur A/B (haut droite). Rectangles en px écran →
  // NDC de la vue courante ; le « Charge contre piques » y démarrait A
  // entièrement caché. Sur ≤ 520 px le journal remonte à 56 px.
  const sw = stage.clientWidth || innerWidth, sh = stage.clientHeight || innerHeight;
  /* L2 : colonne gauche (marque + statut + 3 cartes de journal) et score
     en direct (haut droite, 230 px ; 132 px sous 520 px). */
  const mob = matchMedia("(max-width:520px)").matches;
  const hudPx = [
    [16, mob ? sw - 16 : Math.min(446, Math.max(188, sw - 282)), 14, mob ? 176 : 226], // marque, statut, journal (2 cartes sur mobile)
    [sw - (mob ? 166 : 246), sw - 16, 14, mob ? 50 : 92], // score en direct
  ];
  const hud = hudPx.map(([l, r, tp, bt]) => [(l / sw) * 2 - 1, (r / sw) * 2 - 1, 1 - (bt / sh) * 2, 1 - (tp / sh) * 2]);
  const inHud = (p) => hud.some(([x0, x1, y0, y1]) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1);
  let best = null;
  for (let r = 40; r <= 300 && !best; r += 2) {
    for (let dl = -40; dl <= 40 && !best; dl += 4) {
      t.copy(c0).addScaledVector(toCam, dl);
      camera.position.set(Math.sin(home.theta) * sp, cp, Math.cos(home.theta) * sp).multiplyScalar(r).add(t);
      camera.lookAt(t);
      camera.updateMatrixWorld();
      if (pts.every((c) => { v.copy(c).project(camera); return Math.abs(v.x) < 0.96 && v.y > -0.8 && v.y < 0.84 && !inHud(v); })) best = { r, target: t.clone() };
    }
  }
  home.radius = best ? best.r : 240;
  home.target.copy(best ? best.target : c0);
  // la brume lointaine recule avec la vue (n'atteint jamais les armées)
  scene.fog.near = Math.max(200, home.radius + 70);
  scene.fog.far = scene.fog.near + 220;
  camera.far = Math.max(1100, scene.fog.far); // m31 : chaîne de montagnes (r ≤ 640) dans le frustum
  camera.updateProjectionMatrix();
  if (!camTouched) { Object.assign(orb, cloneView(home)); Object.assign(goal, cloneView(home)); }
}
/* m31 — LOD des PETITS DÉTAILS par formation : détails affichés si un
   soldat (≈ 2 m) fait au moins ~18 px CSS à l'écran (hystérésis 15 px),
   distance mesurée de la caméra au bord de la formation. Au-delà, le
   modèle v4 seul (les détails y feraient < 2 px). Coût : 1 distance par
   formation et par frame ; la bascule ne change que mesh.geometry/visible. */
const _lodC = new THREE.Vector3();
function updateDetailLod() {
  const sh = stage.clientHeight || innerHeight;
  const k = sh / (2 * Math.tan((camera.fov * Math.PI) / 360)); // px par mètre à 1 m
  for (const f of built) {
    if (!f.slots.length || !f.slots[0].mesh.userData.geoLo) continue;
    _lodC.set(f.group.position.x - f.face * f.depth * 0.5, 1, f.group.position.z + f.laneZ);
    const d = Math.max(1, camera.position.distanceTo(_lodC) - 0.5 * Math.hypot(f.width, f.depth));
    const px = (2 * k) / d;
    const hi = f.lodHi ? px >= 15 : px >= 18;
    if (hi === f.lodHi) continue;
    f.lodHi = hi;
    for (const s of f.slots) { s.mesh.geometry = hi ? s.mesh.userData.geoHi : s.mesh.userData.geoLo; s.mesh.visible = s.mesh.geometry !== EMPTY_GEO; } // slot vide : masqué (sinon draw call à 0 triangle)
  }
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fitHome();
}
window.addEventListener("resize", resize);
resize();
let frames = 0, fpsT0 = performance.now();
window.__fps = 0;
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  /* QA R3 n°3 : après la longue tâche de simulation, le « now » du premier
     rAF peut être ANTÉRIEUR au performance.now() pris juste après (le
     timestamp du frame précède la tâche) → real < 0 et l'horloge affichait
     « -1:-1 / 1:18 » pendant 0,1-0,7 s à l'ouverture d'un lien. Borné à
     0 : simT et le dt caméra ne repartent jamais dans le négatif. */
  const real = Math.max(0, (now - lastT) / 1000);
  lastT = now;
  const dt = Math.min(0.05, real); // caméra
  if (!paused && simT < TOTAL) {
    const prev = simT;
    // horloge murale (≤ 0,25 s/frame) : durée réelle indépendante des fps
    simT = Math.min(TOTAL, simT + Math.min(0.25, real) * speedFactor); // PAS de boucle : figé à la fin
    // Tremblement par événement : CHOC nettement plus marqué que la mêlée
    // (aucun tremblement en reduced-motion).
    if (!motionOff()) for (const b of bursts) if (prev < b.t0 && simT >= b.t0) window.camShake(b.shake[0], b.shake[1]);
    if (!motionOff()) for (const q of quakes) if (prev < q.t && simT >= q.t) window.camShake(q.amp, q.ms); // diorama-v3 : obus lourd
    renderAt(simT);
    syncScrubUI();
  }
  applyCamera(dt, simT); // caméra TOUJOURS libre (pause/fin incluses)
  updateDetailLod();
  updateDecor(now);
  renderer.render(scene, camera);
  frames++;
  if (now - fpsT0 >= 1000) {
    window.__fps = Math.round((frames * 1000) / (now - fpsT0));
    slowSecs = window.__fps < 28 ? slowSecs + 1 : 0;
    if (slowSecs >= 2 && pixelRatio > PR_MIN && !document.hidden) {
      pixelRatio = Math.max(PR_MIN, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
      resize();
      slowSecs = 0;
    }
    frames = 0;
    fpsT0 = now;
  }
}
/* ═══ LABORATOIRE DE BATAILLE (BÊTA) — inspection d'unité, bilan de fin
   par escouade, composeur d'armées, partage, raccourcis. Tout est lu du
   log v4 (aucune règle ici) ; agrégats = lab/battle-lab.ts (testés). ═══ */
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtInt = (v) => Math.round(v).toLocaleString("fr-FR");
const kv = (v) => fmtD(v / 1000); // valeur ×1000 → affichage (1 décimale)
const CLS_FR = { melee: "mêlée", ranged: "tir", cavalry: "cavalerie", siege: "siège" };
const FIELD_TAGS = new Set(ENGINE.roster.flatMap((u) => u.tags)); // contres utiles sur ce champ (pas « Bâtiment »)
const unitName = (id, n) => cap(n === 1 ? nameOf(id)[0] : nameOf(id)[1]);
const nationOf = (id) => (CATALOG[id] ? CATALOG[id][1] : "");
/* Contres du dataset, lisibles : « Cavalier 20 (×2,6) ». */
function countersText(u) {
  const out = [];
  for (const [tag, v] of Object.entries(u.dpsByTag || {})) {
    if (!(v > u.dps) || !FIELD_TAGS.has(+tag)) continue;
    out.push((TAGS_FR[tag] || "tag " + tag) + " " + kv(v) + " (×" + fmtD(v / Math.max(1, u.dps)) + ")");
  }
  return out.join(" · ");
}
function rangeText(id) {
  const b = ENGINE.rangeBandV4(UNIT[id]);
  if (b.role === "melee" || b.role === "shock") return "allonge " + kv(b.max);
  /* QA R1 n°19 : fourchettes insécables — la coupure tombait en plein
     milieu du nombre (« 33,5– / 37,2 ») dans la fiche d'inspection. */
  const rg = (a, c) => '<span style="white-space:nowrap">' + kv(a) + "–" + kv(c) + "</span>";
  return "portée " + rg(b.min, b.max) + " · fiabilité " + rg(b.relLo, b.relHi);
}

/* Rounds joués à l'instant t (fin de la dernière phase de chaque round). */
const roundEnds = [];
{
  let m = 0;
  for (let r = 0; r < ROUNDS.length; r++) {
    m = Math.max(m, phases.filter((p) => p.round === r).reduce((x, p) => Math.max(x, p.t1), 0));
    roundEnds.push(m);
  }
}
const roundsDoneAt = (t) => { let n = 0; while (n < roundEnds.length && roundEnds[n] <= t) n++; return n; };
/* Compteurs EN DIRECT (lot L1) : bilan lu au round affiché, jamais le
   total final avant l'heure. Dégâts EFFECTIFS (lab/battle-lab.ts,
   squadReportAt) : plafonnés aux PV restants de la cible, rien n'est
   compté au-delà de la mort — une escouade anéantie a reçu exactement
   ses PV. UNE SEULE HORLOGE pour Effectif, PV et dégâts : roundsDoneAt(t). */
const hpOfId = (id) => (UNIT[id] ? UNIT[id].hp : undefined);
const reportCache = [];
const reportAt = (done) => reportCache[done] || (reportCache[done] = ENGINE.squadReportAt(DUEL, done, hpOfId));

/* ── INSPECTION : clic / tap sur une formation → panneau haut droite
   (mobile : feuille repliable en bas). Stat VIVANTE : état après le
   dernier round joué à l'instant affiché. ───────────────────────────── */
const inspect = document.querySelector("[data-inspect]");
const inspectBody = inspect.querySelector("[data-inspect-body]");
const inspectHead = inspect.querySelector("[data-inspect-head]");
let inspectKey = "";
function select(f) {
  selected = f || null;
  inspectKey = "";
  if (tip) tip.hidden = true; /* QA R1 n°10 : un clic sélectionne une autre formation — l'infobulle du survol précédent part */
  inspect.classList.remove("lab-collapsed");
  renderInspect(simT);
  renderArcs(distAt(simT));
}
function bar(v, max, color) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (100 * v) / max)) : 0;
  return '<span class="lab-bar"><span style="width:' + pct.toFixed(1) + "%;background:" + color + '"></span></span>';
}
/* ── FICHE ÉPURÉE (lot L2, cadrage §4.3) : 3 blocs + repli technique.
   En-tête (icône, nom, armée, rôle en une phrase) · MAINTENANT (soldats,
   santé, action, formation, dégâts effectifs depuis le début — UNE SEULE
   HORLOGE roundsDoneAt(t), celle de L1) · PROFIL (3 jauges relatives à
   l'âge, portée en mots, fort / faible contre : unitProfile, testé).
   « Détails techniques » : <details> FERMÉ par défaut, état conservé
   d'un rendu à l'autre (la fiche se redessine à chaque round). ── */
const FOE_FR = { cavalerie: "la cavalerie", tireurs: "les tireurs", engins: "les engins de siège", lents: "les troupes plus lentes", contact: "le corps à corps", "anti-cavalerie": "les piquiers (armes anti-cavalerie)", "tireurs-rapides": "les tireurs plus rapides" };
const profileCache = new Map();
const profileOf = (id) => {
  if (!profileCache.has(id)) {
    const role = (x) => ENGINE.rangeBandV4(x).role;
    profileCache.set(id, ENGINE.unitProfile(UNIT[id], role(UNIT[id]), ENGINE.roster, role, { cavalryTag: ENGINE.CAVALRY_TAG, strongRatio: ENGINE.STRONG_COUNTER_RATIO }));
  }
  return profileCache.get(id);
};
function rolePhrase(u, band, prof) {
  if (band.role === "shock") return "Cavalerie de choc : charge vite et fort, redoutable contre les tireurs.";
  if (band.role === "melee" && prof.strong.includes("cavalerie")) return "Infanterie à armes longues : brise les charges de cavalerie.";
  if (band.role === "melee") return u.cls === "cavalry" ? "Cavalerie de mêlée : se bat au contact." : "Infanterie de mêlée : avance et se bat au contact.";
  if (band.role === "siege") return "Engin de siège à longue portée : frappe de loin, presque sans défense au contact.";
  return (u.cls === "cavalry" ? "Tireurs montés" : "Tireurs") + " à portée " + prof.reach + ", fragiles au contact.";
}
function actionText(st, rep, done) {
  if (st.alive <= 0) return "Anéantie au round " + ((rep && rep.wipedAt) || done);
  if (done === 0) return "En position, attend le début de la bataille";
  const m = st.move, a = st.act;
  if (a === "choc") return "Charge l'ennemi";
  if (a === "choc-tenu") return "Sa charge se brise sur les piques";
  if (a === "melee") return "Se bat au corps à corps";
  if (a === "melee-tireur") return "Prise au contact, se défend mal";
  if (a === "tir-repli" || m === "repli") return "Recule en tirant";
  if (m === "accule") return a ? "Acculée au bord du champ, tire encore" : "Acculée au bord du champ";
  if (a === "tir" || a === "a-cote") return m === "halte" ? "S'arrête à bonne distance et tire" : m === "avance" ? "Avance en tirant" : "Tire sur l'ennemi";
  if (m === "avance") return "Avance vers l'ennemi";
  if (m === "halte") return "S'arrête à bonne distance";
  return "Tient sa position";
}
function formationText(f) {
  return formLabel(f.form, f.front, f.ranks);
}
function gauge(label, lvl, hint) {
  let segs = "";
  for (let i = 1; i <= 5; i++) segs += '<i class="' + (i <= lvl ? "lab-on" : "") + '"></i>';
  return '<div class="lab-g" title="' + esc(hint) + '"><span class="lab-g-k">' + label + '</span><span class="lab-g-v" role="img" aria-label="' + label + " : " + lvl + ' sur 5">' + segs + "</span></div>";
}
const row2 = (k, v) => '<div class="lab-in-row"><span class="lab-in-k">' + k + '</span><span class="lab-in-v">' + v + "</span></div>";
/* État du repli lu dans le DOM juste avant chaque redessin (l'événement
   « toggle » est asynchrone : un redessin dans la même frame le perdait). */
let detailsOpen = false;
function renderInspect(t) {
  if (!selected) { if (!inspect.hidden) inspect.hidden = true; inspectKey = ""; return; }
  const f = selected, u = UNIT[f.id];
  const done = roundsDoneAt(t);
  const key = f.key + "|" + done;
  if (key === inspectKey && !inspect.hidden) return;
  inspectKey = key;
  const st = ENGINE.stackStateAt(DUEL, f.key, done, u.hp);
  const rep = reportAt(done).find((r) => r.key === f.key);
  const band = ENGINE.rangeBandV4(u);
  const prof = profileOf(f.id);
  inspectHead.innerHTML = glyphSvg(f.kind, f.side) + '<span class="lab-in-title">' + esc(unitName(f.id, 2) + dupTag(f.id, f.side)) + "</span>" +
    '<span class="lab-army"><span class="dot" style="background:' + CAMP[f.side] + '"></span>' + cap(ARMY[f.side]) + ' <span class="lab-muted">' + f.side + "</span></span>";
  const hpPct = st.hpMax > 0 ? Math.round((100 * st.hp) / st.hpMax) : 0;
  const now =
    row2("Soldats", st.alive + " / " + f.total + " debout" + bar(st.alive, f.total, CAMP[f.side])) +
    row2("Santé", hpPct + " %" + ' <span class="lab-muted">(' + fmtInt(st.hp / 1000) + " / " + fmtInt(st.hpMax / 1000) + " PV)</span>" + bar(st.hp, st.hpMax, "#f0f3f7")) +
    row2("Action", esc(actionText(st, rep, done))) +
    row2("Formation", esc(formationText(f))) +
    row2("Dégâts", '<span style="white-space:nowrap">infligés ' + fmtInt((rep ? rep.dealtEff : 0) / 1000) + '</span> · <span style="white-space:nowrap">subis ' + fmtInt((rep ? rep.takenEff : 0) / 1000) + '</span> <span class="lab-muted" style="white-space:nowrap">depuis le début</span>');
  const foes = (list) => (list.length ? esc(list.map((x) => FOE_FR[x] || x).join(", ")) : '<span class="lab-muted">—</span>');
  const profile =
    '<div class="lab-gauges">' +
    gauge("Attaque", prof.attack, "dégâts par seconde d'un soldat, comparés aux unités du même âge") +
    gauge("Protection", prof.protection, "points de vie et armure d'un soldat, comparés aux unités du même âge") +
    gauge("Vitesse", prof.speed, "vitesse de marche, comparée aux unités du même âge") +
    "</div>" +
    row2("Portée", prof.reach === "contact" ? "au contact" : prof.reach) +
    row2("Fort contre", foes(prof.strong)) +
    row2("Faible contre", foes(prof.weak));
  /* Détails techniques : valeurs brutes (×1000 → 1 décimale). */
  const prec = rep && rep.shots ? Math.round((100 * rep.hits) / rep.shots) + " % (" + rep.hits + " touches / " + rep.shots + " tirs)" : "—";
  const shooting = band.role === "shooter" || band.role === "siege";
  const tech = [
    ["Âge", String(u.age)],
    ["Nation", esc(nationOf(f.id) || "—")],
    ["Coût", u.supply + " par soldat · " + u.supply * f.total + " pour la troupe"],
    ["PV par soldat", kv(u.hp)],
    ["Armure", kv(u.armor)],
    ["Vitesse", kv(u.speed)],
    ["Dégâts/s", kv(u.dps) + (countersText(u) ? ' <span class="lab-muted">· contre</span> ' + esc(countersText(u)) : "")],
    [shooting ? "Portée" : "Allonge", shooting ? kv(band.min) + "–" + kv(band.max) : kv(band.max)],
    ...(shooting ? [["Tir précis", "de " + kv(band.relLo) + " à " + kv(band.relHi)]] : []),
    ["Précision", prec],
    ["Distance tenue", rep && rep.meanDist !== null ? "~" + kv(rep.meanDist) + ' <span class="lab-muted">(distance moyenne de tir)</span>' : "—"],
    ["Ennemi le plus proche", st.alive > 0 && st.nearest !== null ? kv(st.nearest) : "—"],
    ["Dégâts bruts", rep ? "infligés " + fmtInt(rep.dealt / 1000) + " · subis " + fmtInt(rep.taken / 1000) + ' <span class="lab-muted">(surplus au-delà de la mort compris)</span>' : "—"],
  ];
  const prevDet = inspectBody.querySelector("details");
  if (prevDet) detailsOpen = prevDet.open;
  inspectBody.innerHTML =
    '<p class="lab-in-role">' + esc(rolePhrase(u, band, prof)) + "</p>" +
    '<section class="lab-in-sec"><h3>Maintenant <span class="lab-muted">· ' + (done ? "fin du round " + done : "départ") + "</span></h3>" + now + "</section>" +
    '<section class="lab-in-sec"><h3>Profil <span class="lab-muted">· comparé à l\'âge ' + u.age + "</span></h3>" + profile + "</section>" +
    '<details class="lab-in-det"' + (detailsOpen ? " open" : "") + "><summary>Détails techniques</summary>" + tech.map(([k, v]) => row2(k, v)).join("") + "</details>";
  inspect.hidden = false;
}
inspect.querySelector("[data-inspect-close]").addEventListener("click", () => select(null));
/* QA R3 n°7 (R2 n°10 resté) : l'en-tête repliable de la fiche est un vrai
   bouton — role/tabindex/aria-expanded posés là où le repli existe
   (≤ 640 px), retirés au-delà ; Entrée/Espace basculent comme le tap. */
const inspectMq = matchMedia("(max-width: 640px)");
const syncInspectHead = () => {
  if (inspectMq.matches) {
    inspectHead.setAttribute("role", "button");
    inspectHead.setAttribute("tabindex", "0");
    inspectHead.setAttribute("aria-expanded", String(!inspect.classList.contains("lab-collapsed")));
  } else { inspectHead.removeAttribute("role"); inspectHead.removeAttribute("tabindex"); inspectHead.removeAttribute("aria-expanded"); }
};
const toggleInspectHead = () => { if (inspectMq.matches) inspect.classList.toggle("lab-collapsed"); syncInspectHead(); };
inspectHead.addEventListener("click", toggleInspectHead);
inspectHead.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleInspectHead(); } });
inspectMq.addEventListener("change", syncInspectHead);
syncInspectHead();
/* Clic / tap court sans glisser = sélection ; à vide = fermeture. */
let downAt = null;
dom.addEventListener("pointerdown", (e) => { downAt = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
dom.addEventListener("pointerup", (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 450;
  downAt = null;
  if (moved > 6 || !quick || e.button !== 0) return;
  select(pickFormation(e.clientX, e.clientY));
});

/* ── BILAN DE FIN par escouade (à côté du bandeau de victoire) ─────── */
let renderReportBody = () => {};
const report = document.querySelector("[data-report]");
const btnReport = document.querySelector("[data-report-btn]");
let reportDismissed = false;
{
  const SERIES = ENGINE.aliveSeries(DUEL);
  const W = 300, H = 74, n = SERIES.A.length - 1 || 1, top = Math.max(SERIES.A[0], SERIES.B[0]) || 1;
  /* QA R1 n°2 : la zone de tracé commence SOUS la légende (H - 32, sommet
     à y = 18) — la polyline barrait le libellé « A 67 · B 58 » posé à y = 9. */
  const line = (arr) => arr.map((v, i) => (4 + (i * (W - 8)) / n).toFixed(1) + "," + (H - 14 - (v * (H - 32)) / top).toFixed(1)).join(" ");
  const chart =
    '<svg class="lab-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Soldats debout par round : armée bleue ' + SERIES.A[0] + " → " + SERIES.A[n] + ", armée rouge " + SERIES.B[0] + " → " + SERIES.B[n] + '">' +
    '<line x1="4" y1="' + (H - 14) + '" x2="' + (W - 4) + '" y2="' + (H - 14) + '" stroke="rgba(255,255,255,.22)"/>' +
    '<polyline fill="none" stroke="' + CAMP.A + '" stroke-width="2" points="' + line(SERIES.A) + '"/>' +
    '<polyline fill="none" stroke="' + CAMP.B + '" stroke-width="2" points="' + line(SERIES.B) + '"/>' +
    '<text x="4" y="' + (H - 2) + '">départ</text><text x="' + (W - 4) + '" y="' + (H - 2) + '" text-anchor="end">round ' + n + "</text>" +
    '<text x="4" y="9">bleue ' + SERIES.A[0] + " · rouge " + SERIES.B[0] + '</text><text x="' + (W - 4) + '" y="9" text-anchor="end">bleue ' + SERIES.A[n] + " · rouge " + SERIES.B[n] + "</text></svg>";
  /* L2 : colonnes Dégâts infligés · Dégâts subis · Pertes ; précision et
     distance de tir passent en « Détails » (colonnes .lab-opt masquées
     tant que le bouton Détails n'est pas pressé) ; troupe anéantie =
     badge « anéantie » (plus de nom barré). */
  const table = (REP, side) => {
    const maxDealt = Math.max(1, ...REP.map((r) => r.dealtEff));
    const rows = REP.filter((r) => r.side === side).map((r) => {
      const f = formOfKey(r.key);
      const prec = r.shots ? Math.round((100 * r.hits) / r.shots) + " %" : "—";
      const held = r.meanDist !== null ? "~" + kv(r.meanDist) : "contact";
      const wiped = r.lost >= r.count;
      const tip =
        cap(r.count > 1 ? nom(r.stackId, side) : nom1(r.stackId, side)) + " : " + (r.count - r.lost) + " / " + r.count + " debout" +
        (r.wipedAt ? " · anéantie au round " + r.wipedAt : "") +
        " · dégâts infligés " + fmtInt(r.dealtEff / 1000) + (r.dealt > r.dealtEff ? " (bruts " + fmtInt(r.dealt / 1000) + ")" : "") + (r.dealtShot && r.dealtShot < r.dealt ? " (dont tir " + fmtInt(r.dealtShot / 1000) + " bruts)" : "") +
        " · subis " + fmtInt(r.takenEff / 1000) + (r.taken > r.takenEff ? " (bruts " + fmtInt(r.taken / 1000) + ")" : "") +
        (r.shots ? " · " + r.hits + " touches / " + r.shots + " tirs" + (r.meanDist !== null ? " · tirs de " + kv(r.minDist) + " à " + kv(r.maxDist) : "") : "");
      return '<tr data-key="' + esc(r.key) + '" title="' + esc(tip) + '">' +
        '<th scope="row">' + (f ? glyphSvg(f.kind, side) : "") + "<span>" + esc(unitName(r.id, r.count) + dupTag(r.stackId, side)) + "</span>" + (wiped ? '<span class="lab-badge">anéantie</span>' : "") + "</th>" +
        '<td class="lab-num">' + fmtInt(r.dealtEff / 1000) + bar(r.dealtEff, maxDealt, CAMP[side]) + "</td>" +
        '<td class="lab-num">' + fmtInt(r.takenEff / 1000) + "</td>" +
        '<td class="lab-num lab-loss">' + (r.lost ? "−" + r.lost : "0") + '<span class="lab-muted">/' + r.count + "</span></td>" +
        '<td class="lab-num lab-opt">' + prec + "</td>" +
        '<td class="lab-num lab-opt">' + held + "</td></tr>";
    }).join("");
    return '<table class="lab-rep-t"><caption><span class="dot" style="background:' + CAMP[side] + '"></span>' + cap(ARMY[side]) + ' <span class="lab-muted">' + side + "</span></caption>" +
      '<thead><tr><th scope="col">Troupe</th><th scope="col" title="Dégâts infligés"><span class="lab-dg">Dégâts </span>infligés</th><th scope="col" title="Dégâts subis"><span class="lab-dg">Dégâts </span>subis</th><th scope="col">Pertes</th><th scope="col" class="lab-opt">Précision</th><th scope="col" class="lab-opt" title="distance moyenne de tir">Distance</th></tr></thead><tbody>' + rows + "</tbody></table>";
  };
  /* Bilan = squadReportAt au round affiché (en fin de bataille : le même
     chiffre que la fiche à la dernière seconde) ; rendu à la demande. */
  const reportBody = report.querySelector("[data-report-body]");
  let reportDone = -1;
  renderReportBody = (done) => {
    if (done === reportDone) return;
    reportDone = done;
    const REP = reportAt(done);
    reportBody.innerHTML =
      '<div class="lab-rep-grid">' + table(REP, "A") + table(REP, "B") + "</div>" +
      '<div class="lab-rep-top">' + chart + '<p class="lab-muted lab-rep-note">Dégâts en points de vie, toutes causes, sans compter les coups portés après la mort. Survolez une ligne pour le détail ; « Détails » ajoute la précision et la distance de tir.</p></div>';
  };
  report.addEventListener("pointerover", (e) => {
    const tr = e.target.closest && e.target.closest("tr[data-key]");
    const f = tr ? formOfKey(tr.getAttribute("data-key")) : null;
    if (f !== hovered) { hovered = f; renderArcs(distAt(simT)); }
  });
  report.addEventListener("pointerleave", () => { hovered = null; renderArcs(distAt(simT)); });
  /* L2 : panneau latéral RÉTRACTABLE — la poignée replie le panneau sur
     le bord droit (la scène reste visible), le bouton « Bilan » de la
     barre fait de même ; « Détails » montre précision et distance. */
  const fold = report.querySelector("[data-report-fold]");
  fold.addEventListener("click", () => { reportDismissed = !reportDismissed; renderReport(simT); });
  btnReport.addEventListener("click", () => { reportDismissed = !reportDismissed; renderReport(simT); });
  const detBtn = report.querySelector("[data-report-details]");
  detBtn.addEventListener("click", () => {
    const on = !report.classList.contains("lab-rep-more");
    report.classList.toggle("lab-rep-more", on);
    detBtn.setAttribute("aria-pressed", String(on));
  });
}
function renderReport(t) {
  const end = t >= finPhase.t0;
  const show = end && !reportDismissed;
  if (end) renderReportBody(roundsDoneAt(t));
  if (report.hidden === end) report.hidden = !end;
  report.classList.toggle("lab-rep-folded", end && !show);
  report.querySelector(".lab-rep-main").inert = !show;
  const fold = report.querySelector("[data-report-fold]");
  fold.setAttribute("aria-expanded", String(show));
  fold.setAttribute("aria-label", show ? "Replier le bilan" : "Déplier le bilan");
  fold.firstElementChild.textContent = show ? "›" : "‹";
  if (btnReport.hidden === end) btnReport.hidden = !end;
  btnReport.setAttribute("aria-pressed", String(show));
  /* « Reprendre » n'a plus de sens une fois la bataille finie (L2). */
  if (btnPause.hidden !== end) btnPause.hidden = end;
  banner.classList.toggle("lab-with-report", show);
  document.body.classList.toggle("lab-reporting", show);
  document.body.classList.toggle("lab-rep-docked", end && !show);
  syncCtlFade(); /* QA R2 n°2 : « Bilan » apparaît/disparaît → largeur défilable recalculée */
}
function labRender(t) {
  renderInspect(t);
  renderReport(t);
  /* QA R1 n°10 : pendant la lecture, une formation anéantie ne garde pas
     son infobulle au survol (elle n'est plus recalculée qu'au mouvement). */
  if (tip && !tip.hidden && hovered && !soldiers[hovered.key].some((x) => x.fallT > t)) tip.hidden = true;
}

__COMPOSE_JS__
window.addEventListener("hashchange", () => location.reload());

/* Boutons de la bataille : composer, partager. */
document.querySelector("[data-open-compose]").addEventListener("click", () => openCompose(PLACEMENT));
const shareOut = document.querySelector("[data-share-out]");
document.querySelector("[data-share]").addEventListener("click", () => copyLink(CURRENT_HASH, shareOut));

/* ── Raccourcis : espace = pause, ←/→ = ±5 s, R = rejouer, Échap = fermer ── */
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target && e.target.tagName;
  if (e.key === "Escape") {
    if (!compose.hidden) closeCompose(true);
    else if (selected) select(null);
    else if (helpPanel.hasAttribute("open")) btnHelp.click();
    return;
  }
  if (!compose.hidden || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (e.code === "Space") {
    if (tag === "BUTTON") return; // le bouton focalisé s'active déjà
    e.preventDefault();
    btnPause.click();
  } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
    e.preventDefault();
    seek(simT + (e.code === "ArrowLeft" ? -5 : 5));
  } else if (e.code === "KeyR") {
    btnReplay.click();
  }
});
/* Vitesse conservée d'une visite à l'autre. */
try {
  const sp = localStorage.getItem("ws-lab-speed");
  if (sp && [...speedSel.options].some((o) => o.value === sp)) { speedSel.value = sp; speedFactor = parseFloat(sp); }
  speedSel.addEventListener("change", () => { try { localStorage.setItem("ws-lab-speed", speedSel.value); } catch { /* stockage indisponible */ } });
} catch { /* stockage indisponible */ }
btnReplay.addEventListener("click", () => { reportDismissed = false; });

/* Lancement : sans lien de partage, la page s'ouvre sur le composeur (la
   grande bataille par défaut chargée, scène figée derrière). */
if (!FROM_LINK) openCompose(PLACEMENT, LAB_ERROR || null);

seek(0);
/* Sonde d'état pour les vérifications drive. */
window.__lab = {
  seek, total: TOTAL, view: () => ({ orb: cloneView(orb), goal: cloneView(goal), home: cloneView(home), followAction }),
  phases: phases.map((p) => ({ t: p.t, t0: p.t0, t1: p.t1, label: p.label })),
  events: events.map((e) => ({ t: e.t, text: e.text, strong: e.strong })),
  bursts: bursts.map((b) => ({ t0: b.t0, n: b.n, shake: b.shake, ring: b.ring })),
  screenOf: (kind, side) => {
    const f = built.find((x) => (base(x.id) === kind || x.kind === kind) && x.side === side);
    const v = centroid(f, distAt(simT), 0.8).project(camera);
    const rect = dom.getBoundingClientRect();
    return [Math.round(rect.left + (v.x + 1) / 2 * rect.width), Math.round(rect.top + (1 - v.y) / 2 * rect.height)];
  },
  pick: (x, y) => { const f = pickFormation(x, y); return f ? base(f.id) + f.side : null; },
  arcCount: () => arcOf.size,
  /* Labo BÊTA : sélection / inspection, bilan, composeur */
  select: (kind, side) => { const f = built.find((x) => (base(x.id) === kind || x.kind === kind) && x.side === side); select(f); return !!f; },
  selected: () => (selected ? selected.key : null),
  inspectText: () => (inspect.hidden ? null : inspect.innerText),
  report: () => reportAt(ROUNDS.length),
  reportAt: (n) => reportAt(Math.max(0, Math.min(ROUNDS.length, n | 0))),
  reportOpen: () => !report.hidden,
  composeOpen: () => !compose.hidden,
  hash: CURRENT_HASH, fromLink: FROM_LINK, seed: DUEL.seed, winner: DUEL.result.winner, rounds: DUEL.rounds.length,
  duelJson: () => JSON.stringify(DUEL),
  /* v5 : sondes de vérification (caméra posée sur une formation, coût GPU) */
  look: (name, side, radius = 22, theta = 0.9, phi = 0.95) => {
    camTouched = true;
    const f = built.find((x) => (base(x.id) === name || x.kind === name) && x.side === side);
    if (!f) return false;
    recentring = null; followAction = false;
    const c = centroid(f, simT, 1.5);
    Object.assign(goal, { theta, phi, radius, target: c.clone() });
    Object.assign(orb, cloneView(goal));
    return true;
  },
  perf: () => ({ pixelRatio, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, projectiles: arrowsPlan.length }),
  formations: () => built.map((f) => ({ key: f.key, kind: f.kind, name: nameOf(f.id)[1], laneZ: Math.round(f.laneZ * 10) / 10, total: f.total, alive: soldiers[f.key].filter((x) => x.fallT > simT).length })),
  arcVisible: () => [...arcOf].filter(([, a]) => a.g.visible).map(([f]) => base(f.id) + f.side),
  arcText: (kind, side) => { const f = built.find((x) => (base(x.id) === kind || x.kind === kind) && x.side === side); return arcOf.get(f)?.text ?? null; },
  /* v4 : positions (unités de log) à simT, et positions du log par round */
  posLog: () => Object.fromEntries(built.map((f) => [keyOf(f), Math.round(posLogAt(keyOf(f), simT))])),
  roundEnd: (r) => phases.filter((p) => p.round === r).reduce((m, p) => Math.max(m, p.t1), 0),
  /* diorama-v3 : MORTS AU SOL — position monde (x, z) de chaque soldat
     tombé, relevée juste après sa chute puis à 4 instants ultérieurs (dont
     un scrub ARRIÈRE depuis la fin) : dérive max attendue = 0. Et chaque
     troupe anéantie : son fanion ne bouge plus après sa dernière perte. */
  deadProbe: () => {
    const keep = simT;
    const wpos = (f, i) => { const s = f.slots.find((x) => !x.weapon); s.mesh.getMatrixAt(i, _m); _v.setFromMatrixPosition(_m); return [_v.x + f.group.position.x, _v.z + f.group.position.z]; };
    const dead = [];
    for (const f of built) soldiers[f.key].forEach((sd, i) => { if (isFinite(sd.fallT) && sd.fallT < TOTAL) dead.push({ f, i, t: sd.fallT }); });
    const ref = new Map();
    for (const d of dead) { seek(d.t + 0.02); ref.set(d, wpos(d.f, d.i)); }
    let drift = 0, worst = null, checks = 0;
    const probeAt = (t) => { seek(t); for (const d of dead) { if (d.t > t) continue; const p = wpos(d.f, d.i), r = ref.get(d); const dd = Math.hypot(p[0] - r[0], p[1] - r[1]); checks++; if (dd > drift) { drift = dd; worst = d.f.key + "#" + d.i; } } };
    for (const t of [TOTAL, TOTAL * 0.75, TOTAL * 0.5, TOTAL * 0.9]) probeAt(t); // fin puis scrub arrière
    const wiped = built.filter((f) => isFinite(f.tEnd));
    let flagDrift = 0;
    for (const f of wiped) { seek(f.tEnd); const a = f.group.position.clone(); seek(TOTAL); flagDrift = Math.max(flagDrift, a.distanceTo(f.group.position)); }
    /* contrôle : les soldats tombés de la v5 suivaient-ils leur formation ? (mouvement de la formation après la chute) */
    let groupMoveAfterDeath = 0;
    for (const d of dead) groupMoveAfterDeath = Math.max(groupMoveAfterDeath, Math.abs(worldX(posLogAt(keyOf(d.f), TOTAL)) - worldX(posLogAt(keyOf(d.f), d.t))));
    /* cas d'illustration : troupe SURVIVANTE qui s'est le plus déplacée
       après ses premières pertes (capture « morts au sol ») */
    const tEndView = finPhase.t0 - 0.4;
    let best = null;
    for (const f of built) {
      if (isFinite(f.tEnd)) continue;
      const ds = dead.filter((d) => d.f === f && d.t < tEndView);
      if (!ds.length) continue;
      const mv = Math.max(...ds.map((d) => Math.hypot(offsetX(f, tEndView) - offsetX(f, d.t), offsetZ(f, tEndView) - offsetZ(f, d.t))));
      if (!best || mv > best.move) best = { kind: base(f.id), side: f.side, move: Math.round(mv * 10) / 10, deaths: ds.length, t: tEndView };
    }
    seek(keep);
    return { best, fallen: dead.length, checks, maxDrift: Math.round(drift * 1000) / 1000, worst, wiped: wiped.map((f) => f.key), flagDrift: Math.round(flagDrift * 1000) / 1000, logMoveAfterDeath: Math.round(groupMoveAfterDeath * 100) / 100 };
  },
  /* diorama-v3 : impacts (explosions, poussière), points d'effets, pause */
  fx: () => ({ booms: booms.map((b) => ({ t: b.t, x: b.at.x, z: b.at.z, boom: b.boom })), dusts: dusts.length, quakes: quakes.length, points: fxN, craters: craterMesh.count,
    shapes: Object.fromEntries(Object.entries(PMESH).map(([k, m]) => [k, m.count])),
    kinds: [...new Set(arrowsPlan.map((a) => Object.keys(PROJ).find((k) => PROJ[k] === a.pj) || "variante"))] }),
  pause: () => { paused = true; syncPauseBtn(); },
  lookAt: (x, z, radius = 30, theta = 0.9, phi = 0.9) => {
    camTouched = true; recentring = null; followAction = false;
    Object.assign(goal, { theta, phi, radius, target: new THREE.Vector3(x, 2, z) });
    Object.assign(orb, cloneView(goal));
  },
  arrows: () => ({ planHit: arrowsPlan.filter((a) => !a.miss).length, planMiss: arrowsPlan.filter((a) => a.miss && !a.extra).length, extra: arrowsPlan.filter((a) => a.extra).length, ...shotTotals,
    grounded: arrowsPlan.filter((a) => a.miss && a.visible && simT >= a.t0 + a.dur).length }),
  /* Sonde mineurs-v3 (lecture seule) : projectiles d'un type de PROJ —
     calendrier (t0, durée) et, à l'instant affiché, position monde + NDC
     des instances visibles (en vol ou plantées). */
  projs: (kind) => {
    const pj = PROJ[kind], v = new THREE.Vector3();
    const mine = arrowsPlan.filter((a) => a.pj === pj);
    return { plan: mine.map((a) => ({ t0: a.t0, dur: a.dur, miss: a.miss })), len: pj && pj.len, thick: pj && pj.thick, color: pj && pj.color,
      vis: mine.filter((a) => a.visible).map((a) => {
        const q = (simT - a.t0) / a.dur;
        if (q < 1) trajAt(a, q, v); else v.setFromMatrixPosition(a.groundM);
        const w = { x: v.x, y: v.y, z: v.z, flying: q < 1 };
        v.project(camera);
        return { ...w, nx: v.x, ny: v.y };
      }) };
  },
};
window.__sceneinfo = () => {
  const ndc = built.map((f) => {
    const v = f.group.position.clone();
    v.y = 1.5;
    v.project(camera);
    return [f.id.slice(-8), Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100];
  });
  const s = standingAt(simT);
  return JSON.stringify({
    ndc,
    journal: [...document.querySelectorAll(".lab-j-row")].map((r) => r.textContent),
    A: counterA.textContent,
    B: counterB.textContent,
    standingA: s.a, standingB: s.b,
    byForm: built.map((f) => f.side + ":" + base(f.id) + ":" + soldiers[f.key].filter((x) => x.fallT > simT).length),
    phase: (phases.find((x) => simT < x.t1) || finPhase).t,
    simT: Math.round(simT * 10) / 10,
    total: TOTAL,
    arrowsVisible: arrowsPlan.filter((a) => a.visible).length,
    fallen: Object.values(soldiers).flat().filter((x) => x.fallT <= simT).length,
    banner: banner.hasAttribute("open"),
    followAction,
  });
};
/* diorama-v4 (S0) : sondes de vérification des types et des effets. */
const VIT = (() => {
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x1b1f26);
  sc.add(new THREE.HemisphereLight(0xdfe6f0, 0x3a3f47, 1.4));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(4, 9, 6); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const rt = new THREE.WebGLRenderTarget(256, 256);
  return { sc, cam, rt };
})();
const VIEW = { profil: [Math.PI / 2, 1.45], "trois-quarts": [0.9, 0.95] };
const FAM_R = { infanterie: [4.5, 1.0], montures: [7.5, 1.6], artillerie: [12, 1.4] };
Object.assign(window.__lab, {
  types: () => Object.entries(DIO.TYPES).map(([type, d]) => ({ type, family: d.family, exemple: d.exemple, ids: d.ids, tris: DIO.tris(type, null), slots: Object.keys(DIO.model(type, null)) })),
  typeStats: () => Object.fromEntries(Object.entries(DIO.TYPES).flatMap(([type, d]) => [null, ...new Set(d.ids.map((x) => x.split(":")[1]).filter(Boolean))].map((v) => [type + (v ? ":" + v : ""), DIO.tris(type, v)]))),
  fxLog: (t = simT) => FXCORE.fxLog(t),
  fxPrims: () => FXCORE.count(),
  fxFirst: (type) => FXCORE.first(type),
  /* diorama-v4b : animations P2 (recoil / lunge), effets de marche, demi-tour rear */
  fxAnim: (key, t = simT) => ({ ...FXCORE.anim(key, t) }),
  fxAnimTimes: (key) => FXCORE.animTimes(key),
  fxRollPts: () => FXCORE.rollPts(),
  fxRollers: () => FXCORE.rollers(),
  soldierWorld: (key, i) => { const f = formOfKey(key); const s = f.slots.find((x) => !x.weapon); s.mesh.getMatrixAt(i, _m); const q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(); _m.decompose(p, q, sc); const e = new THREE.Euler().setFromQuaternion(q, "YZX"); return { x: p.x + f.group.position.x, y: p.y, z: p.z + f.group.position.z, yaw: e.y, pitch: e.z }; },
  firstShotT: (key) => formOfKey(key).firstShotT ?? null,
  fxDef: (type, v = null) => DIO.fxOf(type, v),
  formTypes: () => built.map((f) => ({ key: f.key, kind: f.kind, type: f.type, variant: f.variant, laneZ: f.laneZ, total: f.total })),
  /* m31 : décor (effectifs par essence, emprise évitée) + formations en LOD détaillé */
  decor: () => ({ ...DECOR.counts, bounds: DECOR.bounds.map((v) => Math.round(v)), lodHi: built.filter((f) => f.lodHi && f.slots[0] && f.slots[0].mesh.userData.geoLo).length, lodTotal: built.filter((f) => f.slots[0] && f.slots[0].mesh.userData.geoLo).length }),
  decorShow: (on) => { scene.traverse((o) => { if (o.userData.decor) o.visible = !!on; }); },
  lodForce: (hi) => { for (const f of built) for (const s of f.slots) if (s.mesh.userData.geoLo) { s.mesh.geometry = hi ? s.mesh.userData.geoHi : s.mesh.userData.geoLo; s.mesh.visible = s.mesh.geometry !== EMPTY_GEO; } },
  fxSig: () => Object.fromEntries(Object.keys(DIO.FX).map((t) => [t, DIO.FX[t].cls])),
  /* Un soldat seul (camp A, fond uni, sans brouillard) → RGBA base64. */
  vitrine: (type, variant = null, view = "profil") => {
    const d = DIO.TYPES[type];
    if (!d) return null;
    const geos = DIO.model(type, variant), g = new THREE.Group();
    for (const [slot, geo] of Object.entries(geos)) {
      const m = slot === "camp" ? new THREE.MeshStandardMaterial({ color: CAMP_COL.A, roughness: 0.75 }) : matOf(slot, "A");
      g.add(new THREE.Mesh(geo, m));
    }
    VIT.sc.add(g);
    const [R, h] = FAM_R[d.family] || FAM_R.infanterie, [th, ph] = VIEW[view] || VIEW.profil;
    VIT.cam.position.set(R * Math.sin(ph) * Math.cos(th), h + R * Math.cos(ph), R * Math.sin(ph) * Math.sin(th));
    VIT.cam.lookAt(0, h, 0);
    renderer.setRenderTarget(VIT.rt);
    renderer.render(VIT.sc, VIT.cam);
    const px = new Uint8Array(256 * 256 * 4);
    renderer.readRenderTargetPixels(VIT.rt, 0, 0, 256, 256, px);
    renderer.setRenderTarget(null);
    VIT.sc.remove(g);
    for (const c of g.children) if (c.material !== matOf("dark", "A") && c.material.dispose && !Object.values(MATS).includes(c.material)) c.material.dispose();
    let b = ""; for (let i = 0; i < px.length; i += 8192) b += String.fromCharCode.apply(null, px.subarray(i, i + 8192));
    return btoa(b);
  },
});
requestAnimationFrame(loop);
`;

/* ═══ Page HTML (autonome, charte sombre, boutons discrets) ═══ */
const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
:root{--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
html,body{height:100%;background:#07090c;overflow:hidden;font-family:var(--mono)}
.stage{position:fixed;inset:0}
.stage canvas{display:block;touch-action:none}
.lab-ui{position:fixed;z-index:10;color:#c9d1dc;font-size:12px;letter-spacing:.03em}
/* L2 : deux colonnes HUD — gauche (marque, statut, journal), droite
   (score en direct, fiche SOUS le score). Colonnes transparentes aux clics. */
.lab-hud-l,.lab-hud-r{display:flex;flex-direction:column;gap:6px;pointer-events:none}
.lab-hud-l>*,.lab-hud-r>*{pointer-events:auto}
.lab-hud-l{top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));align-items:flex-start;max-width:min(430px,calc(100vw - 32px - 250px))}
.lab-hud-r{top:calc(14px + env(safe-area-inset-top));right:calc(16px + env(safe-area-inset-right));align-items:flex-end;gap:8px;width:min(340px,calc(100vw - 32px))}
.lab-count{display:grid;gap:6px;width:230px;padding:9px 12px;border-radius:10px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);color:#fff}
.lab-sc{display:grid;grid-template-columns:1fr auto;align-items:baseline;column-gap:8px;font-size:12px;line-height:1.3;white-space:nowrap}
.lab-sc b{font-weight:600;color:#f0f3f7;font-variant-numeric:tabular-nums}
.lab-sc-bar{grid-column:1/-1;display:block;height:5px;margin-top:3px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
.lab-sc-bar>span{display:block;height:100%;opacity:.9;transition:width .3s ease-out}
/* mobile : score sur UNE ligne (pastille + nombre + barre par armée, noms
   lus par les lecteurs d'écran) ; marque à gauche, statut et journal en
   pleine largeur dessous. */
@media (max-width:520px){
  .lab-hud-r{width:auto}
  .lab-count{width:150px;grid-template-columns:1fr 1fr;column-gap:10px;padding:6px 9px}
  .lab-sc{font-size:11px;grid-template-columns:auto 1fr;column-gap:4px}
  .lab-sc .dot{margin-right:0}
  .lab-sc-bar{margin-top:2px;height:4px}
  .lab-sc-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
}
.lab-scrub{position:fixed;bottom:calc(58px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));right:calc(16px + env(safe-area-inset-right));z-index:10;display:flex;align-items:center;gap:10px;padding:6px 12px;border-radius:8px;background:rgba(8,10,14,.62);backdrop-filter:blur(6px);color:#fff;font-size:11px}
.lab-scrub input{flex:1;min-width:0;accent-color:#fbbf24}.lab-scrub output{flex:none;font-variant-numeric:tabular-nums;min-width:9ch;text-align:right}
.lab-controls select{font:500 12px/1 var(--mono);color:#c9d1dc;background:color-mix(in srgb,#141a23 85%,transparent);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:7px 6px;backdrop-filter:blur(6px)}
.lab-count .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline}
.lab-status{padding:8px 12px;border-radius:8px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#fff;max-width:100%;line-height:1.4}
.lab-controls{bottom:calc(14px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));right:calc(60px + env(safe-area-inset-right));display:flex;flex-wrap:wrap;gap:8px}
.lab-controls button,.lab-help{
  font:500 12px/1 var(--mono);color:#c9d1dc;background:color-mix(in srgb,#141a23 85%,transparent);
  border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:8px 14px;cursor:pointer;letter-spacing:.04em;
  backdrop-filter:blur(6px);
}
.lab-controls button:hover,.lab-help:hover{background:#1b2330;color:#f0f3f7}
.lab-controls button:focus-visible,.lab-help:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
.lab-controls button.lab-on{border-color:#fbbf24;color:#fbbf24}
.lab-help{position:fixed;bottom:calc(14px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));width:34px;height:32px;padding:0;font-size:14px;z-index:10}
.lab-help-panel{position:fixed;bottom:calc(54px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));display:none;padding:12px 14px;border-radius:10px;background:color-mix(in srgb,#0d1117 90%,transparent);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#c9d1dc;font-size:11px;line-height:1.8;z-index:10}
.lab-help-panel[open]{display:block}
.lab-legend{display:grid;grid-template-columns:repeat(2,auto);gap:2px 14px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12)}
.lab-leg-row{display:flex;align-items:center;gap:6px;white-space:nowrap;line-height:1.5}
.lab-j-icon svg,.lab-leg-row svg{display:block;flex:none}
@media (max-width:520px){.lab-hud-l{max-width:calc(100vw - 32px)}.lab-hud-l .lab-brand{max-width:calc(100vw - 32px - 160px)}.lab-brand h1{min-width:0}.lab-status{font-size:11px;padding:6px 9px}.lab-journal .lab-j-row:nth-last-child(n+3){display:none}.lab-j-row{font-size:10px;padding:6px 9px}.lab-help-panel{max-width:66vw}.lab-controls{gap:6px}.lab-controls button{padding-left:9px!important;padding-right:9px!important}.lab-scrub{bottom:calc(96px + env(safe-area-inset-bottom))}}
.lab-journal{display:flex;flex-direction:column;gap:6px;max-width:100%}
.lab-j-strong{border-color:rgba(255,196,107,.65)!important;background:rgba(46,28,8,.88)!important;color:#ffe3b0!important}
.lab-tip{position:fixed;left:0;top:0;z-index:12;pointer-events:none;padding:5px 9px;border-radius:6px;background:rgba(8,10,14,.85);border:1px solid rgba(255,255,255,.16);color:#f0f3f7;font-size:11px;white-space:nowrap}
.lab-tip[hidden]{display:none}
.lab-j-row{display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:8px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#fff;font:500 11px/1.35 var(--mono);letter-spacing:.02em;text-shadow:0 1px 2px rgba(0,0,0,.6);animation:lab-fade .5s ease-out}
.lab-j-icon{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;flex:none}
@keyframes lab-fade{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.lab-banner{position:fixed;inset:0;display:none;place-items:center;z-index:20;pointer-events:none}
.lab-banner[open]{display:grid}
.lab-banner>span{padding:18px 34px;border-radius:12px;background:rgba(8,10,14,.72);border:1px solid rgba(255,255,255,.3);backdrop-filter:blur(8px);color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.9);font:600 clamp(20px,4vw,34px)/1 var(--mono);letter-spacing:.18em;text-transform:uppercase;animation:lab-fade .8s ease-out}
`;

const CSS_LAB = String.raw`
/* ═══ Laboratoire de bataille (BÊTA) — palette WS ATLAS existante ═══ */
.lab-brand{display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:8px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);max-width:100%;white-space:nowrap}
.lab-brand h1{font:600 13px/1.2 var(--mono);color:#f0f3f7;letter-spacing:.04em;overflow:hidden;text-overflow:ellipsis}
.lab-back{color:#8b96a5;text-decoration:none;font-size:11px;letter-spacing:.06em;padding-right:10px;border-right:1px solid rgba(255,255,255,.14)}
.lab-back:hover{color:#f0f3f7}
.lab-back:focus-visible,.lab-x:focus-visible,.lab-controls select:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
.lab-beta{display:inline-block;padding:2px 6px;border-radius:4px;border:1px solid color-mix(in srgb,#f59e0b 45%,transparent);color:#fbbf24;font:600 10px/1.2 var(--mono);letter-spacing:.12em;vertical-align:middle}
.lab-beta-txt{color:#fbbf24;font-weight:600;letter-spacing:.1em}
.lab-muted{color:#8b96a5}
.lab-warn{color:#fbbf24}
.lab-x{flex:none;width:28px;height:28px;border-radius:6px;border:1px solid rgba(255,255,255,.14);background:#141a23;color:#c9d1dc;font:500 16px/1 var(--mono);cursor:pointer}
.lab-x:hover{background:#1b2330;color:#f0f3f7}
.lab-controls button.lab-primary,.lab-compose .lab-primary{border-color:color-mix(in srgb,#f59e0b 55%,transparent);color:#fbbf24}
.lab-share-out{align-self:center;color:#8b96a5;font-size:11px;max-width:40vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lab-bar{display:block;height:3px;margin-top:4px;border-radius:2px;background:rgba(255,255,255,.08);overflow:hidden}
.lab-bar>span{display:block;height:100%;opacity:.85}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px}
/* Inspection (haut droite ; mobile : feuille repliable en bas) */
.lab-inspect{width:100%;max-height:calc(100vh - 230px);overflow:auto;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,#0d1117 92%,transparent);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);color:#c9d1dc;font-size:11.5px;line-height:1.45}
.lab-inspect[hidden]{display:none}
.lab-in-bar{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.lab-in-head{flex:1;display:flex;align-items:center;gap:8px;min-width:0}
.lab-in-head svg{flex:none;width:18px;height:18px}
.lab-in-title{font-weight:600;color:#f0f3f7;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
/* Fiche épurée (L2) : pastille d'armée, phrase de rôle, 3 blocs */
.lab-army{flex:none;display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:color-mix(in srgb,#141a23 80%,transparent);font-size:10.5px;color:#c9d1dc;white-space:nowrap}
.lab-army .dot{width:8px;height:8px;margin-right:5px}
.lab-army .lab-muted{margin-left:4px;font-size:10px}
.lab-in-role{margin:0 0 8px;color:#c9d1dc;font-size:11.5px;line-height:1.45}
.lab-in-sec{padding-top:7px;margin-top:7px;border-top:1px solid rgba(255,255,255,.08)}
.lab-in-sec h3{margin:0 0 5px;font:600 10.5px/1.3 var(--mono);color:#f0f3f7;letter-spacing:.08em;text-transform:uppercase}
.lab-in-sec h3 .lab-muted{text-transform:none;letter-spacing:.02em;font-weight:400}
.lab-in-row{display:grid;grid-template-columns:8.8em minmax(0,1fr);gap:8px;padding:2px 0}
.lab-in-k{color:#8b96a5}
.lab-in-v{color:#f0f3f7;min-width:0}
.lab-gauges{display:grid;gap:3px;margin-bottom:3px}
.lab-g{display:grid;grid-template-columns:8.8em auto;gap:8px;align-items:center}
.lab-g-k{color:#8b96a5}
.lab-g-v{display:inline-flex;gap:3px}
.lab-g-v i{display:block;width:18px;height:7px;border-radius:2px;background:rgba(255,255,255,.08)}
.lab-g-v i.lab-on{background:color-mix(in srgb,#f0f3f7 85%,transparent)}
.lab-in-det{margin-top:8px;border-top:1px solid rgba(255,255,255,.08);padding-top:6px}
.lab-in-det summary{cursor:pointer;color:#8b96a5;font-size:11px;letter-spacing:.04em;padding:4px 0;list-style-position:inside}
.lab-in-det summary:hover{color:#f0f3f7}
.lab-in-det summary:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
.lab-in-det[open] summary{color:#c9d1dc;margin-bottom:3px}
@media (max-width:640px){
  .lab-inspect{position:fixed;top:auto;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));bottom:calc(98px + env(safe-area-inset-bottom));width:auto;max-height:46vh;z-index:11}
  /* QA R1 n°20 : le tap sur l'en-tête repliable ne sélectionne plus le
     texte (bande bleu-vert hors palette) ni n'esquisse de tap-highlight. */
  .lab-in-head{cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
  .lab-inspect.lab-collapsed .lab-in-body{display:none}
  .lab-inspect.lab-collapsed .lab-in-bar{margin-bottom:0}
}
/* QA R1 n°11 : le bilan ouvert masque l'inspection (le panneau dépassait
   à droite du bilan, fragments lisibles derrière) ; le class part avec la
   fermeture → l'inspection revient, sans perdre la sélection. */
body.lab-reporting .lab-inspect{display:none}
/* Bilan de fin (L2) : PANNEAU LATÉRAL droit, rétractable par sa poignée
   (replié : seule la poignée reste, la scène est dégagée). */
.lab-banner{grid-template-rows:auto;align-content:center;justify-items:center;gap:14px}
.lab-banner>span{max-width:calc(100vw - 32px);text-align:center;line-height:1.25}
.lab-banner.lab-with-report{align-content:start;padding-top:calc(150px + env(safe-area-inset-top));padding-right:min(600px,calc(100vw - 32px))}
.lab-report{position:fixed;top:calc(104px + env(safe-area-inset-top));right:calc(16px + env(safe-area-inset-right));max-height:calc(100vh - 204px - env(safe-area-inset-top) - env(safe-area-inset-bottom));z-index:21;display:flex;width:min(580px,calc(100vw - 32px));pointer-events:auto;border-radius:12px;background:color-mix(in srgb,#0d1117 94%,transparent);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(8px);color:#c9d1dc;font-size:11.5px;animation:lab-fade .6s ease-out}
.lab-report[hidden]{display:none}
/* replié : le contenu part, il ne reste que la poignée (bord droit) */
.lab-report.lab-rep-folded{width:34px;height:96px;animation:none}
.lab-report.lab-rep-folded .lab-rep-main{display:none}
.lab-report.lab-rep-folded .lab-rep-fold{border-right:0;border-radius:12px}
.lab-report.lab-rep-more{width:min(780px,calc(100vw - 32px))}
@media (min-width:641px){.lab-report.lab-rep-folded.lab-rep-more{width:34px}}
.lab-banner.lab-with-report:has(.lab-rep-more){padding-right:min(800px,calc(100vw - 32px))}
@media (min-width:641px){body.lab-rep-docked .lab-inspect{width:calc(100% - 42px);margin-right:42px}}
.lab-rep-fold{flex:none;width:34px;border:0;border-right:1px solid rgba(255,255,255,.08);border-radius:12px 0 0 12px;background:transparent;color:#c9d1dc;font:500 18px/1 var(--mono);cursor:pointer}
.lab-rep-fold:hover{background:rgba(255,255,255,.04);color:#f0f3f7}
.lab-rep-fold:focus-visible,.lab-rep-det:focus-visible{outline:2px solid #fbbf24;outline-offset:-2px}
.lab-rep-main{flex:1;min-width:0;overflow:auto;padding:12px 14px}
.lab-rep-det{font:500 11px/1 var(--mono);color:#c9d1dc;background:#141a23;border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:6px 10px;cursor:pointer}
.lab-rep-det:hover{background:#1b2330;color:#f0f3f7}
.lab-rep-det[aria-pressed="true"]{border-color:#fbbf24;color:#fbbf24}
.lab-report:not(.lab-rep-more) .lab-opt{display:none}
.lab-badge{flex:none;margin-left:2px;padding:1px 6px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:#8b96a5;font-size:10px;letter-spacing:.04em}
.lab-rep-note{margin-top:2px}
.lab-rep-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
.lab-rep-head h2{font:600 13px/1.2 var(--mono);color:#f0f3f7;letter-spacing:.06em;text-transform:uppercase}
.lab-rep-top{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:12px}
.lab-rep-top p{flex:1 1 260px;font-size:11px;line-height:1.5}
.lab-chart{flex:none;width:300px;max-width:100%;height:auto}
.lab-chart text{fill:#8b96a5;font:10px ui-monospace,monospace}
.lab-rep-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
.lab-rep-grid>table{min-width:0}
body.lab-reporting .lab-journal{display:none}
.lab-rep-t{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.lab-rep-t caption{text-align:left;color:#f0f3f7;font-weight:600;padding:2px 0 6px}
.lab-rep-t th,.lab-rep-t td{padding:4px 6px;border-top:1px solid rgba(255,255,255,.08);text-align:left;font-weight:400;vertical-align:top}
.lab-rep-t thead th{color:#8b96a5;font-size:10.5px;border-top:0;white-space:nowrap}
.lab-rep-t tbody th{display:flex;align-items:center;gap:6px;color:#f0f3f7;white-space:nowrap}
.lab-rep-t tbody th svg{flex:none}
.lab-rep-t tbody tr:hover{background:rgba(255,255,255,.04)}
.lab-num{text-align:right!important;white-space:nowrap}
.lab-loss .lab-muted{font-size:10px}
@media (max-width:1040px){.lab-rep-grid{grid-template-columns:minmax(0,1fr)}}
/* QA R1 n°24 : hauteurs de ligne uniformes entre camps A et B. La cause :
   la grille étirait la table la plus courte à la hauteur de l'autre
   (l'excédent se répartissait sur ses lignes — 40 px contre 34) ; les
   tables restent à leur hauteur naturelle + hauteur de ligne fixe. */
.lab-rep-grid>table{align-self:start}
.lab-rep-t tbody th,.lab-rep-t tbody td{height:34px;vertical-align:middle}
@media (max-width:640px){
  /* mobile : le bilan devient une feuille du bas, repliée sur sa poignée */
  .lab-report{flex-direction:column;top:auto;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));bottom:calc(98px + env(safe-area-inset-bottom));width:auto;max-height:58vh}
  .lab-dg{display:none}
  .lab-rep-t th,.lab-rep-t td{padding:4px 4px}
  .lab-rep-t tbody th{white-space:normal;flex-wrap:wrap;row-gap:2px}
  .lab-report.lab-rep-folded{width:auto;height:34px}
  .lab-report.lab-rep-folded .lab-rep-fold{border-bottom:0}
  .lab-report.lab-rep-more{width:auto}
  .lab-rep-fold{width:auto;height:34px;border-right:0;border-bottom:1px solid rgba(255,255,255,.08);border-radius:12px 12px 0 0}
  .lab-rep-fold>span{display:inline-block;transform:rotate(90deg)}
  .lab-banner.lab-with-report{padding-right:0;padding-top:calc(120px + env(safe-area-inset-top))}
}
@media (max-width:520px){.lab-report{bottom:calc(132px + env(safe-area-inset-bottom))}.lab-banner.lab-with-report>span{font-size:18px;padding:10px 18px}}
__COMPOSE_CSS__
.lab-short{display:none}
/* QA R1 n°4 + n°6 : contrôles sur UNE ligne défilante jusqu'à 900 px —
   le bouton « Bilan » de fin faisait passer la barre sur 2 rangées dont la
   première glissait sous le scrub ; à 390 la moitié des boutons était
   hors champ sans aucun indice de défilement. L'output de partage reste
   sur la même ligne : plus de ligne fantôme.
   QA R2 n°2 : le dégradé de bord droit n'est PLUS permanent — posé/retiré
   en JS (.lab-ctl-more / .lab-ctl-less, syncCtlFade) selon l'état réel du
   défilement : sans débordement ou une fois défilé au bout, le dernier
   bouton (« Partager »/« Bilan ») ne paraît plus désactivé ; à gauche, un
   léger dégradé signale le contenu déjà défilé. Libellé « Suivre » (le
   suffixe .lab-long part) pour que la barre tienne sans défilement sur
   tablette. */
@media (max-width:900px){
  .lab-controls{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
  .lab-controls::-webkit-scrollbar{display:none}
  .lab-controls>*{flex:none}
  .lab-controls.lab-ctl-more{-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)}
  .lab-controls.lab-ctl-less{-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 6%);mask-image:linear-gradient(90deg,transparent 0,#000 6%)}
  .lab-controls.lab-ctl-more.lab-ctl-less{-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 6%,#000 85%,transparent);mask-image:linear-gradient(90deg,transparent 0,#000 6%,#000 85%,transparent)}
  .lab-controls .lab-long{display:none}
  .lab-scrub{bottom:calc(56px + env(safe-area-inset-bottom))}
}
@media (max-width:520px){
  .lab-brand{gap:7px;padding:6px 9px}.lab-back span{display:none}.lab-brand h1{font-size:12px}.lab-share-out{display:none}
  .lab-long{display:none}.lab-short{display:inline}
}
@media (prefers-reduced-motion:reduce){.lab-report,.lab-j-row,.lab-banner>span{animation:none!important}}
`;

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Laboratoire de bataille (BÊTA) · WS ATLAS</title>
<style>${CSS}${CSS_LAB.replace("__COMPOSE_CSS__", () => COMPOSE_CSS)}</style>
</head>
<body>
<div class="stage" id="stage"></div>
<div class="lab-ui lab-hud-l">
<header class="lab-brand">
  <a href="/" class="lab-back" aria-label="Retour aux stats WS ATLAS">← <span>WS ATLAS</span></a>
  <h1><span class="lab-long">Laboratoire</span><span class="lab-short">Labo</span> de bataille</h1>
  <span class="lab-beta" title="Version bêta : moteur expérimental, résultats indicatifs">BÊTA</span>
</header>
<div class="lab-status" data-status>Les deux armées se font face, encore hors de portée</div>
<div class="lab-journal" data-journal aria-live="polite"></div>
</div>
<div class="lab-ui lab-hud-r">
<div class="lab-count" data-counts role="group" aria-label="Score en direct : soldats debout par armée">
  <div class="lab-sc"><span><span class="dot" style="background:${CAMP_A}"></span><span class="lab-sc-name">Armée bleue</span></span><b data-count-a>${COUNT_A}</b><span class="lab-sc-bar"><span data-score-bar-a style="width:100%;background:${CAMP_A}"></span></span></div>
  <div class="lab-sc"><span><span class="dot" style="background:${CAMP_B}"></span><span class="lab-sc-name">Armée rouge</span></span><b data-count-b>${COUNT_B}</b><span class="lab-sc-bar"><span data-score-bar-b style="width:100%;background:${CAMP_B}"></span></span></div>
</div>
<aside class="lab-inspect" data-inspect hidden aria-label="Fiche de la troupe sélectionnée" aria-live="polite">
  <div class="lab-in-bar"><div class="lab-in-head" data-inspect-head></div><button type="button" class="lab-x" data-inspect-close aria-label="Fermer la fiche">×</button></div>
  <div class="lab-in-body" data-inspect-body></div>
</aside>
</div>
<div class="lab-ui lab-controls" data-controls>
  <button data-open-compose type="button" class="lab-primary">Composer</button>
  <button data-replay type="button">Rejouer</button>
  <button data-pause type="button" aria-pressed="false">Pause</button>
  <button data-center type="button">Recentrer</button>
  <button data-follow type="button" aria-pressed="false">Suivre<span class="lab-long"> l'action</span></button>
  <select data-speed aria-label="Vitesse">
    <option value="0.5">0,5×</option>
    <option value="1" selected>1×</option>
    <option value="2">2×</option>
  </select>
  <button data-report-btn type="button" aria-pressed="false" hidden>Bilan</button>
  <button data-share type="button">Partager</button>
  <output class="lab-share-out" data-share-out aria-live="polite"></output>
</div>
<div class="lab-scrub"><input data-scrub type="range" min="0" max="60" value="0" step="0.1" aria-label="Progression de la bataille"><output data-time>0:00 / 0:00</output></div>
<button class="lab-help" data-help type="button" aria-expanded="false" aria-label="Commandes caméra">?</button>
<div class="lab-help-panel" data-help-panel>
  Caméra — tourner : glisser (clic gauche / 1 doigt)<br>
  Zoom : molette / pincer deux doigts<br>
  Zoom vers le curseur ; déplacer : clic droit (ou Maj) + glisser / deux doigts<br>
  Clavier : flèches, ZQSD / WASD ; E monte, A (AZERTY) / Q (QWERTY) descend<br>
  « Suivre l'action » (désactivé par défaut) : tout geste le coupe.<br>
  Survol d’une troupe : sa portée au sol (trait = portée max, tireté = min, pointillé = zone de tir précis).<br>
  Clic / tap sur une troupe : sa fiche (soldats, santé, action, profil ; valeurs brutes dans « Détails techniques »).<br>
  Raccourcis : espace = pause · ←/→ = −5 s / +5 s · R = rejouer · Échap = fermer.<br>
  <strong class="lab-beta-txt">BÊTA</strong> : moteur de simulation v4 expérimental (ligne de front 1D, règles en réglage) — résultats indicatifs, pas une prédiction du jeu.
  <div class="lab-legend" data-legend aria-label="Types engagés"></div>
</div>
<div class="lab-banner" data-banner><span></span>
  <section class="lab-report" data-report hidden aria-labelledby="lab-rep-title">
    <button type="button" class="lab-rep-fold" data-report-fold aria-expanded="true" aria-label="Replier le bilan" title="Replier / déplier le bilan"><span>›</span></button>
    <div class="lab-rep-main">
      <div class="lab-rep-head"><h2 id="lab-rep-title">Bilan par troupe</h2><button type="button" class="lab-rep-det" data-report-details aria-pressed="false">Détails</button></div>
      <div data-report-body></div>
    </div>
  </section>
</div>
${COMPOSE_HTML}
<div class="lab-ui lab-tip" data-tip hidden></div>
<script id="three-src" type="text/plain">${THREE_SRC}</script>
<script id="engine-src" type="text/plain">${ENGINE_SRC}</script>
<script type="module">
${SCENE.replace("__SCENE_PAL__", () => JSON.stringify(SCENE_PAL)).replace("__DIO_JS__", () => DIO_JS).replace("__COMPOSE_JS__", () => COMPOSE_JS).replace("__CATALOG__", () => JSON.stringify(CATALOG)).replace("__TAGS__", () => JSON.stringify(TAGS_FR)).replace("__DUEL__", () => JSON.stringify(DUEL)).replace("__CA__", () => JSON.stringify(CAMP_A)).replace("__CB__", () => JSON.stringify(CAMP_B))}
</script>
</body>
</html>
`;

mkdirSync(HERE, { recursive: true });
writeFileSync(OUT, html);
console.log("wrote", OUT, "—", (html.length / 1024).toFixed(0) + " Ko, three r187 épinglé");

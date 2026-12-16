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
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/* DUEL_JSON / OUT_HTML : surcharge pour vérification (défaut = log du diorama). */
const DUEL = JSON.parse(readFileSync(process.env.DUEL_JSON || join(HERE, "..", "diorama", "data", "duel.json"), "utf8"));
const OUT = process.env.OUT_HTML || join(HERE, "battle-field.html");

/* Three.js r187 (épinglé : node_modules du repo) → bundle ESM minifié. */
execFileSync(
  "npx",
  [
    "esbuild",
    join(HERE, "..", "..", "..", "node_modules/three/build/three.module.js"),
    "--bundle", "--minify", "--format=esm",
    "--outfile=/tmp/three.bundle.min.mjs",
  ],
  { stdio: "pipe" },
);
const THREE_SRC = readFileSync("/tmp/three.bundle.min.mjs", "utf8");

/* Couleurs de la spec (registre) : A bleu #3b6fd4, B rouge #c8374a. */
const CAMP_A = "#3b6fd4";
const CAMP_B = "#c8374a";

/* Laboratoire de bataille (BÊTA) : moteur v4 TEL QUEL + roster + briques
   page (lab/battle-lab.ts : lien de partage, bilan, état vivant, presets),
   bundlés par esbuild et inlinés comme Three — la page re-simule dans le
   navigateur la composition du hash d'URL (déterministe : même lien, même
   bataille). */
execFileSync(
  "npx",
  ["esbuild", join(HERE, "..", "lab", "entry.ts"), "--bundle", "--minify", "--format=esm", "--outfile=/tmp/ws-lab-engine.min.mjs"],
  { stdio: "pipe" },
);
const ENGINE_SRC = readFileSync("/tmp/ws-lab-engine.min.mjs", "utf8");

/* Noms FR officiels (index du site, lib/units-index.json), nation et
   libellés de tags, pour les SEULES unités du roster de simulation. */
const UNITS_SRC = readFileSync(join(HERE, "..", "src", "data", "units.ts"), "utf8").split("\n").find((l) => l.startsWith("export const UNITS"));
const ALL_UNITS = JSON.parse(UNITS_SRC.slice(UNITS_SRC.indexOf("["), UNITS_SRC.lastIndexOf("]") + 1));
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
if (linked.ok) {
  try { DUEL = ENGINE.simulateV4(ENGINE.toSimInput(linked.lab, ENGINE.RULES_VERSION_V4)); FROM_LINK = true; }
  catch (e) { LAB_ERROR = "simulation impossible : " + (e && e.message ? e.message : e); }
}
/* Placement latéral (ordre des couloirs, haut → bas) : celui du lien, sinon
   le placement auto (mêlée/choc au centre, tireurs, siège aux ailes). */
const PLACEMENT = FROM_LINK
  ? linked.lab
  : { ...ENGINE.labOfLog(DUEL), A: ENGINE.autoPlacement(DUEL.armyA, roleOfUnit), B: ENGINE.autoPlacement(DUEL.armyB, roleOfUnit) };
const CURRENT_HASH = ENGINE.encodeLab(PLACEMENT);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CAMP = { A: __CA__, B: __CB__ };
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
      const r = 104 + n * 52 + battle * 30;
      const gg = 112 + n * 58 - battle * 22;
      const b = 70 + n * 30 - battle * 12;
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
const base = (id) => id.split("/").pop();
const roleOf = (id) => (BAND[id] || {}).role || "melee";
function kindOf(id) {
  const b = base(id), s = id.toLowerCase();
  if (s.includes("elephant")) return "elephant";
  if (/oglan|mounted_archer|mounted_crossbow|dragoon/.test(s)) return "horsearcher";
  if (/catapult|onager/.test(s)) return "catapult";
  if (/ballista|springald/.test(s)) return "ballista";
  if (/cannon|bombard|rocket|tank|semovente|howitzer|mortar|mortus|big_bertha|grenadetrower/.test(s)) return "cannon";
  if (/camel_machinegun/.test(s)) return "horsearcher";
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
  if (u && u.age >= 4) return u.cls === "cavalry" ? "cuirassier" : u.cls === "siege" && !/faust/.test(s) ? "cannon" : "musket"; // âges 4-5 : fusils
  if (/ram/.test(b)) return "catapult";
  return u ? ({ cavalry: "knight", siege: "catapult", ranged: "longbow" }[u.cls] || "halberd") : "halberd";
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
  cannon(o) {
    o.dark.push(cyl(0.16, 0.24, 2.2, 0.35, 1.05, 0, 0, 0, -Math.PI / 2 + 0.12, 10));
    o.wood.push(box(1.7, 0.3, 0.62, -0.35, 0.72, 0));
    wheels(o, [0.1], [0.55, -0.55], 0.55);
    o.wood.push(cyl(0.03, 0.03, 1.3, -1.1, 1.3, 0.3, 0, 0, 0, 4));
    o.camp.push(box(0.5, 0.3, 0.03, -0.84, 1.78, 0.3));
  },
};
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
  camp: { A: stdMat(new THREE.Color(CAMP.A), 0.75), B: stdMat(new THREE.Color(CAMP.B), 0.75) },
  dark: stdMat(0x30343b, 0.5, 0.35), skin: stdMat(0x8a7a66, 0.9), hide: stdMat(0x5c4430, 0.85),
  grey: stdMat(0x928b80, 0.95), bone: stdMat(0xd6cfbf, 0.8), wood: stdMat(0x6b5335, 0.9), steel: stdMat(0x9aa0a8, 0.4, 0.6),
};
const matOf = (slot, side) => (slot === "camp" ? MATS.camp[side] : MATS[slot.replace(/^w(?=wood|steel)/, "")]);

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
};
const glyphSvg = (kind, side) =>
  '<svg viewBox="0 0 14 14" width="14" height="14"><circle cx="7" cy="7" r="7" fill="' + CAMP[side] + '"/>' +
  '<path d="' + GLYPH[kind] + '" fill="none" stroke="#f0f3f7" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ── Formations : couloirs (z) par camp, mêlée ET choc au centre (les
   chocs du log se lisent face à face), tireurs puis siège vers les
   ailes ; bloc ∝ effectif. ─────────────────────────────────────────── */
const ROLE_ORDER = { melee: 0, shock: 0, shooter: 1, siege: 2 };
const formations = [];
for (const [units, side] of [[DUEL.armyA, "A"], [DUEL.armyB, "B"]]) {
  units.forEach((unit, ui) => {
    const kind = kindOf(unit.id), k = KIND[kind];
    const rows = Math.max(1, Math.round(Math.sqrt(unit.count / k.aspect)));
    const cols = Math.ceil(unit.count / rows);
    formations.push({ id: unit.id, side, key: side + ":" + unit.id, count: unit.count, kind, role: roleOf(unit.id), ui, rows, cols, width: cols * k.sz });
  });
}
const LANE_GAP = 3.2;
/* Couloirs (z) : ordre du PLACEMENT (composeur / lien), du haut (−z, loin de
   la caméra d'accueil) vers le bas (+z), centrés. Présentation pure : le
   moteur v4 est 1D, toutes les stacks d'un camp partent de la même ligne. */
for (const side of ["A", "B"]) {
  const order = PLACEMENT[side].map((u) => u.id);
  const list = formations.filter((f) => f.side === side).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const tot = list.reduce((s2, f) => s2 + f.width, 0) + LANE_GAP * Math.max(0, list.length - 1);
  let z = -tot / 2;
  for (const f of list) { f.laneZ = z + f.width / 2; z += f.width + LANE_GAP; }
}
const soldiers = {};
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Vector3(0, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0), AX_X = new THREE.Vector3(1, 0, 0);
/* Matrice d'un soldat : debout (e = 0) → couché (e = 1), balancement de marche. */
function soldierMatrix(f, i, e, bob, out) {
  const sp = f.spots[i], k = f.k;
  _q.setFromAxisAngle(AX_Y, sp.ry);
  if (e > 0) {
    _q.multiply(_q2.setFromAxisAngle(AX_X, k.tilt * e * sp.fallSide));
    _q.multiply(_q2.setFromAxisAngle(AX_Y, sp.fallAngle * e * k.twist));
  }
  return out.compose(_v.set(sp.x, bob + k.lift * e, sp.z), _q, ONE);
}
const shadowGeo = new THREE.CircleGeometry(1, 16);
shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });

function buildFormation(f) {
  const k = KIND[f.kind];
  const face = f.side === "A" ? 1 : -1; // regarde l'ennemi
  const group = new THREE.Group();
  const spots = [];
  for (let i = 0; i < f.count; i++) {
    const col = i % f.cols, row = Math.floor(i / f.cols);
    const x = -face * row * k.sx + (rng() - 0.5) * 0.2 * k.sx;
    const z = f.laneZ + (col - (f.cols - 1) / 2) * k.sz + (rng() - 0.5) * 0.22 * k.sz;
    spots.push({ x, z, ry: (rng() - 0.5) * 0.24 + (f.side === "A" ? 0 : Math.PI), fallAngle: (rng() - 0.5) * 0.9, fallSide: rng() < 0.5 ? 1 : -1, walk: rng() * Math.PI * 2 });
  }
  const api = { ...f, k, group, spots, face, total: f.count };
  const geos = geoOf(f.kind);
  api.slots = Object.entries(geos).map(([slot, geo]) => {
    const mesh = new THREE.InstancedMesh(geo, matOf(slot, f.side), f.count);
    mesh.castShadow = false;
    for (let i = 0; i < f.count; i++) mesh.setMatrixAt(i, soldierMatrix(api, i, 0, 0, _m));
    group.add(mesh);
    return { mesh, weapon: slot[0] === "w" };
  });
  // Ombre : ellipse au sol sous chaque soldat (étirée pour chevaux/engins).
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, f.count);
  for (let i = 0; i < f.count; i++) {
    const sp = spots[i];
    _q.setFromAxisAngle(AX_Y, sp.ry);
    shadows.setMatrixAt(i, _m.compose(_v.set(sp.x, 0.02, sp.z), _q, new THREE.Vector3(k.sh[0], 1, k.sh[1])));
  }
  group.add(shadows);

  /* Billboard : hampe + fanion du camp + ÉCUSSON (pictogramme du type)
     + barre de vie (canvas régénérable). */
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 320;
  const glyph = new Path2D(GLYPH[f.kind]);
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
const nom = (id, side) => nameOf(id)[1] + " " + armyAdj(id, side, true);
const nom1 = (id, side) => nameOf(id)[0] + " " + armyAdj(id, side, false);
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
const offsetX = (f, t) => worldX(posLogAt(keyOf(f), t)) - f.frontLocal;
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
  let z = 0;
  for (const k of zKeys.get(f)) {
    if (t >= k.t1) { z = k.to; continue; }
    if (t > k.t0) z = k.from + (k.to - k.from) * ease((t - k.t0) / (k.t1 - k.t0));
    break;
  }
  return z;
}

/* Projectiles par type de tireur : flèche, carreau, balle (traceur),
   grenade, pierre de catapulte, trait de baliste. */
const PROJ = {
  arrow: { shape: "shaft", len: 0.9, thick: 0.022, arc: 6, slow: 1, color: 0xe8dfc8, stay: true },
  bolt: { shape: "shaft", len: 0.6, thick: 0.03, arc: 3.2, slow: 0.85, color: 0xb9bec6, stay: true },
  ball: { shape: "shaft", len: 0.55, thick: 0.018, arc: 1.2, slow: 0.6, color: 0xfff2c8, stay: false },
  grenade: { shape: "sphere", len: 0.15, arc: 4.5, slow: 1, color: 0x30343b, stay: false },
  stone: { shape: "sphere", len: 0.34, arc: 15, slow: 1.35, color: 0x6e6a62, stay: true },
  heavy: { shape: "shaft", len: 2.0, thick: 0.06, arc: 2.6, slow: 1, color: 0x9aa0a8, stay: true },
};
const projOf = (kind) => ({ crossbow: PROJ.bolt, musket: PROJ.ball, grenadier: PROJ.grenade, catapult: PROJ.stone, cannon: PROJ.stone, ballista: PROJ.heavy }[kind] || PROJ.arrow);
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
function makeBurst(t0, at, kind) {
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
    const pj = projOf(sf.kind);
    const c = centroid(sf, p.t0, 1.6);
    const tc = centroid(tf, p.t0, 0.05);
    const alive = tf.spots.map((_, i) => i).filter((i) => soldiers[tf.key][i].fallT > p.t0 && !dead.some((x) => x.idx === i));
    let hi = 0;
    const launch = T(0.04 + (0.22 * ai) / Math.max(1, shots.length - 1));
    const gap = Math.min(0.08, (0.22 * p.ms) / Math.max(1, order.length));
    const flight = Math.min(1.35, Math.max(0.55, p.ms * 0.42)) * pj.slow;
    order.forEach((isHit, i) => {
      const t0 = launch + i * gap;
      const dur = (a.repli ? flight * 0.75 : flight) * (0.9 + rng() * 0.2);
      const from = new THREE.Vector3(c.x + (rng() - 0.5) * 3, sf.kind === "catapult" ? 2.6 : 1.6, c.z + (rng() - 0.5) * Math.min(6, sf.width));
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
        to = new THREE.Vector3(tcx + dx, pj.shape === "sphere" ? pj.len : 0.05, tc.z + dz);
      }
      arrowsPlan.push({ t0, dur, from, to, hit, miss: !isHit, repli: !!a.repli, arc: a.repli ? pj.arc * 0.45 : pj.arc, rz: (rng() - 0.5) * 0.3, pj });
      if (pj === PROJ.stone) flashes.push({ t0: t0 + dur, at: to, scale: isHit ? 1.5 : 0.9 });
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
      makeBurst(T(0.08), at, "choc");
      logAt(T(0.08), "Charge ! Les " + nom(a.src, a.side) + " percutent les " + nom(a.tgt, tf.side) + (dead.length ? " — " + plural(dead.length, a.tgt) : ""), iconOf(src), true);
    } else {
      makeBurst(T(0.08), at, "melee");
      logAt(T(0.08), "Les " + nom(a.tgt, tf.side) + " tiennent le choc — la charge des " + nom(a.src, a.side) + " se brise sur les piques", iconOf(tf), true);
    }
  }
  let firstMelee = true;
  const meleeActs = acts.filter((x) => grp(x.cause) === "melee");
  meleeActs.forEach((a) => {
    const tf = formOfId(a.tgt, other(a.side));
    if (!tf) return;
    const icon = iconOf(formOfId(a.src, a.side));
    if (firstMelee && a.cause !== "melee-tireur") {
      const at = centroid(tf, d, 1.2); at.x = frontEdge(tf, d);
      makeBurst(T(0.28), at, "melee");
      firstMelee = false;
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

/* ── Rendu des soldats à l'instant t ─────────────────────────────────── */
function renderSoldiers(t, movers) {
  for (const f of built) {
    // seule une formation qui bouge marche (avance OU repli : même pas)
    const walking = !!movers && movers.has(keyOf(f));
    const amp = f.kind === "elephant" ? 0.18 : f.role === "shock" || f.kind === "horsearcher" ? 0.16 : f.role === "siege" ? 0.04 : 0.12;
    const freq = f.kind === "elephant" ? 3.2 : 6.4;
    for (let i = 0; i < f.spots.length; i++) {
      const sd = soldiers[f.key][i];
      const q = Math.min(1, Math.max(0, (t - sd.fallT) / FALL_DUR));
      const e = 1 - Math.pow(1 - q, 3);
      const bob = walking && e === 0 ? Math.abs(Math.sin(t * freq + f.spots[i].walk)) * amp : 0;
      soldierMatrix(f, i, e, bob, _m);
      for (const s of f.slots) {
        // armes : lâchées à mi-chute
        if (s.weapon && e > 0.5) s.mesh.setMatrixAt(i, _m2.compose(ZERO, _q.identity(), ZERO));
        else s.mesh.setMatrixAt(i, _m);
      }
    }
    for (const s of f.slots) s.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _m2 = new THREE.Matrix4();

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

/* Projectiles : DEUX InstancedMesh (traits / sphères), couleur par
   instance (flèche, carreau, traceur, pierre, trait de baliste ; ambre =
   tir en repli). Ratés : plantés / posés au sol MISS_STAY s. */
const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 4);
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const projMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const nShaft = arrowsPlan.filter((a) => a.pj.shape === "shaft").length, nSphere = arrowsPlan.length - nShaft;
const shaftMesh = new THREE.InstancedMesh(shaftGeo, projMat, Math.max(1, nShaft));
const sphereMesh = new THREE.InstancedMesh(sphereGeo, projMat, Math.max(1, nSphere));
for (const mesh of [shaftMesh, sphereMesh]) { mesh.setColorAt(0, new THREE.Color(0xffffff)); mesh.count = 0; mesh.frustumCulled = false; scene.add(mesh); }
const _col = new THREE.Color(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _sc = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), Y_UP = new THREE.Vector3(0, 1, 0);
for (const a of arrowsPlan) {
  // matrice « au sol » (raté) précalculée
  const pj = a.pj;
  if (pj.shape === "shaft") {
    _qa.setFromEuler(new THREE.Euler(Math.PI / 2 - 0.08, 0, a.rz));
    a.groundM = new THREE.Matrix4().compose(a.to, _qa, _sc.set(pj.thick, pj.len, pj.thick));
  } else a.groundM = new THREE.Matrix4().compose(a.to, _qa.identity(), _sc.set(pj.len, pj.len, pj.len));
  a.visible = false;
}
function renderArrows(t) {
  let ns = 0, np = 0;
  for (const a of arrowsPlan) {
    const q = (t - a.t0) / a.dur;
    a.visible = false;
    if (q < 0 || (q >= 1 && (a.hit || !a.pj.stay)) || t - a.t0 - a.dur > MISS_STAY) continue;
    a.visible = true;
    const pj = a.pj, shaft = pj.shape === "shaft";
    const mesh = shaft ? shaftMesh : sphereMesh;
    const n = shaft ? ns++ : np++;
    if (q >= 1) mesh.setMatrixAt(n, a.groundM);
    else {
      _p.copy(a.from).lerp(a.to, q);
      _p.y += Math.sin(Math.PI * q) * a.arc;
      if (shaft) {
        _d.copy(a.to).sub(a.from);
        _d.y += Math.cos(Math.PI * q) * a.arc * Math.PI;
        _qb.setFromUnitVectors(Y_UP, _d.normalize());
        mesh.setMatrixAt(n, _m.compose(_p, _qb, _sc.set(pj.thick, pj.len, pj.thick)));
      } else mesh.setMatrixAt(n, _m.compose(_p, _qa.identity(), _sc.set(pj.len, pj.len, pj.len)));
    }
    mesh.setColorAt(n, _col.setHex(a.repli ? REPLI_COLOR : pj.color));
  }
  shaftMesh.count = ns; sphereMesh.count = np;
  shaftMesh.instanceMatrix.needsUpdate = true; sphereMesh.instanceMatrix.needsUpdate = true;
  if (shaftMesh.instanceColor) shaftMesh.instanceColor.needsUpdate = true;
  if (sphereMesh.instanceColor) sphereMesh.instanceColor.needsUpdate = true;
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
const flashPool = [0, 1, 2, 3].map(() => {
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
window.camShake = (amp, dur) => { shake = { t0: performance.now(), amp: amp || 3.4, dur: dur || 200 }; };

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
if (!REDUCED && DUEL.bands) {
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
  camera.far = Math.max(400, scene.fog.far);
  camera.updateProjectionMatrix();
  if (!camTouched) { Object.assign(orb, cloneView(home)); Object.assign(goal, cloneView(home)); }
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
    if (!REDUCED) for (const b of bursts) if (prev < b.t0 && simT >= b.t0) window.camShake(b.shake[0], b.shake[1]);
    renderAt(simT);
    syncScrubUI();
  }
  applyCamera(dt, simT); // caméra TOUJOURS libre (pause/fin incluses)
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
  const front = Math.min(f.total, f.cols), rows = Math.ceil(f.total / Math.max(1, f.cols));
  return rows <= 1 ? "En ligne, " + front + " de front" : "En bloc : " + rows + " rangs de " + front;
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
  inspectHead.innerHTML = glyphSvg(f.kind, f.side) + '<span class="lab-in-title">' + esc(unitName(f.id, 2)) + "</span>" +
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
        cap(r.count > 1 ? nom(r.id, side) : nom1(r.id, side)) + " : " + (r.count - r.lost) + " / " + r.count + " debout" +
        (r.wipedAt ? " · anéantie au round " + r.wipedAt : "") +
        " · dégâts infligés " + fmtInt(r.dealtEff / 1000) + (r.dealt > r.dealtEff ? " (bruts " + fmtInt(r.dealt / 1000) + ")" : "") + (r.dealtShot && r.dealtShot < r.dealt ? " (dont tir " + fmtInt(r.dealtShot / 1000) + " bruts)" : "") +
        " · subis " + fmtInt(r.takenEff / 1000) + (r.taken > r.takenEff ? " (bruts " + fmtInt(r.taken / 1000) + ")" : "") +
        (r.shots ? " · " + r.hits + " touches / " + r.shots + " tirs" + (r.meanDist !== null ? " · tirs de " + kv(r.minDist) + " à " + kv(r.maxDist) : "") : "");
      return '<tr data-key="' + esc(r.key) + '" title="' + esc(tip) + '">' +
        '<th scope="row">' + (f ? glyphSvg(f.kind, side) : "") + "<span>" + esc(unitName(r.id, r.count)) + "</span>" + (wiped ? '<span class="lab-badge">anéantie</span>' : "") + "</th>" +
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

/* ── COMPOSEUR D'ARMÉES : préparation AVANT la bataille ───────────────── */
const compose = document.querySelector("[data-compose]");
const $c = (sel) => compose.querySelector(sel);
const catList = $c("[data-cat-list]"), catCard = $c("[data-cat-card]"), catSearch = $c("[data-cat-search]");
const catAge = $c("[data-cat-age]"), catCls = $c("[data-cat-cls]");
const seedIn = $c("[data-seed]"), budgetIn = $c("[data-budget]"), cError = $c("[data-c-error]"), cAlert = $c("[data-c-alert]");
/* QA R3 n°6 : l'erreur vit en deux exemplaires — bandeau au-dessus du
   pied en bureau, ligne du pied collé en écran défilant ; un seul setter
   écrit les deux, la media query CSS choisit lequel s'affiche. */
const cErrors = [...compose.querySelectorAll("[data-c-error]")];
const setErr = (t) => { for (const el of cErrors) el.textContent = t; };
const fieldEl = $c("[data-field]");
const LIM = ENGINE.LAB_LIMITS;
let draft = null, resumeAfterCompose = false, lastFocus = null;
/* QA R1 n°9 : lien de partage non lu — tant que l'utilisateur n'a pas
   touché le composeur, aucun préréglage n'est surligné (la surbrillance
   « Grande bataille » laissait croire que le lien avait marché). */
let linkFailed = !!LAB_ERROR;
compose.addEventListener("pointerdown", () => { linkFailed = false; }, true);
const cloneLab = (lab) => ({ seed: lab.seed, budget: lab.budget, A: lab.A.map((u) => ({ id: u.id, count: u.count })), B: lab.B.map((u) => ({ id: u.id, count: u.count })) });
const ROSTER = ENGINE.roster.slice().sort((a, b) => a.age - b.age || a.cls.localeCompare(b.cls) || unitName(a.id, 1).localeCompare(unitName(b.id, 1), "fr"));
const supplyOfList = (list) => ENGINE.supplyOf(list, SUPPLY);
const soldiersOf = (list) => list.reduce((s2, u) => s2 + u.count, 0);
/* Homonymes du dataset (« Cavalier », « Lancier »…) : nation entre parenthèses. */
const nameCount = new Map();
for (const u of ROSTER) nameCount.set(unitName(u.id, 1), (nameCount.get(unitName(u.id, 1)) || 0) + 1);
const catName = (id) => unitName(id, 1) + (nameCount.get(unitName(id, 1)) > 1 && nationOf(id) ? " (" + nationOf(id) + ")" : "");
for (const a of [...new Set(ROSTER.map((u) => u.age))]) catAge.append(new Option("Âge " + a, String(a)));
for (const [k, v] of Object.entries(CLS_FR)) catCls.append(new Option(cap(v), k));

function unitCard(u) {
  return "<strong>" + esc(unitName(u.id, 1)) + '</strong> <span class="lab-muted">· âge ' + u.age + " · " + esc(nationOf(u.id)) + " · " + CLS_FR[u.cls] + "</span><br>" +
    "PV " + kv(u.hp) + " · armure " + kv(u.armor) + " · vitesse " + kv(u.speed) + " · supply " + u.supply + "<br>" +
    rangeText(u.id) + " · dégâts/s " + kv(u.dps) + (countersText(u) ? " · contre " + esc(countersText(u)) : "");
}
function renderCatalog() {
  const q = catSearch.value.trim().toLowerCase(), age = catAge.value, cls = catCls.value;
  const items = ROSTER.filter((u) =>
    (!age || String(u.age) === age) && (!cls || u.cls === cls) &&
    (!q || (unitName(u.id, 1) + " " + nationOf(u.id) + " " + u.id + " " + CLS_FR[u.cls]).toLowerCase().includes(q)));
  catList.innerHTML = items.map((u) => {
    const inA = draft.A.some((x) => x.id === u.id), inB = draft.B.some((x) => x.id === u.id);
    const fullA = draft.A.length >= LIM.maxStacks, fullB = draft.B.length >= LIM.maxStacks;
    return '<li data-id="' + esc(u.id) + '" tabindex="-1">' +
      '<button type="button" class="lab-add" data-add="A"' + (inA || fullA ? " disabled" : "") + ' aria-label="Ajouter ' + esc(unitName(u.id, 1)) + ' au camp A">+A</button>' +
      '<span class="lab-cat-name">' + glyphSvg(kindOf(u.id), "A").replace(CAMP.A, "#3a4352") + "<span>" + esc(catName(u.id)) + '</span><span class="lab-muted">' + u.age + " · " + CLS_FR[u.cls] + " · " + u.supply + " sup.</span></span>" +
      '<button type="button" class="lab-add lab-add-b" data-add="B"' + (inB || fullB ? " disabled" : "") + ' aria-label="Ajouter ' + esc(unitName(u.id, 1)) + ' au camp B">+B</button></li>';
  }).join("") || '<li class="lab-muted">Aucune unité.</li>';
}
const showCard = (id) => { if (UNIT[id]) catCard.innerHTML = unitCard(UNIT[id]); };
catList.addEventListener("pointerover", (e) => { const li = e.target.closest("li[data-id]"); if (li) showCard(li.getAttribute("data-id")); });
catList.addEventListener("focusin", (e) => { const li = e.target.closest("li[data-id]"); if (li) showCard(li.getAttribute("data-id")); });
catList.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-add]");
  if (!b) {
    /* QA R1 n°8 : au doigt il n'y a pas de survol — un tap sur la ligne
       (hors boutons +A/+B) ouvre la fiche de l'unité. */
    const li = e.target.closest("li[data-id]");
    if (li) showCard(li.getAttribute("data-id"));
    return;
  }
  const id = b.closest("li").getAttribute("data-id"), side = b.getAttribute("data-add");
  if (draft[side].some((x) => x.id === id) || draft[side].length >= LIM.maxStacks) return;
  draft[side].push({ id, count: Math.max(1, Math.min(20, Math.round(12 / Math.max(1, UNIT[id].supply)))) });
  renderCompose();
});
for (const el of [catSearch, catAge, catCls]) el.addEventListener("input", renderCatalog);

/* Camps : effectif, ordre (placement), retrait. */
function renderSide(side) {
  const box = $c('[data-army="' + side + '"]');
  const list = draft[side];
  const sup = supplyOfList(list), n = soldiersOf(list);
  const over = draft.budget !== null && sup > draft.budget;
  box.querySelector("[data-army-sum]").innerHTML =
    '<span class="' + (over ? "lab-warn" : "") + '">supply ' + sup + (draft.budget !== null ? " / " + draft.budget : "") + "</span> · " + n + " soldat" + (n > 1 ? "s" : "") + " · " + list.length + "/" + LIM.maxStacks + " escouades";
  /* QA R2 n°9 (R1 n°16 resté partiel) : en-tête discret des colonnes
     effectif/supply dès qu'il y a une ligne — le title est inopérant au
     toucher ; aucune largeur n'est volée aux lignes. */
  box.querySelector("[data-army-cols]").hidden = !list.length;
  box.querySelector("[data-army-list]").innerHTML = list.map((u, i) =>
    '<li data-i="' + i + '">' + glyphSvg(kindOf(u.id), side) +
    '<span class="lab-army-name" title="' + esc(nationOf(u.id)) + '">' + esc(unitName(u.id, u.count)) + "</span>" +
    '<span class="lab-step"><button type="button" data-step="-1" aria-label="Retirer un soldat">−</button>' +
    '<input type="number" inputmode="numeric" min="1" max="' + LIM.maxCount + '" value="' + u.count + '" aria-label="Effectif ' + esc(unitName(u.id, 2)) + '" data-count>' +
    '<button type="button" data-step="1" aria-label="Ajouter un soldat">+</button></span>' +
    '<span class="lab-muted lab-sup" title="Supply de l’escouade (effectif × supply par soldat)">' + UNIT[u.id].supply * u.count + "</span>" +
    '<button type="button" data-move="-1" aria-label="Monter (couloir)"' + (i === 0 ? " disabled" : "") + ">▲</button>" +
    '<button type="button" data-move="1" aria-label="Descendre (couloir)"' + (i === list.length - 1 ? " disabled" : "") + ">▼</button>" +
    '<button type="button" data-del aria-label="Retirer l\'escouade">×</button></li>').join("") ||
    '<li class="lab-muted">Ajoutez des unités depuis le catalogue.</li>';
}
function onArmy(e) {
  const side = e.currentTarget.getAttribute("data-army");
  const li = e.target.closest("li[data-i]");
  if (!li) return;
  const i = +li.getAttribute("data-i"), list = draft[side];
  const b = e.target.closest("button");
  if (e.type === "click" && b) {
    if (b.hasAttribute("data-step")) list[i].count = Math.max(1, Math.min(LIM.maxCount, list[i].count + +b.getAttribute("data-step")));
    else if (b.hasAttribute("data-move")) { const j = i + +b.getAttribute("data-move"); if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; }
    else if (b.hasAttribute("data-del")) list.splice(i, 1);
    else return;
    renderCompose();
    const again = $c('[data-army="' + side + '"] li[data-i="' + Math.min(i, list.length - 1) + '"] [' + [...b.attributes].find((a) => a.name.startsWith("data-")).name + "]");
    if (again && !again.disabled) again.focus();
  } else if (e.type === "change" && e.target.hasAttribute("data-count")) {
    const v = parseInt(e.target.value, 10);
    list[i].count = Math.max(1, Math.min(LIM.maxCount, Number.isFinite(v) ? v : 1));
    renderCompose();
  }
}
for (const side of ["A", "B"]) {
  const box = $c('[data-army="' + side + '"]');
  box.addEventListener("click", onArmy);
  box.addEventListener("change", onArmy);
}

/* Placement (vue de dessus) : un bloc par escouade, hauteur ∝ largeur de
   la formation ; glisser verticalement (ou ↑/↓ au clavier) = changer de
   couloir. A à gauche, B à droite, comme sur le champ. */
const blockW = (u) => { const k = KIND[kindOf(u.id)]; const rows = Math.max(1, Math.round(Math.sqrt(u.count / k.aspect))); return Math.ceil(u.count / rows) * k.sz; };
function renderField() {
  const H = fieldEl.clientHeight || 220, PAD = 8, GAPPX = 6;
  const tot = (list) => list.reduce((s2, u) => s2 + blockW(u), 0);
  const scale = Math.min(6, ...["A", "B"].map((s2) => (H - 2 * PAD - GAPPX * Math.max(0, draft[s2].length - 1)) / Math.max(1, tot(draft[s2]))));
  let html = '<div class="lab-field-mid" aria-hidden="true"></div>';
  /* QA R2 n°7 : les deux camps vides → consigne au centre du champ
     (zone muette sinon, aucun bloc à glisser). */
  if (!draft.A.length && !draft.B.length)
    html += '<p class="lab-field-empty">Ajoutez des escouades : elles apparaîtront ici, à glisser par couloir.</p>';
  for (const side of ["A", "B"]) {
    const list = draft[side];
    const hs = list.map((u) => Math.max(18, blockW(u) * scale));
    const sum = hs.reduce((a, b) => a + b, 0) + GAPPX * Math.max(0, list.length - 1);
    let y = Math.max(PAD, (H - sum) / 2);
    list.forEach((u, i) => {
      html += '<div class="lab-blk lab-blk-' + side + '" tabindex="0" role="button" data-side="' + side + '" data-i="' + i + '" style="top:' + y.toFixed(0) + "px;height:" + hs[i].toFixed(0) + 'px" aria-label="' + esc(unitName(u.id, u.count)) + ", couloir " + (i + 1) + " sur " + list.length + ' (↑/↓ pour déplacer)">' + glyphSvg(kindOf(u.id), side) + "<span>" + u.count + " " + esc(unitName(u.id, u.count)) + "</span></div>";
      y += hs[i] + GAPPX;
    });
  }
  fieldEl.innerHTML = html;
}
let fieldDrag = null;
fieldEl.addEventListener("pointerdown", (e) => {
  const blk = e.target.closest(".lab-blk");
  if (!blk) return;
  e.preventDefault();
  blk.setPointerCapture(e.pointerId);
  fieldDrag = { blk, side: blk.getAttribute("data-side"), i: +blk.getAttribute("data-i"), y0: e.clientY };
  blk.classList.add("lab-dragging");
});
fieldEl.addEventListener("pointermove", (e) => {
  if (!fieldDrag) return;
  fieldDrag.blk.style.transform = "translateY(" + (e.clientY - fieldDrag.y0) + "px)";
});
const endFieldDrag = (e) => {
  if (!fieldDrag) return;
  const { blk, side, i } = fieldDrag;
  fieldDrag = null;
  const r = blk.getBoundingClientRect(), cy = r.top + r.height / 2;
  const others = [...fieldEl.querySelectorAll('.lab-blk[data-side="' + side + '"]')].filter((x) => x !== blk);
  let j = 0;
  for (const o of others) { const q = o.getBoundingClientRect(); if (cy > q.top + q.height / 2) j++; }
  const list = draft[side];
  const [m] = list.splice(i, 1);
  list.splice(j, 0, m);
  renderCompose();
  const again = fieldEl.querySelector('.lab-blk[data-side="' + side + '"][data-i="' + j + '"]');
  if (again && e.type === "pointerup") again.focus({ preventScroll: true });
};
fieldEl.addEventListener("pointerup", endFieldDrag);
fieldEl.addEventListener("pointercancel", endFieldDrag);
fieldEl.addEventListener("keydown", (e) => {
  const blk = e.target.closest(".lab-blk");
  if (!blk || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
  e.preventDefault();
  const side = blk.getAttribute("data-side"), i = +blk.getAttribute("data-i"), j = i + (e.key === "ArrowUp" ? -1 : 1), list = draft[side];
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  renderCompose();
  fieldEl.querySelector('.lab-blk[data-side="' + side + '"][data-i="' + j + '"]').focus();
});

/* Scénarios. */
const presetBox = $c("[data-presets]");
function loadPreset(key) {
  if (key === "vide") draft = { seed: draft.seed, budget: 80, A: [], B: [] };
  else {
    const p = ENGINE.LAB_PRESETS.find((x) => x.key === key);
    if (!p) return;
    draft = cloneLab(p.lab);
    draft.A = ENGINE.autoPlacement(draft.A, roleOfUnit);
    draft.B = ENGINE.autoPlacement(draft.B, roleOfUnit);
  }
  setErr("");
  renderCompose();
}
presetBox.innerHTML = ENGINE.LAB_PRESETS.map((p) => '<button type="button" data-preset="' + p.key + '" title="' + esc(p.blurb) + '">' + esc(p.name) + "</button>").join("") +
  '<button type="button" data-preset="vide" title="Deux camps vides, budget 80">Vide</button>';
presetBox.addEventListener("click", (e) => { const b = e.target.closest("[data-preset]"); if (b) loadPreset(b.getAttribute("data-preset")); });

function readKnobs() {
  const sd = parseInt(seedIn.value, 10);
  draft.seed = Number.isFinite(sd) && sd >= 0 ? Math.min(LIM.maxSeed, sd) : 0;
  const bv = budgetIn.value.trim();
  draft.budget = bv === "" ? null : Math.max(1, Math.min(LIM.maxBudget, parseInt(bv, 10) || 1));
}
seedIn.addEventListener("change", () => { readKnobs(); renderCompose(); });
budgetIn.addEventListener("change", () => { readKnobs(); renderCompose(); });
$c("[data-seed-rand]").addEventListener("click", () => { draft.seed = Math.floor(Math.random() * 100000); renderCompose(); });
$c("[data-budget-even]").addEventListener("click", () => {
  draft.budget = Math.max(1, supplyOfList(draft.A), supplyOfList(draft.B));
  renderCompose();
});

function renderCompose() {
  seedIn.value = String(draft.seed);
  budgetIn.value = draft.budget === null ? "" : String(draft.budget);
  renderSide("A");
  renderSide("B");
  renderCatalog();
  renderField();
  const sa = supplyOfList(draft.A), sb = supplyOfList(draft.B);
  const gap = Math.max(sa, sb) ? Math.round((100 * Math.abs(sa - sb)) / Math.max(sa, sb)) : 0;
  $c("[data-balance]").innerHTML = "Supply A " + sa + " · B " + sb + (gap > 8 ? ' · <span class="lab-warn">écart ' + gap + " %</span>" : gap ? " · écart " + gap + " %" : " · équilibré");
  const p = linkFailed ? null : ENGINE.LAB_PRESETS.find((x) => ENGINE.sameBattle(x.lab, draft));
  for (const b of presetBox.querySelectorAll("[data-preset]")) b.setAttribute("aria-pressed", String(!!p && b.getAttribute("data-preset") === p.key));
  $c("[data-preset-blurb]").textContent = linkFailed ? "Grande bataille par défaut (lien de partage non lu)." : p ? p.blurb : "Composition libre.";
  const err = ENGINE.checkLab(draft, SUPPLY);
  $c("[data-c-launch]").disabled = !!err;
  if (!cError.dataset.sticky) setErr(err || "");
}
function openCompose(lab, why) {
  draft = cloneLab(lab || PLACEMENT);
  lastFocus = document.activeElement;
  resumeAfterCompose = !paused && simT < TOTAL;
  paused = true; syncPauseBtn();
  compose.hidden = false;
  document.body.classList.add("lab-composing");
  /* QA R1 n°9 : l'erreur de lien est un bandeau en tête du composeur
     (avant : petit texte ambre noyé dans le pied, sur 2 lignes). */
  cAlert.hidden = !why;
  cAlert.textContent = why ? "Lien de partage non lu : " + why + ". La grande bataille par défaut est chargée à la place." : "";
  renderCompose();
  $c("[data-c-launch]").focus({ preventScroll: true });
}
function closeCompose(resume) {
  compose.hidden = true;
  document.body.classList.remove("lab-composing");
  if (resume && resumeAfterCompose) { paused = false; syncPauseBtn(); }
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
const shareUrl = (hash) => location.origin + location.pathname + hash;
async function copyLink(hash, out) {
  const url = shareUrl(hash);
  try { await navigator.clipboard.writeText(url); out.textContent = "Lien copié."; }
  catch { out.textContent = url; }
  setTimeout(() => { if (out.textContent === "Lien copié.") out.textContent = ""; }, 2500);
}
$c("[data-c-copy]").addEventListener("click", () => {
  readKnobs();
  const err = ENGINE.checkLab(draft, SUPPLY);
  if (err) { setErr(err); return; }
  copyLink(ENGINE.encodeLab(draft), $c("[data-c-info]"));
});
$c("[data-c-close]").addEventListener("click", () => closeCompose(true));
compose.addEventListener("click", (e) => { if (e.target === compose) closeCompose(true); });
$c("[data-c-launch]").addEventListener("click", () => {
  readKnobs();
  const err = ENGINE.checkLab(draft, SUPPLY);
  if (err) { setErr(err); return; }
  const h = ENGINE.encodeLab(draft);
  if (h === CURRENT_HASH) { // même bataille, même placement : on rejoue sans recharger
    closeCompose(false);
    reportDismissed = false; select(null);
    paused = false; syncPauseBtn(); seek(0);
    return;
  }
  $c("[data-c-launch]").textContent = "Simulation…";
  location.hash = h.slice(1); // → hashchange → rechargement (re-simulation v4 dans la page)
});
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("resize", () => { if (!compose.hidden) renderField(); });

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
  arrows: () => ({ planHit: arrowsPlan.filter((a) => !a.miss).length, planMiss: arrowsPlan.filter((a) => a.miss).length, ...shotTotals,
    grounded: arrowsPlan.filter((a) => a.miss && a.visible && simT >= a.t0 + a.dur).length }),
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
.lab-back:focus-visible,.lab-x:focus-visible,.lab-compose button:focus-visible,.lab-compose input:focus-visible,.lab-compose select:focus-visible,.lab-blk:focus-visible,.lab-controls select:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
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
/* Composeur */
.lab-compose{position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:rgba(7,9,12,.55);backdrop-filter:blur(2px)}
.lab-compose[hidden]{display:none}
.lab-c-panel{display:flex;flex-direction:column;width:min(1180px,100%);max-height:calc(100vh - 32px);border-radius:14px;background:color-mix(in srgb,#0d1117 96%,transparent);border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 60px rgba(0,0,0,.55);color:#c9d1dc;font-size:12px;overflow:hidden}
/* QA R1 n°21 : hauteur fixée sur bureau — le panneau ne saute plus
   verticalement selon le scénario chargé (16 / 30 / 36 px mesurés). */
@media (min-width:641px){.lab-c-panel{height:calc(100vh - 32px)}}
.lab-c-head{display:flex;gap:14px;justify-content:space-between;align-items:flex-start;padding:14px 16px 8px}
.lab-c-head h2{font:600 16px/1.3 var(--mono);color:#f0f3f7;letter-spacing:.04em}
.lab-c-head p{margin-top:4px;font-size:11.5px;line-height:1.5;max-width:80ch}
.lab-c-presets{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:4px 16px 10px;border-bottom:1px solid rgba(255,255,255,.08)}
.lab-c-presets p{flex-basis:100%;font-size:11px}
.lab-c-label{color:#8b96a5;font-size:11px;letter-spacing:.08em;text-transform:uppercase}
.lab-chips{display:flex;flex-wrap:wrap;gap:6px}
.lab-compose button{font:500 12px/1 var(--mono);color:#c9d1dc;background:#141a23;border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:7px 11px;cursor:pointer}
.lab-compose button:hover:not(:disabled){background:#1b2330;color:#f0f3f7}
.lab-compose button:disabled{opacity:.38;cursor:default}
.lab-chips button[aria-pressed="true"]{border-color:#fbbf24;color:#fbbf24}
.lab-compose input,.lab-compose select{font:500 12px/1 var(--mono);color:#f0f3f7;background:#07090c;border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:7px 8px;min-width:0}
.lab-c-grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(280px,.95fr);grid-template-areas:"a b cat" "place place cat";grid-template-rows:auto 1fr;gap:12px;padding:12px 16px}
.lab-c-grid h3{font:600 12px/1.3 var(--mono);color:#f0f3f7;letter-spacing:.06em;margin-bottom:4px;display:flex;align-items:center}
.lab-c-grid h3 .lab-muted{font-weight:400;margin-left:6px;letter-spacing:0}
.lab-c-army[data-army="A"]{grid-area:a}.lab-c-army[data-army="B"]{grid-area:b}.lab-c-place{grid-area:place}.lab-c-cat{grid-area:cat;display:flex;flex-direction:column;min-height:0}
.lab-c-army,.lab-c-place,.lab-c-cat{padding:10px;border-radius:10px;background:#0b0f15;border:1px solid rgba(255,255,255,.08)}
/* QA R2 n°6+n°7 : la section Placement est une colonne flexible — le champ
   cède la hauteur libre quand l'alerte de lien ajoute 35 px au panneau à
   hauteur fixe (la note n'est plus rognée en bureau) et il REPREND le
   grand vide laissé sous la note sinon. */
.lab-c-place{display:flex;flex-direction:column}
/* QA R2 n°9 : en-tête de colonnes des camps (effectif · supply) — discret,
   aligné à droite sur les colonnes numériques, caché si liste vide. */
.lab-cols{margin:8px 0 0;text-align:right;color:#8b96a5;font-size:10px;letter-spacing:.05em}
.lab-cols[hidden]{display:none}
.lab-army-list{list-style:none;margin-top:8px;display:flex;flex-direction:column;gap:4px}
.lab-army-list li{display:flex;align-items:center;gap:5px;min-height:30px}
.lab-army-list li svg{flex:none}
.lab-army-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f0f3f7}
.lab-army-list button{padding:5px 7px!important;font-size:11px!important;min-width:26px}
/* QA R1 n°7 : cibles tactiles — 26×23 px mesuré sur mobile, moitié du
   minimum ; en pointeur grossier : 40×40 minimum, et ▲▼ masqués (le
   glisser du placement fait déjà le travail, la largeur rendue aux noms
   d'escouade corrige aussi la troncature à 768 px — R1 n°23).
   QA R2 n°3 : le périmètre était trop étroit — +A/+B du catalogue
   (29×21, l'action principale au doigt), × fermer (28×28) et puces de
   scénario / boutons du pied (28 px de haut) passent aux mêmes 40×40
   minimum ; le catalogue passe à ~44 px par ligne (acceptable). */
@media (pointer:coarse){
  .lab-army-list button{min-width:40px;min-height:40px}
  .lab-army-list [data-move]{display:none}
  .lab-add,.lab-x,.lab-chips button,.lab-c-foot button{min-width:40px;min-height:40px}
}
.lab-step{display:inline-flex;align-items:center;gap:2px}
.lab-step input{width:46px;text-align:center;padding:5px 2px!important;-moz-appearance:textfield}
.lab-step input::-webkit-inner-spin-button{appearance:none}
.lab-sup{width:3.2ch;text-align:right;font-size:11px}
/* QA R2 n°7 : hauteur libre (flex 1, min 220) — hauteur fixe supprimée. */
.lab-field{position:relative;flex:1;min-height:220px;margin-top:6px;border-radius:8px;background:linear-gradient(90deg,rgba(59,111,212,.06),transparent 45%,transparent 55%,rgba(200,55,74,.06)),#0e1218;border:1px solid rgba(255,255,255,.08);overflow:hidden;touch-action:none}
/* QA R2 n°7 : champ de placement vide — une consigne remplace la zone
   muette ; elle part dès la première escouade posée (renderField). */
.lab-field-empty{position:absolute;inset:0;display:grid;place-items:center;padding:0 28px;text-align:center;color:#8b96a5;font-size:11px;line-height:1.5}
.lab-field-mid{position:absolute;left:50%;top:8px;bottom:8px;border-left:1px dashed rgba(255,255,255,.14)}
.lab-blk{position:absolute;display:flex;align-items:center;gap:6px;padding:0 8px;border-radius:5px;font-size:11px;color:#f0f3f7;cursor:grab;user-select:none;overflow:hidden;white-space:nowrap;touch-action:none}
.lab-blk-A{left:8%;width:34%;background:color-mix(in srgb,#3b6fd4 26%,#0e1218);border:1px solid color-mix(in srgb,#3b6fd4 70%,transparent)}
.lab-blk-B{right:8%;width:34%;background:color-mix(in srgb,#c8374a 26%,#0e1218);border:1px solid color-mix(in srgb,#c8374a 70%,transparent)}
.lab-blk span{overflow:hidden;text-overflow:ellipsis}
.lab-blk svg{flex:none}
.lab-blk.lab-dragging{cursor:grabbing;z-index:2;box-shadow:0 6px 18px rgba(0,0,0,.5)}
.lab-c-note{margin-top:6px;font-size:11px;line-height:1.5}
.lab-c-filters{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:6px 0}
.lab-c-filters input{grid-column:1/-1}
.lab-cat-list{list-style:none;flex:1;min-height:160px;max-height:420px;overflow:auto;border-top:1px solid rgba(255,255,255,.08)}
.lab-cat-list li{display:flex;align-items:center;gap:6px;padding:4px 2px;border-bottom:1px solid rgba(255,255,255,.05)}
.lab-cat-list li:hover,.lab-cat-list li:focus-within{background:rgba(255,255,255,.04)}
.lab-cat-name{flex:1;min-width:0;display:flex;align-items:center;gap:6px;overflow:hidden;white-space:nowrap}
/* QA R1 n°8 : le NOM reste lisible (deux « Dragon (Euro… » devenaient
   indiscernables) — la méta (« 3 · cavalerie · 2 sup. ») se compresse,
   avec points de suspension.
   QA R2 n°4 : les 2 noms les plus longs (« Artillerie automotrice longue
   portée »…) étaient quand même coupés NET à 390 sans « … » et leur méta
   disparaissait — le nom cède en DERNIER, avec ellipsis.
   QA R3 n°1 : la pondération du shrink (facteur × base) laissait pourtant
   le nom absorber ~25 % du manque — 44 noms ellipsés en bureau (60 à
   1024, 44 à 1280/1440 et 390) pendant que la méta gardait 89-120 px :
   le suffixe régional, justement distinctif, partait le premier. La méta
   passe en flex-basis 0 + grow : elle ne participe plus au partage de
   l'espace de base, elle ne prend que le RESTE après le nom — elle cède
   donc ENTIÈREMENT (jusqu'à disparaître) avant que le nom ne perde un
   caractère ; le nom (shrink 1) ne réduit que seul en boîte et son
   ellipsis tombe alors exactement au bord (jamais de coupure nette).
   Mesuré (r3cat) : 0 nom coupé avec méta visible aux 5 largeurs. */
.lab-cat-name>span:first-of-type{color:#f0f3f7;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.lab-cat-name svg{flex:none}
.lab-cat-name .lab-muted{font-size:10.5px;flex:1 1 0%;min-width:0;overflow:hidden;text-overflow:ellipsis}
.lab-add{padding:4px 7px!important;font-size:11px!important;color:#9fbaf0!important}
.lab-add-b{color:#eaa0aa!important}
.lab-cat-card{margin-top:8px;min-height:4.6em;font-size:11px;line-height:1.55;color:#c9d1dc}
.lab-c-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:10px 16px;border-top:1px solid rgba(255,255,255,.08);background:#0b0f15}
.lab-c-foot label{display:inline-flex;align-items:center;gap:6px;color:#8b96a5}
.lab-c-foot input{width:84px}
.lab-c-err{color:#fbbf24}
/* QA R3 n°6 (R2 n°7 resté) : l'erreur du composeur n'écrase plus la
   rangée du pied — en bureau (≥ 641 px ET hauteur > 600) elle devient un
   bandeau fin AU-DESSUS du pied, qui reste sur une ligne (« Copier le
   lien »/« Lancer la bataille » ne descendent plus d'une rangée) ; en
   écran défilant (≤ 640 OU hauteur ≤ 600) elle reste DANS le pied collé,
   visible au doigt en tout point du défilement. Les deux éléments
   [data-c-error] sont écrits ensemble par setErr (JS). */
.lab-c-err-top{display:none;margin:0 16px 6px;font-size:11px;line-height:1.5}
.lab-c-err-foot{display:none;flex-basis:100%}
@media (min-width:641px) and (min-height:601px){.lab-c-err-top{display:block}}
@media (max-width:640px), (max-height:600px){.lab-c-err-foot{display:inline}}
.lab-c-err:empty,[data-c-info]:empty{display:none}
/* QA R1 n°9 : alerte « lien de partage non lu » en tête du composeur,
   sous le titre (l'erreur était un petit texte ambre noyé dans le pied,
   et rognait la note de placement). Palette ambre de la page uniquement.
   QA R2 n°6 : marge basse 8 px (« SCÉNARIOS » collait au bord bas) et
   retrait aligné sur le contenu à ≤ 640 (13 px du bord : marge 12 +
   bordure 1 du panneau, comme le texte de .lab-c-head/.lab-c-presets). */
.lab-c-alert{margin:0 16px 8px;padding:8px 12px;border-radius:8px;border:1px solid color-mix(in srgb,#f59e0b 45%,transparent);background:color-mix(in srgb,#f59e0b 8%,transparent);color:#fbbf24;font-size:11.5px;line-height:1.5}
.lab-c-actions{margin-left:auto;display:flex;gap:8px}
.lab-c-actions .lab-primary{padding:9px 16px;font-weight:600;background:color-mix(in srgb,#f59e0b 12%,#141a23)}
@media (max-width:1000px){
  .lab-c-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-areas:"a b" "place place" "cat cat";grid-template-rows:auto}
  .lab-cat-list{max-height:300px;flex:none}
  .lab-c-cat{min-height:auto}
}
@media (max-width:640px){
  .lab-compose{padding:0}
  .lab-c-panel{max-height:100vh;height:100%;border-radius:0}
  .lab-c-grid{grid-template-columns:minmax(0,1fr);grid-template-areas:"a" "b" "place" "cat";padding:10px}
  .lab-c-head{padding:12px 12px 6px}.lab-c-presets{padding:4px 12px 8px}
  .lab-c-alert{margin:0 12px 8px}
  .lab-c-foot{padding:8px 12px calc(8px + env(safe-area-inset-bottom))}
  .lab-c-actions{width:100%}.lab-c-actions button{flex:1}
  .lab-field{min-height:190px}
}
/* QA R3 n°2 (défaut préexistant, aggravé par les cibles tactiles 40×40) :
   en-tête + scénarios + pied figés, la seule zone défilante (.lab-c-grid)
   se réduisait à une fente — 338 px à 390×844 (40 % de l'écran), 161 à
   375×667, 88 à 360×640, 24 px en paysage 844×390 (composer impossible).
   Sous 640 px OU en hauteur ≤ 600 (paysage téléphone) : c'est le PANNEAU
   entier qui défile — l'en-tête et les scénarios partent avec le contenu,
   la grille redevient fluide (flex none, plus de clip) — seul le pied
   reste collé (le lancement reste visible). Zone défilante : écran entier
   (≤ 640) ou 100vh − 32 (paysage), soit 100 % et 92 % de la hauteur. */
@media (max-width:640px), (max-height:600px){
  .lab-c-panel{overflow-y:auto}
  .lab-c-grid{flex:none;overflow:visible}
  .lab-c-foot{position:sticky;bottom:0}
}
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
  /* QA R2 n°5 (R1 n°23 resté partiel) : camps A et B empilés en une
     colonne sous 900 px — en 2 colonnes à 768, « Archers montés » était
     encore coupé (ellipse) faute de largeur. */
  .lab-c-grid{grid-template-columns:minmax(0,1fr);grid-template-areas:"a" "b" "place" "cat"}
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
<style>${CSS}${CSS_LAB}</style>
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
<div class="lab-compose" data-compose hidden role="dialog" aria-modal="true" aria-labelledby="lab-c-title">
  <div class="lab-c-panel">
    <div class="lab-c-head">
      <div>
        <h2 id="lab-c-title">Composer la bataille <span class="lab-beta">BÊTA</span></h2>
        <p class="lab-muted">Choisissez les unités, leur effectif et leur couloir, puis lancez : la bataille est simulée ici même par le moteur v4 (déterministe : même composition et même seed, même bataille).</p>
      </div>
      <button type="button" class="lab-x" data-c-close aria-label="Fermer le composeur">×</button>
    </div>
    <p class="lab-c-alert" data-c-alert hidden role="alert"></p>
    <div class="lab-c-presets"><span class="lab-c-label">Scénarios</span><div class="lab-chips" data-presets></div><p class="lab-muted" data-preset-blurb></p></div>
    <div class="lab-c-grid">
      <section class="lab-c-army" data-army="A" aria-labelledby="lab-c-a"><h3 id="lab-c-a"><span class="dot" style="background:${CAMP_A}"></span>Camp A</h3><p class="lab-muted" data-army-sum></p><p class="lab-cols" data-army-cols hidden>effectif · supply</p><ul class="lab-army-list" data-army-list></ul></section>
      <section class="lab-c-army" data-army="B" aria-labelledby="lab-c-b"><h3 id="lab-c-b"><span class="dot" style="background:${CAMP_B}"></span>Camp B</h3><p class="lab-muted" data-army-sum></p><p class="lab-cols" data-army-cols hidden>effectif · supply</p><ul class="lab-army-list" data-army-list></ul></section>
      <section class="lab-c-place" aria-labelledby="lab-c-p">
        <h3 id="lab-c-p">Placement <span class="lab-muted">· vue de dessus, A à gauche, B à droite</span></h3>
        <div class="lab-field" data-field></div>
        <p class="lab-muted lab-c-note">Glissez un bloc (ou ↑/↓ au clavier) pour changer de couloir ; le haut est le côté éloigné de la caméra. Le moteur v4 joue une ligne de front 1D : toutes les escouades d'un camp partent de la même ligne, le placement règle qui se tient où sur le champ, pas l'issue.</p>
      </section>
      <section class="lab-c-cat" aria-labelledby="lab-c-c">
        <h3 id="lab-c-c">Catalogue <span class="lab-muted">· ${ALL_UNITS.length} unités du dataset</span></h3>
        <div class="lab-c-filters">
          <input type="search" placeholder="Rechercher une unité…" data-cat-search aria-label="Rechercher une unité">
          <select data-cat-age aria-label="Filtrer par âge"><option value="">Tous âges</option></select>
          <select data-cat-cls aria-label="Filtrer par classe"><option value="">Toutes classes</option></select>
        </div>
        <ul class="lab-cat-list" data-cat-list></ul>
        <p class="lab-cat-card" data-cat-card>Touchez ou survolez une unité pour voir sa fiche.</p>
      </section>
    </div>
    <p class="lab-c-err lab-c-err-top" data-c-error role="alert"></p>
    <div class="lab-c-foot">
      <span class="lab-c-err lab-c-err-foot" data-c-error role="alert"></span>
      <label>Seed <input type="number" min="0" data-seed inputmode="numeric"></label>
      <button type="button" data-seed-rand>Aléatoire</button>
      <label>Budget supply <input type="number" min="1" placeholder="libre" data-budget inputmode="numeric"></label>
      <button type="button" data-budget-even title="Budget commun = supply du camp le plus cher">Budget = max</button>
      <span class="lab-muted" data-balance></span>
      <span class="lab-muted" data-c-info aria-live="polite"></span>
      <span class="lab-c-actions"><button type="button" data-c-copy>Copier le lien</button><button type="button" class="lab-primary" data-c-launch>Lancer la bataille</button></span>
    </div>
  </div>
</div>
<div class="lab-ui lab-tip" data-tip hidden></div>
<script id="three-src" type="text/plain">${THREE_SRC}</script>
<script id="engine-src" type="text/plain">${ENGINE_SRC}</script>
<script type="module">
${SCENE.replace("__CATALOG__", () => JSON.stringify(CATALOG)).replace("__TAGS__", () => JSON.stringify(TAGS_FR)).replace("__DUEL__", () => JSON.stringify(DUEL)).replace("__CA__", () => JSON.stringify(CAMP_A)).replace("__CB__", () => JSON.stringify(CAMP_B))}
</script>
</body>
</html>
`;

mkdirSync(HERE, { recursive: true });
writeFileSync(OUT, html);
console.log("wrote", OUT, "—", (html.length / 1024).toFixed(0) + " Ko, three r187 épinglé");

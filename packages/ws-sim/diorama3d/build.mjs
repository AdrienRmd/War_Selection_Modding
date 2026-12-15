/** BATTLE FIELD 3D — refonte temps réel de la visualisation Battle Lab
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
 *    « Suivre l'action » par défaut (désactivé au premier geste),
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
const DUEL = JSON.parse(readFileSync(join(HERE, "..", "diorama", "data", "duel.json"), "utf8"));
const OUT = join(HERE, "battle-field.html");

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

/* ═══ La scène (module : blob-import de three, puis tout en code) ═══ */
const SCENE = String.raw`
const src = document.getElementById("three-src").textContent;
const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
const THREE = await import(url);

const DUEL = __DUEL__;
const CAMP = { A: __CA__, B: __CB__ };
const GAP0 = 120, GAP = 14;
const rng = (seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(DUEL.seed);

/* ── Renderer / scène / brume ────────────────────────────────────────── */
const stage = document.querySelector(".stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r187 : PCFSoft retiré
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const MIST = new THREE.Color("#0b0d12");
scene.background = MIST;
scene.fog = new THREE.Fog(MIST, 55, 210);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);

/* ── Lumière chaude et rasante + ombres douces ────────────────────────── */
const sun = new THREE.DirectionalLight(0xffd9a6, 2.1);
sun.position.set(-42, 26, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0008;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0x30363f, 0x1a140c, 0.55));
scene.add(new THREE.AmbientLight(0x23262c, 0.6));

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
      const r = 46 + n * 34 + battle * 22;
      const gg = 52 + n * 40 - battle * 16;
      const b = 30 + n * 18 - battle * 8;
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
    g.fillStyle = "rgba(30,24,16," + (0.12 + rng() * 0.16).toFixed(2) + ")";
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
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a5c33, roughness: 1 });
  const COUNT = 1800;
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
    col.setHSL(0.24 + rng() * 0.05, 0.32 + rng() * 0.2, 0.2 + rng() * 0.14);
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

/* ── FORMATIONS : chaque unité du moteur = une formation de soldats ──── */
const KIND = {
  pikeman: { cols: 4, rows: 3, sx: 1.25, sz: 1.3, shape: "shield" },
  longbow: { cols: 4, rows: 3, sx: 1.7, sz: 1.5, shape: "diamond" },
  knight: { cols: 4, rows: 2, sx: 2.0, sz: 1.9, shape: "wide" },
};
const kindOf = (id) => (id.includes("pikeman") ? "pikeman" : id.includes("longbow") ? "longbow" : "knight");

const formations = [];
for (const [units, side] of [[DUEL.armyA, "A"], [DUEL.armyB, "B"]]) {
  units.forEach((unit, ui) => {
    formations.push({ id: unit.id, side, count: unit.count, kind: kindOf(unit.id), ui });
  });
}
const frontA = -(GAP0 / 2) - GAP / 2;
const frontB = GAP0 / 2 + GAP / 2;

function buildFormation(f) {
  const k = KIND[f.kind];
  const face = f.side === "A" ? 1 : -1; // regarde l'ennemi
  const anchorZ = f.side === "A"
    ? (f.kind === "pikeman" ? -8 : 12)   // A : lanciers devant, archers derrière
    : 0;
  const anchorX = f.side === "A" ? frontA + 10 : frontB - 10;
  const group = new THREE.Group();
  const campColor = new THREE.Color(CAMP[f.side]);
  const bodyMat = new THREE.MeshStandardMaterial({ color: campColor, roughness: 0.75 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x30343b, roughness: 0.5, metalness: 0.35 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b5335, roughness: 0.9 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.4, metalness: 0.6 });

  const tall = f.kind === "knight" ? 1.5 : 1;
  const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5 * tall, 1.15 * tall, 0.36 * tall), bodyMat, f.count);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.32, 0.32), f.kind === "knight" ? armorMat : skinMat, f.count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const spots = [];
  for (let i = 0; i < f.count; i++) {
    const col = i % k.cols, row = Math.floor(i / k.cols);
    const x = anchorX + face * (row * k.sx * 0.9) + (rng() - 0.5) * 0.24;
    const z = anchorZ + (col - (k.cols - 1) / 2) * k.sx * face + (rng() - 0.5) * 0.3;
    spots.push({ x, z, ry: (rng() - 0.5) * 0.24 + (f.side === "A" ? 0 : Math.PI) });
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), spots[i].ry);
    pos.set(x, 1.15 * tall / 2 + 0.55, z);
    m.compose(pos, q, one);
    bodies.setMatrixAt(i, m);
    pos.set(x, 1.15 * tall + 0.55 + 0.18, z);
    m.compose(pos, q, one);
    heads.setMatrixAt(i, m);
    spots[i].baseY = pos.y;
  }
  bodies.castShadow = false; // ombres = ellipses simples au sol (steering)
  heads.castShadow = false;
  group.add(bodies, heads);
  // Ombre : ellipse simple posée au sol sous chaque soldat.
  const shadowGeo = new THREE.CircleGeometry(0.42 * tall, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, f.count);
  for (let i = 0; i < f.count; i++) {
    m.makeTranslation(spots[i].x, 0.02, spots[i].z);
    shadows.setMatrixAt(i, m);
  }
  group.add(shadows);
  // Phase de marche et angle de chute par soldat (RNG seedé → rejeu identique).
  f._walk = spots.map(() => rng() * Math.PI * 2);
  f._fall = spots.map(() => (rng() - 0.5) * 0.9);

  // Arme + bouclier par type.
  if (f.kind === "pikeman" || f.kind === "knight") {
    const L = f.kind === "knight" ? 2.9 : 2.4;
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, L, 5), woodMat, f.count);
    const tips = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.42, 5), steelMat, f.count);
    for (let i = 0; i < f.count; i++) {
      const s = spots[i];
      const tilt = (rng() - 0.5) * 0.14;
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry));
      pos.set(s.x + Math.sin(s.ry) * 0.34 * face, 0.55 + L / 2, s.z);
      m.compose(pos, q, one);
      poles.setMatrixAt(i, m);
      pos.set(s.x + Math.sin(s.ry) * 0.34 * face + Math.sin(tilt) * L / 2, 0.55 + L + 0.18, s.z);
      m.compose(pos, q, one);
      tips.setMatrixAt(i, m);
    }
    poles.castShadow = false;
    group.add(poles, tips);
    const R = f.kind === "knight" ? 0.42 : 0.3;
    const shields = new THREE.InstancedMesh(new THREE.CylinderGeometry(R, R, 0.06, 12), bodyMat, f.count);
    for (let i = 0; i < f.count; i++) {
      const s = spots[i];
      const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry);
      q2.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
      pos.set(s.x + Math.cos(s.ry) * 0.36 * face, 0.55 + 0.75 * tall, s.z);
      m.compose(pos, q2, one);
      shields.setMatrixAt(i, m);
    }
    shields.castShadow = false;
    group.add(shields);
  } else {
    // Archer : arc (demi-tore) + carquois fin dans le dos.
    const bows = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.42, 0.045, 5, 10, Math.PI),
      woodMat,
      f.count,
    );
    for (let i = 0; i < f.count; i++) {
      const s = spots[i];
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry);
      q.multiply(new THREE.Quaternion().setFromAxisNumber ? q : new THREE.Quaternion());
      pos.set(s.x + Math.sin(s.ry) * 0.4 * face, 0.55 + 1.05, s.z);
      m.compose(pos, q, one);
      bows.setMatrixAt(i, m);
    }
    bows.castShadow = false;
    group.add(bows);
    const quivers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.7, 0.14), woodMat, f.count);
    for (let i = 0; i < f.count; i++) {
      const s = spots[i];
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry);
      pos.set(s.x - Math.sin(s.ry) * 0.3 * face, 0.55 + 0.95, s.z);
      m.compose(pos, q, one);
      quivers.setMatrixAt(i, m);
    }
    quivers.castShadow = false;
    group.add(quivers);
  }

  /* Billboard : hampe + fanion du camp + écusson (forme = type) + barre
     de vie (canvas régénérable). */
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 320;
  const draw = (alive, total) => {
    const g = cv.getContext("2d");
    g.clearRect(0, 0, 256, 320);
    // hampe
    g.strokeStyle = "#c9d1dc";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(128, 40);
    g.lineTo(128, 300);
    g.stroke();
    // fanion du camp
    g.fillStyle = CAMP[f.side];
    g.beginPath();
    g.moveTo(128, 44);
    g.lineTo(224, 62);
    g.lineTo(128, 92);
    g.closePath();
    g.fill();
    // écusson : forme = type (losange = archers, bouclier = lanciers,
    // bouclier large = chevaliers), couleur du camp.
    g.fillStyle = CAMP[f.side];
    g.strokeStyle = "#f0f3f7";
    g.lineWidth = 5;
    g.beginPath();
    if (f.kind === "longbow") {
      g.moveTo(128, 108);
      g.lineTo(178, 158);
      g.lineTo(128, 208);
      g.lineTo(78, 158);
      g.closePath();
    } else if (f.kind === "knight") {
      g.moveTo(84, 112);
      g.lineTo(172, 112);
      g.lineTo(172, 168);
      g.quadraticCurveTo(172, 204, 128, 216);
      g.quadraticCurveTo(84, 204, 84, 168);
      g.closePath();
    } else {
      g.moveTo(92, 112);
      g.lineTo(164, 112);
      g.lineTo(164, 172);
      g.quadraticCurveTo(164, 202, 128, 212);
      g.quadraticCurveTo(92, 202, 92, 172);
      g.closePath();
    }
    g.fill();
    g.stroke();
    // barre de vie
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
  const cx = anchorX + face * (k.rows * k.sx * 0.9) / 2 * -1 * -1;
  sprite.position.set(anchorX, 5.6, anchorZ);
  sprite.scale.set(3.4, 4.25, 1);
  group.add(sprite);
  scene.add(group);
  const api = { ...f, group, spots, sprite, tex, draw, total: f.count, alive: f.count, face, bodies, heads };
  api._bodiesMesh = () => bodies;
  api._headsMesh = () => heads;
  return api;
}
const built = formations.map(buildFormation);

/* ═══ LECTEUR DE BATAILLE : timeline pilotée par le log (rien en dur) ═══ */
const KIND_FR = { pikeman: "lanciers", longbow: "archers", knight: "chevaliers" };
const ROUNDS = DUEL.rounds;

/* Journal d'événements (overlay haut-gauche, 4 dernières lignes). */
const journal = document.querySelector("[data-journal]");
let jourT0 = null;
function logEvent(text, iconKind) {
  const t = jourT0 === null ? 0 : (simTime() - jourT0);
  const mm = 0, ss = Math.max(0, Math.floor(t));
  const row = document.createElement("div");
  row.className = "lab-j-row";
  const icon = document.createElement("span");
  icon.className = "lab-j-icon";
  const side = iconKind && iconKind[0] === "B" ? "B" : "A";
  if (iconKind) {
    const k = iconKind.slice(2);
    const shape = k === "longbow"
      ? '<polygon points="7,1 13,7 7,13 1,7"/>'
      : k === "knight"
        ? '<path d="M1 2 h12 v6 q0 4 -6 5 q-6 -1 -6 -5 z"/>'
        : '<path d="M3 2 h8 v6 q0 3 -4 4 q-4 -1 -4 -4 z"/>';
    icon.innerHTML = '<svg viewBox="0 0 14 14" width="14" height="14" fill="' + (side === "A" ? CAMP.A : CAMP.B) + '" stroke="#f0f3f7" stroke-width="1">' + shape + "</svg>";
  }
  const txt = document.createElement("span");
  txt.textContent = "0:" + String(ss).padStart(2, "0") + " · " + text;
  row.appendChild(icon);
  row.appendChild(txt);
  journal.appendChild(row);
  while (journal.children.length > 4) journal.removeChild(journal.firstChild);
}

/* Pertes par round (ordre déterministe des ids, comme la 2D). */
const fallenByRound = [];
{
  let pi = 0, ar = 0, kn = 0;
  const order = {};
  for (const f of built) {
    order[f.kind] = (order[f.kind] || []).concat(built.filter((x) => x.kind === f.kind && x.side === f.side).map((x) => x.id));
  }
  const list = { pikeman: order.pikeman || [], longbow: order.longbow || [], knight: order.knight || [] };
  for (let r = 0; r < ROUNDS.length; r++) {
    const ids = [];
    for (const [id, lost] of Object.entries(ROUNDS[r].losses)) {
      const kind = kindOf(id);
      for (let i = 0; i < lost; i++) {
        list[kind][kind === "pikeman" ? pi++ : kind === "longbow" ? ar++ : kn++];
        ids.push({ kind, idx: (kind === "pikeman" ? pi : kind === "longbow" ? ar : kn) - 1 });
      }
    }
    fallenByRound.push(ids);
  }
}
const formOf = (id) => built.find((f) => f.id === id);
const formOfKind = (kind, side) => built.find((f) => f.kind === kind && f.side === side);

/* État par soldat : debout / en chute / couché. */
const soldiers = {};
for (const f of built) {
  soldiers[f.id] = f.spots.map((sp, i) => ({ up: true, falling: null, spotIdx: i, walkPhase: f._walk[i], fallAngle: f._fall[i] }));
}

/* Flèches paraboliques (pool à la volée, ratées plantées au sol). */
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xe8dfc8 });
const arrowGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.9, 4);
const arrows3d = [];
function fireVolley(fromF, toF, count, hitIds) {
  const from = fromF.group.position.clone().add(new THREE.Vector3(fromF.face * 2, 1.4, 0));
  for (let i = 0; i < count; i++) {
    const targetIdx = i < hitIds.length ? soldiers[toF.id].findIndex((s) => s.up && !s.falling) : -1;
    const to = targetIdx >= 0
      ? new THREE.Vector3(toF.spots[targetIdx].x, 0.9, toF.spots[targetIdx].z).add(toF.group.position)
      : new THREE.Vector3(toF.group.position.x + toF.face * -2, 0.03, (rng() - 0.5) * 10).setY(0.05);
    const mesh = new THREE.Mesh(arrowGeo, arrowMat);
    mesh.position.copy(from);
    scene.add(mesh);
    arrows3d.push({
      mesh, from, to,
      t0: simTime() + i * 0.065,
      dur: 0.62 + rng() * 0.16,
      hit: targetIdx >= 0 ? { form: toF, idx: targetIdx } : null,
      planted: targetIdx < 0,
    });
  }
}
function stepArrows() {
  for (let i = arrows3d.length - 1; i >= 0; i--) {
    const a = arrows3d[i];
    const t = (simTime() - a.t0) / a.dur;
    if (t < 0) continue;
    if (t >= 1) {
      if (a.hit) {
        flashAt(a.to, 0.5);
        startFall(a.hit.form, a.hit.idx);
        scene.remove(a.mesh);
        arrows3d.splice(i, 1);
      } else {
        a.mesh.position.copy(a.to);
        a.mesh.rotation.set(Math.PI / 2 - 0.08, rng() * 0, (rng() - 0.5) * 0.3);
        arrows3d.splice(i, 1); // plantée : reste au sol
      }
      continue;
    }
    const p = a.from.clone().lerp(a.to, t);
    p.y += Math.sin(Math.PI * t) * 6;
    a.mesh.position.copy(p);
    const d = a.to.clone().sub(a.from);
    a.mesh.lookAt(p.clone().add(d));
    a.mesh.rotateX(Math.PI / 2);
  }
}

/* Éclats de particules au contact (jaune/blanc, ~0,4 s). */
const PART_N = 48;
const partGeo = new THREE.BufferGeometry();
const partPos = new Float32Array(PART_N * 3);
const partVel = [];
partGeo.setAttribute("position", new THREE.BufferAttribute(partPos, 3));
const partMat = new THREE.PointsMaterial({ color: 0xffe9a6, size: 0.55, transparent: true, opacity: 0, depthWrite: false });
const particles = new THREE.Points(partGeo, partMat);
particles.visible = false;
scene.add(particles);
let partT0 = -10;
function burst(at) {
  for (let i = 0; i < PART_N; i++) {
    partPos[i * 3] = at.x + (rng() - 0.5) * 2.4;
    partPos[i * 3 + 1] = at.y + 0.4;
    partPos[i * 3 + 2] = at.z + (rng() - 0.5) * 2.4;
    if (!partVel[i]) partVel[i] = new THREE.Vector3();
    partVel[i].set((rng() - 0.5) * 7, 4 + rng() * 6, (rng() - 0.5) * 7);
  }
  partGeo.attributes.position.needsUpdate = true;
  partT0 = simTime();
  particles.visible = true;
  camShake(3.6, 200);
}
function stepParticles() {
  const t = simTime() - partT0;
  if (t > 0.5 || t < 0) { particles.visible = false; return; }
  for (let i = 0; i < PART_N; i++) {
    partPos[i * 3 + 1] += partVel[i].y * 0.016;
    partVel[i].y -= 22 * 0.016;
    partPos[i * 3] += partVel[i].x * 0.016;
    partPos[i * 3 + 2] += partVel[i].z * 0.016;
    if (partPos[i * 3 + 1] < 0.05) partPos[i * 3 + 1] = 0.05;
  }
  partGeo.attributes.position.needsUpdate = true;
  partMat.opacity = Math.max(0, 1 - t * 2.2);
}
const flashMat = new THREE.SpriteMaterial({ color: 0xfff2c8, transparent: true, opacity: 0, depthWrite: false });
const flash = new THREE.Sprite(flashMat);
flash.scale.set(2.4, 2.4, 1);
flash.visible = false;
scene.add(flash);
let flashT0 = -10;
function flashAt(at, scale) {
  flash.position.set(at.x, at.y + 0.8, at.z);
  flash.scale.set(2.4 * (scale || 1), 2.4 * (scale || 1), 1);
  flash.visible = true;
  flashT0 = simTime();
}
function stepFlash() {
  const t = simTime() - flashT0;
  if (t > 0.3 || t < 0) { flash.visible = false; return; }
  flashMat.opacity = 1 - t / 0.3;
}

/* Chute d'un soldat (couché, plus sombre, rotation seedée — RESTE au sol). */
function startFall(f, idx) {
  const s = soldiers[f.id][idx];
  if (!s.up || s.falling) return;
  s.falling = simTime();
}
function stepFalls(f) {
  const arr = soldiers[f.id];
  let dirty = false;
  const tall = f.kind === "knight" ? 1.5 : 1;
  for (let i = 0; i < arr.length; i++) {
    const s = arr[i];
    if (!s.falling) continue;
    const t = Math.min(1, (simTime() - s.falling) / 0.45);
    const e = 1 - Math.pow(1 - t, 3);
    const sp = f.spots[i];
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.ry);
    const lay = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 * e + 0.06 * e);
    q.multiply(lay);
    const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.fallAngle * e);
    q.multiply(q2);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3(sp.x, (0.55 + 0.6 * tall) * (1 - e * 0.86) + 0.12, sp.z + e * 0.5);
    m.compose(pos, q, new THREE.Vector3(1, 1, 1));
    f._bodiesMesh().setMatrixAt(i, m);
    m.compose(new THREE.Vector3(sp.x, (0.55 + 0.6 * tall) * (1 - e * 0.86) + 0.3, sp.z + e * 0.5), q, new THREE.Vector3(1, 1, 1));
    f._headsMesh().setMatrixAt(i, m);
    dirty = true;
    if (t >= 1) { s.up = false; s.falling = null; }
  }
  if (dirty) {
    f._bodiesMesh().instanceMatrix.needsUpdate = true;
    f._headsMesh().instanceMatrix.needsUpdate = true;
  }
}


/* ── Journal des positions initiales exactes du log ──────────────────── */
const countA = DUEL.armyA.reduce((s, u) => s + u.count, 0);
const countB = DUEL.armyB.reduce((s, u) => s + u.count, 0);
const counterA = document.querySelector("[data-count-a]");
const counterB = document.querySelector("[data-count-b]");
const status = document.querySelector("[data-status]");
const setCounters = (a, b) => {
  counterA.textContent = "A : " + a + " debout";
  counterB.textContent = "B : " + b + " debout";
};
setCounters(countA, countB);
status.textContent = "Ouverture · distance " + GAP0 + " · règles v" + DUEL.rulesVersion + " · seed " + DUEL.seed;

/* ── CAMÉRA orbitale maison (souris + tactile, damping, limites) ──────── */
const home = { theta: 0.62, phi: 0.78, radius: 118, target: new THREE.Vector3(-3, 3, 7) };
const orb = { ...home, target: home.target.clone() };
let velTheta = 0, velPhi = 0, velRadius = 0;
let followAction = true;
let actionPoint = new THREE.Vector3(0, 1.5, 0); // point de contact (moteur)
let recentring = null; // {t0, from, to}
let shake = null; // {t0, amp, dur} — tremblement AU-DESSUS de la vue
const clampPhi = (p) => Math.min(1.35, Math.max(0.22, p));
const clampRadius = (r) => Math.min(130, Math.max(16, r));

function applyCamera(dt) {
  if (recentring) {
    const q = Math.min(1, (performance.now() - recentcing.t0) / 600);
    const e = 1 - Math.pow(1 - q, 3);
    orb.theta = recentcing.from.theta + (recentcing.to.theta - recentcing.from.theta) * e;
    orb.phi = recentcing.from.phi + (recentcing.to.phi - recentcing.from.phi) * e;
    orb.radius = recentcing.from.radius + (recentcing.to.radius - recentcing.from.radius) * e;
    orb.target.lerpVectors(recentcing.from.target, recentcing.to.target, e);
    if (q >= 1) recentring = null;
  } else {
    // damping doux
    orb.theta += velTheta * dt;
    orb.phi = clampPhi(orb.phi + velPhi * dt);
    orb.radius = clampRadius(orb.radius * (1 + velRadius * dt));
    velTheta *= Math.pow(0.0025, dt);
    velPhi *= Math.pow(0.0025, dt);
    velRadius *= Math.pow(0.002, dt);
    if (followAction) {
      orb.target.lerp(actionPoint, Math.min(1, dt * 2.2));
    }
  }
  const sp = Math.sin(orb.phi), cp = Math.cos(orb.phi);
  const off = new THREE.Vector3(Math.sin(orb.theta) * sp, cp, Math.cos(orb.theta) * sp).multiplyScalar(orb.radius);
  const look = orb.target.clone().add(off);
  // Le sol n'est jamais traversé.
  look.y = Math.max(2.2, look.y);
  camera.position.copy(look);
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
window.setActionPoint = (p) => { actionPoint.set(p[0], p[1] + 1.5, p[2]); };

/* Pointer : rotation (gauche), pan (droit), zoom (molette) ; tactile. */
const dom = renderer.domElement;
let drag = null;
const userGesture = () => {
  if (followAction) {
    followAction = false;
    syncFollowBtn();
  }
  recentring = null;
};
dom.addEventListener("pointerdown", (e) => {
  userGesture();
  drag = { x: e.clientX, y: e.clientY, btn: e.button };
  dom.setPointerCapture(e.pointerId);
});
dom.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.btn === 2 || drag.pan) {
    // déplacement latéral du target
    const scale = orb.radius * 0.0016;
    const right = new THREE.Vector3(Math.cos(orb.theta), 0, -Math.sin(orb.theta));
    const fwd = new THREE.Vector3(-Math.sin(orb.theta), 0, -Math.cos(orb.theta));
    orb.target.addScaledVector(right, -dx * scale).addScaledVector(fwd, dy * scale);
    orb.target.x = Math.max(-70, Math.min(70, orb.target.x));
    orb.target.z = Math.max(-50, Math.min(50, orb.target.z));
  } else {
    velTheta = -dx * 0.0034;
    velPhi = -dy * 0.0032;
    orb.theta += velTheta * 0.9;
    orb.phi = clampPhi(orb.phi + velPhi * 0.9);
  }
});
dom.addEventListener("pointerup", () => { drag = null; });
dom.addEventListener("contextmenu", (e) => e.preventDefault());
dom.addEventListener("wheel", (e) => {
  e.preventDefault();
  userGesture();
  orb.radius = clampRadius(orb.radius * (1 + e.deltaY * 0.0011));
}, { passive: false });

/* Tactile : 1 doigt = tourner ; 2 doigts = pincer (zoom) + déplacer. */
let touch = null;
dom.addEventListener("touchstart", (e) => {
  userGesture();
  if (e.touches.length === 1) {
    touch = { mode: "rot", x: e.touches[0].clientX, y: e.touches[0].clientY };
  } else if (e.touches.length === 2) {
    const [a, b] = e.touches;
    touch = {
      mode: "pan",
      x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }
}, { passive: true });
dom.addEventListener("touchmove", (e) => {
  if (!touch) return;
  e.preventDefault();
  if (touch.mode === "rot" && e.touches.length === 1) {
    const t = e.touches[0];
    velTheta = -(t.clientX - touch.x) * 0.0034;
    velPhi = -(t.clientY - touch.y) * 0.0032;
    orb.theta += velTheta * 0.9;
    orb.phi = clampPhi(orb.phi + velPhi * 0.9);
    touch.x = t.clientX; touch.y = t.clientY;
  } else if (touch.mode === "pan" && e.touches.length === 2) {
    const [a, b] = e.touches;
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
    orb.radius = clampRadius(orb.radius * (touch.d / Math.max(1, d)));
    const scale = orb.radius * 0.0016;
    const right = new THREE.Vector3(Math.cos(orb.theta), 0, -Math.sin(orb.theta));
    const fwd = new THREE.Vector3(-Math.sin(orb.theta), 0, -Math.cos(orb.theta));
    orb.target.addScaledVector(right, -(cx - touch.x) * scale).addScaledVector(fwd, (cy - touch.y) * scale);
    touch.d = d; touch.x = cx; touch.y = cy;
  }
}, { passive: false });
dom.addEventListener("touchend", () => { touch = null; });


/* ═══ Timeline (phases du log) : idle → charge → volée → pertes → hold ═══ */
let simT = 0;                 // temps de simulation (figé en pause)
let playT0 = performance.now(); // epoch réel du début de lecture
let pausedAt = null;
let phaseIdx = 0, phaseT0 = 0, playing = true;
function simTime() { return simT; }
const IDLE_MS = 1400, CLOSE_MS = 950, VOLLEY_MS = 820, LOSSES_MS = 640, HOLD_MS = 360;
const GAP0D = 120;
const phases = [];
phases.push({ t: "idle", ms: IDLE_MS, enter: () => {
  setFrontsReal(120);
  logEvent("Les armées se font face — distance " + GAP0D);
}});
for (let r = 0; r < ROUNDS.length; r++) {
  const distPrev = r === 0 ? GAP0D : ROUNDS[r - 1].dist / 1000;
  const distNow = ROUNDS[r].dist / 1000;
  if (distNow !== distPrev) {
    phases.push({ t: "close", ms: CLOSE_MS, from: distPrev, to: distNow, round: r });
    phases.push({ t: "hold", ms: HOLD_MS, enter: () => {
      const contact = new THREE.Vector3(0, 1.2, 0);
      burst(contact);
      flashAt(contact, 1.6);
      setActionPoint([0, 0, 0]);
      logEvent("Round " + (r + 1) + " : la charge", (r === 0 ? "A-pikeman" : "B-knight"));
    } });
  }
  phases.push({ t: "volley", ms: VOLLEY_MS, round: r, drawn: false });
  phases.push({ t: "losses", ms: LOSSES_MS, round: r });
  phases.push({ t: "hold", ms: HOLD_MS, enter: () => {
    const a = countAlive();
    logEvent("Round " + (r + 1) + " — A " + a.a + " debout · B " + a.b + " debout");
  } });
}
phases.push({ t: "fin", ms: 1600, enter: () => victory() });

/* Positions construites au CONTACT (home) ; l'ouverture décale de ±dist/2. */
for (const f of built) f._homeX = f.group.position.x;
function setFrontsReal(dist) {
  const dx = dist / 2;
  for (const f of built) f.group.position.x = f._homeX + (f.side === "A" ? -dx : dx);
}

function countAlive() {
  let a = 0, b = 0;
  for (const f of built) {
    const n = soldiers[f.id].filter((x) => x.up).length;
    if (f.side === "A") a += n; else b += n;
  }
  return { a, b };
}
function aliveOfForm(f) { return soldiers[f.id].filter((x) => x.up || x.falling).length; }

/* Volées du round : acts RANGED (side A : archers → cible), pertes de la
   cible réparties sur les flèches touchantes (chiffres du moteur). */
function playRoundVolleys(r) {
  const knights = built.find((x) => x.side === "B");
  const archers = built.find((x) => x.side === "A" && x.kind === "longbow");
  const lostKn = ROUNDS[r].losses["WarSelection/3/ee/knight"] || 0;
  const lostAr = ROUNDS[r].losses["WarSelection/3/ew/longbow"] || 0;
  if (archers && knights) {
    const n = 8 + Math.floor(rng() * 8); // 8-15 flèches (spec)
    fireVolley(archers, knights, n, new Array(Math.min(lostKn, n)).fill(0));
    logEvent("Vos archers ouvrent le feu", "A-longbow");
  }
  if (lostAr > 0) {
    // Riposte de mêlée : les pertes d'archers tombent pendant le round.
    setTimeout(() => {
      const fA = formOfKind("longbow", "A");
      for (const f of fallenByRound[r].filter((x) => x.kind === "longbow")) {
        startFall(fA, f.idx);
      }
      logEvent("Les chevaliers enfoncent la ligne — " + lostAr + " archers tombent", "B-knight");
    }, 300);
  }
}

/* Barre de vie : se vide en 300 ms (tween du alive affiché). */
const bars = built.map((f) => ({ f, shown: f.total }));
function stepBars() {
  for (const b of bars) {
    const target = aliveOfForm(b.f);
    if (b.shown !== target) {
      b.shown += Math.sign(target - b.shown) * Math.max(0.05, Math.abs(target - b.shown) * 0.12);
      if (Math.abs(b.shown - target) < 0.05) b.shown = target;
      b.f.draw(Math.max(0, Math.round(b.shown * 10) / 10), b.f.total);
      b.f.tex.needsUpdate = true;
    }
  }
}

/* Bob de marche (phase par soldat, RNG seedé) pendant les déplacements. */
function stepWalk(walking) {
  if (!walking) return;
  const t = simTime();
  for (const f of built) {
    let dirty = false;
    const tall = f.kind === "knight" ? 1.5 : 1;
    for (let i = 0; i < f.spots.length; i++) {
      const s = soldiers[f.id][i];
      if (!s.up) continue;
      const bob = Math.abs(Math.sin(t * 6.4 + s.walkPhase)) * 0.12;
      const sp = f.spots[i];
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.ry);
      const m = new THREE.Matrix4();
      m.compose(new THREE.Vector3(sp.x, 1.15 * tall / 2 + 0.55 + bob, sp.z), q, new THREE.Vector3(1, 1, 1));
      f._bodiesMesh().setMatrixAt(i, m);
      m.compose(new THREE.Vector3(sp.x, 1.15 * tall + 0.55 + 0.18 + bob, sp.z), q, new THREE.Vector3(1, 1, 1));
      f._headsMesh().setMatrixAt(i, m);
      dirty = true;
    }
    if (dirty) {
      f._bodiesMesh().instanceMatrix.needsUpdate = true;
      f._headsMesh().instanceMatrix.needsUpdate = true;
    }
  }
}

/* Victoire : fanions levés + bandeau. */
const banner = document.querySelector("[data-banner]");
function victory() {
  logEvent("Victoire " + DUEL.result.winner + " (" + DUEL.result.reason + ") en " + DUEL.stats.rounds + " rounds");
  banner.textContent = "Victoire " + DUEL.result.winner;
  banner.setAttribute("open", "");
  for (const f of built) {
    if (aliveOfForm(f) > 0) f._raise = simTime();
  }
  const a = countAlive();
  setCounters(a.a, a.b);
}
function stepRaise() {
  for (const f of built) {
    if (f._raise === undefined) continue;
    const t = simTime() - f._raise;
    f.sprite.position.y = 5.6 + Math.min(1, t) * 0.8 + Math.sin(t * 5) * 0.06;
  }
}

/* Avance de la timeline : TEMPS ABSOLU (indépendant du fps, figé en
   pause par décalage de l'epoch). */
function stepTimeline() {
  simT = (performance.now() - playT0) / 1000;
  const p = phases[phaseIdx];
  if (playing && p) {
  const q = Math.min(1, (simT - phaseT0) / (p.ms / 1000));
  if (p.t === "close") {
    const e = q * q;
    const d = p.from + (p.to - p.from) * e;
    setFrontsReal(d);
    stepWalk(true);
  }
  if (p.t === "volley" && !p.drawn) {
    p.drawn = true;
    playRoundVolleys(p.round);
  }
  if (p.t === "losses" && !p.started) {
    p.started = true;
    // Pertes de mêlée restantes (les touchées par flèches sont déjà tombées).
    for (const fall of fallenByRound[p.round]) {
      const f = formOfKind(fall.kind, fall.kind === "knight" ? "B" : "A");
      const sd = soldiers[f.id] && soldiers[f.id][fall.idx];
      if (sd && sd.up) startFall(f, fall.idx);
    }
  }
    if (simT - phaseT0 >= p.ms / 1000) {
      phaseIdx++;
      phaseT0 = simT;
      if (phases[phaseIdx] && phases[phaseIdx].enter) phases[phaseIdx].enter();
      if (!phases[phaseIdx]) playing = false;
    }
  }
  stepArrows();
  stepParticles();
  stepFlash();
  stepBars();
  stepRaise();
  for (const f of built) stepFalls(f);
  const a = countAlive();
  setCounters(a.a, a.b);
}

/* ── Boutons ─────────────────────────────────────────────────────────── */
let paused = false;
const btnPause = document.querySelector("[data-pause]");
const btnReplay = document.querySelector("[data-replay]");
const btnCenter = document.querySelector("[data-center]");
const btnFollow = document.querySelector("[data-follow]");
const btnHelp = document.querySelector("[data-help]");
const helpPanel = document.querySelector("[data-help-panel]");
function syncFollowBtn() {
  if (btnFollow) {
    btnFollow.setAttribute("aria-pressed", String(followAction));
    btnFollow.classList.toggle("lab-on", followAction);
  }
}
btnPause.addEventListener("click", () => {
  paused = !paused; // fige la SIMULATION ; la caméra reste libre (damping actif)
  if (paused) pausedAt = performance.now();
  else if (pausedAt !== null) { playT0 += performance.now() - pausedAt; pausedAt = null; }
  btnPause.setAttribute("aria-pressed", String(paused));
  btnPause.textContent = paused ? "Reprendre" : "Pause";
});
btnReplay.addEventListener("click", () => {
  // Relance depuis le début SANS réinitialiser la caméra (spec).
  for (const a of arrows3d) scene.remove(a.mesh);
  arrows3d.length = 0;
  for (const id of Object.keys(soldiers)) for (const sd of soldiers[id]) { sd.up = true; sd.falling = null; }
  for (const f of built) {
    f._raise = undefined;
    f.sprite.position.y = 5.6;
    f.draw(f.total, f.total); f.tex.needsUpdate = true;
    // matrices de base (debout)
    const tall = f.kind === "knight" ? 1.5 : 1;
    for (let i = 0; i < f.spots.length; i++) {
      const sp = f.spots[i];
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.ry);
      const m = new THREE.Matrix4();
      m.compose(new THREE.Vector3(sp.x, 1.15 * tall / 2 + 0.55, sp.z), q, new THREE.Vector3(1, 1, 1));
      f._bodiesMesh().setMatrixAt(i, m);
      m.compose(new THREE.Vector3(sp.x, 1.15 * tall + 0.55 + 0.18, sp.z), q, new THREE.Vector3(1, 1, 1));
      f._headsMesh().setMatrixAt(i, m);
    }
    f._bodiesMesh().instanceMatrix.needsUpdate = true;
    f._headsMesh().instanceMatrix.needsUpdate = true;
    for (const b of bars) if (b.f === f) b.shown = f.total;
  }
  for (const p of phases) { p.drawn = false; p.started = false; }
  banner.removeAttribute("open");
  journal.innerHTML = "";
  simT = 0; playT0 = performance.now(); pausedAt = null; phaseIdx = 0; phaseT0 = 0; playing = true; jourT0 = 0;
  setFrontsReal(120);
  setCounters(countA, countB);
  status.textContent = "Ouverture · distance " + GAP0 + " · règles v" + DUEL.rulesVersion + " · seed " + DUEL.seed;
});
btnCenter.addEventListener("click", () => {
  recentring = { t0: performance.now(), from: { theta: orb.theta, phi: orb.phi, radius: orb.radius, target: orb.target.clone() }, to: home };
});
btnFollow.addEventListener("click", () => { followAction = !followAction; syncFollowBtn(); });
btnHelp.addEventListener("click", () => {
  const open = helpPanel.hasAttribute("open");
  if (open) helpPanel.removeAttribute("open"); else helpPanel.setAttribute("open", "");
  btnHelp.setAttribute("aria-expanded", String(!open));
});
syncFollowBtn();

/* ── Boucle : rendu + fps ────────────────────────────────────────────── */
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();
let frames = 0, fpsT0 = performance.now();
window.__fps = 0;
let lastT = performance.now();
function loop(now) {
  phases[0].enter();
jourT0 = 0;
/* Sonde d'état pour les vérifications drive (cadrage NDC + scène). */
window.__sceneinfo = () => {
  const ndc = built.map((f) => {
    const v = f.group.position.clone();
    v.y = 1.5;
    v.project(camera);
    return [f.id.slice(-8), Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100];
  });
  return JSON.stringify({
    ndc,
    scene: scene.children.map((c) => c.type + (c.isInstancedMesh ? ":inst" : "") + (c.isSprite ? ":sprite" : "") + (c.isPoints ? ":points" : "")),
    journal: document.querySelectorAll(".lab-j-row").length,
    A: document.querySelector("[data-count-a]").textContent,
    B: document.querySelector("[data-count-b]").textContent,
    phase: phases[phaseIdx] ? phases[phaseIdx].t + ":" + phaseIdx : "fin",
    simT: Math.round(simT * 10) / 10,
    arrows: arrows3d.length,
    fallen: Object.values(soldiers).flat().filter((x) => !x.up).length,
    falling: Object.values(soldiers).flat().filter((x) => x.falling).length,
  });
};
requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  applyCamera(dt); // caméra TOUJOURS libre (pause incluse)
  if (!paused) stepTimeline();
  renderer.render(scene, camera);
  frames++;
  if (now - fpsT0 >= 1000) {
    window.__fps = Math.round((frames * 1000) / (now - fpsT0));
    frames = 0;
    fpsT0 = now;
  }
}
phases[0].enter();
jourT0 = 0;
/* Sonde d'état pour les vérifications drive (cadrage NDC + scène). */
window.__sceneinfo = () => {
  const ndc = built.map((f) => {
    const v = f.group.position.clone();
    v.y = 1.5;
    v.project(camera);
    return [f.id.slice(-8), Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100];
  });
  return JSON.stringify({
    ndc,
    scene: scene.children.map((c) => c.type + (c.isInstancedMesh ? ":inst" : "") + (c.isSprite ? ":sprite" : "") + (c.isPoints ? ":points" : "")),
    journal: document.querySelectorAll(".lab-j-row").length,
    A: document.querySelector("[data-count-a]").textContent,
    B: document.querySelector("[data-count-b]").textContent,
    phase: phases[phaseIdx] ? phases[phaseIdx].t + ":" + phaseIdx : "fin",
    simT: Math.round(simT * 10) / 10,
    arrows: arrows3d.length,
    fallen: Object.values(soldiers).flat().filter((x) => !x.up).length,
    falling: Object.values(soldiers).flat().filter((x) => x.falling).length,
  });
};
requestAnimationFrame(loop);
`;

/* ═══ Page HTML (autonome, charte sombre, boutons discrets) ═══ */
const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;background:#07090c;overflow:hidden;font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
.stage{position:fixed;inset:0}
.stage canvas{display:block;touch-action:none}
.lab-ui{position:fixed;z-index:10;color:#c9d1dc;font-size:12px;letter-spacing:.03em}
.lab-count{top:calc(14px + env(safe-area-inset-top));right:calc(16px + env(safe-area-inset-right));text-align:right;display:flex;flex-direction:column;gap:6px}
.lab-count .pill{display:inline-block;padding:8px 12px;border-radius:8px;background:color-mix(in srgb,#0d1117 82%,transparent);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);white-space:nowrap}
.lab-count .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline}
.lab-status{top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));padding:8px 12px;border-radius:8px;background:color-mix(in srgb,#0d1117 82%,transparent);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px)}
.lab-controls{bottom:calc(14px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));display:flex;gap:8px}
.lab-controls button,.lab-help{
  font:500 12px/1 inherit;color:#c9d1dc;background:color-mix(in srgb,#141a23 85%,transparent);
  border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:8px 14px;cursor:pointer;letter-spacing:.04em;
  backdrop-filter:blur(6px);
}
.lab-controls button:hover,.lab-help:hover{background:#1b2330;color:#f0f3f7}
.lab-controls button:focus-visible,.lab-help:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
.lab-controls button.lab-on{border-color:#fbbf24;color:#fbbf24}
.lab-help{position:fixed;bottom:calc(14px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));width:34px;height:32px;padding:0;font-size:14px;z-index:10}
.lab-help-panel{position:fixed;bottom:calc(54px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));display:none;padding:12px 14px;border-radius:10px;background:color-mix(in srgb,#0d1117 90%,transparent);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#c9d1dc;font-size:11px;line-height:1.8;z-index:10}
.lab-help-panel[open]{display:block}
@media (max-width:520px){.lab-status{display:none}.lab-j-row{font-size:10px;padding:6px 9px}.lab-help-panel{max-width:66vw}}
.lab-journal{position:fixed;top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));display:flex;flex-direction:column;gap:6px;z-index:10;max-width:min(64vw,380px)}
.lab-j-row{display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:8px;background:color-mix(in srgb,#0d1117 84%,transparent);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px);color:#c9d1dc;font:500 11px/1.3 inherit;letter-spacing:.02em;animation:lab-fade .5s ease-out}
.lab-j-icon{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;flex:none}
@keyframes lab-fade{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.lab-banner{position:fixed;inset:0;display:none;place-items:center;z-index:20;pointer-events:none}
.lab-banner[open]{display:grid}
.lab-banner span{padding:18px 34px;border-radius:12px;background:color-mix(in srgb,#0d1117 88%,transparent);border:1px solid rgba(255,255,255,.2);backdrop-filter:blur(8px);color:#f0f3f7;font:600 clamp(20px,4vw,34px)/1 inherit;letter-spacing:.18em;text-transform:uppercase;animation:lab-fade .8s ease-out}
`;

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Battle Lab — champ de bataille 3D</title>
<style>${CSS}</style>
</head>
<body>
<div class="stage" id="stage"></div>
<div class="lab-ui lab-journal" data-journal aria-live="polite"></div>
<div class="lab-ui lab-status" data-status>Ouverture · distance 120</div>
<div class="lab-ui lab-count">
  <span class="pill"><span class="dot" style="background:${CAMP_A}"></span><span data-count-a>A : 24 debout</span></span>
  <span class="pill"><span class="dot" style="background:${CAMP_B}"></span><span data-count-b>B : 8 debout</span></span>
</div>
<div class="lab-ui lab-controls" data-controls>
  <button data-replay type="button">Rejouer</button>
  <button data-pause type="button" aria-pressed="false">Pause</button>
  <button data-center type="button">Recentrer</button>
  <button data-follow type="button" class="lab-on" aria-pressed="true">Suivre l'action</button>
</div>
<button class="lab-help" data-help type="button" aria-expanded="false" aria-label="Commandes caméra">?</button>
<div class="lab-help-panel" data-help-panel>
  Caméra — tourner : glisser (clic gauche / 1 doigt)<br>
  Zoom : molette / pincer deux doigts<br>
  Déplacer : clic droit / deux doigts<br>
  « Suivre l'action » recadre la bataille ; tout geste reprend la main.
</div>
<div class="lab-banner" data-banner><span></span></div>
<script id="three-src" type="text/plain">${THREE_SRC}</script>
<script type="module">
${SCENE.replace("__DUEL__", JSON.stringify(DUEL)).replace("__CA__", JSON.stringify(CAMP_A)).replace("__CB__", JSON.stringify(CAMP_B))}
</script>
</body>
</html>
`;

mkdirSync(HERE, { recursive: true });
writeFileSync(OUT, html);
console.log("wrote", OUT, "—", (html.length / 1024).toFixed(0) + " Ko, three r187 épinglé");

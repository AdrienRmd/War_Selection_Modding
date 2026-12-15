/** v4 « précision & tirailleurs » : chaque formation suit SA position du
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

/* ═══ La scène (module : blob-import de three, puis tout en code) ═══ */
const SCENE = String.raw`
const src = document.getElementById("three-src").textContent;
const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
const THREE = await import(url);

const DUEL = __DUEL__;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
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
  const extras = []; // armes/boucliers/arcs (lâchés à la chute)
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
    extras.push(poles, tips);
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
    extras.push(shields);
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
    extras.push(bows);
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
    extras.push(quivers);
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
  const api = { ...f, group, spots, sprite, tex, draw, total: f.count, alive: f.count, face, bodies, heads, extras };
  api._bodiesMesh = () => bodies;
  api._headsMesh = () => heads;
  return api;
}
const built = formations.map(buildFormation);
const formOfKind = (kind, side) => built.find((f) => f.kind === kind && f.side === side);
const sideOfKind = (kind) => (kind === "knight" ? "B" : "A");

/* ═══ LECTEUR DE BATAILLE (réveil 8) — l'état de la scène est une FONCTION
   DU TEMPS t, calculée depuis un calendrier précalculé à partir du log
   (rien en dur, RNG seedé consommé une seule fois à l'init) : scrub
   avant/arrière exact, vitesse 0,5×/1×/2×, pas de boucle à la fin. ═══ */
const KIND_FR = { pikeman: "lanciers", longbow: "archers", knight: "chevaliers" };
const ROUNDS = DUEL.rounds;

/* Pertes par round (ordre déterministe des ids, comme la 2D). */
const fallenByRound = [];
{
  const next = {};
  for (let r = 0; r < ROUNDS.length; r++) {
    const ids = [];
    for (const [key, lost] of Object.entries(ROUNDS[r].losses)) {
      // v4 : clé « A:id » / « B:id » (v3 : id seul → camp déduit du type)
      const side = key[1] === ":" ? key[0] : sideOfKind(kindOf(key));
      const kind = kindOf(key);
      const nk = side + kind;
      next[nk] = next[nk] || 0;
      for (let i = 0; i < lost; i++) ids.push({ kind, side, idx: next[nk]++ });
    }
    fallenByRound.push(ids);
  }
}

/* État par soldat : instant de chute (Infinity = survit). */
const soldiers = {};
for (const f of built) {
  soldiers[f.id] = f.spots.map((sp, i) => ({ fallT: Infinity, walkPhase: f._walk[i], fallAngle: f._fall[i] }));
}

/* ── Calendrier v3 (secondes à 1×) : PILOTÉ PAR LES PHASES ET CAUSES DU
   LOG v3 — approche hors de portée, tir de harcèlement (première frappe),
   CHOC de cavalerie, mêlée. SEUL le timing est choisi ici ; distances,
   actes, cibles et pertes viennent du log. seed 42 → ~50 s. ─────────── */
const KIND_SG = { pikeman: "lancier", longbow: "archer", knight: "chevalier" };
const LOG_W0 = (DUEL.openingGap || 120000) / 1000;        // ouverture (log)
/* v4 : POSITIONS PAR STACK. Échelle monde dérivée de l'étendue réelle
   des positions du log (départ + tous les rounds), centrée sur le
   terrain : rien en dur sur les valeurs. */
const keyOf = (f) => f.side + ":" + f.id;
const START = DUEL.start || {};
let xLo = Infinity, xHi = -Infinity;
for (const v of Object.values(START)) { xLo = Math.min(xLo, v); xHi = Math.max(xHi, v); }
for (const R of ROUNDS) for (const v of Object.values(R.pos || {})) { xLo = Math.min(xLo, v); xHi = Math.max(xHi, v); }
if (!isFinite(xLo)) { xLo = 0; xHi = DUEL.openingGap || 120000; }
const X_MID = (xLo + xHi) / 2000;                          // centre (unités log)
const KW = Math.min(0.9, 125 / Math.max(40, (xHi - xLo) / 1000)); // monde / unité de log
const worldD = (distLog) => distLog * KW;
const worldX = (posLog) => (posLog / 1000 - X_MID) * KW;
const fmtD = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
const DUR = { idle: 4, approach: 2.2, close: 2.6, volley: 3.6, charge: 3.4, melee: 4, hold: 2.4, fin: 3 };
const FALL_DUR = 0.9, BAR_TWEEN = 0.3, MISS_STAY = 10;
const phases = [];
let acc = 0;
const addPhase = (p) => { p.t0 = acc; acc += p.ms; p.t1 = acc; phases.push(p); return p; };
addPhase({ t: "idle", ms: DUR.idle, label: "Ouverture · hors de portée · distance " + fmtD(LOG_W0) });
const SHOT = new Set(["tir", "tir-repli", "a-cote"]);
const grp = (c) => (SHOT.has(c) ? "tir" : c === "choc" || c === "choc-tenu" ? "choc" : "melee");
const posBefore = (r, key) => (r === 0 ? START[key] : ROUNDS[r - 1].pos[key]);
for (let r = 0; r < ROUNDS.length; r++) {
  const R = ROUNDS[r];
  const acts = R.acts || [];
  const distNow = R.dist / 1000;
  const has = (g) => acts.some((a) => grp(a.cause) === g);
  const head = "Round " + (r + 1) + " · ";
  const movers = new Set((R.moves || []).filter((m) => m.from !== m.to).map((m) => m.side + ":" + m.id));
  const stops = (R.moves || []).some((m) => m.kind === "halte" || m.kind === "accule");
  if (movers.size || stops || R.phase === "approche") {
    const kiting = (R.moves || []).some((m) => m.kind === "repli");
    const what = R.phase === "approche" ? "hors de portée, approche" : !movers.size ? "halte, zone de fiabilité" : kiting ? "repli en tirant" : R.phase === "tir" ? "approche sous les tirs" : "dernier élan";
    addPhase({ t: "close", ms: !movers.size ? 1.4 : R.phase === "contact" ? DUR.close : DUR.approach, movers, round: r, label: head + what + " · distance " + fmtD(distNow) });
  }
  if (has("tir")) addPhase({ t: "volley", ms: DUR.volley, round: r, label: head + "tir à distance " + fmtD(distNow) });
  if (has("choc")) addPhase({ t: "charge", ms: DUR.charge, round: r, label: head + "CHOC de cavalerie" });
  if (has("melee")) addPhase({ t: "melee", ms: DUR.melee, round: r, label: head + "mêlée" });
  if (R.phase === "contact") addPhase({ t: "hold", ms: DUR.hold, round: r, label: head + "bilan" });
}
const finPhase = addPhase({ t: "fin", ms: DUR.fin, label: "Victoire " + DUEL.result.winner });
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
  // rounds sans phase de mouvement : la position du log fait foi
  return x;
}
/* Compatibilité des appels existants : le « d » passé partout est
   désormais l'INSTANT t (chaque formation a sa propre position). */
const distAt = (t) => t;
/* Bord avant LOCAL (côté ennemi) : c'est lui qui est posé sur la position
   du log — la distance entre bords avant = distance du log × KW. */
for (const f of built) f.frontLocal = f.side === "A" ? Math.max(...f.spots.map((s) => s.x)) : Math.min(...f.spots.map((s) => s.x));
const offsetX = (f, t) => worldX(posLogAt(keyOf(f), t)) - f.frontLocal;
function setFronts(t) { for (const f of built) f.group.position.x = offsetX(f, t); }
const spotWorld = (f, i, d, y) => new THREE.Vector3(f.spots[i].x + offsetX(f, d), y, f.spots[i].z);
const centroid = (f, d, y) => new THREE.Vector3(
  f.spots.reduce((s, x) => s + x.x, 0) / f.spots.length + offsetX(f, d), y,
  f.spots.reduce((s, x) => s + x.z, 0) / f.spots.length);
/* Bord avant d'une formation (côté ennemi), en x monde. */
const frontEdge = (f, d) => f.frontLocal + offsetX(f, d);

/* Événements datés : journal, chutes, flèches, éclats. */
const events = [];   // {t, text, icon, strong}
const arrowsPlan = []; // {t0, dur, from, to, hit, miss, repli}
const bursts = [];   // {t0, at, vel[], jit[], n, size, color, shake:[amp,ms], ring}
const flashes = [];  // {t0, at, scale}
const logAt = (t, text, icon, strong) => events.push({ t, text, icon, strong: !!strong });
const fall = (kind, idx, t, side) => {
  const f = formOfKind(kind, side || sideOfKind(kind));
  const sd = soldiers[f.id][idx];
  if (sd.fallT === Infinity) sd.fallT = t;
};
const standingAt = (t) => {
  let a = 0, b = 0;
  for (const f of built) {
    const n = soldiers[f.id].filter((x) => x.fallT > t).length;
    if (f.side === "A") a += n; else b += n;
  }
  return { a, b };
};
const formOfId = (id, side) => built.find((f) => f.id === id && f.side === side);
const nom = (id, side) => KIND_FR[kindOf(id)] + " de " + side;
const plural = (n, kind) => n + " " + (n > 1 ? KIND_FR[kind] : KIND_SG[kind]) + (n > 1 ? " tombent" : " tombe");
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
/* Pertes du round réparties entre causes au prorata des dégâts reçus. */
function splitKills(r) {
  const R = ROUNDS[r];
  const out = { tir: [], choc: [], melee: [] };
  const byKind = {};
  for (const x of fallenByRound[r]) (byKind[x.side + x.kind] = byKind[x.side + x.kind] || []).push(x);
  for (let kind of Object.keys(byKind)) {
    const list = byKind[kind];
    kind = list[0].kind;
    const dm = { tir: 0, choc: 0, melee: 0 };
    for (const a of R.acts) if (kindOf(a.tgt) === kind && a.side !== list[0].side) dm[grp(a.cause)] += a.dmg;
    const tot = dm.tir + dm.choc + dm.melee || 1;
    const nT = Math.round((list.length * dm.tir) / tot);
    const nC = Math.min(list.length - nT, Math.round((list.length * dm.choc) / tot));
    out.tir.push(...list.slice(0, nT));
    out.choc.push(...list.slice(nT, nT + nC));
    out.melee.push(...list.slice(nT + nC));
  }
  return out;
}
const firstShot = new Set(), shooterInMelee = new Set();
const haltLogged = new Set(), retreatLogged = new Set(), cornerLogged = new Set(), overrun = new Set();
const shotTotals = { hits: 0, misses: 0 };
for (const p of phases) {
  const r = p.round;
  const R = r === undefined ? null : ROUNDS[r];
  const acts = R ? R.acts : [];
  const kills = R ? splitKills(r) : null;
  const d = p.t0 + 0.01; // instant (v4 : positions par formation)
  if (p.t === "idle") logAt(0, "Les armées se font face, hors de portée — distance " + fmtD(LOG_W0));
  if (p.t === "close" && R.phase === "approche") {
    logAt(p.t0, "Round " + (r + 1) + " : hors de portée, les armées s'approchent — distance " + fmtD(R.dist / 1000));
  }
  if (p.t === "close") {
    // v4 : halte à la zone de fiabilité, repli en tirant, acculés.
    for (const m of R.moves || []) {
      const f = formOfId(m.id, m.side);
      if (!f) continue;
      const foes = built.filter((x) => x.side !== m.side && R.pos[keyOf(x)] !== undefined && soldiers[x.id].some((sd) => sd.fallT > p.t0));
      const near = (key, posMap) => foes.reduce((b, x) => { const dd = Math.abs(posMap[keyOf(x)] - posMap[key]); return !b || dd < b.d ? { f: x, d: dd } : b; }, null);
      const icon = m.side + "-" + f.kind;
      if (m.kind === "halte" && !haltLogged.has(keyOf(f))) {
        haltLogged.add(keyOf(f));
        const n = near(keyOf(f), R.pos);
        logAt(p.t0 + p.ms * 0.8, "Les " + nom(m.id, m.side) + " s'arrêtent à portée " + fmtD(n ? n.d / 1000 : 0) + " — zone de fiabilité", icon, true);
      } else if (m.kind === "halte") {
        logAt(p.t0 + p.ms * 0.8, "Les " + nom(m.id, m.side) + " reprennent position — zone de fiabilité", icon);
      }
      if (m.kind === "repli" && !retreatLogged.has(keyOf(f))) {
        retreatLogged.add(keyOf(f));
        const prev = {};
        for (const x of built) prev[keyOf(x)] = posBefore(r, keyOf(x));
        const threats = foes.filter((x) => DUEL.bands && DUEL.bands[x.id] && (DUEL.bands[x.id].role === "melee" || DUEL.bands[x.id].role === "shock"));
        const th = threats.reduce((b, x) => { const dd = Math.abs(prev[keyOf(x)] - prev[keyOf(f)]); return !b || dd < b.d ? { f: x, d: dd } : b; }, null);
        logAt(p.t0 + 0.2, (th ? "Les " + nom(th.f.id, th.f.side) + " approchent — l" : "L") + "es " + nom(m.id, m.side) + " replient en tirant", icon, true);
      }
      if (m.kind === "accule" && !cornerLogged.has(keyOf(f))) {
        cornerLogged.add(keyOf(f));
        logAt(p.t0 + 0.2, "Les " + nom(m.id, m.side) + " sont acculés au bord du champ — plus de repli possible", icon, true);
      }
    }
  }
  if (p.t === "volley") {
    for (const a of acts.filter((x) => SHOT.has(x.cause))) {
      const sf = formOfId(a.src, a.side), tf = formOfId(a.tgt, a.side === "A" ? "B" : "A");
      if (!sf || !tf) continue;
      const tk = kindOf(a.tgt);
      const dead = kills.tir.filter((x) => x.kind === tk && x.side === tf.side);
      kills.tir = kills.tir.filter((x) => !(x.kind === tk && x.side === tf.side));
      // EXACTEMENT le log : « hits » flèches qui touchent, « misses » à côté.
      const nHit = a.hits ?? (a.dmg > 0 ? Math.max(1, dead.length) : 0);
      const nMiss = a.misses ?? 0;
      const order = [];
      for (let i = 0; i < nHit; i++) order.push(true);
      for (let i = 0; i < nMiss; i++) order.splice(Math.floor(rng() * (order.length + 1)), 0, false);
      const c = centroid(sf, p.t0, 1.6);
      const tc = centroid(tf, p.t0, 0.05);
      const alive = tf.spots.map((_, i) => i).filter((i) => soldiers[tf.id][i].fallT > p.t0 && !dead.some((x) => x.idx === i));
      let hi = 0;
      const gap = Math.min(0.09, 2.2 / Math.max(1, order.length));
      order.forEach((isHit, i) => {
        const t0 = p.t0 + 0.3 + i * gap;
        const dur = (a.repli ? 0.95 : 1.3) + rng() * 0.3;
        const from = new THREE.Vector3(c.x + (rng() - 0.5) * 3, 1.6, c.z + (rng() - 0.5) * 5);
        let to, hit = null;
        if (isHit) {
          if (hi < dead.length) {
            to = spotWorld(tf, dead[hi].idx, t0 + dur, 1.2);
            hit = { kind: tk, idx: dead[hi].idx };
            fall(tk, dead[hi].idx, t0 + dur, tf.side);
          } else {
            const idx = alive.length ? alive[Math.floor(rng() * alive.length)] : 0;
            to = spotWorld(tf, idx, t0 + dur, 1.2);
            hit = { kind: tk, idx, wound: true };
          }
          hi++;
        } else {
          // À CÔTÉ : plantée au sol devant / derrière / sur le flanc de la cible.
          const zone = rng();
          const tcx = centroid(tf, t0 + dur, 0).x;
          const dx = zone < 0.45 ? tf.face * (2 + rng() * 5) : zone < 0.8 ? -tf.face * (4 + rng() * 6) : (rng() - 0.5) * 4;
          const dz = zone < 0.8 ? (rng() - 0.5) * 10 : (rng() < 0.5 ? -1 : 1) * (6 + rng() * 4);
          to = new THREE.Vector3(tcx + dx, 0.05, tc.z + dz);
        }
        arrowsPlan.push({ t0, dur, from, to, hit, miss: !isHit, repli: !!a.repli, arc: a.repli ? 2.6 : 6, rz: (rng() - 0.5) * 0.3 });
      });
      shotTotals.hits += nHit;
      shotTotals.misses += nMiss;
      const key = a.side;
      const dist = fmtD((a.dist ?? R.dist) / 1000);
      const tail = dead.length ? " — " + plural(dead.length, tk) : "";
      const score = a.hits !== undefined ? " : " + nHit + (nHit > 1 ? " touches" : " touche") + ", " + nMiss + " à côté" : "";
      const how = a.repli ? " (en repli)" : "";
      if (!firstShot.has(key)) {
        firstShot.add(key);
        logAt(p.t0 + 0.3, "Les " + nom(a.src, a.side) + " tirent à distance " + dist + how + " — première frappe" + score + tail, a.side + "-" + kindOf(a.src), true);
      } else {
        logAt(p.t0 + 0.3, "Volée des " + nom(a.src, a.side) + " à distance " + dist + how + score + tail, a.side + "-" + kindOf(a.src));
      }
    }
  }
  // Débordés : premier coup au contact (mêlée/choc) sur une stack de tireurs.
  if (p.t === "charge" || p.t === "melee") {
    for (const a of acts.filter((x) => (p.t === "charge" ? grp(x.cause) === "choc" : x.cause === "melee"))) {
      const b = DUEL.bands && DUEL.bands[a.tgt];
      if (!b || (b.role !== "shooter" && b.role !== "siege") || overrun.has(a.side + a.tgt)) continue;
      overrun.add(a.side + a.tgt);
      logAt(p.t0 + 0.1, "Débordés ! Les " + nom(a.src, a.side) + " joignent les " + nom(a.tgt, a.side === "A" ? "B" : "A"), a.side + "-" + kindOf(a.src), true);
    }
  }
  if (p.t === "charge") {
    for (const a of acts.filter((x) => grp(x.cause) === "choc")) {
      const tf = formOfId(a.tgt, a.side === "A" ? "B" : "A");
      if (!tf) continue;
      const at = centroid(tf, d, 1.2);
      at.x = frontEdge(tf, d);
      const tk = kindOf(a.tgt);
      const dead = kills.choc.filter((x) => x.kind === tk && x.side === tf.side);
      kills.choc = kills.choc.filter((x) => !(x.kind === tk && x.side === tf.side));
      dead.forEach((x, j) => fall(tk, x.idx, p.t0 + 0.25 + j * 0.14, x.side));
      if (a.cause === "choc") {
        makeBurst(p.t0 + 0.15, at, "choc");
        logAt(p.t0 + 0.15, "CHOC : la cavalerie de " + a.side + " frappe les " + nom(a.tgt, a.side === "A" ? "B" : "A") + (dead.length ? " — " + plural(dead.length, tk) : ""), a.side + "-" + kindOf(a.src), true);
      } else {
        makeBurst(p.t0 + 0.15, at, "melee");
        logAt(p.t0 + 0.15, "Les " + nom(a.tgt, a.side === "A" ? "B" : "A") + " tiennent le choc — la charge de " + a.side + " se brise sur les piques", (a.side === "A" ? "B" : "A") + "-" + tk, true);
      }
    }
  }
  if (p.t === "melee") {
    const charged = acts.some((x) => grp(x.cause) === "choc");
    let first = true;
    for (const a of acts.filter((x) => grp(x.cause) === "melee")) {
      const tf = formOfId(a.tgt, a.side === "A" ? "B" : "A");
      if (!tf) continue;
      const tk = kindOf(a.tgt);
      // Un tireur pris au contact (malus) ne s'attribue pas les pertes :
      // elles reviennent à la mêlée qui frappe la même cible.
      const dead = a.cause === "melee-tireur" ? [] : kills.melee.filter((x) => x.kind === tk && x.side === tf.side);
      if (a.cause !== "melee-tireur") kills.melee = kills.melee.filter((x) => !(x.kind === tk && x.side === tf.side));
      dead.forEach((x, j) => fall(tk, x.idx, p.t0 + 0.4 + j * 0.35, x.side));
      if (first) { const at = centroid(tf, d, 1.2); at.x = frontEdge(tf, d); makeBurst(p.t0 + 0.3, at, "melee"); first = false; }
      const icon = a.side + "-" + kindOf(a.src);
      if (a.cause === "melee-tireur") {
        if (!shooterInMelee.has(a.src)) {
          shooterInMelee.add(a.src);
          logAt(p.t0 + 0.4, "Au contact, les " + nom(a.src, a.side) + " ne tirent plus — ils se battent mal en mêlée", icon);
        }
        continue;
      }
      if (!dead.length) continue;
      const bracing = charged && DUEL.bands && DUEL.bands[a.src] && DUEL.bands[a.src].role === "melee" && DUEL.bands[a.tgt] && DUEL.bands[a.tgt].role === "shock";
      const reach = DUEL.bands && DUEL.bands[a.src] && DUEL.bands[a.tgt];
      const outreach = reach && DUEL.bands[a.tgt].role !== "shooter" && DUEL.bands[a.tgt].role !== "siege" && Math.abs((R.pos[a.side + ":" + a.src] ?? 0) - (R.pos[(a.side === "A" ? "B" : "A") + ":" + a.tgt] ?? 0)) > DUEL.bands[a.tgt].max;
      if (outreach) logAt(p.t0 + 0.4, "Les " + nom(a.src, a.side) + " frappent les premiers (allonge " + fmtD(DUEL.bands[a.src].max / 1000) + ") — " + plural(dead.length, tk), icon, true);
      else if (bracing) logAt(p.t0 + 0.4, "Les " + nom(a.src, a.side) + " tiennent le choc — " + plural(dead.length, tk).replace(/tombent?$/, (m) => (m === "tombe" ? "abattu" : "abattus")), icon, true);
      else logAt(p.t0 + 0.4, "Mêlée : les " + nom(a.src, a.side) + " frappent — " + plural(dead.length, tk), icon);
    }
    // Pertes non attribuées (report de dégâts) : tombent aussi.
    for (const g of ["tir", "choc", "melee"]) kills[g].forEach((x, j) => fall(x.kind, x.idx, p.t0 + 0.6 + j * 0.3, x.side));
  }
  if (p.t === "hold") {
    const s = standingAt(p.t0);
    logAt(p.t0, "Bilan round " + (r + 1) + " — A " + s.a + " debout · B " + s.b + " debout");
  }
  if (p.t === "fin") logAt(p.t0, "Victoire " + DUEL.result.winner + " (" + DUEL.result.reason + ") en " + DUEL.stats.rounds + " rounds");
}
/* Garde-fou : toute perte du log non encore planifiée tombe en fin de round. */
for (let r = 0; r < ROUNDS.length; r++) {
  const end = phases.filter((p) => p.round === r).reduce((m, p) => Math.max(m, p.t1), 0);
  for (const x of fallenByRound[r]) fall(x.kind, x.idx, end - 0.6, x.side);
}
events.sort((a, b) => a.t - b.t);

/* Point d'action (pour « Suivre l'action », opt-in). */
function actionAt(t) {
  const d = distAt(t);
  const p = phases.find((x) => t < x.t1) || finPhase;
  const b = bursts.find((x) => x.t0 >= p.t0 && x.t0 < p.t1);
  if (b) return new THREE.Vector3(b.at.x, 1.5, b.at.z);
  if (p.t === "volley") {
    const k = built.find((f) => f.side === "B");
    if (k) return new THREE.Vector3(frontEdge(k, d) - 6, 1.5, 0);
  }
  return new THREE.Vector3(0, 1.5, 2);
}

/* ── Journal (overlay, 4 dernières lignes, UNE ligne par événement) ──── */
const journal = document.querySelector("[data-journal]");
const fmtT = (t) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
function journalRow(ev) {
  const row = document.createElement("div");
  row.className = "lab-j-row" + (ev.strong ? " lab-j-strong" : "");
  const icon = document.createElement("span");
  icon.className = "lab-j-icon";
  if (ev.icon) {
    const side = ev.icon[0] === "B" ? "B" : "A";
    const k = ev.icon.slice(2);
    const shape = k === "longbow"
      ? '<polygon points="7,1 13,7 7,13 1,7"/>'
      : k === "knight"
        ? '<path d="M1 2 h12 v6 q0 4 -6 5 q-6 -1 -6 -5 z"/>'
        : '<path d="M3 2 h8 v6 q0 3 -4 4 q-4 -1 -4 -4 z"/>';
    icon.innerHTML = '<svg viewBox="0 0 14 14" width="14" height="14" fill="' + CAMP[side] + '" stroke="#f0f3f7" stroke-width="1">' + shape + "</svg>";
  }
  const txt = document.createElement("span");
  txt.textContent = fmtT(ev.t) + " · " + ev.text;
  row.append(icon, txt);
  return row;
}
let journalShown = -1;
function renderJournal(t) {
  let n = 0;
  while (n < events.length && events[n].t <= t) n++;
  if (n === journalShown) return;
  const grew = n === journalShown + 1;
  journalShown = n;
  journal.replaceChildren(...events.slice(Math.max(0, n - 4), n).map(journalRow));
  if (!grew) for (const row of journal.children) row.style.animation = "none";
}

/* ── Rendu des soldats à l'instant t ─────────────────────────────────── */
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _v = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Vector3(0, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0), AX_X = new THREE.Vector3(1, 0, 0);
for (const f of built) f._extraBase = f.extras.map((mesh) => {
  const arr = [];
  for (let i = 0; i < f.count; i++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); arr.push(m); }
  return arr;
});
function renderSoldiers(t, movers) {
  for (const f of built) {
    // v4 : seule une formation qui bouge marche (avance OU repli : même pas)
    const walking = !!movers && movers.has(keyOf(f));
    const tall = f.kind === "knight" ? 1.5 : 1;
    const standBody = 1.15 * tall / 2 + 0.55, standHead = 1.15 * tall + 0.55 + 0.18;
    for (let i = 0; i < f.spots.length; i++) {
      const sd = soldiers[f.id][i];
      const sp = f.spots[i];
      const q = Math.min(1, Math.max(0, (t - sd.fallT) / FALL_DUR));
      const e = 1 - Math.pow(1 - q, 3);
      const bob = walking && e === 0 ? Math.abs(Math.sin(t * 6.4 + sd.walkPhase)) * 0.12 : 0;
      _q.setFromAxisAngle(AX_Y, sp.ry);
      _q.multiply(_q2.setFromAxisAngle(AX_X, (Math.PI / 2 + 0.06) * e));
      _q.multiply(_q2.setFromAxisAngle(AX_Y, sd.fallAngle * e));
      _m.compose(_v.set(sp.x, standBody * (1 - e) + 0.22 * e + bob, sp.z + 0.5 * e), _q, ONE);
      f.bodies.setMatrixAt(i, _m);
      _m.compose(_v.set(sp.x, standHead * (1 - e) + 0.3 * e + bob, sp.z + 0.5 * e), _q, ONE);
      f.heads.setMatrixAt(i, _m);
      // armes : lâchées à mi-chute
      f.extras.forEach((mesh, k) => {
        if (e > 0.5) { _m.compose(ZERO, _q.identity(), ZERO); mesh.setMatrixAt(i, _m); }
        else if (bob) { _m.copy(f._extraBase[k][i]); _m.elements[13] += bob; mesh.setMatrixAt(i, _m); }
        else mesh.setMatrixAt(i, f._extraBase[k][i]);
      });
    }
    f.bodies.instanceMatrix.needsUpdate = true;
    f.heads.instanceMatrix.needsUpdate = true;
    for (const mesh of f.extras) mesh.instanceMatrix.needsUpdate = true;
  }
}

/* Barres de vie : se vident en 300 ms (tween déterministe en t). */
const barShown = new Map();
function renderBars(t) {
  for (const f of built) {
    let v = 0;
    for (const sd of soldiers[f.id]) v += 1 - Math.min(1, Math.max(0, (t - sd.fallT) / BAR_TWEEN));
    v = Math.round(v * 10) / 10;
    if (barShown.get(f) === v) continue;
    barShown.set(f, v);
    f.draw(v, f.total);
    f.tex.needsUpdate = true;
  }
}

/* Flèches : un mesh par flèche planifiée ; ratées plantées au sol. */
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xe8dfc8 });
const arrowRepliMat = new THREE.MeshBasicMaterial({ color: 0xf0b25a }); // tir en repli : ambre, trajectoire tendue
const arrowGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.9, 4);
for (const a of arrowsPlan) {
  a.mesh = new THREE.Mesh(arrowGeo, a.repli ? arrowRepliMat : arrowMat);
  a.mesh.visible = false;
  scene.add(a.mesh);
}
const _p = new THREE.Vector3(), _d = new THREE.Vector3();
function renderArrows(t) {
  for (const a of arrowsPlan) {
    const q = (t - a.t0) / a.dur;
    // touche : disparaît à l'impact ; à côté : reste plantée MISS_STAY s
    if (q < 0 || (q >= 1 && a.hit) || t - a.t0 - a.dur > MISS_STAY) { a.mesh.visible = false; continue; }
    a.mesh.visible = true;
    if (q >= 1) {
      a.mesh.position.copy(a.to);
      a.mesh.rotation.set(Math.PI / 2 - 0.08, 0, a.rz);
      continue;
    }
    _p.copy(a.from).lerp(a.to, q);
    _p.y += Math.sin(Math.PI * q) * a.arc;
    a.mesh.position.copy(_p);
    // tangente de la parabole
    _d.copy(a.to).sub(a.from);
    _d.y += Math.cos(Math.PI * q) * a.arc * Math.PI;
    a.mesh.lookAt(_p.clone().add(_d));
    a.mesh.rotateX(Math.PI / 2);
  }
}

/* Éclats (particules analytiques) + flash. */
const PART_N = 120; // max (choc) ; mêlée ordinaire : 36
const partGeo = new THREE.BufferGeometry();
const partPos = new Float32Array(PART_N * 3);
partGeo.setAttribute("position", new THREE.BufferAttribute(partPos, 3));
const partMat = new THREE.PointsMaterial({ color: 0xffe9a6, size: 0.55, transparent: true, opacity: 0, depthWrite: false });
const particles = new THREE.Points(partGeo, partMat);
particles.visible = false;
scene.add(particles);
const PART_LIFE = 0.7;
/* Onde de choc au sol (CHOC de cavalerie uniquement). */
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
const ringGeo = new THREE.RingGeometry(0.85, 1.25, 48);
ringGeo.rotateX(-Math.PI / 2);
const shockRing = new THREE.Mesh(ringGeo, ringMat);
shockRing.visible = false;
scene.add(shockRing);
const RING_LIFE = 0.8;
function renderParticles(t) {
  const life = (x) => (x.ring ? PART_LIFE * 1.4 : PART_LIFE);
  const b = bursts.find((x) => t >= x.t0 && t < x.t0 + life(x));
  const rb = bursts.find((x) => x.ring && t >= x.t0 && t < x.t0 + RING_LIFE);
  if (rb) {
    const q = (t - rb.t0) / RING_LIFE;
    shockRing.position.set(rb.at.x, 0.06, rb.at.z);
    const sc = 1 + 9 * (1 - Math.pow(1 - q, 3));
    shockRing.scale.set(sc, 1, sc);
    ringMat.opacity = 0.75 * (1 - q);
    shockRing.visible = true;
  } else shockRing.visible = false;
  if (!b) { particles.visible = false; return; }
  const s = t - b.t0;
  partGeo.setDrawRange(0, b.n);
  partMat.size = b.size;
  partMat.color.setHex(b.color);
  for (let i = 0; i < b.n; i++) {
    partPos[i * 3] = b.at.x + b.jit[i][0] + b.vel[i].x * s;
    partPos[i * 3 + 1] = Math.max(0.05, b.at.y + 0.4 + b.vel[i].y * s - 11 * s * s);
    partPos[i * 3 + 2] = b.at.z + b.jit[i][1] + b.vel[i].z * s;
  }
  partGeo.attributes.position.needsUpdate = true;
  partMat.opacity = Math.max(0, 1 - s / life(b));
  particles.visible = true;
}
/* Flash : disque à dégradé radial (pas de carré de sprite nu). */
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
const flashMat = new THREE.SpriteMaterial({ map: flashTex, color: 0xfff2c8, transparent: true, opacity: 0, depthWrite: false });
const flash = new THREE.Sprite(flashMat);
flash.visible = false;
scene.add(flash);
const FLASH_LIFE = 0.35;
const flashList = () => flashes.concat(arrowsPlan.filter((a) => a.hit && !a.hit.wound).map((a) => ({ t0: a.t0 + a.dur, at: a.to, scale: 0.5 })));
const allFlashes = flashList();
function renderFlash(t) {
  let f = null;
  for (const x of allFlashes) if (t >= x.t0 && t < x.t0 + FLASH_LIFE && (!f || x.t0 > f.t0)) f = x;
  if (!f) { flash.visible = false; return; }
  flash.position.set(f.at.x, f.at.y + 0.8, f.at.z);
  flash.scale.set(2.4 * f.scale, 2.4 * f.scale, 1);
  flashMat.opacity = 1 - (t - f.t0) / FLASH_LIFE;
  flash.visible = true;
}

/* ── Compteurs / statut / bandeau ─────────────────────────────────────── */
const countA = DUEL.armyA.reduce((s, u) => s + u.count, 0);
const countB = DUEL.armyB.reduce((s, u) => s + u.count, 0);
const counterA = document.querySelector("[data-count-a]");
const counterB = document.querySelector("[data-count-b]");
const status = document.querySelector("[data-status]");
const banner = document.querySelector("[data-banner]");
const bannerText = banner.querySelector("span");
bannerText.textContent = "Victoire " + DUEL.result.winner;
let lastCounters = "";
const setCounters = (a, b) => {
  const key = a + "/" + b;
  if (key === lastCounters) return;
  lastCounters = key;
  counterA.textContent = "A : " + a + " debout";
  counterB.textContent = "B : " + b + " debout";
};
setCounters(countA, countB);
let lastStatus = "";
function renderStatus(t) {
  const p = phases.find((x) => t < x.t1) || finPhase;
  const s = p.label + " · règles v" + DUEL.rulesVersion + " · seed " + DUEL.seed;
  if (s !== lastStatus) { status.textContent = s; lastStatus = s; }
}
function renderVictory(t) {
  const won = t >= finPhase.t0;
  if (won !== banner.hasAttribute("open")) {
    if (won) banner.setAttribute("open", ""); else banner.removeAttribute("open");
  }
  for (const f of built) {
    const alive = soldiers[f.id].some((x) => x.fallT === Infinity);
    const k = won && alive ? Math.min(1, (t - finPhase.t0) / 1.2) : 0;
    f.sprite.position.y = 5.6 + (1 - Math.pow(1 - k, 3)) * 0.8;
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
  renderArcs(d);
  const s = standingAt(t);
  setCounters(s.a, s.b);
}

/* ── CAMÉRA orbitale libre (souris + tactile + clavier, inertie douce) ── */
const home = { theta: 0.62, phi: 0.78, radius: 118, target: new THREE.Vector3(-3, 3, 7) };
const cloneView = (v) => ({ theta: v.theta, phi: v.phi, radius: v.radius, target: v.target.clone() });
const orb = cloneView(home);   // vue affichée
const goal = cloneView(home);  // vue visée (gestes) — orb la rejoint en douceur
let velTheta = 0, velPhi = 0;
let followAction = false; // OPT-IN : seul le bouton l'active
let recentring = null; // {t0, from}
let shake = null;
const clampPhi = (p) => Math.min(1.35, Math.max(0.22, p));
const clampRadius = (r) => Math.min(150, Math.max(10, r));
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
const userGesture = () => {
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
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"]);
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
    const role = { melee: "mêlée", shock: "cavalerie de choc", shooter: "tir", siege: "siège" }[band.role] || band.role;
    const rr = (v) => String(Math.round(v / 1000));
    const range = band.min > 0
      ? "portée " + rr(band.min) + "–" + rr(band.max) + (band.relHi > band.relLo ? " · fiabilité ~" + rr(band.relLo) + "–" + rr(band.relHi) : "")
      : "allonge " + fmtD(band.max / 1000);
    arcOf.set(f, { g, text: KIND_FR[f.kind] + " de " + f.side + " · " + role + " · " + range });
  }
}
let hovered = null;
const tip = document.querySelector("[data-tip]");
function renderArcs(d) {
  for (const [f, a] of arcOf) {
    a.g.visible = f === hovered && soldiers[f.id].some((x) => x.fallT > simT);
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
    const up = f.spots.filter((_, i) => soldiers[f.id][i].fallT > simT);
    if (!up.length) continue;
    const ox = offsetX(f, d), M = 1.6;
    const x0 = Math.min(...up.map((s) => s.x)) + ox - M, x1 = Math.max(...up.map((s) => s.x)) + ox + M;
    const z0 = Math.min(...up.map((s) => s.z)) - M, z1 = Math.max(...up.map((s) => s.z)) + M;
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
  requestAnimationFrame(loop);
  const real = (now - lastT) / 1000;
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
    frames = 0;
    fpsT0 = now;
  }
}
seek(0);
/* Sonde d'état pour les vérifications drive. */
window.__lab = {
  seek, total: TOTAL, view: () => ({ orb: cloneView(orb), goal: cloneView(goal), followAction }),
  phases: phases.map((p) => ({ t: p.t, t0: p.t0, t1: p.t1, label: p.label })),
  events: events.map((e) => ({ t: e.t, text: e.text, strong: e.strong })),
  bursts: bursts.map((b) => ({ t0: b.t0, n: b.n, shake: b.shake, ring: b.ring })),
  screenOf: (kind, side) => {
    const f = built.find((x) => x.kind === kind && x.side === side);
    const v = centroid(f, distAt(simT), 0.8).project(camera);
    const rect = dom.getBoundingClientRect();
    return [Math.round(rect.left + (v.x + 1) / 2 * rect.width), Math.round(rect.top + (1 - v.y) / 2 * rect.height)];
  },
  pick: (x, y) => { const f = pickFormation(x, y); return f ? f.kind + f.side : null; },
  arcCount: () => arcOf.size,
  arcVisible: () => [...arcOf].filter(([, a]) => a.g.visible).map(([f]) => f.kind + f.side),
  arcText: (kind, side) => { const f = built.find((x) => x.kind === kind && x.side === side); return arcOf.get(f)?.text ?? null; },
  /* v4 : positions (unités de log) à simT, et positions du log par round */
  posLog: () => Object.fromEntries(built.map((f) => [keyOf(f), Math.round(posLogAt(keyOf(f), simT))])),
  roundEnd: (r) => phases.filter((p) => p.round === r).reduce((m, p) => Math.max(m, p.t1), 0),
  arrows: () => ({ planHit: arrowsPlan.filter((a) => !a.miss).length, planMiss: arrowsPlan.filter((a) => a.miss).length, ...shotTotals,
    grounded: arrowsPlan.filter((a) => a.miss && a.mesh.visible && simT >= a.t0 + a.dur).length }),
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
    byForm: built.map((f) => f.kind + ":" + soldiers[f.id].filter((x) => x.fallT > simT).length),
    phase: (phases.find((x) => simT < x.t1) || finPhase).t,
    simT: Math.round(simT * 10) / 10,
    total: TOTAL,
    arrowsVisible: arrowsPlan.filter((a) => a.mesh.visible).length,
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
html,body{height:100%;background:#07090c;overflow:hidden;font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
.stage{position:fixed;inset:0}
.stage canvas{display:block;touch-action:none}
.lab-ui{position:fixed;z-index:10;color:#c9d1dc;font-size:12px;letter-spacing:.03em}
.lab-count{top:calc(14px + env(safe-area-inset-top));right:calc(16px + env(safe-area-inset-right));display:flex;flex-direction:column;gap:5px;padding:9px 12px;border-radius:10px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);color:#fff;max-width:calc(100vw - 32px)}
.lab-count .pill{display:block;white-space:nowrap;font-size:12px;line-height:1.3}
@media (max-width:420px){.lab-count{padding:7px 9px}.lab-count .pill{font-size:11px}}
.lab-scrub{position:fixed;bottom:calc(58px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));right:calc(16px + env(safe-area-inset-right));z-index:10;display:flex;align-items:center;gap:10px;padding:6px 12px;border-radius:8px;background:rgba(8,10,14,.62);backdrop-filter:blur(6px);color:#fff;font-size:11px}
.lab-scrub input{flex:1;min-width:0;accent-color:#fbbf24}.lab-scrub output{flex:none;font-variant-numeric:tabular-nums;min-width:9ch;text-align:right}
.lab-controls select{font:500 12px/1 inherit;color:#c9d1dc;background:color-mix(in srgb,#141a23 85%,transparent);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:7px 6px;backdrop-filter:blur(6px)}
.lab-count .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline}
.lab-status{top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));padding:8px 12px;border-radius:8px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#fff;max-width:calc(100vw - 230px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lab-controls{bottom:calc(14px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));right:calc(60px + env(safe-area-inset-right));display:flex;flex-wrap:wrap;gap:8px}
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
@media (max-width:520px){.lab-status{display:none}.lab-journal{top:calc(14px + env(safe-area-inset-top))!important}.lab-j-row{font-size:10px;padding:6px 9px}.lab-help-panel{max-width:66vw}.lab-controls{gap:6px}.lab-controls button{padding-left:9px!important;padding-right:9px!important}.lab-scrub{bottom:calc(96px + env(safe-area-inset-bottom))}}
.lab-journal{position:fixed;top:calc(58px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));display:flex;flex-direction:column;gap:6px;z-index:10;max-width:min(400px,calc(100vw - 32px - 170px))}
.lab-j-strong{border-color:rgba(255,196,107,.65)!important;background:rgba(46,28,8,.88)!important;color:#ffe3b0!important}
.lab-tip{position:fixed;left:0;top:0;z-index:12;pointer-events:none;padding:5px 9px;border-radius:6px;background:rgba(8,10,14,.85);border:1px solid rgba(255,255,255,.16);color:#f0f3f7;font-size:11px;white-space:nowrap}
.lab-tip[hidden]{display:none}
.lab-j-row{display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:8px;background:rgba(8,10,14,.8);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#fff;font:500 11px/1.35 inherit;letter-spacing:.02em;text-shadow:0 1px 2px rgba(0,0,0,.6);animation:lab-fade .5s ease-out}
.lab-j-icon{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;flex:none}
@keyframes lab-fade{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.lab-banner{position:fixed;inset:0;display:none;place-items:center;z-index:20;pointer-events:none}
.lab-banner[open]{display:grid}
.lab-banner span{padding:18px 34px;border-radius:12px;background:rgba(8,10,14,.72);border:1px solid rgba(255,255,255,.3);backdrop-filter:blur(8px);color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.9);font:600 clamp(20px,4vw,34px)/1 inherit;letter-spacing:.18em;text-transform:uppercase;animation:lab-fade .8s ease-out}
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
<div class="lab-ui lab-status" data-status>Ouverture · hors de portée</div>
<div class="lab-ui lab-count" data-counts>
  <span class="pill"><span class="dot" style="background:${CAMP_A}"></span><span data-count-a>A : 24 debout</span></span>
  <span class="pill"><span class="dot" style="background:${CAMP_B}"></span><span data-count-b>B : 8 debout</span></span>
</div>
<div class="lab-ui lab-controls" data-controls>
  <button data-replay type="button">Rejouer</button>
  <button data-pause type="button" aria-pressed="false">Pause</button>
  <button data-center type="button">Recentrer</button>
  <button data-follow type="button" aria-pressed="false">Suivre l'action</button>
  <select data-speed aria-label="Vitesse">
    <option value="0.5">0,5×</option>
    <option value="1" selected>1×</option>
    <option value="2">2×</option>
  </select>
</div>
<div class="lab-scrub"><input data-scrub type="range" min="0" max="60" value="0" step="0.1" aria-label="Progression de la bataille"><output data-time>0:00 / 0:00</output></div>
<button class="lab-help" data-help type="button" aria-expanded="false" aria-label="Commandes caméra">?</button>
<div class="lab-help-panel" data-help-panel>
  Caméra — tourner : glisser (clic gauche / 1 doigt)<br>
  Zoom : molette / pincer deux doigts<br>
  Zoom vers le curseur ; déplacer : clic droit (ou Maj) + glisser / deux doigts<br>
  Clavier : flèches, ZQSD / WASD ; E monte, A (AZERTY) / Q (QWERTY) descend<br>
  « Suivre l'action » (désactivé par défaut) : tout geste le coupe.<br>
  Survol d'une formation : sa bande de portée au sol (trait = max, tireté = min).
</div>
<div class="lab-banner" data-banner><span></span></div>
<div class="lab-ui lab-tip" data-tip hidden></div>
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

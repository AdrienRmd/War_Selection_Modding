/** CHAMP DE BATAILLE — diorama Battle Lab (skill anatomy, Hero).
 *  Réveil 4 : PIVOT — la « war table » est abandonnée, le décor devient un
 *  champ de bataille : relief (montagnes isométriques façonnées, collines
 *  qui cadrent, plaine sombre), TROUPES DOMINANTES (60-70 % de l'écran),
 *  camps colorés (A cyan, B rouge — hex au registre), contact lisible
 *  (gap fixe entre fronts + flash d'impact à chaque touche), salves de
 *  flèches groupées, types distincts agrandis.
 *
 *  Le MOTEUR et le pilote par log sont conservés : readout exact,
 *  rejeu (RNG mulberry32 seedé, zéro Math.random), reduced-motion,
 *  timeline par rounds — duel seed 42 (piquiers+archers vs chevaliers).
 *  Usage : node build.mjs  →  public/lab/battle-table.html. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "/home/ubuntu/.pi/agent/skills/anatomy/kit/iso-kit.mjs";
import { kitScript } from "/home/ubuntu/.pi/agent/skills/anatomy/scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DUEL = JSON.parse(readFileSync(join(HERE, "data", "duel.json"), "utf8"));
const OUT = join(HERE, "../../..", "public/lab/battle-table.html");

const WIDTH = 640;
const HEIGHT = 400;

/* ── Registre des couleurs (à rendre à l'orchestrateur) ──────────────────
 *  A (cyan) : #22d3ee — corps en dérivés color-mix(#22d3ee, fond 18-50 %)
 *  B (rouge) : #ff5a5f — corps en dérivés color-mix(#ff5a5f, fond 18-50 %)
 *  Ambre (lit) : #fbbf24 — curseur/flèches/flashs uniquement.
 *  Terrain : tons neutres du kit assombris (bas contraste). */

const CYAN = "#22d3ee";
const RED = "#ff5a5f";

/* ── Monde : zone de bataille centrale, terrain qui cadre ──────────────── */

const GAP = 14; // écartement MINIMUM permanent entre les fronts au contact
const GAP0 = 120; // distance d'ouverture du moteur
const LONG_RANGE = 100;
const PLAIN = { x: -118, y: -52, w: 236, d: 104, r: 14 };

/** Fronts : chaque camp reste dans sa moitié, gap fixe au contact. */
const frontA = (dist) => -(dist / 2) - GAP / 2;
const frontB = (dist) => dist / 2 + GAP / 2;

/* ── Jetons par-pion (AGRANDIS, types bien marqués) ────────────────────── */

const ROWS = 3;
const COLS = 4;
const PIKEMEN = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    // piquiers = front (x local vers +x, le centre du champ)
    PIKEMEN.push({ id: `A-pi-${r * COLS + c}`, x: 10 + c * 12, y: -32 + r * 32, front: r });
  }
}
const ARCHERS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    ARCHERS.push({ id: `A-ar-${r * COLS + c}`, x: -42 + c * 14, y: -32 + r * 32, front: r });
  }
}
const KNIGHTS = [];
for (let r = 0; r < 2; r++) {
  for (let c = 0; c < COLS; c++) {
    KNIGHTS.push({ id: `B-kn-${r * COLS + c}`, x: -36 + c * 16, y: -34 + r * 64, front: r });
  }
}
const ALL_TOKENS = [
  ...PIKEMEN.map((t) => ({ ...t, kind: "pikeman", side: "A" })),
  ...ARCHERS.map((t) => ({ ...t, kind: "archer", side: "A" })),
  ...KNIGHTS.map((t) => ({ ...t, kind: "knight", side: "B" })),
];

function aliveAfter(upToRound) {
  const counts = new Map();
  for (const u of DUEL.armyA) counts.set(u.id, u.count);
  for (const u of DUEL.armyB) counts.set(u.id, u.count);
  for (let i = 0; i < upToRound && i < DUEL.rounds.length; i++) {
    for (const [id, lost] of Object.entries(DUEL.rounds[i].losses)) {
      counts.set(id, (counts.get(id) ?? 0) - lost);
    }
  }
  return {
    pikeman: counts.get("WarSelection/3/ew/pikeman") ?? 0,
    archer: counts.get("WarSelection/3/ew/longbow") ?? 0,
    knight: counts.get("WarSelection/3/ee/knight") ?? 0,
  };
}

/* ── Caméra : ZOOM sur la bataille (les troupes dominent 60-70 %) ──────── */

const A_HOME = frontA(GAP0); // -67
const B_HOME = frontB(GAP0); // +67
const P = k.fitProjection(
  [
    // Ouverture COMPLÈTE : les 4 coins du losange iso (chaque camp entier,
    // y compris piques/fanions) — le cadrage large tient tout (v300).
    [A_HOME - 155, -60, 0],
    [A_HOME - 155, 60, 0],
    [B_HOME + 155, -60, 0],
    [B_HOME + 155, 60, 0],
    [A_HOME - 70, -54, 48],
    [A_HOME - 70, 54, 48],
    [B_HOME + 72, -54, 48],
    [B_HOME + 72, 54, 48],
    [0, -84, 74],
  ],
  WIDTH,
  HEIGHT,
  { pad: 16, azimuth: 45, elevation: 30 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) =>
  [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/* ── TERRAIN (discret : scope .lab-terrain, tons assombris) ────────────── */

/** Montagne isométrique : prisme triangulaire façonné (pentes = faces
 *  latérales du kit, crête = face top), neige = petit prisme au sommet. */
function mountain(cx, cy, baseW, height, snow) {
  const half = baseW / 2;
  const toe = baseW * 0.14;
  const ring = [
    [cx - half, cy],
    [cx - toe, cy + baseW * 0.22],
    [cx + toe, cy + baseW * 0.22],
    [cx + half, cy],
  ];
  const out = [S(k.extrude(ring, 0, height, P, { convex: true, bevel: 0 }), { tone: "lo" })];
  if (snow) {
    const f = 0.32;
    const snowRing = [
      [cx - half * f, cy + baseW * 0.11 * f * 2],
      [cx - toe * f, cy + baseW * 0.22 + (baseW * 0.22 - baseW * 0.22 * f) * 0],
      [cx + toe * f, cy + baseW * 0.22],
      [cx + half * f, cy + baseW * 0.11 * f * 2],
    ];
    // neige : petit prisme au sommet, dessiné APRÈS (couvre la crête haute)
    out.push(
      S(
        k.extrude(
          [
            [cx - half * f, cy + baseW * 0.05],
            [cx - toe * f, cy + baseW * 0.22],
            [cx + toe * f, cy + baseW * 0.22],
            [cx + half * f, cy + baseW * 0.05],
          ],
          height * 0.8,
          height * 0.22,
          P,
          { convex: true },
        ),
        { tone: "hi", crease: "none" },
      ),
    );
  }
  return out.join("");
}



function terrain() {
  const out = [];
  // Chaîne de montagnes en fond (y très négatif), du plus loin au plus près.
  out.push(mountain(-96, -78, 74, 66, true));
  out.push(mountain(-44, -88, 60, 78, true));
  out.push(mountain(6, -80, 84, 60, true));
  out.push(mountain(58, -90, 56, 72, true));
  out.push(mountain(104, -76, 66, 54, false));
  // Plaine centrale : le champ où se joue la bataille (sombrée, discrète).
  out.push(S(k.slabOf(PLAIN, -1.5, 1.5, P, 10, 0.6), { tone: "lo" }));
  return out.join("");
}

/* ── TROUPES (scope .lab-army-a / .lab-army-b : palettes de camp) ───────── */

/** Piquier : FIGURINE — socle + jambes + torse (CAMP) + tête + bouclier
 *  sur le flanc + pique tenue (pointe marquée). ~8 solides. */
function pikemanUpright(x, y) {
  const out = [];
  // socle
  out.push(S(k.slabOf({ x: x - 5.5, y: y - 4, w: 11, d: 8, r: 1.2 }, 0, 1.2, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  // pièces neutres (jambes, tête, bouclier, arme) : tons neutres du kit.
  out.push(`<g class="lab-neutral">`);
  out.push(S(k.slabOf({ x: x - 3, y: y - 2.6, w: 6, d: 5.2, r: 0.8 }, 1.2, 6, P, 2, 0.3), { tone: "mid", crease: "lo" }));
  out.push(S(k.slabOf({ x: x - 2.2, y: y - 2.2, w: 4.4, d: 4.4, r: 0.7 }, 19.4, 4.2, P, 2, 0.3), { tone: "hi", crease: "lo" }));
  // bouclier : disque vertical sur le flanc avant.
  const shZ = 10;
  const shc = at([x + 3.6, y, shZ]);
  out.push(`<path d="${k.sideRing([x + 3.6, y, shZ], 4.2, "y", P)}" fill="var(--anatomy-top)" stroke="var(--anatomy-lo)" stroke-width="0.6"/>`);
  out.push(`<circle cx="${shc[0].toFixed(1)}" cy="${shc[1].toFixed(1)}" r="1.1" fill="var(--anatomy-mid)" stroke="none"/>`);
  out.push(`</g>`);
  // pique : segments AVANT le torse (départ caché par son fill).
  const from = [x + 2, y - 2, 19.4];
  const tip = [x + 17, y - 2, 32];
  out.push(L(k.segment(from, [x + 7, y - 2, 20.6], P), { tone: "lo" }));
  out.push(L(k.segment([x + 7, y - 2, 20.6], tip, P), { tone: "lo" }));
  // torse : couleur de CAMP (dessiné APRÈS la pique).
  out.push(S(k.slabOf({ x: x - 3.5, y: y - 3, w: 7, d: 6, r: 0.9 }, 7.2, 12.2, P, 3, 0.4), { tone: "hi", crease: "lo" }));
  out.push(
    S(
      k.extrude(
        [
          [tip[0] - 2, tip[1] - 1.5],
          [tip[0] + 3.4, tip[1]],
          [tip[0] - 2, tip[1] + 1.5],
        ],
        tip[2] - 1.4,
        3.4,
        P,
      ),
      { tone: "hi", crease: "lo" },
    ),
  );
  return out.join("");
}

/** Archer : FIGURINE — socle + corps fin (CAMP) + tête + arc tenu
 *  vertical + carquois dans le dos. ~7 solides. */
function archerUpright(x, y) {
  const out = [];
  out.push(S(k.slabOf({ x: x - 4.5, y: y - 3.5, w: 9, d: 7, r: 1 }, 0, 1.2, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  // torse : CAMP, nettement plus fin que le piquier.
  out.push(S(k.slabOf({ x: x - 2.4, y: y - 2.4, w: 4.8, d: 4.8, r: 0.7 }, 1.2, 10, P, 2, 0.3), { tone: "hi", crease: "lo" }));
  out.push(`<g class="lab-neutral">`);
  // tête + carquois (oblique dans le dos) : tons neutres.
  out.push(S(k.slabOf({ x: x - 2, y: y - 2, w: 4, d: 4, r: 0.6 }, 11, 3.8, P, 2, 0.3), { tone: "hi", crease: "lo" }));
  out.push(
    S(
      k.extrude(
        [
          [x - 4.6, y - 1.6],
          [x - 2.2, y - 2.4],
          [x - 2.2, y - 0.6],
        ],
        6,
        9,
        P,
      ),
      { tone: "mid", crease: "lo" },
    ),
  );
  out.push(D([at([x - 3.8, y - 1.4, 15.4])], { size: 0.7, tone: "lo" }));
  out.push(`</g>`);
  // arc tenu vertical (face au spectateur) + corde.
  const arcZ = 12.4;
  const ax = x + 3.4;
  const top = at([ax, y, arcZ + 5.6]);
  const bot = at([ax, y, arcZ - 5.6]);
  const belly = at([ax + 4.8, y, arcZ]);
  const arcD =
    "M" + bot[0].toFixed(1) + " " + bot[1].toFixed(1) +
    " Q" + belly[0].toFixed(1) + " " + ((belly[1] + bot[1]) / 2).toFixed(1) +
    " " + belly[0].toFixed(1) + " " + belly[1].toFixed(1) +
    " Q" + belly[0].toFixed(1) + " " + ((belly[1] + top[1]) / 2).toFixed(1) +
    " " + top[0].toFixed(1) + " " + top[1].toFixed(1);
  out.push(`<g class="lab-neutral"><path class="iso-line" data-tone="mid" style="stroke-width:1.2" d="${arcD}"/></g>`);
  out.push(`<g class="lab-neutral">${L(k.rise([ax, y], arcZ - 5.6, arcZ + 5.6, P), { tone: "lo" })}</g>`);
  return out.join("");
}

/** Chevalier : FIGURINE — socle + CHEVAL (corps, encolure, tête, 4
 *  pattes) + CAVALIER (torse CAMP, tête, lance). ~10 solides. */
function knightUpright(x, y, hasFlag, team) {
  const out = [];
  // socle
  out.push(S(k.slabOf({ x: x - 7.5, y: y - 5, w: 15, d: 10, r: 1.6 }, 0, 1.4, P, 4, 0.4), { tone: "hi", crease: "lo" }));
  out.push(`<g class="lab-neutral">`);
  // 4 pattes suggérées.
  for (const [lx, ly] of [[-5.5, -3.5], [4.5, -3.5], [-5.5, 3], [4.5, 3]]) {
    out.push(S(k.slabOf({ x: x + lx - 1, y: y + ly - 1, w: 2.2, d: 2.2, r: 0.5 }, 1.4, 7, P, 2), { tone: "mid", crease: "lo" }));
  }
  // queue : DERRIÈRE le corps (dessinée avant lui : le départ est caché).
  out.push(L(k.rise([x - 6.2, y], 1.4, 12, P), { tone: "lo" }));
  // corps du cheval + encolure + tête.
  out.push(S(k.slabOf({ x: x - 6.5, y: y - 3.8, w: 13, d: 7.6, r: 1.2 }, 7.5, 8.5, P, 3, 0.5), { tone: "mid", crease: "lo" }));
  out.push(S(k.slabOf({ x: x + 5, y: y - 2.4, w: 4.4, d: 4.8, r: 0.8 }, 8, 8, P, 2, 0.4), { tone: "mid", crease: "lo" }));
  out.push(S(k.slabOf({ x: x + 6.6, y: y - 1.8, w: 3.6, d: 3.6, r: 0.6 }, 15, 3.6, P, 2, 0.3), { tone: "hi", crease: "lo" }));
  out.push(`</g>`);
  // lance du cavalier : segments AVANT le torse (départ caché par son fill).
  const from = [x - 1.5, y - 2, 20];
  const tip = [x - 16, y - 2, 30];
  out.push(L(k.segment(from, [x - 6.5, y - 2, 21.5], P), { tone: "lo" }));
  out.push(L(k.segment([x - 6.5, y - 2, 21.5], tip, P), { tone: "lo" }));
  // cavalier : torse couleur de CAMP (après la lance) + tête neutre.
  out.push(S(k.slabOf({ x: x - 2.6, y: y - 2.4, w: 5.2, d: 4.8, r: 0.8 }, 16, 6.5, P, 2, 0.4), { tone: "hi", crease: "lo" }));
  out.push(`<g class="lab-neutral">`);
  out.push(S(k.slabOf({ x: x - 1.9, y: y - 1.9, w: 3.8, d: 3.8, r: 0.6 }, 22.5, 3.6, P, 2, 0.3), { tone: "hi", crease: "lo" }));
  out.push(`</g>`);
  out.push(
    S(
      k.extrude(
        [
          [tip[0] - 2, tip[1] - 1.5],
          [tip[0] - 3.4, tip[1]],
          [tip[0] - 2, tip[1] + 1.5],
        ],
        tip[2] - 1.4,
        3.2,
        P,
      ),
      { tone: "hi", crease: "lo" },
    ),
  );
  if (hasFlag) {
    const mastX = x + 7.2;
    out.push(L(k.rise([mastX, y], 1.4, 31, P), { tone: "mid" }));
    out.push(
      `<path d="${k.extrude([[mastX - 0.5, y - 2], [mastX + 6.5, y - 1], [mastX - 0.5, y + 1]], 25.5, 5.5, P).fill}" fill="${team === "A" ? CYAN : RED}" stroke="none"/>`,
    );
  }
  return out.join("");
}

/** Pièce couchée par type. */
function fallenOf(kind, x, y) {
  const out = [];
  if (kind === "knight") {
    out.push(S(k.slabOf({ x: x - 9, y: y - 5, w: 18, d: 10, r: 2.6 }, 0, 3.6, P, 5, 0.5), { tone: "hi", crease: "lo" }));
    out.push(L(k.segment([x - 8, y + 3.6, 1.8], [x + 8, y + 3.6, 1.8], P), { tone: "faint" }));
  } else if (kind === "archer") {
    out.push(S(k.slabOf({ x: x - 7, y: y - 3.4, w: 14, d: 6.8, r: 2 }, 0, 3, P, 4, 0.4), { tone: "hi", crease: "lo" }));
    out.push(L(k.ring(x + 5, y, 4, 1.5, P, 16), { tone: "faint" }));
  } else {
    out.push(S(k.slabOf({ x: x - 8, y: y - 3.4, w: 16, d: 6.8, r: 2.2 }, 0, 3.2, P, 4, 0.4), { tone: "hi", crease: "lo" }));
    out.push(L(k.segment([x - 7, y + 3, 1.6], [x + 9, y - 2, 3.4], P), { tone: "faint" }));
  }
  return out.join("");
}

function tokenGroup(tok) {
  const upright =
    tok.kind === "pikeman"
      ? pikemanUpright(tok.x, tok.y)
      : tok.kind === "archer"
        ? archerUpright(tok.x, tok.y)
        : knightUpright(tok.x, tok.y, tok.front === 0, tok.side);
  const fallen = fallenOf(tok.kind, tok.x, tok.y);
  const [ox, oy] = at([tok.x, tok.y, 0]);
  return (
    `<g data-token="${tok.id}" data-fallen="0" style="transform-origin:${ox.toFixed(1)}px ${oy.toFixed(1)}px">` +
    upright +
    `<g data-flat style="opacity:0">${fallen}</g>` +
    `</g>`
  );
}

/** Une armée : construite au CONTACT (dist 0), posée dans sa moitié. */
function army(side) {
  const toks = ALL_TOKENS.filter((t) => t.side === side);
  const anchor = side === "A" ? frontA(0) - 38 : frontB(0) + 38;
  const out = [];
  for (const tok of [...toks].sort((a, b) => k.depthOf([a.x, a.y, 0], P) - k.depthOf([b.x, b.y, 0], P))) {
    // Chaque camp reste dans sa moitié : A ≤ frontA(0) − 2,5 ; B ≥ +30 —
    // l'écartement minimum au contact (GAP) est garanti par construction.
    const world = { ...tok, x: side === "A" ? anchor + tok.x : anchor - tok.x };
    out.push(tokenGroup({ ...world, kind: tok.kind, side: tok.side, front: tok.front }));
  }
  return out.join("");
}

/* ── Assemblage ───────────────────────────────────────────────────────── */

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Un champ de bataille vu en perspective : montagnes enneigées en fond, collines qui cadrent la scène, plaine sombre où deux armées s'affrontent — les piquiers et archers en cyan à gauche, les chevaliers en rouge à droite. Les flèches volent en arcs groupés, les pièces tombent, les deux fronts se rejoignent au contact sans jamais se toucher, et un éclat marque chaque impact.",
  body: [
    `<g data-view>`,
    `<g class="lab-terrain" data-terrain>${terrain()}</g>`,
    `<g class="lab-army lab-army-a" data-part="front-a">${army("A")}</g>`,
    `<g class="lab-army lab-army-b" data-part="front-b">${army("B")}</g>`,
    `<g data-layer="volley"></g>`,
    `</g>`,
  ],
});

/* ── Données injectées ────────────────────────────────────────────────── */

const TOKEN_POS = {};
for (const tok of ALL_TOKENS) {
  const anchor = tok.side === "A" ? frontA(0) - 38 : frontB(0) + 38;
  TOKEN_POS[tok.id] = [tok.side === "A" ? anchor + tok.x : anchor - tok.x, tok.y, 0];
}
const ARC_Z = 15.4; // ventre de l'arc : la flèche part de là (x+3.4+4.8)
const startAlive = aliveAfter(0);
const readout0 = `Ouverture · distance ${GAP0} · A ${startAlive.pikeman}+${startAlive.archer} debout · B ${startAlive.knight} debout`;

/* ── Le live (pilote conservé : timeline, readout, rejeu, RNG seedé) ───── */

const live = `
const DUEL = ${JSON.stringify(DUEL)};
const P = ${JSON.stringify(P)};
const GAP0 = ${GAP0}, GAP = ${GAP}, ARC_Z = ${ARC_Z}, LONG_RANGE = ${LONG_RANGE};
const TOKEN_POS = ${JSON.stringify(TOKEN_POS)};
const WIDTHVB = 640, HEIGHTVB = 400;
const IDLE_MS = 1400, CLOSE_MS = 950, VOLLEY_MS = 800, LOSSES_MS = 640, HOLD_MS = 340;
const FLIGHT_MS = 700, STAGGER_MS = 30, MAX_ARROWS = 6, APPROACH_EVERY = 1300, APEX_CAP = 84;
const at = (p) => iso(p, P);
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const view = svg.querySelector("[data-view]");
const terrainG = svg.querySelector("[data-terrain]");
const fronts = { A: svg.querySelector('[data-part="front-a"]'), B: svg.querySelector('[data-part="front-b"]') };
const volley = svg.querySelector('[data-layer="volley"]');
const readout = document.querySelector("[data-readout-text]");
const still = matchMedia("(prefers-reduced-motion: reduce)");

/* RNG seedé (mulberry32, seed du duel) — rejeu identique, zéro Math.random. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(DUEL.seed);

const ROUNDS = DUEL.rounds;
const aliveAfter = (n) => {
  const c = { pikeman: 12, archer: 12, knight: 8 };
  for (let i = 0; i < n && i < ROUNDS.length; i++)
    for (const [id, lost] of Object.entries(ROUNDS[i].losses))
      c[id.includes("pikeman") ? "pikeman" : id.includes("longbow") ? "archer" : "knight"] -= lost;
  return c;
};

const fallenByRound = [];
{
  let pi = 0, ar = 0, kn = 0;
  const order = {
    pikeman: Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-pi-")),
    archer: Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-")),
    knight: Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-")),
  };
  for (let r = 0; r < ROUNDS.length; r++) {
    const ids = [];
    for (const [id, lost] of Object.entries(ROUNDS[r].losses)) {
      const kind = id.includes("pikeman") ? "pikeman" : id.includes("longbow") ? "archer" : "knight";
      for (let i = 0; i < lost; i++) ids.push(order[kind][kind === "pikeman" ? pi++ : kind === "archer" ? ar++ : kn++]);
    }
    fallenByRound.push(ids);
  }
}

/* Flash d'impact : éclat bref au point touché (dot + halo, easing CSS). */
function impactFlash(worldP, big) {
  const [fx, fy] = at(worldP);
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.setAttribute("class", "lab-flash");
  const r = big ? 3.2 : 2.2;
  g.innerHTML =
    '<circle cx="' + fx.toFixed(1) + '" cy="' + fy.toFixed(1) + '" r="' + r + '" fill="none" stroke="var(--anatomy-lit)" stroke-width="' + (big ? 1.6 : 1.1) + '" style="transform-box:fill-box;transform-origin:center;transform:scale(.4);opacity:.95;transition:transform .45s cubic-bezier(.2,.8,.3,1),opacity .45s ease-out"/>' +
    '<circle cx="' + fx.toFixed(1) + '" cy="' + fy.toFixed(1) + '" r="' + (r * 0.45).toFixed(1) + '" fill="var(--anatomy-lit)" style="opacity:.9;transition:opacity .4s"/>';
  volley.appendChild(g);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const ring = g.children[0];
    ring.style.transform = "scale(" + (big ? 3.4 : 2.4) + ")";
    ring.style.opacity = "0";
    g.children[1].style.opacity = "0";
  }));
  setTimeout(() => g.remove(), 600);
}

/* Flèches : Bézier, traînée LONGUE, pointe + dots GROS, SALVES GROUPÉES
 * (une cible de base RNG + voisins — la volée est un événement). */
const arrows = [];
function bezierD(a, b, lift) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  return "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) +
    " Q" + mx.toFixed(1) + " " + (my - lift).toFixed(1) +
    " " + b[0].toFixed(1) + " " + b[1].toFixed(1);
}
function spawnArrow(fromW, toW, tone, opts) {
  const o = opts || {};
  if (arrows.length >= MAX_ARROWS) return;
  const from = at(fromW), to = at(toW);
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const lift = o.lance ? 0 : Math.min(APEX_CAP, dist * 0.35);
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const d = o.lance
    ? "M" + from[0].toFixed(1) + " " + from[1].toFixed(1) + "L" + to[0].toFixed(1) + " " + to[1].toFixed(1)
    : bezierD(from, to, lift);
  const body = document.createElementNS("http://www.w3.org/2000/svg", "path");
  body.setAttribute("d", d);
  body.setAttribute("class", "iso-line");
  body.setAttribute("data-tone", tone);
  body.setAttribute("style", "stroke-width:1.5");
  const trail = document.createElementNS("http://www.w3.org/2000/svg", "path");
  trail.setAttribute("d", d);
  trail.setAttribute("class", "iso-line");
  trail.setAttribute("data-tone", tone);
  trail.setAttribute("style", "stroke-width:3.2;opacity:.3");
  const head = document.createElementNS("http://www.w3.org/2000/svg", "path");
  head.setAttribute("d", o.lance ? "M0 -2.2 L4.2 0 L0 2.2 Z" : "M0 -3.4 L5.8 0 L0 3.4 Z");
  head.setAttribute("style", "fill:var(--anatomy-lit)");
  g.appendChild(trail); g.appendChild(body); g.appendChild(head);
  if (!o.lance) g.insertAdjacentHTML("beforeend", dotsSvg([[from[0], from[1]]], { size: 1.7, tone: "mid" }));
  volley.appendChild(g);
  const len = body.getTotalLength();
  body.setAttribute("stroke-dasharray", len);
  body.setAttribute("stroke-dashoffset", len);
  if (o.lance) { body.style.strokeWidth = "1.1"; trail.style.strokeWidth = "2"; trail.style.opacity = ".22"; }
  arrows.push({ body, trail, head, len, t0: performance.now(), toW, dur: o.lance ? 340 : FLIGHT_MS, lance: !!o.lance, targetId: o.targetId || null });
}
function stepArrows(now) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    const q = Math.min(1, (now - a.t0) / a.dur);
    const ease = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
    const atLen = a.len * ease;
    a.body.setAttribute("stroke-dashoffset", String(a.len - atLen));
    const trailStart = Math.max(0, atLen - 40);
    a.trail.setAttribute("stroke-dasharray", "0 " + trailStart.toFixed(1) + " " + Math.min(40, atLen).toFixed(1) + " " + a.len);
    const p = a.body.getPointAtLength(atLen);
    const p2 = a.body.getPointAtLength(Math.min(a.len, atLen + 2));
    const ang = Math.atan2(p2.y - p.y, p2.x - p.x) * 180 / Math.PI;
    a.head.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ") rotate(" + ang.toFixed(1) + ")");
    if (q >= 1) {
      impactFlash(a.toW, false); // éclat à CHAQUE touche
      if (a.targetId) {
        const g = svg.querySelector('[data-token="' + a.targetId + '"]');
        if (g && g.dataset.fallen !== "1") lunges.push({ id: a.targetId, t0: now, amp: 3.4, dur: 300 });
      }
      a.head.remove(); a.body.remove(); a.trail.remove();
      arrows.splice(i, 1);
    }
  }
}
/** Salve de LANCES au contact : jets droits groupés du front piquier,
 *  + lunge bref des piquiers de tête (pas en avant, retour ease-out). */
const lunges = [];
function volleyLances() {
  const pikemen = Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-pi-"));
  const knights = Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  const baseIdx = Math.floor(rng() * knights.length);
  for (let i = 0; i < 4; i++) {
    const shooter = TOKEN_POS[pikemen[Math.floor(rng() * pikemen.length)]];
    const target = TOKEN_POS[knights[Math.max(0, Math.min(knights.length - 1, baseIdx + i - 1))]];
    const from = [shooter[0] + 9, shooter[1], 20];
    const to = [target[0] - 7, target[1] + (i - 1) * 4, 10];
    setTimeout(() => { if (!still.matches) spawnArrow(from, to, "lo", { lance: true }); }, i * 45);
  }
  for (const id of pikemen.slice(0, 4)) {
    const g = svg.querySelector('[data-token="' + id + '"]');
    if (g && g.dataset.fallen !== "1") lunges.push({ id, t0: performance.now() });
  }
}
function stepLunges(now) {
  for (let i = lunges.length - 1; i >= 0; i--) {
    const l = lunges[i];
    const dur = l.dur || 340;
    const q = Math.min(1, (now - l.t0) / dur);
    const g = svg.querySelector('[data-token="' + l.id + '"]');
    if (!g || g.dataset.fallen === "1") { lunges.splice(i, 1); continue; }
    const dx = Math.sin(Math.PI * q) * (l.amp || 7);
    g.style.transform = q < 1 ? "translate(" + dx.toFixed(1) + "px 0)" : "";
    if (q >= 1) { g.style.transform = ""; lunges.splice(i, 1); }
  }
}
/** Salve GROUPÉE de flèches : cible de base RNG + voisins adjacents. */
function volleyFrom(kind) {
  const shooterIds = kind === "A"
    ? Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-"))
    : Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  const targetIds = kind === "A"
    ? Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"))
    : Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-"));
  const count = kind === "A" ? 3 : 2;
  const baseIdx = Math.floor(rng() * targetIds.length);
  for (let i = 0; i < count; i++) {
    const shooter = TOKEN_POS[shooterIds[Math.floor(rng() * shooterIds.length)]];
    const targetId = targetIds[Math.max(0, Math.min(targetIds.length - 1, baseIdx + i - 1))];
    const target = TOKEN_POS[targetId];
    const from = [shooter[0] + 8.2, shooter[1], ARC_Z];
    const to = [target[0] - 6 * (kind === "A" ? 1 : -1), target[1] + (i - 1) * 4, 9];
    setTimeout(() => { if (!still.matches) spawnArrow(from, to, "mid", { targetId }); }, i * STAGGER_MS);
  }
}

function setFronts(dist) {
  const dx = dist / 2;
  fronts.A.setAttribute("transform", translateAlong(P, [-dx, 0, 0]));
  fronts.B.setAttribute("transform", translateAlong(P, [dx, 0, 0]));
}
function setFallen(ids) { for (const id of ids) { const g = svg.querySelector('[data-token="' + id + '"]'); if (g) g.dataset.fallen = "1"; } }
function uprightAll() {
  for (const g of svg.querySelectorAll("[data-token]")) {
    g.dataset.fallen = "0"; g.style.opacity = "1"; g.style.transform = "";
    const flat = g.querySelector("[data-flat]"); if (flat) flat.style.opacity = "0";
  }
}
const say = (text) => {
  if (readout && readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuetext", text);
};
const readoutOf = (r) => {
  if (r === 0) return ${JSON.stringify(readout0)};
  const a = aliveAfter(r);
  const d = ROUNDS[Math.min(r, ROUNDS.length) - 1].dist / 1000;
  let text = "Round " + r + " · distance " + d.toFixed(0) + " · A " + a.pikeman + "+" + a.archer + " debout, " + (12 - a.archer) + " tombés · B " + a.knight + " debout, " + (8 - a.knight) + " tombés";
  if (r === ROUNDS.length) text = "Victoire " + DUEL.result.winner + " (" + DUEL.result.reason + ") en " + DUEL.stats.rounds + " rounds — A " + a.pikeman + "+" + a.archer + " debout · B " + a.knight;
  return text;
};

const plan = [];
plan.push({ t: "hold", ms: IDLE_MS, enter: () => { setFronts(GAP0); uprightAll(); say(readoutOf(0)); } });
for (let r = 0; r < ROUNDS.length; r++) {
  const distPrev = r === 0 ? GAP0 : ROUNDS[r - 1].dist / 1000;
  const distNow = ROUNDS[r].dist / 1000;
  if (distNow !== distPrev) {
    plan.push({ t: "close", ms: CLOSE_MS, from: distPrev, to: distNow, round: r });
    plan.push({ t: "hold", ms: HOLD_MS, enter: () => chargeImpact() });
  }
  plan.push({ t: "volley", ms: VOLLEY_MS, round: r });
  plan.push({ t: "losses", ms: LOSSES_MS, round: r, ids: fallenByRound[r] });
  plan.push({ t: "hold", ms: HOLD_MS, enter: () => say(readoutOf(r + 1)) });
}
function chargeImpact() {
  // Éclat de charge au point de contact + salve de lances (les piquiers
  // frappent à l'impact — lunge inclus).
  impactFlash([0, 0, 26], true);
  volleyLances();
}
/* Cadrage dynamique : vue large à l'ouverture, zoom serré sur la mêlée au
 * contact — recadrage au changement de round, interpolation EASED (pas de
 * saut). userView (clic sur une armée) prend la priorité ; dblclick reset. */
const CENTER = at([0, 4, 12]);
const viewOf = (r) => {
  if (r === 0) return { s: 1, cx: WIDTHVB / 2, cy: HEIGHTVB / 2 };
  return { s: 1.52, cx: CENTER[0], cy: CENTER[1] };
};
let viewCur = viewOf(0), viewTarget = viewOf(0), userView = null, viewT0 = 0;
function setViewTarget(v) { viewTarget = v; viewT0 = performance.now(); }
function applyView(now) {
  const q = Math.min(1, (now - viewT0) / 650);
  const ease = 1 - Math.pow(1 - q, 3);
  const s = viewCur.s + (viewTarget.s - viewCur.s) * ease;
  const cx = viewCur.cx + (viewTarget.cx - viewCur.cx) * ease;
  const cy = viewCur.cy + (viewTarget.cy - viewCur.cy) * ease;
  viewCur = { s, cx, cy };
  view.setAttribute("transform", "translate(" + (cx * (1 - s)).toFixed(2) + " " + (cy * (1 - s)).toFixed(2) + ") scale(" + s.toFixed(4) + ")");
}
let idx = 0, phaseT0 = 0, playing = true, frame = 0, last = 0, visible = false, paused = false;
let lastApproach = 0;
function enterPhase(p) { phaseT0 = performance.now(); if (p && p.enter) p.enter(); }
function applyPhase(p, now) {
  const q = Math.min(1, (now - phaseT0) / p.ms);
  if (p.t === "close") {
    const ease = q * q;
    const distShown = p.from + (p.to - p.from) * ease;
    setFronts(distShown);
    if (!still.matches && distShown <= LONG_RANGE && now - lastApproach > APPROACH_EVERY) {
      lastApproach = now;
      volleyFrom("A");
    }
  } else if (p.t === "volley") {
    if (!p.drawn) { p.drawn = true; if (!still.matches) { volleyFrom("A"); volleyFrom("B"); volleyLances(); } }
  } else if (p.t === "losses") {
    if (!p.started) {
      p.started = true; setFallen(p.ids);
      for (const id of p.ids) { const t = TOKEN_POS[id]; if (t) impactFlash([t[0], t[1], 12], false); }
    }
    const w = Math.min(1, q / 0.7);
    const ease = 1 - Math.pow(1 - w, 3);
    for (const id of p.ids) {
      const g = svg.querySelector('[data-token="' + id + '"]');
      if (!g || g.dataset.fallen !== "1") continue;
      g.style.transform = "scaleY(" + (1 - 0.78 * ease).toFixed(3) + ")";
      g.style.opacity = String(1 - 0.38 * ease);
      const flat = g.querySelector("[data-flat]");
      if (flat) flat.style.opacity = String(ease);
    }
    if (q >= 1) for (const id of p.ids) {
      const g = svg.querySelector('[data-token="' + id + '"]');
      if (g) { g.style.transform = "scaleY(0.22)"; g.style.opacity = "0.62"; }
    }
  }
}
function tick(now) {
  last = now;
  if (playing && !paused) {
    const p = plan[idx];
    if (p) {
      applyPhase(p, now);
      if (now - phaseT0 >= p.ms) {
        idx++;
        if (plan[idx]) {
          enterPhase(plan[idx]);
          if (!userView) setViewTarget(viewOf(idx < 1 ? 0 : 1));
        }
        else { playing = false; say(readoutOf(ROUNDS.length)); }
      }
    }
  }
  if (!still.matches) { stepArrows(now); stepLunges(now); }
  applyView(now);
  const viewMoving = now - viewT0 < 750 || Math.abs(viewCur.s - viewTarget.s) > 0.002;
  frame = visible && (playing || arrows.length || lunges.length || viewMoving) ? requestAnimationFrame(tick) : 0;
}
function restart() {
  idx = 0; playing = true; paused = false; last = 0; lastApproach = 0;
  userView = null; viewCur = viewOf(0); setViewTarget(viewOf(0));
  for (const l of lunges) { const g = svg.querySelector('[data-token="' + l.id + '"]'); if (g) g.style.transform = ""; }
  lunges.length = 0;
  uprightAll(); setFronts(GAP0); say(readoutOf(0));
  for (const p of plan) { p.drawn = false; p.started = false; }
  volley.innerHTML = "";
  arrows.length = 0;
  run();
}
function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } }
function staticArcs() {
  const alive = (id) => {
    const g = svg.querySelector('[data-token="' + id + '"]');
    return !g || g.dataset.fallen !== "1";
  };
  const shooters = Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-") && alive(id));
  const targets = Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  for (let i = 0; i < Math.min(5, shooters.length); i++) {
    const s = TOKEN_POS[shooters[Math.floor(rng() * shooters.length)]];
    const t = TOKEN_POS[targets[Math.floor(rng() * targets.length)]];
    const from = at([s[0] + 8.2, s[1], ARC_Z]);
    const to = at([t[0] - 9, t[1], 2.5]); // sur la plaque couchée
    const d = bezierD(from, to, 56);
    const gEl = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("class", "iso-line");
    path.setAttribute("data-tone", "lit");
    path.setAttribute("style", "stroke-width:1.2;stroke-dasharray:3 5;opacity:.8");
    gEl.appendChild(path);
    // Aucun point décoratif statique : l'arc pointillé relie tireur et cible.
    volley.appendChild(gEl);
  }
}
function stillFrame() {
  idx = plan.length; playing = false;
  setFronts(ROUNDS[ROUNDS.length - 1].dist / 1000);
  for (let r = 0; r < ROUNDS.length; r++) setFallen(fallenByRound[r]);
  for (const g of svg.querySelectorAll('[data-token][data-fallen="1"]')) {
    g.style.transform = "scaleY(0.22)"; g.style.opacity = "0.62";
    const flat = g.querySelector("[data-flat]"); if (flat) flat.style.opacity = "1";
  }
  say(readoutOf(ROUNDS.length));
  staticArcs();
}
const controls = document.querySelector("[data-controls]");
const btnReplay = controls && controls.querySelector("[data-replay]");
const btnPause = controls && controls.querySelector("[data-pause]");
const btnHelp = document.querySelector("[data-help]");
const legend = document.querySelector("[data-legend]");
if (btnReplay) btnReplay.addEventListener("click", () => {
  if (still.matches) { volley.innerHTML = ""; arrows.length = 0; stillFrame(); } else restart();
});
if (btnPause) btnPause.addEventListener("click", () => {
  paused = !paused;
  btnPause.setAttribute("aria-pressed", String(paused));
  btnPause.textContent = paused ? "Reprendre" : "Pause";
  run();
});
if (btnHelp && legend) btnHelp.addEventListener("click", () => {
  const open = legend.hasAttribute("open");
  if (open) legend.removeAttribute("open"); else legend.setAttribute("open", "");
  btnHelp.setAttribute("aria-expanded", String(!open));
});

/* ═══ Interactions souris ═══ */
const tip = document.querySelector("[data-tip]");
const KIND_NAME = { pikeman: "Piquier", archer: "Archer", knight: "Chevalier" };
const kindOf = (id) => (id.startsWith("A-pi-") ? "pikeman" : id.startsWith("A-ar-") ? "archer" : "knight");
const sideOf = (id) => (id.startsWith("A-") ? "A" : "B");
const aliveNow = (kind) => aliveAfter(Math.min(ROUNDS.length, Math.max(0, Math.round(idx / 3))))[kind];
function tipShow(text, ev) {
  if (!tip) return;
  tip.textContent = text;
  tip.setAttribute("open", "");
  const pad = 14;
  tip.style.left = Math.min(window.innerWidth - 180, (ev ? ev.clientX : 40) + pad) + "px";
  tip.style.top = Math.max(10, (ev ? ev.clientY : 40) - 34) + "px";
}
function tipHide() { if (tip) tip.removeAttribute("open"); }
/* (a) hover sur une pièce : surbrillance + pastille info. */
svg.querySelectorAll("[data-token]").forEach((g) => {
  g.addEventListener("pointerenter", (ev) => {
    g.classList.add("lab-hover");
    const id = g.dataset.token;
    const fallen = g.dataset.fallen === "1";
    const kind = kindOf(id);
    tipShow(
      KIND_NAME[kind] + " · camp " + sideOf(id) + " · " + (fallen ? "tombé" : "debout"),
      ev,
    );
    run();
  });
  g.addEventListener("pointerleave", () => { g.classList.remove("lab-hover"); tipHide(); });
});
/* (b) hover légende : surbrillance du type correspondant. */
document.querySelectorAll(".lab-chip[data-kind]").forEach((chip) => {
  const kind = chip.dataset.kind;
  chip.addEventListener("pointerenter", () => {
    svg.querySelectorAll("[data-token]").forEach((g) => {
      if (kindOf(g.dataset.token) === kind) g.classList.add("lab-hover");
    });
  });
  chip.addEventListener("pointerleave", () => {
    svg.querySelectorAll("[data-token]").forEach((g) => g.classList.remove("lab-hover"));
  });
});
/* (c) clic sur une armée → recadrage sur elle ; dblclick → vue d'ensemble. */
const armyCenter = (side) => {
  const ids = Object.keys(TOKEN_POS).filter((id) => sideOf(id) === side);
  let x = 0, y = 0;
  for (const id of ids) { x += TOKEN_POS[id][0]; y += TOKEN_POS[id][1]; }
  return at([x / ids.length, y / ids.length, 8]);
};
fronts.A.addEventListener("click", () => { userView = { s: 1.55, cx: armyCenter("A")[0], cy: armyCenter("A")[1] }; setViewTarget(userView); run(); });
fronts.B.addEventListener("click", () => { userView = { s: 1.55, cx: armyCenter("B")[0], cy: armyCenter("B")[1] }; setViewTarget(userView); run(); });
stage.addEventListener("dblclick", () => { userView = null; setViewTarget(viewOf(idx < 1 ? 0 : 1)); run(); });
/* (d) parallaxe subtile du terrain (≤ 5 px, désactivée en reduced-motion). */
window.addEventListener("pointermove", (ev) => {
  if (still.matches || !terrainG) return;
  const fx = ev.clientX / window.innerWidth - 0.5;
  const fy = ev.clientY / window.innerHeight - 0.5;
  terrainG.style.transition = "transform .3s ease-out";
  terrainG.style.transform = "translate(" + (-fx * 10).toFixed(1) + "px," + (-fy * 6).toFixed(1) + "px)";
});
new IntersectionObserver((entries) => {
  visible = entries[entries.length - 1].isIntersecting;
  if (visible) run(); else if (frame) { cancelAnimationFrame(frame); frame = 0; }
}, { rootMargin: "120px 0px" }).observe(stage);
stage.setAttribute("role", "timer");
stage.setAttribute("aria-label", "Bataille Battle Lab : piquiers et archers cyan contre chevaliers rouges, seed 42, règles v2");
if (still.matches) stillFrame(); else enterPhase(plan[0]);
run();
`;

/* ── Page full-bleed (camps colorés par scopes CSS) ────────────────────── */

const LAB_CSS = `
.iso{
  --anatomy-page:#07090c;--anatomy-card:#0d1117;--anatomy-text:#8b96a5;--anatomy-strong:#f0f3f7;--anatomy-muted:#6b7686;
  --anatomy-paper:#0d1117;--anatomy-face:#141a23;--anatomy-top:#1b2330;
  --anatomy-shade-0:#0d1117;--anatomy-shade-1:#141a23;--anatomy-shade-2:#1b2330;--anatomy-shade-3:color-mix(in srgb,#1b2330 84%,#f0f3f7);
  --anatomy-hi:#f0f3f7;--anatomy-mid:#c9d1dc;--anatomy-lo:#8b96a5;--anatomy-faint:#6b7686;--anatomy-lit:#fbbf24;
  --anatomy-halo:#04060a;--anatomy-halo-opacity:.9;--anatomy-dot:#f0f3f7;
  --anatomy-weight:.6px;--anatomy-ease:cubic-bezier(.32,.72,0,1);
  --anatomy-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
}
/* Terrain DISCRET : tons neutres assombris, bas contraste. */
.lab-terrain{
  --anatomy-paper:color-mix(in srgb,#f0f3f7 7%,#07090c);
  --anatomy-face:color-mix(in srgb,#f0f3f7 9%,#07090c);
  --anatomy-top:color-mix(in srgb,#f0f3f7 13%,#07090c);
  --anatomy-shade-0:color-mix(in srgb,#f0f3f7 5%,#07090c);
  --anatomy-shade-1:color-mix(in srgb,#f0f3f7 8%,#07090c);
  --anatomy-shade-2:color-mix(in srgb,#f0f3f7 11%,#07090c);
  --anatomy-shade-3:color-mix(in srgb,#f0f3f7 14%,#07090c);
  --anatomy-hi:#8b96a5;--anatomy-lo:#4c545e;--anatomy-faint:#3a414a;
}
/* Camp A (cyan) : corps en dérivés de ${CYAN} — se lit d'emblée. */
.lab-army-a{
  --anatomy-paper:color-mix(in srgb,${CYAN} 16%,#07090c);
  --anatomy-face:color-mix(in srgb,${CYAN} 30%,#07090c);
  --anatomy-top:color-mix(in srgb,${CYAN} 50%,#07090c);
  --anatomy-shade-0:color-mix(in srgb,${CYAN} 18%,#07090c);
  --anatomy-shade-1:color-mix(in srgb,${CYAN} 26%,#07090c);
  --anatomy-shade-2:color-mix(in srgb,${CYAN} 34%,#07090c);
  --anatomy-shade-3:color-mix(in srgb,${CYAN} 42%,#07090c);
  --anatomy-hi:#f0f3f7;--anatomy-lo:color-mix(in srgb,${CYAN} 55%,#07090c);--anatomy-faint:color-mix(in srgb,${CYAN} 40%,#07090c);
}
/* Camp B (rouge) : corps en dérivés de ${RED}. */
.lab-army-b{
  --anatomy-paper:color-mix(in srgb,${RED} 16%,#07090c);
  --anatomy-face:color-mix(in srgb,${RED} 30%,#07090c);
  --anatomy-top:color-mix(in srgb,${RED} 50%,#07090c);
  --anatomy-shade-0:color-mix(in srgb,${RED} 18%,#07090c);
  --anatomy-shade-1:color-mix(in srgb,${RED} 26%,#07090c);
  --anatomy-shade-2:color-mix(in srgb,${RED} 34%,#07090c);
  --anatomy-shade-3:color-mix(in srgb,${RED} 42%,#07090c);
  --anatomy-hi:#f0f3f7;--anatomy-lo:color-mix(in srgb,${RED} 55%,#07090c);--anatomy-faint:color-mix(in srgb,${RED} 40%,#07090c);
}
.lab-neutral{
  --anatomy-paper:#0d1117;--anatomy-face:#141a23;--anatomy-top:#1b2330;
  --anatomy-shade-0:#0d1117;--anatomy-shade-1:#141a23;--anatomy-shade-2:#1b2330;--anatomy-shade-3:color-mix(in srgb,#1b2330 84%,#f0f3f7);
  --anatomy-hi:#f0f3f7;--anatomy-mid:#c9d1dc;--anatomy-lo:#8b96a5;--anatomy-faint:#6b7686;
}
.lab-full{position:fixed;inset:0;display:grid;place-items:center;background:#07090c;overflow:hidden}
.lab-full::before{content:"";position:absolute;inset:0;background:radial-gradient(58% 46% at 50% 50%,rgba(20,26,35,.6),rgba(7,9,12,0) 72%);pointer-events:none}
.iso-stage{position:relative;width:100%;height:100%;display:grid;place-items:center}
.iso-stage svg{width:100%;height:100%;display:block}
.lab-readout{
  position:absolute;top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));
  max-width:min(72vw,560px);padding:12px 16px;border-radius:10px;
  background:color-mix(in srgb,#0d1117 82%,transparent);border:1px solid rgba(255,255,255,.14);
  backdrop-filter:blur(6px);font:500 12px/1.6 var(--anatomy-mono);color:#c9d1dc;letter-spacing:.03em;
}
.lab-readout .lab-title{display:block;font:600 12px/1 var(--anatomy-mono);color:#f0f3f7;letter-spacing:.1em;text-transform:uppercase;margin-bottom:4px}
.lab-readout .lab-sub{display:block;font:500 10px/1 var(--anatomy-mono);color:#6b7686;letter-spacing:.1em;margin-bottom:8px}
.lab-readout .lab-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:baseline}
.lab-tip{
  position:fixed;display:none;z-index:10;padding:7px 11px;border-radius:8px;
  background:color-mix(in srgb,#0d1117 92%,transparent);border:1px solid rgba(255,255,255,.18);
  font:500 11px/1.4 var(--anatomy-mono);color:#c9d1dc;letter-spacing:.03em;pointer-events:none;backdrop-filter:blur(5px);
}
.lab-tip[open]{display:block}
[data-token]{cursor:pointer}
[data-token].lab-hover{filter:brightness(1.45) drop-shadow(0 0 3px rgba(255,255,255,.25))}
.lab-chip[data-kind]{cursor:pointer}
.iso-stage svg{overflow:hidden}
.lab-controls{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom));left:calc(16px + env(safe-area-inset-left));display:flex;gap:8px}
.lab-controls button,.lab-help{
  font:500 12px/1 var(--anatomy-mono);color:#c9d1dc;background:color-mix(in srgb,#141a23 85%,transparent);
  border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:7px 14px;cursor:pointer;letter-spacing:.04em;
  backdrop-filter:blur(6px);
}
.lab-controls button:hover,.lab-help:hover{background:#1b2330;color:#f0f3f7}
.lab-controls button:focus-visible,.lab-help:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
.lab-help{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));width:34px;height:30px;padding:0;font-size:14px}
.lab-legend{
  position:absolute;bottom:calc(52px + env(safe-area-inset-bottom));right:calc(16px + env(safe-area-inset-right));
  display:none;gap:14px;padding:12px 16px;border-radius:10px;
  background:color-mix(in srgb,#0d1117 88%,transparent);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);
}
.lab-legend[open]{display:flex}
.lab-legend .lab-chip{display:flex;flex-direction:column;align-items:center;gap:6px;font:500 10px/1 var(--anatomy-mono);color:#8b96a5;letter-spacing:.08em}
.lab-legend svg{width:34px;height:34px;overflow:visible}
@media (max-width:520px){
  .lab-readout{max-width:70vw;font-size:11px;padding:8px 11px}
  .lab-legend{flex-wrap:wrap;max-width:70vw}
}
`;

function chipSvg(kind) {
  const paths =
    kind === "pikeman"
      ? `<rect x="14" y="18" width="6" height="12" rx="1" fill="#22d3ee"/><path d="M20 26 L27 8" stroke="#22d3ee" stroke-width="1.6" fill="none"/><path d="M27 8 L25.2 12 L27 13 Z" fill="#22d3ee"/>`
      : kind === "archer"
        ? `<rect x="15" y="20" width="4" height="10" rx="1" fill="#22d3ee"/><path d="M23 14 A8 8 0 0 1 23 34" stroke="#22d3ee" stroke-width="1.4" fill="none"/><path d="M23 14 L23 34" stroke="#22d3ee" stroke-width="1" fill="none" opacity=".5"/>`
        : kind === "knight"
          ? `<rect x="10" y="12" width="14" height="18" rx="2" fill="#ff5a5f"/><path d="M17 12 L20 7 L23 12 Z" fill="#ff5a5f"/><path d="M24 12 L24 6" stroke="#ff5a5f" stroke-width="1.2"/><path d="M24 6 L31 8 L24 10 Z" fill="#ff5a5f"/>`
          : `<path d="M6 30 Q17 12 28 16" stroke="#fbbf24" stroke-width="1.5" fill="none"/><path d="M28 16 L24 15 L27.4 19 Z" fill="#fbbf24"/>`;
  return `<svg viewBox="0 0 34 38" aria-hidden="true">${paths}</svg>`;
}

const body = `
<div class="iso lab-full">
  <div class="iso-stage" role="timer" tabindex="0">${svg}</div>
  <div class="lab-readout">
    <span class="lab-title">Battle Lab</span>
    <span class="lab-sub">règles v2 · seed 42</span>
    <span><span class="lab-dot" style="background:${CYAN}"></span>A <span class="lab-dot" style="background:${RED};margin-left:6px"></span>B <span data-readout-text>${readout0}</span></span>
  </div>
  <div class="lab-tip" data-tip></div>
  <div class="lab-controls" data-controls>
    <button data-replay type="button">Rejouer</button>
    <button data-pause type="button" aria-pressed="false">Pause</button>
  </div>
  <button class="lab-help" data-help type="button" aria-expanded="false" aria-label="Légende des pièces">?</button>
  <div class="lab-legend" data-legend>
    <span class="lab-chip" data-kind="pikeman">${chipSvg("pikeman")}Piquier</span>
    <span class="lab-chip" data-kind="archer">${chipSvg("archer")}Archer</span>
    <span class="lab-chip" data-kind="knight">${chipSvg("knight")}Chevalier</span>
    <span class="lab-chip" data-kind="arrow">${chipSvg("arrow")}Tir</span>
  </div>
</div>
<style>${LAB_CSS}</style>
`;

writeFileSync(OUT, k.pageHtml({ title: "Battle Lab — champ de bataille", theme: "dark", body, script: kitScript() + live }));
console.log("wrote", OUT, "—", DUEL.rounds.length, "rounds,", ALL_TOKENS.length, "jetons, champ de bataille");

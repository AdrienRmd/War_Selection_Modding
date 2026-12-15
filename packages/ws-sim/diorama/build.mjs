/** WAR TABLE — diorama de bataille Battle Lab (skill anatomy, Hero).
 *  Réveil 3 : full-bleed + silhouettes par type + flèches animées.
 *
 *  Retouches utilisateur (feedback exact) :
 *  - le champ de bataille prend TOUT l'écran (contain sur le losange iso,
 *    marges sûres, sol qui déborde en fondu, readout en pastille overlay) ;
 *  - unités BIEN VISIBLES, chaque type a sa PROPRE silhouette : piquier
 *    (pique oblique 30° dépassant de 60 %), archer (arc en C + corde),
 *    chevalier (socle 1,3× / corps 1,5×, cimier triangle, fanion du camp
 *    sur le jeton de tête — couleur d'équipe de la charte) ; le lancier
 *    (lance verticale courte à pointe feuille) existe pour les duels
 *    futurs. L'ambre n'identifie JAMAIS une unité (réservé flèches +
 *    curseur de distance) ;
 *  - les archers TIRENT PENDANT l'approche (dès que la distance passe
 *    sous la portée) : flèches en Bézier quadratique (apex 0,35× distance
 *    plafonné), vol 700 ms ease-in-out, traînée 2 segments, volées
 *    décalées de 50 ms, MAX 6 visibles, toutes 1,4 s — cibles/décalages
 *    depuis un PRNG seedé (mulberry32, seed du duel : rejeu identique) ;
 *  - légende : 4 pastilles (silhouette + 1 mot) repliées derrière « ? ».
 *
 *  Chiffres toujours EXACTS du log data/duel.json (simulate v2).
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

/* ── Monde ────────────────────────────────────────────────────────────── */

const TABLE = { x: -178, y: -74, w: 356, d: 148, r: 10 };
const TABLE_H = 14;
const FOOT_H = 12;
const RULE = { x: -166, y: TABLE.y + TABLE.d - 16, w: 332, d: 8, r: 1 };
const RAILS_Y = [-34, 34];
const RAIL_X = [-160, 160];
const RACK = { w: 64, d: 60, h: 6 };
const RACK_PAD = 2;
const GAP0 = 120;
const LONG_RANGE = 100; // portée du dataset (longbow range max)

const rackX = (dist) => dist / 2 + RACK.w / 2 + RACK_PAD;
const rackAX = (dist) => -rackX(dist);
const rackBX = (dist) => rackX(dist);

/* ── Jetons par-pion ──────────────────────────────────────────────────── */

const ROWS = 3;
const COLS = 4;
const PIKEMEN = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    PIKEMEN.push({ id: `A-pi-${r * COLS + c}`, x: 10 + c * 8.4, y: -21 + r * 21, front: r });
  }
}
const ARCHERS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    ARCHERS.push({ id: `A-ar-${r * COLS + c}`, x: -34 + c * 8.4, y: -21 + r * 21, front: r });
  }
}
const KNIGHTS = [];
for (let r = 0; r < 2; r++) {
  for (let c = 0; c < COLS; c++) {
    KNIGHTS.push({ id: `B-kn-${r * COLS + c}`, x: -14 + c * 11, y: -19 + r * 38, front: r });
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

/* ── Caméra ───────────────────────────────────────────────────────────── */

const P = k.fitProjection(
  [
    ...k.boxCorners(TABLE, -TABLE_H - FOOT_H, TABLE_H),
    [rackAX(GAP0) - RACK.w / 2 - 8, -44, 46],
    [rackBX(GAP0) + RACK.w / 2 + 8, 44, 46],
    [RULE.x + RULE.w, RULE.y, 8],
  ],
  WIDTH,
  HEIGHT,
  { pad: 22, azimuth: 45, elevation: 30 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) =>
  [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/* ── Sol qui déborde en fondu (full-bleed) ────────────────────────────── */

function ground() {
  const groundPlan = { x: TABLE.x - 90, y: TABLE.y - 60, w: TABLE.w + 180, d: TABLE.d + 120, r: 60 };
  return [
    `<path class="iso-halo" style="opacity:.5;filter:blur(26px)" d="${k.haloOf(groundPlan, -TABLE_H - FOOT_H - 2, 2, P)}"/>`,
    `<path class="iso-halo" style="opacity:.28;filter:blur(44px)" d="${k.haloOf({ x: TABLE.x - 160, y: TABLE.y - 110, w: TABLE.w + 320, d: TABLE.d + 220, r: 120 }, -TABLE_H - FOOT_H - 4, 2, P)}"/>`,
  ].join("");
}

/* ── Socle, règle, rails ──────────────────────────────────────────────── */

function tableBase() {
  const out = [`<path class="iso-halo" d="${k.haloOf(TABLE, -TABLE_H - FOOT_H, TABLE_H, P)}"/>`];
  const feet = [];
  for (const fx of [-TABLE.x - TABLE.w + 24, 0, TABLE.x + TABLE.w - 24].map((v) => -v)) {
    for (const fy of [TABLE.y + 20, TABLE.y + TABLE.d - 20]) feet.push([fx, fy]);
  }
  for (const [x, y] of byDepth(feet)) {
    out.push(S(k.cylinder(x, y, 7, -TABLE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -TABLE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(TABLE, -TABLE_H, TABLE_H, P, 10, 1.6), { tone: "lo" }));
  out.push(L(k.planOutline(k.insetPlan(TABLE, 5), 0, P), { tone: "faint" }));
  const screws = k.corners(TABLE, 10);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  return out.join("");
}

function labelPlate() {
  const plan = { x: TABLE.x + TABLE.w - 74, y: TABLE.y + 8, w: 62, d: 22, r: 3 };
  const out = [];
  out.push(S(k.slabOf(plan, 0, 0.8, P, 4), { tone: "lo" }));
  out.push(L(k.planOutline(k.insetPlan(plan, 1.6), 0.8, P, 3), { tone: "faint" }));
  out.push(
    L(k.lineOnTop([plan.x + 8, plan.y + 6], [plan.x + plan.w - 8, plan.y + 6], 0.8, P), { tone: "lo", free: true }),
    L(k.lineOnTop([plan.x + 8, plan.y + 11], [plan.x + plan.w - 20, plan.y + 11], 0.8, P), { tone: "lo", free: true }),
    L(k.lineOnTop([plan.x + 8, plan.y + 16], [plan.x + plan.w - 30, plan.y + 16], 0.8, P), { tone: "lo", free: true }),
  );
  out.push(D([at([plan.x + 4, plan.y + 4, 0.8]), at([plan.x + plan.w - 4, plan.y + 4, 0.8])], { size: 0.45 }));
  return out.join("");
}

function ruler() {
  const out = [];
  out.push(S(k.slabOf(RULE, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  const t = k.topTicks(RULE.x + 6, RULE.x + RULE.w - 6, 5, 5, RULE.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(t.minor, { tone: "lo" }), L(t.major, { tone: "mid" }));
  out.push(L(k.lineOnTop([0, RULE.y - 0.1], [0, RULE.y + RULE.d + 0.1], 0.8, P), { tone: "hi" }));
  out.push(D([at([0, RULE.y + RULE.d / 2, 0.8])], { size: 0.55, tone: "hi" }));
  const mark = { x: -6, y: RULE.y - 9, w: 12, d: 7, r: 1.5 };
  out.push(`<g data-part="dist-marker">`);
  out.push(S(k.slabOf(mark, 0, 4, P, 4, 0.5), { tone: "mid", lit: true }));
  out.push(L(k.lineOnTop([0, RULE.y - 0.1], [0, RULE.y + RULE.d + 0.1], 0.8, P), { tone: "lit" }));
  out.push(D([at([0, mark.y + mark.d / 2, 4])], { size: 0.5, tone: "lit" }));
  out.push(`</g>`);
  return out.join("");
}

function rails() {
  const out = [];
  for (const y of RAILS_Y) {
    out.push(S(k.slabOf({ x: RAIL_X[0], y, w: RAIL_X[1] - RAIL_X[0], d: 5, r: 1 }, 0, 3, P, 3, 0.4), { tone: "mid" }));
    out.push(D([RAIL_X[0] + 8, RAIL_X[1] - 8].map((x) => at([x, y + 2.5, 3])), { size: 0.4 }));
  }
  for (const x of [RAIL_X[0] - 5, RAIL_X[1]]) {
    out.push(S(k.slabOf({ x, y: -38, w: 5, d: 76, r: 1.2 }, 0, 7, P, 3, 0.5), { tone: "mid" }));
    out.push(D([at([x + 2.5, -32, 7]), at([x + 2.5, 32, 7])], { size: 0.45 }));
  }
  return out.join("");
}

function rack(cx, side) {
  const plan = { x: cx - RACK.w / 2, y: -RACK.d / 2, w: RACK.w, d: RACK.d, r: 4 };
  const out = [`<path class="iso-halo" d="${k.haloOf(k.insetPlan(plan, 3), 0, 0.1, P)}" style="filter:blur(4px)"/>`];
  out.push(S(k.slabOf(plan, 3, RACK.h, P, 5, 0.6), { tone: "mid" }));
  for (const [px, py] of byDepth([
    [plan.x + 8, RAILS_Y[0] + 2],
    [plan.x + plan.w - 8, RAILS_Y[0] + 2],
    [plan.x + 8, RAILS_Y[1] + 2],
    [plan.x + plan.w - 8, RAILS_Y[1] + 2],
  ])) {
    out.push(S(k.slabOf({ x: px - 5, y: py - 2.5, w: 10, d: 5, r: 1 }, 0, 5, P, 3), { tone: "mid" }));
    out.push(D([at([px, py, 5])], { size: 0.4 }));
  }
  out.push(D([-20, -6, 6, 20].map((dx) => at([cx + dx, plan.y + plan.d - 2.6, 3 + RACK.h])), { size: 0.4, tone: "lo" }));
  const hx = cx + side * (RACK.w / 2 - 6);
  out.push(S(k.slabOf({ x: hx - 2, y: plan.y + plan.d - 1, w: 4, d: 4, r: 1 }, 4, 3, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(k.cylinder(hx, plan.y + plan.d + 4, 3, 3, 5, P, 20), { tone: "mid" }));
  out.push(L(k.knurl(hx, plan.y + plan.d + 4, 3, 3, 8, 18, P), { tone: "lo" }));
  out.push(S(k.slabOf({ x: cx + side * (RACK.w / 2 + 4), y: RAILS_Y[0] - 3, w: 4, d: 6, r: 0.8 }, 0, 5, P, 2), { tone: "mid" }));
  return out.join("");
}

/* ── SILHOUETTES PAR TYPE — distinction géométrique par construction ──── */

const TEAM = { A: "#4c8dff", B: "#ff5a5f" }; // ds-team-blue / ds-team-red

/** Piquier : corps prisme + pique OBLIQUE 30° dépassant de 60 % ; le bas
 *  de la pique part de l'ARÊTE supérieure du corps (atterrit sur le
 *  contour du top, pas sur la face). */
function pikemanUpright(x, y, baseZ) {
  const out = [];
  out.push(S(k.slabOf({ x: x - 2.6, y: y - 2.6, w: 5.2, d: 5.2, r: 0.8 }, baseZ + 1.4, 13, P, 2, 0.4), { tone: "hi", crease: "lo" }));
  const bodyTop = baseZ + 14.4;
  const lean = 0.577; // tan 30°
  const from = [x, y - 1.5, bodyTop];
  const tip = [x + 12 * lean, y - 1.5, bodyTop + 12 * 0.82];
  out.push(L(k.segment(from, [x + 4 * lean, y - 1.5, bodyTop + 0.8], P), { tone: "lo" }));
  out.push(L(k.segment([x + 4 * lean, y - 1.5, bodyTop + 0.8], tip, P), { tone: "lo" }));
  out.push(
    S(
      k.extrude(
        [
          [tip[0] - 1.4, tip[1] - 1.1],
          [tip[0] + 2.4, tip[1]],
          [tip[0] - 1.4, tip[1] + 1.1],
        ],
        tip[2] - 1,
        2.6,
        P,
      ),
      { tone: "hi", crease: "lo" },
    ),
  );
  return out.join("");
}

/** Archer : prisme étroit + arc en C avec corde fine. */
function archerUpright(x, y, baseZ) {
  const out = [];
  out.push(S(k.slabOf({ x: x - 2.2, y: y - 2.2, w: 4.4, d: 4.4, r: 0.7 }, baseZ + 1.4, 10, P, 2, 0.4), { tone: "hi", crease: "lo" }));
  const arcZ = baseZ + 11.4;
  out.push(L(k.sideRing([x + 3, y, arcZ], 4.5, "y", P), { tone: "mid" }));
  out.push(L(k.rise([x + 3, y], arcZ - 4.5, arcZ + 4.5, P), { tone: "lo" }));
  return out.join("");
}

/** Chevalier : socle 1,3×, corps 1,5× (prisme cheval), cimier triangle ;
 *  fanion du CAMP sur le jeton de tête : mât du top du socle (contour),
 *  recouvert par le corps, pavillon couleur équipe au sommet. */
function knightUpright(x, y, baseZ, hasFlag, team) {
  const out = [];
  out.push(S(k.slabOf({ x: x - 4.5, y: y - 3.6, w: 9, d: 7.2, r: 1.2 }, baseZ + 1.2, 1.4, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  if (hasFlag) {
    const mastX = x + 4.4;
    out.push(L(k.rise([mastX, y], baseZ + 2.6, baseZ + 23, P), { tone: "mid" }));
  }
  out.push(S(k.slabOf({ x: x - 4.4, y: y - 3.2, w: 8.8, d: 6.4, r: 1 }, baseZ + 2.6, 16.5, P, 3, 0.5), { tone: "hi", crease: "lo" }));
  out.push(
    S(
      k.extrude(
        [
          [x - 1.6, y - 1.4],
          [x + 2.2, y],
          [x - 1.6, y + 1.4],
        ],
        baseZ + 17.1,
        3.8,
        P,
      ),
      { tone: "hi", crease: "lo" },
    ),
  );
  if (hasFlag) {
    const mastX = x + 4.4;
    out.push(
      `<path d="${k.extrude([[mastX - 0.4, y - 1.8], [mastX + 5.6, y - 0.9], [mastX - 0.4, y + 0.9]], baseZ + 18.6, 4.4, P).fill}" fill="${TEAM[team]}" stroke="none"/>`,
    );
  }
  return out.join("");
}

/** Pièce couchée par type (silhouette basse + arme au sol). */
function fallenOf(kind, x, y, baseZ) {
  const out = [];
  if (kind === "knight") {
    out.push(S(k.slabOf({ x: x - 6.5, y: y - 3.5, w: 13, d: 7, r: 2 }, baseZ, 2.6, P, 4, 0.4), { tone: "hi", crease: "lo" }));
    out.push(L(k.segment([x - 6, y + 2.5, baseZ + 1.3], [x + 6, y + 2.5, baseZ + 1.3], P), { tone: "faint" }));
  } else if (kind === "archer") {
    out.push(S(k.slabOf({ x: x - 5.5, y: y - 2.5, w: 11, d: 5, r: 1.6 }, baseZ, 2.2, P, 4, 0.3), { tone: "hi", crease: "lo" }));
    out.push(L(k.ring(x + 4, y, 3, baseZ + 1.1, P, 14), { tone: "faint" }));
  } else {
    out.push(S(k.slabOf({ x: x - 6, y: y - 2.5, w: 12, d: 5, r: 1.6 }, baseZ, 2.4, P, 4, 0.3), { tone: "hi", crease: "lo" }));
    out.push(L(k.segment([x - 5, y + 2.2, baseZ + 1.2], [x + 7, y - 1.4, baseZ + 2.6], P), { tone: "faint" }));
  }
  return out.join("");
}

function tokenGroup(tok) {
  const baseZ = 3 + RACK.h;
  const upright =
    tok.kind === "pikeman"
      ? pikemanUpright(tok.x, tok.y, baseZ)
      : tok.kind === "archer"
        ? archerUpright(tok.x, tok.y, baseZ)
        : knightUpright(tok.x, tok.y, baseZ, tok.front === 0, tok.side);
  const fallen = fallenOf(tok.kind, tok.x, tok.y, baseZ);
  const [ox, oy] = at([tok.x, tok.y, baseZ]);
  return (
    `<g data-token="${tok.id}" data-fallen="0" style="transform-origin:${ox.toFixed(1)}px ${oy.toFixed(1)}px">` +
    upright +
    `<g data-flat style="opacity:0">${fallen}</g>` +
    `</g>`
  );
}

function army(side) {
  const toks = ALL_TOKENS.filter((t) => t.side === side);
  const out = [];
  const rowsY = side === "A" ? [-21, 0, 21] : [-19, 19];
  const trayX = side === "A" ? [-38, 4] : [-20, 26];
  for (const ry of rowsY) {
    const plan = { x: trayX[0], y: ry - 7.5, w: trayX[1] - trayX[0], d: 15, r: 2 };
    out.push(S(k.slabOf(plan, 3 + RACK.h, 1.2, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  }
  for (const tok of [...toks].sort((a, b) => k.depthOf([a.x, a.y, 0], P) - k.depthOf([b.x, b.y, 0], P))) {
    out.push(tokenGroup(tok));
  }
  return out.join("");
}

function rackAssembly(side) {
  const cx = side === "A" ? rackAX(0) : rackBX(0);
  return `<g data-part="rack-${side === "A" ? "a" : "b"}">${rack(cx, side === "A" ? -1 : 1)}${army(side)}</g>`;
}

/* ── Assemblage ───────────────────────────────────────────────────────── */

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Une table de guerre d'état-major en plein écran : plateau sur pieds, règle graduée dont le zéro marque le point de contact, deux racks d'armée sur rails. La bataille se joue : les racks ferment la distance (round 1, la charge), les flèches en arc volent des archers vers les cibles, les pièces basculent quand elles tombent, le curseur ambré suit la distance.",
  body: [
    ground(),
    tableBase(),
    labelPlate(),
    rails(),
    ruler(),
    rackAssembly("A"),
    rackAssembly("B"),
    `<g data-layer="volley"></g>`,
  ],
});

/* ── Données injectées ────────────────────────────────────────────────── */

const TOKEN_POS = {};
for (const tok of ALL_TOKENS) {
  const cx = tok.side === "A" ? rackAX(0) : rackBX(0);
  TOKEN_POS[tok.id] = [cx + tok.x, tok.y, 3 + RACK.h];
}
const ARC_Z = 3 + RACK.h + 11.4;
const startAlive = aliveAfter(0);
const readout0 = `Ouverture · distance ${GAP0} · A ${startAlive.pikeman}+${startAlive.archer} debout · B ${startAlive.knight} debout`;

/* ── Le live : timeline + flèches Bézier animées (RNG seedé) ───────────── */

const live = `
const DUEL = ${JSON.stringify(DUEL)};
const P = ${JSON.stringify(P)};
const GAP0 = ${GAP0}, RACK_W = ${RACK.w}, RACK_PAD = ${RACK_PAD}, ARC_Z = ${ARC_Z}, LONG_RANGE = ${LONG_RANGE};
const TOKEN_POS = ${JSON.stringify(TOKEN_POS)};
const IDLE_MS = 1400, CLOSE_MS = 900, VOLLEY_MS = 760, LOSSES_MS = 620, HOLD_MS = 340;
const FLIGHT_MS = 700, STAGGER_MS = 50, MAX_ARROWS = 6, APPROACH_EVERY = 1400, APEX_CAP = 70;
const at = (p) => iso(p, P);
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const racks = { A: svg.querySelector('[data-part="rack-a"]'), B: svg.querySelector('[data-part="rack-b"]') };
const marker = svg.querySelector('[data-part="dist-marker"]');
const volley = svg.querySelector('[data-layer="volley"]');
const readout = document.querySelector("[data-readout-text]");
const still = matchMedia("(prefers-reduced-motion: reduce)");

/* PRNG seedé (mulberry32) — rejeu IDENTIQUE, aucun Math.random (piège n°2). */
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

/* Flèches : Bézier quadratique, apex 0,35× distance (plafonné), vol 700 ms
 * ease-in-out, traînée 2 segments, pointe orientée. Cibles/décalages RNG. */
const arrows = [];
function bezierD(a, b, lift) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  return "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) +
    " Q" + mx.toFixed(1) + " " + (my - lift).toFixed(1) +
    " " + b[0].toFixed(1) + " " + b[1].toFixed(1);
}
function spawnArrow(fromW, toW, tone) {
  if (arrows.length >= MAX_ARROWS) return;
  const from = at(fromW), to = at(toW);
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const lift = Math.min(APEX_CAP, dist * 0.35);
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const d = bezierD(from, to, lift);
  const body = document.createElementNS("http://www.w3.org/2000/svg", "path");
  body.setAttribute("d", d);
  body.setAttribute("class", "iso-line");
  body.setAttribute("data-tone", tone);
  body.setAttribute("style", "stroke-width:1.2");
  const trail = document.createElementNS("http://www.w3.org/2000/svg", "path");
  trail.setAttribute("d", d);
  trail.setAttribute("class", "iso-line");
  trail.setAttribute("data-tone", tone);
  trail.setAttribute("style", "stroke-width:2.4;opacity:.3");
  const head = document.createElementNS("http://www.w3.org/2000/svg", "path");
  head.setAttribute("d", "M0 -2.6 L4.4 0 L0 2.6 Z");
  head.setAttribute("style", "fill:var(--anatomy-lit)");
  g.appendChild(trail); g.appendChild(body); g.appendChild(head);
  const origin = dotsSvg([[from[0], from[1]]], { size: 1.1, tone: "mid" });
  g.insertAdjacentHTML("beforeend", origin);
  volley.appendChild(g);
  const len = body.getTotalLength();
  body.setAttribute("stroke-dasharray", len);
  body.setAttribute("stroke-dashoffset", len);
  arrows.push({ body, trail, head, len, t0: performance.now() });
}
function stepArrows(now) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    const q = Math.min(1, (now - a.t0) / FLIGHT_MS);
    const ease = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
    const atLen = a.len * ease;
    a.body.setAttribute("stroke-dashoffset", String(a.len - atLen));
    const trailStart = Math.max(0, atLen - 26);
    a.trail.setAttribute("stroke-dasharray", "0 " + trailStart.toFixed(1) + " " + Math.min(26, atLen).toFixed(1) + " " + a.len);
    a.trail.setAttribute("stroke-dashoffset", "0");
    const p = a.body.getPointAtLength(atLen);
    const p2 = a.body.getPointAtLength(Math.min(a.len, atLen + 2));
    const ang = Math.atan2(p2.y - p.y, p2.x - p.x) * 180 / Math.PI;
    a.head.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ") rotate(" + ang.toFixed(1) + ")");
    if (q >= 1) { a.head.remove(); a.body.remove(); a.trail.remove(); arrows.splice(i, 1); }
  }
}
function volleyFrom(kind) {
  const shooters = kind === "A"
    ? Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-"))
    : Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  const targets = kind === "A"
    ? Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"))
    : Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-"));
  const count = kind === "A" ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const shooter = TOKEN_POS[shooters[Math.floor(rng() * shooters.length)]];
    const target = TOKEN_POS[targets[Math.floor(rng() * targets.length)]];
    const from = [shooter[0] + 3, shooter[1], ARC_Z + 4.5]; // sommet de l'arc
    const to = [target[0] + 4.4, target[1], 12]; // arête du corps
    setTimeout(() => { if (!still.matches) spawnArrow(from, to, "mid"); }, i * STAGGER_MS);
  }
}

function setRacks(dist) {
  const dx = dist / 2;
  racks.A.setAttribute("transform", translateAlong(P, [-dx, 0, 0]));
  racks.B.setAttribute("transform", translateAlong(P, [dx, 0, 0]));
  marker.setAttribute("transform", translateAlong(P, [dx, 0, 0]));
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
plan.push({ t: "hold", ms: IDLE_MS, enter: () => { setRacks(GAP0); uprightAll(); say(readoutOf(0)); } });
for (let r = 0; r < ROUNDS.length; r++) {
  const distPrev = r === 0 ? GAP0 : ROUNDS[r - 1].dist / 1000;
  const distNow = ROUNDS[r].dist / 1000;
  if (distNow !== distPrev) {
    plan.push({ t: "close", ms: CLOSE_MS, from: distPrev, to: distNow, round: r });
    plan.push({ t: "hold", ms: HOLD_MS, enter: () => flashCharge() });
  }
  plan.push({ t: "volley", ms: VOLLEY_MS, round: r });
  plan.push({ t: "losses", ms: LOSSES_MS, round: r, ids: fallenByRound[r] });
  plan.push({ t: "hold", ms: HOLD_MS, enter: () => say(readoutOf(r + 1)) });
}
function flashCharge() {
  const c = at([0, 0, 28]), top = at([0, 0, 44]);
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.innerHTML = '<path class="iso-line" data-tone="lit" style="stroke-width:1.6" d="M' + c[0].toFixed(1) + " " + c[1].toFixed(1) + "L" + top[0].toFixed(1) + " " + top[1].toFixed(1) + '"/>';
  g.style.transition = "opacity .5s";
  volley.appendChild(g);
  setTimeout(() => { g.style.opacity = "0"; setTimeout(() => g.remove(), 550); }, 60);
}

let idx = 0, phaseT0 = 0, playing = true, frame = 0, last = 0, visible = false, paused = false;
let lastApproach = 0;
function enterPhase(p) { phaseT0 = performance.now(); if (p && p.enter) p.enter(); }
function applyPhase(p, now) {
  const q = Math.min(1, (now - phaseT0) / p.ms);
  if (p.t === "close") {
    const ease = q * q;
    const distShown = p.from + (p.to - p.from) * ease;
    setRacks(distShown);
    if (!still.matches && distShown <= LONG_RANGE && now - lastApproach > APPROACH_EVERY) {
      lastApproach = now;
      volleyFrom("A");
    }
  } else if (p.t === "volley") {
    if (!p.drawn) { p.drawn = true; if (!still.matches) { volleyFrom("A"); volleyFrom("B"); } }
  } else if (p.t === "losses") {
    if (!p.started) { p.started = true; setFallen(p.ids); }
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
        if (plan[idx]) enterPhase(plan[idx]);
        else { playing = false; say(readoutOf(ROUNDS.length)); }
      }
    }
  }
  if (!still.matches) stepArrows(now);
  frame = visible && (playing || arrows.length) ? requestAnimationFrame(tick) : 0;
}
function restart() {
  idx = 0; playing = true; paused = false; last = 0; lastApproach = 0;
  uprightAll(); setRacks(GAP0); say(readoutOf(0));
  for (const p of plan) { p.drawn = false; p.started = false; }
  for (const a of arrows) { a.head.remove(); a.body.remove(); a.trail.remove(); }
  arrows.length = 0;
  run();
}
function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } }
function staticArcs() {
  // État final : tireurs VIVANTS (arcs debout), cibles = pièces tombées
  // (contour des plaques couchées — les tirs qui ont porté).
  const alive = (id) => {
    const g = svg.querySelector('[data-token="' + id + '"]');
    return !g || g.dataset.fallen !== "1";
  };
  const shooters = Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-") && alive(id));
  const targets = Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  for (let i = 0; i < Math.min(5, shooters.length); i++) {
    const s = TOKEN_POS[shooters[Math.floor(rng() * shooters.length)]];
    const t = TOKEN_POS[targets[Math.floor(rng() * targets.length)]];
    const d = bezierD(at([s[0] + 3, s[1], ARC_Z + 4.5]), at([t[0] + 6.5, t[1], 15.6]), 46);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("class", "iso-line");
    path.setAttribute("data-tone", "lit");
    path.setAttribute("style", "stroke-width:1;stroke-dasharray:3 5;opacity:.8");
    const gEl = document.createElementNS("http://www.w3.org/2000/svg", "g");
    gEl.appendChild(path);
    const start = at([s[0] + 3, s[1], ARC_Z + 4.5]);
    gEl.insertAdjacentHTML("beforeend", dotsSvg([[start[0], start[1]]], { size: 1.1, tone: "lit" }));
    volley.appendChild(gEl);
  }
}
function stillFrame() {
  idx = plan.length; playing = false;
  setRacks(ROUNDS[ROUNDS.length - 1].dist / 1000);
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
new IntersectionObserver((entries) => {
  visible = entries[entries.length - 1].isIntersecting;
  if (visible) run(); else if (frame) { cancelAnimationFrame(frame); frame = 0; }
}, { rootMargin: "120px 0px" }).observe(stage);
stage.setAttribute("role", "timer");
stage.setAttribute("aria-label", "Bataille Battle Lab : piquiers et archers contre chevaliers, seed 42, règles v2");
if (still.matches) stillFrame(); else enterPhase(plan[0]);
run();
`;

/* ── Page FULL-BLEED ──────────────────────────────────────────────────── */

const LAB_CSS = `
.iso{
  --anatomy-page:#07090c;--anatomy-card:#0d1117;--anatomy-text:#8b96a5;--anatomy-strong:#f0f3f7;--anatomy-muted:#6b7686;
  --anatomy-paper:#0d1117;--anatomy-face:#141a23;--anatomy-top:#1b2330;
  --anatomy-shade-0:#0d1117;--anatomy-shade-1:#141a23;--anatomy-shade-2:#1b2330;--anatomy-shade-3:color-mix(in srgb,#1b2330 84%,#f0f3f7);
  --anatomy-lit-top:color-mix(in srgb,#fbbf24 22%,#1b2330);--anatomy-lit-shade:color-mix(in srgb,#fbbf24 12%,#141a23);
  --anatomy-hi:#f0f3f7;--anatomy-mid:#c9d1dc;--anatomy-lo:#8b96a5;--anatomy-faint:#6b7686;--anatomy-lit:#fbbf24;
  --anatomy-halo:#04060a;--anatomy-halo-opacity:.9;--anatomy-dot:#f0f3f7;
  --anatomy-weight:.6px;--anatomy-ease:cubic-bezier(.32,.72,0,1);
  --anatomy-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
}
.lab-full{position:fixed;inset:0;display:grid;place-items:center;background:#07090c;overflow:hidden}
.lab-full::before{content:"";position:absolute;inset:0;background:radial-gradient(60% 50% at 50% 46%,rgba(27,35,48,.55),rgba(7,9,12,0) 70%);pointer-events:none}
.iso-stage{position:relative;width:100%;height:100%;display:grid;place-items:center}
.iso-stage svg{width:100%;height:100%;display:block}
.lab-readout{
  position:absolute;top:calc(14px + env(safe-area-inset-top));left:calc(16px + env(safe-area-inset-left));
  max-width:min(46vw,420px);padding:10px 14px;border-radius:10px;
  background:color-mix(in srgb,#0d1117 82%,transparent);border:1px solid rgba(255,255,255,.14);
  backdrop-filter:blur(6px);font:500 12px/1.5 var(--anatomy-mono);color:#c9d1dc;letter-spacing:.03em;
}
.lab-readout .lab-title{display:block;font:600 11px/1 var(--anatomy-mono);color:#8b96a5;letter-spacing:.14em;text-transform:uppercase;margin-bottom:6px}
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
      ? `<rect x="14" y="18" width="6" height="12" rx="1" fill="#c9d1dc"/><path d="M20 26 L27 8" stroke="#c9d1dc" stroke-width="1.4" fill="none"/><path d="M27 8 L25.5 11.5 L27 12.5 Z" fill="#c9d1dc"/>`
      : kind === "archer"
        ? `<rect x="14" y="20" width="5" height="10" rx="1" fill="#c9d1dc"/><path d="M23 14 A8 8 0 0 1 23 34" stroke="#c9d1dc" stroke-width="1.4" fill="none"/><path d="M23 14 L23 34" stroke="#8b96a5" stroke-width="1" fill="none"/>`
        : kind === "knight"
          ? `<rect x="11" y="14" width="12" height="16" rx="2" fill="#c9d1dc"/><path d="M17 14 L20 10 L23 14 Z" fill="#c9d1dc"/><path d="M23 14 L23 8" stroke="#8b96a5" stroke-width="1"/><path d="M23 8 L29 10 L23 12 Z" fill="#ff5a5f"/>`
          : `<path d="M6 30 Q17 12 28 16" stroke="#fbbf24" stroke-width="1.4" fill="none"/><path d="M28 16 L24.4 15.2 L27.4 19 Z" fill="#fbbf24"/>`;
  return `<svg viewBox="0 0 34 38" aria-hidden="true">${paths}</svg>`;
}

const body = `
<div class="iso lab-full">
  <div class="iso-stage" role="timer" tabindex="0">${svg}</div>
  <div class="lab-readout">
    <span class="lab-title">Battle Lab · duel seed 42 · règles v2</span>
    <span data-readout-text>${readout0}</span>
  </div>
  <div class="lab-controls" data-controls>
    <button data-replay type="button">Rejouer</button>
    <button data-pause type="button" aria-pressed="false">Pause</button>
  </div>
  <button class="lab-help" data-help type="button" aria-expanded="false" aria-label="Légende des pièces">?</button>
  <div class="lab-legend" data-legend>
    <span class="lab-chip">${chipSvg("pikeman")}Piquier</span>
    <span class="lab-chip">${chipSvg("archer")}Archer</span>
    <span class="lab-chip">${chipSvg("knight")}Chevalier</span>
    <span class="lab-chip">${chipSvg("arrow")}Tir</span>
  </div>
</div>
<style>${LAB_CSS}</style>
`;

writeFileSync(OUT, k.pageHtml({ title: "Battle Lab — table de guerre", theme: "dark", body, script: kitScript() + live }));
console.log("wrote", OUT, "—", DUEL.rounds.length, "rounds,", ALL_TOKENS.length, "jetons, full-bleed");

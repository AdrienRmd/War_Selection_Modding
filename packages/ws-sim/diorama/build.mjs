/** WAR TABLE — diorama de bataille Battle Lab (skill anatomy, Hero).
 *  Réveil 2 : la séquence complète du duel JOUÉE en animation.
 *
 *  L'objet EST l'explication du moteur v2 : table d'état-major, règle
 *  graduée = axe de distance 1D (zéro au centre = point de contact), deux
 *  racks d'armée sur rails qui FERMENT la distance round après round
 *  (round 1 : 120 → 0, la charge), tirs = flèches Wire (fade in/out),
 *  pertes = jetons qui basculent (scaleY eased vers leur plaque couchée),
 *  readout live = chiffres EXACTS du log data/duel.json (simulate v2).
 *
 *  Contrôles sobres : Rejouer / Pause. prefers-reduced-motion : pose
 *  finale directe (frame figée). Palette WS ATLAS stricte, accent lit
 *  ambre = curseur de distance. Zéro asset du jeu.
 *  Usage : node build.mjs [--light]  →  battle-table.html (autonome). */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "/home/ubuntu/.pi/agent/skills/anatomy/kit/iso-kit.mjs";
import { kitScript } from "/home/ubuntu/.pi/agent/skills/anatomy/scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";
const DUEL = JSON.parse(readFileSync(join(HERE, "data", "duel.json"), "utf8"));

const WIDTH = 640;
const HEIGHT = 400;

/* ── Le monde (x = axe de distance, z = hauteur) ──────────────────────── */

const TABLE = { x: -178, y: -74, w: 356, d: 148, r: 10 };
const TABLE_H = 14;
const FOOT_H = 12;
const RULE = { x: -166, y: TABLE.y + TABLE.d - 16, w: 332, d: 8, r: 1 };
const RAILS_Y = [-34, 34];
const RAIL_X = [-160, 160];
const RACK = { w: 64, d: 60, h: 6 };
const RACK_PAD = 2; // écart minimal bord-à-bord au contact (dist 0)
const GAP0 = 120; // INITIAL_GAP du moteur (distance d'ouverture)
const POSE_ROUND = DUEL.rounds.length; // pose finale conservée à l'arrêt

/** Position du centre d'un rack pour une distance donnée (symétrique). */
const rackX = (dist) => (dist / 2) * 1 + RACK.w / 2 + RACK_PAD;
const rackAX = (dist) => -rackX(dist);
const rackBX = (dist) => rackX(dist);

/* ── Jetons par-pion : positions indexées (exactitude des pertes) ─────── */

const ROWS = 3; // 3 rangées de 4 par type
const COLS = 4;

/** Lanciers (front, côté centre +x du rack A) : 12 pions en 3 rangées. */
const PIKEMEN = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    PIKEMEN.push({ id: `A-pi-${r * COLS + c}`, x: 10 + c * 8.4, y: -21 + r * 21, front: r });
  }
}
/** Archers (arrière, côté extérieur -x du rack A) : 12 pions en 3 rangées. */
const ARCHERS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    ARCHERS.push({ id: `A-ar-${r * COLS + c}`, x: -34 + c * 8.4, y: -21 + r * 21, front: r });
  }
}
/** Chevaliers (2 rangées de 4 sur le rack B) : 8 pièces. */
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

/** Survivants par type après N rounds (du log). */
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

/* ── Caméra : englobe la pose d'OUVERTURE (racks à ±GAP0/2) ───────────── */

const P = k.fitProjection(
  [
    ...k.boxCorners(TABLE, -TABLE_H - FOOT_H, TABLE_H),
    [rackAX(GAP0) - RACK.w / 2 - 8, -44, 42],
    [rackBX(GAP0) + RACK.w / 2 + 8, 44, 42],
    [RULE.x + RULE.w, RULE.y, 8],
  ],
  WIDTH,
  HEIGHT,
  { pad: 26, azimuth: 45, elevation: 30 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) =>
  [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/* ── Socle, règle, rails (identiques réveil 1) ────────────────────────── */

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

/** Règle + curseur de distance (accent lit) — le curseur BOUGE avec la
 *  distance (le live le translate le long de la règle). */
function ruler() {
  const out = [];
  out.push(S(k.slabOf(RULE, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  const t = k.topTicks(RULE.x + 6, RULE.x + RULE.w - 6, 5, 5, RULE.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(t.minor, { tone: "lo" }), L(t.major, { tone: "mid" }));
  out.push(L(k.lineOnTop([0, RULE.y + 1], [0, RULE.y + RULE.d - 1.5], 0.8, P), { tone: "hi" }));
  out.push(D([at([0, RULE.y + RULE.d / 2, 0.8])], { size: 0.55, tone: "hi" }));
  // Curseur de distance : construit au ZÉRO (dist 0, pose finale), le live
  // le déplace de ±dist/2 (il suit le front du rack B, côté droit).
  const mark = { x: -6, y: RULE.y - 9, w: 12, d: 7, r: 1.5 };
  out.push(`<g data-part="dist-marker">`);
  out.push(S(k.slabOf(mark, 0, 4, P, 4, 0.5), { tone: "mid", lit: true }));
  out.push(L(k.lineOnTop([0, RULE.y + 1], [0, RULE.y + RULE.d - 1.5], 0.8, P), { tone: "lit" }));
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

/* ── Jetons : chaque pion est un groupe data-token (bascule runtime) ───── */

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

/** Pion debout + sa plaque couchée (invisible au repos) dans UN groupe
 *  data-token : la bascule anime scaleY vers la plaque. */
function tokenGroup(tok) {
  const baseZ = 3 + RACK.h;
  const upright = [];
  const fallen = [];
  if (tok.kind === "pikeman") {
    upright.push(S(k.slabOf({ x: tok.x - 2.6, y: tok.y - 2.6, w: 5.2, d: 5.2, r: 0.8 }, baseZ + 1.4, 13, P, 2, 0.4), { tone: "hi", crease: "lo" }));
    upright.push(L(k.rise([tok.x, tok.y - 2], baseZ + 14.4, baseZ + 25.4, P), { tone: "lo", free: "end" }));
    fallen.push(S(k.slabOf({ x: tok.x - 6, y: tok.y - 2.5, w: 12, d: 5, r: 1.6 }, baseZ, 2.4, P, 4, 0.3), { tone: "hi", crease: "lo" }));
  } else if (tok.kind === "archer") {
    upright.push(S(k.slabOf({ x: tok.x - 2.6, y: tok.y - 2.6, w: 5.2, d: 5.2, r: 0.8 }, baseZ + 1.4, 10, P, 2, 0.4), { tone: "hi", crease: "lo" }));
    const arcZ = baseZ + 11.4;
    upright.push(L(k.sideRing([tok.x + 3, tok.y, arcZ], 4.5, "y", P), { tone: "mid" }));
    upright.push(L(k.rise([tok.x + 3, tok.y], arcZ - 4.5, arcZ + 4.5, P), { tone: "lo" }));
    fallen.push(S(k.slabOf({ x: tok.x - 5.5, y: tok.y - 2.5, w: 11, d: 5, r: 1.6 }, baseZ, 2.2, P, 4, 0.3), { tone: "hi", crease: "lo" }));
    fallen.push(L(k.ring(tok.x + 4, tok.y, 3, baseZ + 1.1, P, 14), { tone: "faint" }));
  } else {
    // knight : corps + dôme + fanion.
    upright.push(S(k.slabOf({ x: tok.x - 4.5, y: tok.y - 4.5, w: 9, d: 9, r: 1.2 }, baseZ + 1.2, 1.4, P, 3, 0.3), { tone: "hi", crease: "lo" }));
    upright.push(S(k.cylinder(tok.x, tok.y, 4.4, baseZ + 2.6, 11, P, 22, 0.6), { tone: "hi", crease: "lo" }));
    upright.push(S(k.cylinder(tok.x, tok.y, 3, baseZ + 13.6, 3.4, P, 18), { tone: "hi", crease: "lo" }));
    const mastX = tok.x + 4.4;
    upright.push(L(k.rise([mastX, tok.y], baseZ + 2.6, baseZ + 13.6, P), { tone: "mid" }));
    upright.push(
      S(
        k.extrude(
          [
            [mastX + 0.4, tok.y - 1.6],
            [mastX + 5, tok.y - 0.8],
            [mastX + 0.4, tok.y + 0.8],
          ],
          baseZ + 8.6,
          4.6,
          P,
        ),
        { tone: "hi", crease: "lo" },
      ),
    );
    fallen.push(S(k.slabOf({ x: tok.x - 6.5, y: tok.y - 3.5, w: 13, d: 7, r: 2 }, baseZ, 2.6, P, 4, 0.4), { tone: "hi", crease: "lo" }));
  }
  // Origine de la bascule : le pied du pion (px écran) — scaleY s'y ancre.
  const [ox, oy] = at([tok.x, tok.y, baseZ]);
  return (
    `<g data-token="${tok.id}" data-fallen="0" style="transform-origin:${ox.toFixed(1)}px ${oy.toFixed(1)}px">` +
    upright.join("") +
    `<g data-flat style="opacity:0">${fallen.join("")}</g>` +
    `</g>`
  );
}

/** Armée = socle de rangées + jetons. Les socles de rangée dessinés d'abord
 *  (basse hauteur), puis les pions par profondeur. */
function army(side) {
  const toks = ALL_TOKENS.filter((t) => t.side === side);
  const out = [];
  // Socles de rangée (tray fin sous chaque rangée de pions).
  const rowsY = side === "A" ? [-21, 0, 21] : [-19, 19];
  const trayX = side === "A" ? [-38, 4] : [-20, 26];
  for (const ry of rowsY) {
    for (const [tx0, tx1] of [trayX]) {
      const plan = { x: tx0, y: ry - 7.5, w: tx1 - tx0, d: 15, r: 2 };
      out.push(S(k.slabOf(plan, 3 + RACK.h, 1.2, P, 3, 0.3), { tone: "hi", crease: "lo" }));
    }
  }
  for (const tok of [...toks].sort((a, b) => k.depthOf([a.x, a.y, 0], P) - k.depthOf([b.x, b.y, 0], P))) {
    out.push(tokenGroup(tok));
  }
  return out.join("");
}

/** Rack complet (construit à la pose FINALE, dist 0) : le live le translate. */
function rackAssembly(side) {
  const cx = side === "A" ? rackAX(0) : rackBX(0);
  return `<g data-part="rack-${side === "A" ? "a" : "b"}">${rack(cx, side === "A" ? -1 : 1)}${army(side)}</g>`;
}

/* ── Tirs : couche réservée (le live dessine les flèches du round) ─────── */

const volleyLayer = `<g data-layer="volley"></g>`;

/* ── Assemblage ───────────────────────────────────────────────────────── */

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Une table de guerre d'état-major : plateau sur pieds, règle graduée dont le zéro marque le point de contact, deux racks d'armée sur rails portant des jetons de lanciers, d'archers et de chevaliers. La bataille se joue : les racks ferment la distance, les flèches sont les tirs du round, les pièces basculent quand elles tombent, et le curseur ambré sur la règle suit la distance.",
  body: [
    tableBase(),
    labelPlate(),
    rails(),
    ruler(),
    rackAssembly("A"),
    rackAssembly("B"),
    volleyLayer,
  ],
});

/* ── Données injectées au live : positions monde par pion ──────────────── */

const TOKEN_POS = {};
for (const tok of ALL_TOKENS) {
  const cx = tok.side === "A" ? rackAX(0) : rackBX(0);
  TOKEN_POS[tok.id] = [cx + tok.x, tok.y, 3 + RACK.h];
}
const ARC_Z = 3 + RACK.h + 11.4;

/* ── Readout initial (pose d'ouverture) ───────────────────────────────── */

const startAlive = aliveAfter(0);
const readout0 =
  `Ouverture · distance ${GAP0} · A ${startAlive.pikeman}+${startAlive.archer} debout · B ${startAlive.knight} debout`;

/* ── Le live : timeline pilotée par le log ─────────────────────────────── */

const live = `
const DUEL = ${JSON.stringify(DUEL)};
const P = ${JSON.stringify(P)};
const GAP0 = ${GAP0}, RACK_W = ${RACK.w}, RACK_PAD = ${RACK_PAD}, ARC_Z = ${ARC_Z};
const TOKEN_POS = ${JSON.stringify(TOKEN_POS)};
const IDLE_MS = 1400, CLOSE_MS = 900, VOLLEY_MS = 760, LOSSES_MS = 620, HOLD_MS = 340;
const at = (p) => iso(p, P);
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const racks = { A: svg.querySelector('[data-part="rack-a"]'), B: svg.querySelector('[data-part="rack-b"]') };
const marker = svg.querySelector('[data-part="dist-marker"]');
const volley = svg.querySelector('[data-layer="volley"]');
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const ROUNDS = DUEL.rounds;
const aliveAfter = (n) => {
  const c = { pikeman: 12, archer: 12, knight: 8 };
  for (let i = 0; i < n && i < ROUNDS.length; i++)
    for (const [id, lost] of Object.entries(ROUNDS[i].losses))
      c[id.includes("pikeman") ? "pikeman" : id.includes("longbow") ? "archer" : "knight"] -= lost;
  return c;
};
const rackXOf = (d) => d / 2 + RACK_W / 2 + RACK_PAD;

/* Positions cibles des jetons tombés par round (cumulées, depuis le front). */
const fallenByRound = [];
{
  let pi = 0, ar = 0, kn = 0; // compteurs de pions déjà couchés
  const order = { pikeman: [], archer: [], knight: [] };
  for (const t of ["pikeman", "archer"]) {
    const list = Object.keys(TOKEN_POS).filter((id) => id.startsWith(t === "pikeman" ? "A-pi-" : "A-ar-"));
    order[t] = list; // ordre des id = rangées du front vers l'arrière
  }
  order.knight = Object.keys(TOKEN_POS).filter((id) => id.startsWith("B-kn-"));
  for (let r = 0; r < ROUNDS.length; r++) {
    const ids = [];
    for (const [id, lost] of Object.entries(ROUNDS[r].losses)) {
      const kind = id.includes("pikeman") ? "pikeman" : id.includes("longbow") ? "archer" : "knight";
      for (let i = 0; i < lost; i++) ids.push(order[kind][ (kind === "pikeman" ? pi++ : kind === "archer" ? ar++ : kn++) ]);
    }
    fallenByRound.push(ids);
  }
}

/* Flèches du round : tireur → cible (positions du monde, racks à dist 0). */
function arrowsOf(r) {
  const arrows = [];
  for (const act of ROUNDS[r].acts) {
    const isA = act.side === "A";
    let from, to;
    if (act.src.includes("longbow")) {
      const archers = Object.keys(TOKEN_POS).filter((id) => id.startsWith("A-ar-")).slice(0, 3);
      const a = TOKEN_POS[archers[r % archers.length]];
      from = [a[0], a[1], ARC_Z];
    } else if (act.src.includes("pikeman")) {
      const front = TOKEN_POS["A-pi-0"];
      from = [front[0] + 6, front[1] + 4, 3 + RACK_W ? 16 : 16];
    } else {
      const kn = TOKEN_POS["B-kn-0"];
      from = [kn[0] - 4, kn[1] + 4, 14];
    }
    if (act.tgt.includes("knight")) {
      const alive = aliveAfter(r).knight;
      const target = TOKEN_POS["B-kn-" + Math.max(0, Math.min(7, alive > 0 ? alive - 1 : 0))];
      to = [target[0] - 2, target[1], 12];
    } else {
      const t = TOKEN_POS["A-ar-" + Math.max(0, aliveAfter(r).archer - 1)];
      to = [t[0] + 2, t[1], 10];
    }
    arrows.push({ from, to, tone: isA ? "mid" : "lo", dmg: act.dmg });
  }
  return arrows;
}

/* Rendu : racks à dist d, flèches visibles, jetons couchés. */
const wireOf = (a) => {
  const w = wireSvg(at(a.from), at(a.to), { tone: a.tone, size: 1.15, ends: "both" });
  return w;
};
let arrowsSvg = [];
function drawArrows(list) {
  arrowsSvg = list;
  volley.innerHTML = list.map(wireOf).join("");
}
function setRacks(dist) {
  const dx = (dist - 0) / 2;
  racks.A.setAttribute("transform", translateAlong(P, [-dx, 0, 0]));
  racks.B.setAttribute("transform", translateAlong(P, [dx, 0, 0]));
  marker.setAttribute("transform", translateAlong(P, [dx, 0, 0]));
}
function setFallen(ids) {
  for (const id of ids) {
    const g = svg.querySelector('[data-token="' + id + '"]');
    if (!g) continue;
    g.dataset.fallen = "1";
  }
}
function uprightAll() {
  for (const g of svg.querySelectorAll("[data-token]")) {
    g.dataset.fallen = "0";
    g.style.opacity = "1";
    g.style.transform = "";
    const flat = g.querySelector("[data-flat]");
    if (flat) flat.style.opacity = "0";
  }
}
const say = (text) => {
  if (readout && readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuetext", text);
};
const readoutOf = (r) => {
  if (r === 0) return ${JSON.stringify(readout0)};
  const a = aliveAfter(r);
  const lost = (n, base) => base - n;
  const d = r < ROUNDS.length ? ROUNDS[r - 1].dist / 1000 : ROUNDS[ROUNDS.length - 1].dist / 1000;
  let text = "Round " + r + " · distance " + d.toFixed(0) + " · A " + a.pikeman + "+" + a.archer + " debout, " + (lost(a.archer, 12)) + " tombés · B " + a.knight + " debout, " + lost(a.knight, 8) + " tombés";
  if (r === ROUNDS.length) text = "Victoire " + (DUEL.result.winner === "A" ? "A" : "B") + " (" + DUEL.result.reason + ") en " + DUEL.stats.rounds + " rounds — A " + a.pikeman + "+" + a.archer + " debout · B " + a.knight;
  return text;
};

/* Timeline : un plan par phase, exécuté par un raf loop calmement eased. */
const plan = [];
plan.push({ t: "hold", ms: IDLE_MS, enter: () => { setRacks(GAP0); uprightAll(); drawArrows([]); say(readoutOf(0)); } });
for (let r = 0; r < ROUNDS.length; r++) {
  const distPrev = r === 0 ? GAP0 : ROUNDS[r - 1].dist / 1000;
  const distNow = ROUNDS[r].dist / 1000;
  if (distNow !== distPrev) {
    // Fermeture (charge) : ease-in quadratique — lent au départ, coup de
    // vitesse à l'arrivée ; trait d'éclat au point de contact à l'impact.
    plan.push({ t: "close", ms: CLOSE_MS, from: distPrev, to: distNow, round: r });
    plan.push({ t: "hold", ms: HOLD_MS, enter: () => flashCharge() });
  }
  plan.push({ t: "volley", ms: VOLLEY_MS, round: r });
  plan.push({ t: "losses", ms: LOSSES_MS, round: r, ids: fallenByRound[r] });
  plan.push({ t: "hold", ms: HOLD_MS, enter: () => say(readoutOf(r + 1)) });
}
function flashCharge() {
  const c = at([0, 0, 26]);
  const top = at([0, 0, 40]);
  const bolt = '<path class="iso-line" data-tone="lit" style="stroke-width:1.4" d="M' + c[0].toFixed(1) + " " + c[1].toFixed(1) + "L" + top[0].toFixed(1) + " " + top[1].toFixed(1) + '"/>';
  const dot = dotsSvg([[c[0], c[1]]], { size: 1, tone: "lit" });
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.innerHTML = bolt + dot;
  g.style.transition = "opacity .45s";
  volley.appendChild(g);
  setTimeout(() => { g.style.opacity = "0"; setTimeout(() => g.remove(), 500); }, 60);
}

/* Le lecteur : phases horlogées, easing appliqué aux racks et aux bascules. */
let idx = 0, phaseT0 = 0, playing = true, frame = 0, last = 0, visible = false;
let paused = false;
function enterPhase(p) {
  phaseT0 = performance.now();
  if (p.enter) p.enter();
}
function applyPhase(p, now) {
  const q = Math.min(1, (now - phaseT0) / p.ms);
  if (p.t === "close") {
    const ease = q * q; // charge : accélération
    const d = p.from + (p.to - p.from) * ease;
    setRacks(d);
  } else if (p.t === "volley") {
    if (!p.drawn) { p.drawn = true; drawArrows(arrowsOf(p.round)); }
    const fade = q < 0.25 ? q / 0.25 : q > 0.72 ? Math.max(0, (1 - q) / 0.28) : 1;
    for (const child of volley.children) child.style.opacity = String(fade);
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
    if (q >= 1) {
      for (const id of p.ids) {
        const g = svg.querySelector('[data-token="' + id + '"]');
        if (g) { g.style.transform = "scaleY(0.22)"; g.style.opacity = "0.62"; }
      }
    }
  }
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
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
    } else {
      playing = false; // séquence finie : pose finale conservée
    }
  }
  frame = visible && (playing || needsFrame()) ? requestAnimationFrame(tick) : 0;
}
function needsFrame() { return false; }
function restart() {
  idx = 0; playing = true; paused = false; last = 0;
  uprightAll(); drawArrows([]); setRacks(GAP0); say(readoutOf(0));
  for (const p of plan) { p.drawn = false; p.started = false; }
  run();
}
function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } }

/* reduced-motion : pose finale directe (frame figée, aucun mouvement). */
function stillFrame() {
  idx = plan.length; playing = false;
  setRacks(ROUNDS[ROUNDS.length - 1].dist / 1000);
  let seen = 0;
  for (let r = 0; r < ROUNDS.length; r++) { seen += ROUNDS[r].losses ? 1 : 0; setFallen(fallenByRound[r]); }
  for (const g of svg.querySelectorAll('[data-token][data-fallen="1"]')) {
    g.style.transform = "scaleY(0.22)";
    g.style.opacity = "0.62";
    const flat = g.querySelector("[data-flat]");
    if (flat) flat.style.opacity = "1";
  }
  say(readoutOf(ROUNDS.length));
}
const controls = document.querySelector("[data-controls]");
const btnReplay = controls && controls.querySelector("[data-replay]");
const btnPause = controls && controls.querySelector("[data-pause]");
if (btnReplay) btnReplay.addEventListener("click", () => { if (still.matches) stillFrame(); else restart(); });
if (btnPause) btnPause.addEventListener("click", () => {
  paused = !paused;
  btnPause.setAttribute("aria-pressed", String(paused));
  btnPause.textContent = paused ? "Reprendre" : "Pause";
  run();
});
new IntersectionObserver((entries) => {
  visible = entries[entries.length - 1].isIntersecting;
  if (visible) run(); else if (frame) { cancelAnimationFrame(frame); frame = 0; }
}, { rootMargin: "120px 0px" }).observe(stage);
stage.setAttribute("role", "timer");
stage.setAttribute("aria-label", "Bataille Battle Lab : lanciers et archers contre chevaliers, seed 42, règles v2");
if (still.matches) stillFrame(); else enterPhase(plan[0]);
run();
`;

/* ── Palette WS ATLAS (identique réveil 1) ─────────────────────────────── */

const WS_ATLAS_CSS = `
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
.lab-controls{display:flex;gap:8px;margin-top:10px}
.lab-controls button{
  font:500 12px/1 var(--anatomy-mono);color:#c9d1dc;background:#141a23;border:1px solid rgba(255,255,255,.14);
  border-radius:6px;padding:7px 14px;cursor:pointer;letter-spacing:.04em;
}
.lab-controls button:hover{background:#1b2330;color:#f0f3f7}
.lab-controls button:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
`;

const body = k.plateHtml({
  fig: "Fig 1",
  title: "Battle Lab — table de guerre",
  hint: "La bataille se joue · Rejouer pour relancer, Pause pour figer",
  readout: readout0,
  keys: [
    { mark: "lit", label: "Curseur ambré : la distance entre les deux fronts (120 → 0 à la charge)" },
    { mark: "raised", label: "Jetons debout : unités vivantes du round" },
    { mark: "flat", label: "Pièces couchées : pertes appliquées du round" },
    { mark: "dotted", label: "Flèches : tirs du round (archers, riposte de charge)" },
  ],
  caption:
    "Le moteur de bataille Battle Lab, vu comme une table d'état-major : la règle graduée est l'axe de distance du moteur (le zéro est le point de contact), les deux racks sur rails portent les compositions. La bataille se joue round par round : les racks ferment la distance (round 1, la charge), les flèches sont les tirs du round, les pièces basculent quand elles tombent. Duel réel seed 42 : les lanciers percent les chevaliers au contact, les archers tirent par-dessus, cinq archers tombent et les huit chevaliers tombent.",
  body: `<style>${WS_ATLAS_CSS}</style><div class="iso-stage" role="timer">${svg}</div>
  <div class="lab-controls" data-controls>
    <button data-replay type="button">Rejouer</button>
    <button data-pause type="button" aria-pressed="false">Pause</button>
  </div>`,
});

const page = k.pageHtml({ title: "Battle Lab — table de guerre", theme, body, script: kitScript() + live });
writeFileSync(join(HERE, theme === "light" ? "battle-table-light.html" : "battle-table.html"), page);
console.log(
  "wrote",
  theme === "light" ? "battle-table-light.html" : "battle-table.html",
  "—",
  DUEL.rounds.length,
  "rounds animés, jetons",
  ALL_TOKENS.length,
);

/** WAR TABLE — diorama de bataille Battle Lab (skill anatomy, Hero).
 *
 *  L'objet EST l'explication du moteur v2 : une table d'état-major sur
 *  pieds, règle graduée = l'axe de distance 1D (zéro au centre, point de
 *  contact), deux racks d'armée sur rails (l'écart = la distance du log),
 *  des jetons façonnés par type (lanciers en rangées, supports d'archers à
 *  arc, pièces de chevalier) et les pertes couchées. Pose figée : fin du
 *  round 1 du duel réel seed 42 (lanciers+archers vs chevaliers) — toutes
 *  les valeurs du readout viennent de data/duel.json (simulate() v2).
 *
 *  Palette : charte WS ATLAS stricte (tokens --ds-* remappés sur
 *  --anatomy-*) — accent unique `lit` = ambre (le marqueur de distance).
 *  Zéro asset du jeu : pièces abstraites façonnées.
 *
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

/* ── Le monde (unités ≈ px ; x = axe de distance, z = hauteur) ────────── */

const TABLE = { x: -178, y: -74, w: 356, d: 148, r: 10 };
const TABLE_H = 14;
const FOOT_H = 12;

/** Règle graduée : le zéro au CENTRE (point de contact), ticks en unités
 *  de distance du moteur (±120 = l'écart d'ouverture INITIAL_GAP). */
const RULE = { x: -166, y: TABLE.y + TABLE.d - 16, w: 332, d: 8, r: 1 };

/** Rails des racks (coulissement le long de x). */
const RAILS_Y = [-34, 34];
const RAIL_X = [-160, 160];

/** Pose : fin du round 1 du log — distance du round, racks symétriques
 *  (± dist/2 + demi-rack), les fronts de mêlée se rejoignent au zéro. */
const POSE_ROUND = 1;
const round = DUEL.rounds[POSE_ROUND - 1];
const DIST = round.dist / 1000; // unités de distance moteur (0 = contact)
const RACK = { w: 64, d: 60, h: 6 };
const rackAX = -DIST / 2 - RACK.w / 2 - 2;
const rackBX = DIST / 2 + RACK.w / 2 + 2;

/** Survivants au round de pose (aprÃ¨s application des pertes du round). */
function aliveAt(armyUnits, upToRound) {
  const counts = new Map(armyUnits.map((u) => [u.id, u.count]));
  for (let i = 0; i < upToRound; i++) {
    for (const [id, lost] of Object.entries(DUEL.rounds[i].losses)) {
      counts.set(id, (counts.get(id) ?? 0) - lost);
    }
  }
  return counts;
}
const aliveA = aliveAt(DUEL.armyA, POSE_ROUND);
const aliveB = aliveAt(DUEL.armyB, POSE_ROUND);
const lostA = DUEL.armyA.map((u) => u.count - (aliveA.get(u.id) ?? 0));
const lostB = DUEL.armyB.map((u) => u.count - (aliveB.get(u.id) ?? 0));

const P = k.fitProjection(
  [
    ...k.boxCorners(TABLE, -TABLE_H - FOOT_H, TABLE_H),
    [RULE.x + RULE.w, RULE.y, 8],
    [rackAX - RACK.w / 2 - 6, -40, 40],
    [rackBX + RACK.w / 2 + 6, 40, 40],
  ],
  WIDTH,
  HEIGHT,
  { pad: 28, azimuth: 45, elevation: 30 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) =>
  [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/* ── Pièces (liste ≥ 40, Hero : ~95) ────────────────────────────────────
 *  Socle (19) : plateau, halo, 6 pieds ×2 solides, rainure, 4 vis de coin,
 *  plaque gravée + 2 vis, règle graduée (strip + ticks mineurs/majeurs +
 *  zéro), marqueur de distance (LIT, l'accent unique).
 *  Structure (22) : 2 rails, 4 butées d'extrémité + vis, 2 racks (plaque +
 *  chamfrein + rivets), 8 patins, 2 poignées moletées + pointeur, 2 crans.
 *  Armée A (21) : rack A porte 3 rangées de lanciers (socle + 4 pions
 *  chacune), 2 supports d'archers (socle + arc + corde), 3 archers tombés.
 *  Armée B (17) : rack B porte 4 pièces de chevalier (socle + corps +
 *  dôme + fanion), 3 chevaliers tombés.
 *  Événement (6) : 3 flèches d'archers (Wire + terminal dots), 2 traits de
 *  riposte, 1 flash d'impact au point de contact. */

function tableBase() {
  const out = [
    `<path class="iso-halo" d="${k.haloOf(TABLE, -TABLE_H - FOOT_H, TABLE_H, P)}"/>`,
  ];
  // 6 pieds : 2 rangées de 3 (flange + foot) — 12 solides.
  const feet = [];
  for (const fx of [-TABLE.x - TABLE.w + 24, 0, TABLE.x + TABLE.w - 24].map((v) => -v)) {
    for (const fy of [TABLE.y + 20, TABLE.y + TABLE.d - 20]) {
      feet.push([fx, fy]);
    }
  }
  for (const [x, y] of byDepth(feet)) {
    out.push(S(k.cylinder(x, y, 7, -TABLE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -TABLE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(TABLE, -TABLE_H, TABLE_H, P, 10, 1.6), { tone: "lo" }));
  out.push(L(k.planOutline(k.insetPlan(TABLE, 5), 0, P), { tone: "faint" }));
  // 4 vis de coin.
  const screws = k.corners(TABLE, 10);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  return out.join("");
}

/** Règle graduée + marqueur de distance (accent LIT unique). */
function ruler() {
  const out = [];
  out.push(S(k.slabOf(RULE, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  // Ticks moteur : 5 unités mineures, 25 majeures, zéro au centre.
  const t = k.topTicks(RULE.x + 6, RULE.x + RULE.w - 6, 5, 5, RULE.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(t.minor, { tone: "lo" }), L(t.major, { tone: "mid" }));
  // Le zéro : tick hi + point au centre de la règle.
  out.push(L(k.lineOnTop([0, RULE.y + 1], [0, RULE.y + RULE.d - 1.5], 0.8, P), { tone: "hi" }));
  out.push(D([at([0, RULE.y + RULE.d / 2, 0.8])], { size: 0.55, tone: "hi" }));
  // Marqueur de distance : curseur sur la règle à |DIST| du centre (le
  // lecteur lit l'écart des deux fronts — 0 = contact, la mêlée est là).
  const markerX = Math.abs(DIST) < 1 ? 0 : Math.sign(rackBX) * (Math.abs(DIST) / 2 + 2);
  const mark = { x: (DIST < 1 ? 0 : markerX) - 6, y: RULE.y - 9, w: 12, d: 7, r: 1.5 };
  out.push(S(k.slabOf(mark, 0, 4, P, 4, 0.5), { tone: "mid", lit: true }));
  out.push(L(k.lineOnTop([mark.x + mark.w / 2, RULE.y + 1], [mark.x + mark.w / 2, RULE.y + RULE.d - 1.5], 0.8, P), { tone: "lit" }));
  out.push(D([at([mark.x + mark.w / 2, mark.y + mark.d / 2, 4])], { size: 0.5, tone: "lit" }));
  return out.join("");
}

/** Plaque gravée (label plate) — coin arrière droit du plateau. */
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

/** Un rack d'armée : plaque sur patins + poignée moletée + crans. */
function rack(cx, side) {
  const plan = { x: cx - RACK.w / 2, y: -RACK.d / 2, w: RACK.w, d: RACK.d, r: 4 };
  const out = [`<path class="iso-halo" d="${k.haloOf(k.insetPlan(plan, 3), 0, 0.1, P)}" style="filter:blur(4px)"/>`];
  out.push(S(k.slabOf(plan, 3, RACK.h, P, 5, 0.6), { tone: "mid" }));
  // 4 patins sur les rails (bushings).
  for (const [px, py] of byDepth([
    [plan.x + 8, RAILS_Y[0] + 2],
    [plan.x + plan.w - 8, RAILS_Y[0] + 2],
    [plan.x + 8, RAILS_Y[1] + 2],
    [plan.x + plan.w - 8, RAILS_Y[1] + 2],
  ])) {
    out.push(S(k.slabOf({ x: px - 5, y: py - 2.5, w: 10, d: 5, r: 1 }, 0, 5, P, 3), { tone: "mid" }));
    out.push(D([at([px, py, 5])], { size: 0.4 }));
  }
  // Rivets sur le bord avant.
  out.push(D([-20, -6, 6, 20].map((dx) => at([cx + dx, plan.y + plan.d - 2.6, 3 + RACK.h])), { size: 0.4, tone: "lo" }));
  // Poignée moletée sur la face avant (côté extérieur du rack).
  const hx = cx + side * (RACK.w / 2 - 6);
  out.push(S(k.slabOf({ x: hx - 2, y: plan.y + plan.d - 1, w: 4, d: 4, r: 1 }, 4, 3, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(k.cylinder(hx, plan.y + plan.d + 4, 3, 3, 5, P, 20), { tone: "mid" }));
  out.push(L(k.knurl(hx, plan.y + plan.d + 4, 3, 3, 8, 18, P), { tone: "lo" }));
  // Crans de rack (2 petits blocs sur les rails extérieurs).
  out.push(S(k.slabOf({ x: cx + side * (RACK.w / 2 + 4), y: RAILS_Y[0] - 3, w: 4, d: 6, r: 0.8 }, 0, 5, P, 2), { tone: "mid" }));
  return out.join("");
}

/** Pion de lancier : petit prisme vertical (jeton façonné, pas de sprite). */
function pikemanToken(x, y) {
  return S(k.slabOf({ x: x - 2.6, y: y - 2.6, w: 5.2, d: 5.2, r: 0.8 }, RACK.h + 3, 13, P, 2, 0.4), { tone: "hi", crease: "lo" });
}

/** Une rangée de lanciers : socle fin + 4 pions + pointe de lance (ligne). */
function pikemanRow(x, y) {
  const plan = { x: x - 16, y: y - 6, w: 32, d: 12, r: 1.5 };
  const out = [];
  out.push(S(k.slabOf(plan, 3 + RACK.h, 1.4, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  for (let i = 0; i < 4; i++) {
    const px = plan.x + 6 + i * 7;
    out.push(pikemanToken(px, y));
    out.push(L(k.rise([px, y - 2], 3 + RACK.h + 13, 3 + RACK.h + 24, P), { tone: "lo", free: "end" }));
  }
  return out.join("");
}

/** Support d'archer : socle + archeau (arc = sideArc) + corde (lineOnTop). */
function archerStand(x, y) {
  const plan = { x: x - 10, y: y - 6, w: 20, d: 12, r: 1.5 };
  const out = [];
  out.push(S(k.slabOf(plan, 3 + RACK.h, 1.4, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  // Corps du tireur : pion bas.
  out.push(S(k.slabOf({ x: x - 4, y: y - 3, w: 8, d: 6, r: 1 }, 4 + RACK.h, 8, P, 2, 0.4), { tone: "hi", crease: "lo" }));
  // L'arc : cercle vertical (vu de face) — la flèche partira de son centre.
  const arcZ = 4 + RACK.h + 7;
  out.push(L(k.sideRing([x + 7, y, arcZ], 5, "y", P), { tone: "mid" }));
  // La corde : diamètre vertical de l'arc — les deux bouts sur l'arc.
  out.push(L(k.rise([x + 7, y], arcZ - 5, arcZ + 5, P), { tone: "lo" }));
  return out.join("");
}

/** Pièce de chevalier : socle + corps cylindrique + dôme + fanion. */
function knightPiece(x, y, facing) {
  const plan = { x: x - 8, y: y - 6, w: 16, d: 12, r: 1.5 };
  const out = [];
  out.push(S(k.slabOf(plan, 3 + RACK.h, 1.4, P, 3, 0.3), { tone: "hi", crease: "lo" }));
  out.push(S(k.cylinder(x, y, 5, 4 + RACK.h, 12, P, 24, 0.6), { tone: "hi", crease: "lo" }));
  out.push(S(k.cylinder(x, y, 3.4, 16 + RACK.h, 4, P, 20), { tone: "hi", crease: "lo" }));
  // Fanion : mât + petit pavillon triangulaire (extrude d'un triangle).
  const mastX = x + facing * 5;
  out.push(L(k.rise([mastX, y], 4 + RACK.h, 25 + RACK.h, P), { tone: "mid" }));
  out.push(
    S(
      k.extrude(
        [
          [mastX + facing * 0.4, y - 2],
          [mastX + facing * 6, y - 1],
          [mastX + facing * 0.4, y + 1],
        ],
        20 + RACK.h,
        5,
        P,
      ),
      { tone: "hi", crease: "lo" },
    ),
  );
  return out.join("");
}

/** Jeton tombé (perte) : pièce basse couchée hors du support, tournée
 *  vers l'extérieur de la mêlée. */
function fallenToken(x, y, kind) {
  if (kind === "knight") {
    return S(k.slabOf({ x: x - 7, y: y - 3.5, w: 14, d: 7, r: 2 }, 3, 2.6, P, 4, 0.4), { tone: "hi", crease: "lo" });
  }
  // Archer tombé : support couché (plaque + arc au sol).
  const out = [];
  out.push(S(k.slabOf({ x: x - 9, y: y - 3.5, w: 18, d: 7, r: 2 }, 3, 2.2, P, 4, 0.3), { tone: "hi", crease: "lo" }));
  out.push(L(k.ring(x + 6, y, 3.4, 3, P, 16), { tone: "faint" }));
  return out.join("");
}

/** Tirs du round : flèches (Wire avec dots terminaux) du tireur vers la
 *  cible, et flash d'impact au point de contact. */
function volley() {
  const out = [];
  // 3 flèches d'archers A : du centre de l'arc (dot départ) vers le corps
  // des chevaliers B (dot d'impact).
  const arcZ = 4 + RACK.h + 7;
  const froms = [at([rackAX - 11, -30, arcZ]), at([rackAX - 11, 30, arcZ]), at([rackAX - 11, -30, arcZ])];
  for (let i = 0; i < 3; i++) {
    const to = at([rackBX - 2, [-24, 8, 24][i], 10 + RACK.h]);
    out.push(k.wireSvg(froms[i], to, { tone: "mid", size: 1.1, ends: "both" }));
  }
  // 2 traits de riposte des chevaliers (charge) vers les archers.
  for (let i = 0; i < 2; i++) {
    const from = at([rackBX - 2, [-8, 40][i], 14 + RACK.h]);
    const to = at([rackAX - 18, [-30, 30][i], 10 + RACK.h]);
    out.push(k.wireSvg(from, to, { tone: "lo", size: 1.1, ends: "both" }));
  }
  // Flash d'impact : points au point de contact (centre, zéro de la règle).
  out.push(
    D(
      [
        at([-4, -2, 16 + RACK.h]),
        at([2, 3, 14 + RACK.h]),
        at([0, -6, 18 + RACK.h]),
      ],
      { size: 1, tone: "hi" },
    ),
  );
  return out.join("");
}

/* ── Armées sur les racks (positions monde) ───────────────────────────── */

function armyA() {
  // Rack A (gauche) : 12 lanciers debout en 3 rangées + 9 archers debout
  // en 2 supports + 3 archers tombés (pertes du round 1).
  const out = [];
  const rows = [-22, 0, 22];
  rows.forEach((ry, i) => {
    out.push(pikemanRow(rackAX + 4, ry));
  });
  out.push(archerStand(rackAX - 18, -30));
  out.push(archerStand(rackAX - 18, 30));
  // Archers tombés : derrière le rack, à gauche.
  out.push(fallenToken(rackAX - 34, -12, "archer"));
  out.push(fallenToken(rackAX - 34, 4, "archer"));
  out.push(fallenToken(rackAX - 36, 20, "archer"));
  return out.join("");
}

function armyB() {
  // Rack B (droite) : 5 chevaliers debout + 3 tombés (pertes du round 1).
  const out = [];
  const spots = [-24, -8, 8, 24, 40];
  for (const sy of spots) {
    out.push(knightPiece(rackBX - 2, sy, 1));
  }
  out.push(fallenToken(rackBX + 22, -20, "knight"));
  out.push(fallenToken(rackBX + 24, 2, "knight"));
  out.push(fallenToken(rackBX + 22, 24, "knight"));
  return out.join("");
}

/* ── Assemblage (painter's order : fond → structure → sujets) ─────────── */

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Une table de guerre d'état-major : plateau sur pieds, règle graduée dont le zéro marque le point de contact, deux racks d'armée sur rails portant des jetons de lanciers, d'archers et de chevaliers. Les flèches sont les tirs du round, les pièces couchées les pertes, et le curseur ambré sur la règle lit la distance entre les deux fronts.",
  body: [
    tableBase(),
    labelPlate(),
    rails(),
    ruler(),
    `<g data-part="rack-a">${rack(rackAX, -1)}</g>`,
    `<g data-part="rack-b">${rack(rackBX, 1)}</g>`,
    `<g data-part="army-a">${armyA()}</g>`,
    `<g data-part="army-b">${armyB()}</g>`,
    volley(),
  ],
});

/* ── Readout : TOUTES les valeurs du vrai log ─────────────────────────── */

const readoutText =
  `Round ${POSE_ROUND} · distance ${DIST.toFixed(0)} · ` +
  `A ${aliveA.get("WarSelection/3/ew/pikeman") ?? 0}+${aliveA.get("WarSelection/3/ew/longbow") ?? 0} debout, ${lostA.reduce((a, b) => a + b, 0)} tombés · ` +
  `B ${aliveB.get("WarSelection/3/ee/knight") ?? 0} debout, ${lostB.reduce((a, b) => a + b, 0)} tombés`;

const live = `
const DUEL = ${JSON.stringify(DUEL)};
const readout = document.querySelector("[data-readout]");
const stage = document.querySelector(".iso-stage");
// Réveil 2 : piloter les racks/jetons round par round depuis DUEL (eased).
stage.setAttribute("role", "img");
stage.setAttribute("aria-label", ${JSON.stringify(
  `Bataille Battle Lab, round ${POSE_ROUND} : distance ${DIST}, ${readoutText}`,
)});
if (readout) readout.textContent = ${JSON.stringify(readoutText)};
`;

/* ── Palette WS ATLAS : remap des tokens du kit sur la charte ─────────── */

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
`;

const body = k.plateHtml({
  fig: "Fig 1",
  title: "Battle Lab — table de guerre",
  hint: "Duel seed 42 · lanciers + archers contre chevaliers (règles v2)",
  readout: readoutText,
  keys: [
    { mark: "lit", label: "Curseur ambré : la distance entre les deux fronts (0 = contact)" },
    { mark: "raised", label: "Jetons debout : unités vivantes du round" },
    { mark: "flat", label: "Pièces couchées : pertes appliquées du round" },
    { mark: "dotted", label: "Flèches : tirs du round (archers, riposte de charge)" },
  ],
  caption:
    "Le moteur de bataille Battle Lab, vu comme une table d'état-major : la règle graduée est l'axe de distance du moteur (le zéro est le point de contact), les deux racks sur rails portent les compositions, les flèches sont les tirs du round et les pièces couchées sont les pertes. Round 1 du duel réel : les lanciers percent les chevaliers au contact, les archers tirent par-dessus, trois chevaliers et trois archers sont tombés.",
  body: `<style>${WS_ATLAS_CSS}</style><div class="iso-stage" role="img">${svg}</div>`,
});

const page = k.pageHtml({ title: "Battle Lab — table de guerre", theme, body, script: kitScript() + live });
writeFileSync(join(HERE, theme === "light" ? "battle-table-light.html" : "battle-table.html"), page);
console.log("wrote", theme === "light" ? "battle-table-light.html" : "battle-table.html", "— pose round", POSE_ROUND, "dist", DIST);

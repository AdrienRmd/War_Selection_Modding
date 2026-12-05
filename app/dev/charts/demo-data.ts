/** Données de démonstration réalistes (type replay) pour /dev/charts —
 *  déterministes (PRNG à graine) pour des captures reproductibles.
 *  Libellés : clés du catalogue, résolues par la page. Refonte M2. */
import type { TimeSeries } from "@/components/charts/types";

export const DURATION_S = 24 * 60 + 36; // 24:36

/** mulberry32 : PRNG 32 bits à graine fixe. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ressource cumulée : taux qui croît avec l'économie, bruit léger, creux
 *  pendant un combat. Échantillon toutes les 30 s. */
function cumulative(
  seed: number,
  baseRate: number,
  growth: number,
): Array<{ t: number; v: number }> {
  const r = rng(seed);
  const pts = [{ t: 0, v: 0 }];
  let v = 0;
  for (let t = 30; t <= DURATION_S; t += 30) {
    const minute = t / 60;
    const fight = minute > 14 && minute < 16.5 ? 0.45 : 1;
    v += (baseRate + growth * minute) * 0.5 * fight * (0.85 + r() * 0.3);
    pts.push({ t, v: Math.round(v) });
  }
  if (pts[pts.length - 1].t !== DURATION_S)
    pts.push({ t: DURATION_S, v: Math.round(v + baseRate * 0.2) });
  return pts;
}

export function resourceSeries(names: { food: string; wood: string; iron: string }): TimeSeries[] {
  return [
    { id: "food", name: names.food, color: "res-food", points: cumulative(11, 70, 9) },
    { id: "wood", name: names.wood, color: "res-wood", points: cumulative(23, 55, 7) },
    { id: "iron", name: names.iron, color: "res-iron", points: cumulative(37, 10, 6.5) },
  ];
}

/** Armée en vie : montée, pic, chute au combat, reconstruction. */
function army(
  seed: number,
  peak: number,
  lossAt: number,
  loss: number,
): Array<{ t: number; v: number }> {
  const r = rng(seed);
  const pts: Array<{ t: number; v: number }> = [];
  for (let t = 0; t <= DURATION_S; t += 30) {
    const m = t / 60;
    let v = peak / (1 + Math.exp(-(m - 9) / 2.2));
    if (m > lossAt)
      v *= 1 - loss * Math.min(1, (m - lossAt) / 1.5) + Math.max(0, (m - lossAt - 2) * 0.06);
    pts.push({ t, v: Math.max(0, Math.round(v * (0.94 + r() * 0.12))) });
  }
  return pts;
}

export const PLAYERS = ["Ardent_Wolf", "Kestrel", "Mira.vx", "Tobias-74"];

export function armySeries(): TimeSeries[] {
  return [
    { id: "p1", name: PLAYERS[0], color: "team-blue", points: army(5, 128, 15, 0.42) },
    { id: "p2", name: PLAYERS[1], color: "viz-6", points: army(9, 96, 14.5, 0.3) },
    { id: "p3", name: PLAYERS[2], color: "team-red", points: army(13, 141, 15.2, 0.58) },
    { id: "p4", name: PLAYERS[3], color: "viz-2", points: army(17, 84, 13.8, 0.25) },
  ];
}

export const AGE_MARKERS = [
  { t: 6 * 60 + 12, n: 2 },
  { t: 13 * 60 + 40, n: 3 },
];

export const UNIT_COUNTS: Array<{ id: string; value: number }> = [
  { id: "spearmen", value: 84 },
  { id: "archers", value: 61 },
  { id: "workers", value: 47 },
  { id: "cavalry", value: 33 },
  { id: "swordsmen", value: 28 },
  { id: "crossbowmen", value: 19 },
  { id: "catapults", value: 9 },
  { id: "scouts", value: 6 },
  { id: "pikemen", value: 5 },
  { id: "ships", value: 3 },
];

export const BUILDING_COUNTS: Array<{ id: string; value: number }> = [
  { id: "houses", value: 18 },
  { id: "farms", value: 14 },
  { id: "barracks", value: 5 },
  { id: "towers", value: 7 },
  { id: "walls", value: 22 },
  { id: "workshops", value: 2 },
];

export const RADAR = {
  axes: ["economy", "production", "combat", "construction", "technology"] as const,
  me: [88, 72, 64, 41, 79],
  opponent: [61, 84, 77, 58, null],
  matchAverage: [55, 60, 52, 50, 57],
};

/** Recherches : [id, âge, début s, fin s] ; fin = début ⇒ jalon. */
export const RESEARCH: Array<[string, number, number, number]> = [
  ["agriculture", 1, 35, 115],
  ["bronze", 1, 120, 230],
  ["masonry", 1, 240, 330],
  ["age2", 1, 372, 372],
  ["archery", 2, 390, 480],
  ["smelting", 2, 500, 640],
  ["horses", 2, 650, 735],
  ["age3", 2, 820, 820],
  ["fortification", 3, 840, 960],
  ["engineering", 3, 980, 1110],
  ["siege", 3, 1120, 1260],
  ["steel", 3, 1270, 1430],
];

export const SPARKS = {
  rate: [210, 260, 305, 340, 395, 430, 470, 455, 510, 560, 590, 640],
  kills: [0, 2, 3, 9, 14, 15, 22, 41, 66, 71, 80, 88],
  kd: [0, 1, 1.5, 1.8, 1.4, 1.2, 1.6, 1.9, 2.1, 1.7, 1.8, 1.85],
  army: [8, 21, 39, 62, 88, 104, 121, 128, 74, 69, 81, 95],
};

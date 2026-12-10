/** Totaux de carrière du profil joueur — partie PURE (types, modèle de vue,
 *  formats), importable côté client. Lecture D1 : lib/player-career-totals.ts.
 *  Définitions et couverture : voir l'en-tête de ce dernier. */
import { LOCALE_TAG, type LocaleKey } from "@/lib/intl-cache";

/** Ligne brute de l'agrégat SQL (une seule ligne par joueur). */
export interface CareerTotalsRaw {
  games: number | null;
  kills: number | null;
  /** Parties où le replay porte la matrice tués/perdus (k > 0 ou l > 0). */
  k_games?: number | null;
  res_games: number | null;
  res_food: number | null;
  res_wood: number | null;
  res_iron: number | null;
  rs_games: number | null;
  researches: number | null;
  built_games: number | null;
  units_built: number | null;
  buildings_built: number | null;
  ke_games: number | null;
  enemy_units_killed: number | null;
  kb_games: number | null;
  buildings_destroyed: number | null;
  el_games: number | null;
  eliminations_x100: number | null;
}

/** Une métrique : total sur les `games` parties mesurées (0 = jamais
 *  mesurée → la vue affiche « — », jamais « 0 »). */
export interface CareerMetricTotal {
  value: number;
  games: number;
}

export interface CareerTotals {
  /** Parties du registre (toutes). */
  games: number;
  resources: CareerMetricTotal & { food: number; wood: number; iron: number };
  researches: CareerMetricTotal;
  unitsBuilt: CareerMetricTotal & { buildings: number };
  /** Décompte du jeu (k), sur les parties dont le replay détaille les tués. */
  unitsKilled: CareerMetricTotal;
  /** Dont troupes ennemies (ke), sur les parties où la donnée existe. */
  enemyUnitsKilled: CareerMetricTotal;
  buildingsDestroyed: CareerMetricTotal;
  /** Crédits d'élimination (décimal, somme des parts). */
  eliminations: CareerMetricTotal;
}

/** Entier ≥ 0 sûr (NULL, NaN, négatif → 0). */
const n0 = (v: number | null | undefined): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

/** Modèle de vue depuis la ligne d'agrégat (pure, testée). */
export function buildCareerTotals(raw: CareerTotalsRaw | null): CareerTotals {
  const r = raw ?? ({} as Partial<CareerTotalsRaw>);
  const games = n0(r.games);
  const resGames = n0(r.res_games);
  const food = n0(r.res_food);
  const wood = n0(r.res_wood);
  const iron = n0(r.res_iron);
  return {
    games,
    resources: { value: food + wood + iron, games: resGames, food, wood, iron },
    researches: { value: n0(r.researches), games: n0(r.rs_games) },
    unitsBuilt: {
      value: n0(r.units_built),
      games: n0(r.built_games),
      buildings: n0(r.buildings_built),
    },
    unitsKilled: { value: n0(r.kills), games: n0(r.k_games) },
    enemyUnitsKilled: { value: n0(r.enemy_units_killed), games: n0(r.ke_games) },
    buildingsDestroyed: { value: n0(r.buildings_destroyed), games: n0(r.kb_games) },
    eliminations: { value: n0(r.eliminations_x100) / 100, games: n0(r.el_games) },
  };
}

/** Seuil d'affichage d'un total (10/12/2026) : part MINIMALE des parties
 *  du joueur où la métrique est mesurée. En dessous, un total brut serait
 *  trompeur (incident : « Troupes créées 197 » mesuré sur 1 partie sur 140)
 *  — la vue affiche alors « donnée trop rare : mesurée sur N/M parties ».
 *  Aucune extrapolation : au-dessus du seuil, total mesuré + couverture. */
export const CAREER_COVERAGE_MIN = 0.5;

/** État d'affichage d'une métrique :
 *  - none : jamais mesurée (« — » + message « non mesuré ») ;
 *  - rare : mesurée sur moins de CAREER_COVERAGE_MIN des parties (pas de
 *    total, état clair N/M) ;
 *  - partial : total + « sur N parties sur M » ;
 *  - full : total, toutes les parties mesurées. */
export type CareerCoverageState = "none" | "rare" | "partial" | "full";

/** État de couverture d'une métrique (pure, testée). `totalGames` ≤ 0 ou
 *  métrique non mesurée → none ; couverture > total (incohérence) → full. */
export function careerCoverageState(
  metric: Pick<CareerMetricTotal, "games">,
  totalGames: number,
  min: number = CAREER_COVERAGE_MIN,
): CareerCoverageState {
  const games = n0(metric.games);
  const total = n0(totalGames);
  if (games === 0 || total === 0) return "none";
  if (games >= total) return "full";
  return games / total < min ? "rare" : "partial";
}

/** Un total chiffré est-il affichable (couverture suffisante) ? */
export function careerTotalShown(state: CareerCoverageState): boolean {
  return state === "partial" || state === "full";
}

/** Parts food/wood/iron en % entiers dont la somme fait exactement 100
 *  (méthode du plus fort reste) — barre empilée de la vue. Total nul →
 *  [0, 0, 0]. */
export function resourceShares(food: number, wood: number, iron: number): [number, number, number] {
  const values = [n0(food), n0(wood), n0(iron)];
  const total = values[0] + values[1] + values[2];
  if (total <= 0) return [0, 0, 0];
  const exact = values.map((v) => (v * 100) / total);
  const floors = exact.map(Math.floor);
  let rest = 100 - floors.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => [v - floors[i], i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return [floors[0], floors[1], floors[2]];
}

const compactCache = new Map<LocaleKey, Intl.NumberFormat>();
const intCache = new Map<LocaleKey, Intl.NumberFormat>();

/** Nombre lisible : exact sous 10 000 (« 9 876 »), compact au-delà
 *  (« 153,3 k », « 1,2 M », zh « 15万 ») — Intl, une instance par locale.
 *  La valeur exacte reste exposée par la vue (title + texte lecteur
 *  d'écran). */
export function compactCount(n: number, locale: LocaleKey): string {
  const v = Number.isFinite(n) ? n : 0;
  if (Math.abs(v) < 10_000) {
    let f = intCache.get(locale);
    if (!f) {
      f = new Intl.NumberFormat(LOCALE_TAG[locale], { maximumFractionDigits: 0 });
      intCache.set(locale, f);
    }
    return f.format(Math.round(v));
  }
  let f = compactCache.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE_TAG[locale], {
      notation: "compact",
      compactDisplay: "short",
      maximumFractionDigits: 1,
    });
    compactCache.set(locale, f);
  }
  return f.format(v);
}

/** Crédits d'élimination : une décimale tant que le total est fractionnaire
 *  et < 100 (« 3,4 »), entier sinon. */
export function eliminationsLabel(value: number, locale: LocaleKey): string {
  const v = Number.isFinite(value) && value > 0 ? value : 0;
  const rounded = Math.round(v * 10) / 10;
  if (rounded >= 100 || Number.isInteger(rounded)) return compactCount(Math.round(v), locale);
  return new Intl.NumberFormat(LOCALE_TAG[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rounded);
}

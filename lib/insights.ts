/** Agrégats « référence » P0 (19/12/2026, spéc 20261219-1728 §5) — module
 *  PUR (aucune E/S), partagé serveur / tests :
 *   - âges du jeu et première atteinte par âge (age_reach du registre) ;
 *   - meilleurs temps par âge d'un joueur (profil, P0-4) ;
 *   - géométrie SVG sans hooks de la courbe « Points cette saison » (P0-2) ;
 *   - coéquipiers « même équipe » (P0-3) ;
 *   - impact moyen / MMR du classement (P0-1) ;
 *   - agrégats de saison : médianes d'atteinte des âges top performers vs
 *     tous, top 10 par impact, records d'âge, pays les plus choisis (P0-5).
 *
 *  Règle « zéro casse » : une donnée absente (digest ancien sans age_reach,
 *  impact jamais mesuré, MMR nul) donne null / une liste vide, JAMAIS un 0
 *  inventé ; le rendu affiche alors « — » ou un message documenté. */
import { localizedNationLabel, unitsIndex } from "@/lib/units";
import type { Locale } from "@/lib/i18n";

/* ------------------------------------------------------------------ */
/* Âges                                                                */
/* ------------------------------------------------------------------ */

export const AGE_KEYS = ["bronze", "iron", "earlyMed", "lateMed", "ir1", "ir2"] as const;
export type AgeKey = (typeof AGE_KEYS)[number];

/** Recherches de transition d'âge (researchTypeAgeTransition,
 *  lib/researches-index.json) regroupées par âge atteint — toutes variantes
 *  de nation confondues. Mêmes ensembles que le recoupement avec la
 *  référence (scripts/medians.py du rapport 20261219-1728), + 66 (IR1 via
 *  3/ee/townhall, présent à l'index, absent du script). Les merveilles
 *  (researchTypeWonderTransition) ne sont pas dans age_reach. */
export const AGE_RESEARCH_IDS: Readonly<Record<AgeKey, readonly number[]>> = {
  bronze: [3, 4, 90, 91],
  iron: [1, 2],
  earlyMed: [5, 6, 7, 8],
  lateMed: [9, 15, 16, 17],
  ir1: [59, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73],
  ir2: [93, 114, 115, 116, 118, 121, 125, 126, 131, 135, 136, 145, 146],
};

const AGE_BY_RESEARCH = new Map<number, AgeKey>(
  AGE_KEYS.flatMap((age) => AGE_RESEARCH_IDS[age].map((id) => [id, age] as const)),
);

export const ageOfResearch = (id: number): AgeKey | null => AGE_BY_RESEARCH.get(id) ?? null;

/** Paires [idRecherche, ms] valides d'une colonne age_reach (JSON sale → []). */
export function parseAgeReach(raw: string | null | undefined): Array<[number, number]> {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: Array<[number, number]> = [];
  for (const entry of parsed) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const [id, ms] = entry;
    if (typeof id !== "number" || typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) continue;
    out.push([id, ms]);
  }
  return out;
}

/** Première atteinte (ms) de chaque âge pour une ligne joueur-partie. */
export function firstReachByAge(raw: string | null | undefined): Partial<Record<AgeKey, number>> {
  const out: Partial<Record<AgeKey, number>> = {};
  for (const [id, ms] of parseAgeReach(raw)) {
    const age = ageOfResearch(id);
    if (!age) continue;
    const prev = out[age];
    if (prev === undefined || ms < prev) out[age] = ms;
  }
  return out;
}

/** Chrono « m:ss » TRONQUÉ (un record de 19:48,95 s'affiche 19:48, comme
 *  la référence ; jamais arrondi au-dessus). Minutes non bornées (IR2 > 60). */
export function clockMs(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* P0-4 — meilleurs temps par âge d'un joueur                          */
/* ------------------------------------------------------------------ */

export interface AgeReachRow {
  code: string;
  started_at: string;
  age_reach: string | null;
}

export interface AgeBest {
  age: AgeKey;
  ms: number;
  code: string;
  at: string;
}

/** Une ligne par âge ATTEINT (ordre des âges) : min sur toutes les variantes
 *  de nation et toutes les parties. Égalité → la partie la plus ancienne
 *  (le record a été établi en premier). Âge jamais atteint → absent. */
export function fastestByAge(rows: ReadonlyArray<AgeReachRow>): AgeBest[] {
  const best = new Map<AgeKey, AgeBest>();
  for (const r of rows) {
    const first = firstReachByAge(r.age_reach);
    for (const age of AGE_KEYS) {
      const ms = first[age];
      if (ms === undefined) continue;
      const prev = best.get(age);
      if (!prev || ms < prev.ms || (ms === prev.ms && r.started_at < prev.at))
        best.set(age, { age, ms, code: r.code, at: r.started_at });
    }
  }
  return AGE_KEYS.flatMap((age) => {
    const b = best.get(age);
    return b ? [b] : [];
  });
}

/* ------------------------------------------------------------------ */
/* P0-2 — géométrie de la courbe cumulative (sans hooks, viewBox fixe) */
/* ------------------------------------------------------------------ */

export interface CurveStep {
  code: string;
  at: string;
  cumulative: number;
}

export interface CurveGeometry {
  width: number;
  height: number;
  /** Rectangle de tracé. */
  plot: { left: number; right: number; top: number; bottom: number };
  points: Array<{ x: number; y: number; cumulative: number; code: string; at: string; index: number }>;
  /** Polyligne (« x,y x,y … »). */
  line: string;
  /** Polygone d'aire sous la courbe (fermé sur l'axe 0). */
  area: string;
  yTicks: Array<{ value: number; y: number }>;
  /** Indices des points étiquetés en abscisse (premier, dernier, ~4 entre). */
  xTickIndices: number[];
  maxY: number;
}

/** Pas « rond » 1/2/5 × 10^k au-dessus de `raw` (axe Y lisible). */
export function niceMax(raw: number): number {
  const v = Math.max(1, raw);
  const pow = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map((k) => k * pow).find((n) => n >= v) ?? 10 * pow;
}

/** Géométrie pure (modèle Sparkline) : mêmes entrées → même SVG serveur.
 *  Points cumulés négatifs impossibles (points ≥ 0) ; bornés à 0 par sûreté. */
export function pointsCurveGeometry(
  steps: ReadonlyArray<CurveStep>,
  opts: { width?: number; height?: number } = {},
): CurveGeometry {
  const width = opts.width ?? 640;
  const height = opts.height ?? 220;
  const plot = { left: 44, right: width - 12, top: 14, bottom: height - 28 };
  const maxY = niceMax(Math.max(10, ...steps.map((s) => s.cumulative)));
  const n = steps.length;
  const x = (i: number) =>
    n <= 1 ? (plot.left + plot.right) / 2 : plot.left + (i / (n - 1)) * (plot.right - plot.left);
  const y = (v: number) => plot.top + (1 - Math.max(0, v) / maxY) * (plot.bottom - plot.top);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const points = steps.map((s, i) => ({
    x: r1(x(i)),
    y: r1(y(s.cumulative)),
    cumulative: s.cumulative,
    code: s.code,
    at: s.at,
    index: i,
  }));
  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const base = r1(y(0));
  const area =
    points.length > 0
      ? `${points[0].x},${base} ${line} ${points[points.length - 1].x},${base}`
      : "";
  const yTicks = [0, maxY / 2, maxY].map((value) => ({ value, y: r1(y(value)) }));
  const every = Math.max(1, Math.ceil(n / 5));
  const xTickIndices = n === 0 ? [] : [...new Set([...Array.from({ length: n }, (_, i) => i).filter((i) => i % every === 0), n - 1])];
  return { width, height, plot, points, line, area, yTicks, xTickIndices, maxY };
}

/* ------------------------------------------------------------------ */
/* P0-3 — coéquipiers (même équipe)                                    */
/* ------------------------------------------------------------------ */

export interface Teammate {
  name: string;
  games: number;
  wins: number;
  winRate: number;
}

/** Seuil « coéquipier récurrent » : au moins 2 parties ensemble. */
export const TEAMMATE_MIN_GAMES = 2;
export const TEAMMATES_LIMIT = 10;

/** Requête : équipe déduite du camp (même code, même `won`) — exact sur les
 *  parties à 2 camps (98,3 % des groupes), approximé sur les lobbies à plus
 *  de 2 équipes (mention de méthode affichée). Bornée par l'index
 *  (player_name, started_at) puis la PK (code, player_name). `season` NULL
 *  = carrière. */
export const TEAMMATES_SQL = `SELECT o.player_name AS player_name, COUNT(*) AS games, SUM(o.won) AS wins
FROM replay_player_games me JOIN replay_player_games o
  ON o.code = me.code AND o.won = me.won AND o.player_name <> me.player_name
WHERE me.player_name = ? AND (? IS NULL OR me.season = ?)
GROUP BY o.player_name
HAVING COUNT(*) >= ${TEAMMATE_MIN_GAMES}
ORDER BY games DESC, wins DESC, o.player_name
LIMIT ${TEAMMATES_LIMIT}`;

export function teammatesFromRows(
  rows: ReadonlyArray<{ player_name: string; games: number; wins: number }>,
): Teammate[] {
  return rows
    .map((r) => ({ name: r.player_name, games: Number(r.games) || 0, wins: Number(r.wins) || 0 }))
    .filter((r) => r.name && r.games >= TEAMMATE_MIN_GAMES)
    .sort((a, b) => b.games - a.games || b.wins - a.wins || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, TEAMMATES_LIMIT)
    .map((r) => ({ ...r, winRate: r.games > 0 ? r.wins / r.games : 0 }));
}

/* ------------------------------------------------------------------ */
/* P0-1 — impact moyen et MMR du classement                            */
/* ------------------------------------------------------------------ */

export interface LadderMetric {
  /** Impact moyen (%, 1 décimale) ; null = jamais mesuré (digests anciens). */
  impactAvg: number | null;
  /** Dernier MMR non nul de la saison/catégorie ; null = inconnu. */
  mmr: number | null;
}

/** Lot unique par page (pas de N+1) : AVG(impact_pct), MAX(impact_pct) et
 *  dernier MMR non nul de la saison, filtrés par catégorie (« big ») ou
 *  taille d'équipe (solo / duo) — index (player_name, season). Paramètres,
 *  dans l'ordre : saison, filtre, …pseudos, saison, filtre. */
export function ladderMetricsSql(filter: "category" | "team_size", names: number): string {
  const f = (alias: string) => `${alias}.${filter} = ?`;
  return `SELECT g.player_name AS player_name, AVG(g.impact_pct) AS impact_avg, MAX(g.impact_pct) AS impact_max,
  (SELECT m.mmr FROM replay_player_games m WHERE m.player_name = g.player_name AND m.season = ? AND ${f(
    "m",
  )} AND m.mmr > 0 ORDER BY m.started_at DESC LIMIT 1) AS mmr
FROM replay_player_games g
WHERE g.player_name IN (${Array.from({ length: Math.max(1, names) }, () => "?").join(",")}) AND g.season = ? AND ${f("g")}
GROUP BY g.player_name`;
}

export function ladderMetricsFromRows(
  rows: ReadonlyArray<{ player_name: string; impact_avg: number | null; impact_max: number | null; mmr: number | null }>,
): Record<string, LadderMetric> {
  const out: Record<string, LadderMetric> = {};
  for (const r of rows) {
    const avg = r.impact_avg === null ? NaN : Number(r.impact_avg);
    const measured = Number(r.impact_max) > 0 && Number.isFinite(avg);
    const mmr = Number(r.mmr);
    out[r.player_name] = {
      impactAvg: measured ? Math.round(avg * 10) / 10 : null,
      mmr: Number.isFinite(mmr) && mmr > 0 ? Math.round(mmr) : null,
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* P0-5 — agrégats de saison                                           */
/* ------------------------------------------------------------------ */

export interface SeasonGameRow {
  code: string;
  player_name: string;
  won: number;
  impact_pct: number;
  age_reach: string | null;
  last_nation: number | null;
  started_at: string;
}

/** Population de référence de /season-statistics : parties matchmaking
 *  (TeamMatch) en grandes équipes de la saison — index de saison de
 *  replay_results puis PK (code, player_name) du registre, jamais de scan. */
export const SEASON_INSIGHTS_SQL = `SELECT g.code AS code, g.player_name AS player_name, g.won AS won, g.impact_pct AS impact_pct,
  g.age_reach AS age_reach, g.last_nation AS last_nation, g.started_at AS started_at
FROM replay_results r JOIN replay_player_games g ON g.code = r.code
WHERE r.season = ? AND r.mode_key = 'replayMatchTypeTeamMatch' AND g.category = 'big'`;

export const TOP_IMPACT_MIN_GAMES = 10;
export const TOP_IMPACT_LIMIT = 10;
export const COUNTRIES_LIMIT = 12;
/** Premier id de nation « pays » (ère industrielle) — 8 = IR générique. */
export const FIRST_COUNTRY_ID = 9;

/** Médiane (moyenne des deux valeurs centrales si n pair) ; null si vide. */
export function median(values: ReadonlyArray<number>): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Top performer = meilleur impact_pct de son équipe (code, camp `won`) —
 *  définition de la référence (2 joueurs sur 16 en 8v8). Égalité : le pseudo
 *  le plus petit (ordre stable, un seul top performer par équipe). */
export function topPerformerKeys(rows: ReadonlyArray<Pick<SeasonGameRow, "code" | "won" | "player_name" | "impact_pct">>): Set<string> {
  const best = new Map<string, { name: string; impact: number }>();
  for (const r of rows) {
    const team = `${r.code}\u0000${r.won}`;
    const prev = best.get(team);
    const impact = Number(r.impact_pct) || 0;
    if (!prev || impact > prev.impact || (impact === prev.impact && r.player_name < prev.name))
      best.set(team, { name: r.player_name, impact });
  }
  const out = new Set<string>();
  for (const [team, b] of best) out.add(`${team.split("\u0000")[0]}\u0000${b.name}`);
  return out;
}

export interface AgeMedian {
  age: AgeKey;
  all: { n: number; ms: number | null };
  top: { n: number; ms: number | null };
}

export interface ImpactLeader {
  name: string;
  impactAvg: number;
  games: number;
  winRate: number;
}

export interface AgeRecord {
  age: AgeKey;
  ms: number;
  name: string;
  code: string;
  at: string;
}

export interface CountryPick {
  nationId: number;
  picks: number;
  topPicks: number;
  topShare: number;
}

export interface SeasonInsights {
  /** Parties distinctes de la population (TeamMatch, grandes équipes). */
  games: number;
  playerGames: number;
  /** Lignes joueur-partie portant au moins un temps d'âge. */
  measuredPlayerGames: number;
  medians: AgeMedian[];
  topImpact: ImpactLeader[];
  records: AgeRecord[];
  countries: CountryPick[];
}

/** Agrégats d'une saison à partir de la population TeamMatch / big. */
export function computeSeasonInsights(rows: ReadonlyArray<SeasonGameRow>): SeasonInsights {
  const top = topPerformerKeys(rows);
  const all = new Map<AgeKey, number[]>(AGE_KEYS.map((a) => [a, []]));
  const tops = new Map<AgeKey, number[]>(AGE_KEYS.map((a) => [a, []]));
  const records = new Map<AgeKey, AgeRecord>();
  const byPlayer = new Map<string, { sum: number; games: number; wins: number; measured: boolean }>();
  const picks = new Map<number, { picks: number; topPicks: number }>();
  const codes = new Set<string>();
  let measured = 0;
  for (const r of rows) {
    codes.add(r.code);
    const isTop = top.has(`${r.code}\u0000${r.player_name}`);
    const first = firstReachByAge(r.age_reach);
    let any = false;
    for (const age of AGE_KEYS) {
      const ms = first[age];
      if (ms === undefined) continue;
      any = true;
      all.get(age)!.push(ms);
      if (isTop) tops.get(age)!.push(ms);
      const prev = records.get(age);
      if (!prev || ms < prev.ms || (ms === prev.ms && r.started_at < prev.at))
        records.set(age, { age, ms, name: r.player_name, code: r.code, at: r.started_at });
    }
    if (any) measured += 1;
    const impact = Number(r.impact_pct) || 0;
    const p = byPlayer.get(r.player_name) ?? { sum: 0, games: 0, wins: 0, measured: false };
    p.sum += impact;
    p.games += 1;
    p.wins += r.won === 1 ? 1 : 0;
    if (impact > 0) p.measured = true;
    byPlayer.set(r.player_name, p);
    if (typeof r.last_nation === "number" && r.last_nation >= FIRST_COUNTRY_ID) {
      const c = picks.get(r.last_nation) ?? { picks: 0, topPicks: 0 };
      c.picks += 1;
      if (isTop) c.topPicks += 1;
      picks.set(r.last_nation, c);
    }
  }
  const medians: AgeMedian[] = AGE_KEYS.map((age) => ({
    age,
    all: { n: all.get(age)!.length, ms: median(all.get(age)!) },
    top: { n: tops.get(age)!.length, ms: median(tops.get(age)!) },
  }));
  const topImpact = [...byPlayer.entries()]
    .filter(([, p]) => p.games >= TOP_IMPACT_MIN_GAMES && p.measured)
    .map(([name, p]) => ({
      name,
      impactAvg: Math.round((p.sum / p.games) * 10) / 10,
      games: p.games,
      winRate: p.wins / p.games,
    }))
    .sort(
      (a, b) =>
        b.impactAvg - a.impactAvg || b.games - a.games || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    )
    .slice(0, TOP_IMPACT_LIMIT);
  const countries = [...picks.entries()]
    .map(([nationId, c]) => ({
      nationId,
      picks: c.picks,
      topPicks: c.topPicks,
      topShare: c.picks > 0 ? c.topPicks / c.picks : 0,
    }))
    .sort((a, b) => b.picks - a.picks || a.nationId - b.nationId)
    .slice(0, COUNTRIES_LIMIT);
  return {
    games: codes.size,
    playerGames: rows.length,
    measuredPlayerGames: measured,
    medians,
    topImpact,
    records: AGE_KEYS.flatMap((age) => {
      const r = records.get(age);
      return r ? [r] : [];
    }),
    countries,
  };
}

/** Id de nation 20 = ITALIE : la recherche 146 (IR2) est produite par
 *  `4/it/townhall` (lib/researches-index.json) et lib/replay/age-nation.ts
 *  mappe 146/71 → 20 ; l'index des unités libelle 20 « Other » et 21
 *  « Italy » (jamais produit par le jeu). Libellé corrigé ICI seulement
 *  (bloc pays de /season-statistics) — correction globale = P2-6. */
const COUNTRY_LABEL_ALIAS: Readonly<Record<number, number>> = { 20: 21 };

export function countryLabel(nationId: number, locale: Locale): string {
  const id = COUNTRY_LABEL_ALIAS[nationId] ?? nationId;
  return localizedNationLabel(unitsIndex, id, locale) ?? String(nationId);
}

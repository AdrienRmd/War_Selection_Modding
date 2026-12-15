/** Moyennes par joueur et par partie d'une saison (page /stats, 11/12/2026)
 *  — partie PURE (types, requêtes SQL, modèle de vue), importable côté
 *  client. Lecture D1 : lib/season-averages-server.ts.
 *
 *  « Ce que fait un joueur en moyenne dans une partie » : chaque ligne de
 *  replay_player_games est UNE participation (un joueur × une partie). La
 *  moyenne d'une métrique = AVG(colonne) sur la saison (et le mode), où
 *  SQLite ignore les NULL : une partie dont le replay ne mesurait pas la
 *  donnée (digest v3, migration 0023) n'entre ni au numérateur ni au
 *  dénominateur. La couverture (participations mesurées / total) est
 *  exposée pour chaque métrique — jamais d'extrapolation, jamais de 0
 *  inventé.
 *
 *  Cas particuliers :
 *  - kills : colonne NOT NULL (0 par défaut) ; comme les totaux de carrière
 *    (lib/player-career-totals.ts), une participation n'est « mesurée » que
 *    si le replay porte la matrice tués/perdus (kills > 0 OU units_lost > 0) ;
 *  - éliminations : crédits ×100 en base → /100 ;
 *  - durée : moyenne PAR PARTIE (une valeur par code, durée > 0), pas par
 *    participation — sinon les grosses parties pèseraient davantage. */

export type StatsCategory = "all" | "big" | "solo";
export const STATS_CATEGORIES: readonly StatsCategory[] = ["all", "big", "solo"];

export const isStatsCategory = (v: unknown): v is StatsCategory =>
  v === "all" || v === "big" || v === "solo";

/** Compteur annuel des départs avant la fin (page /stats, 15/12/2026) :
 *  le MÊME total que la 5e carte « Départs avant la fin » de l'accueil —
 *  SUM(left_game) sur les participations démarrées depuis le 1er janvier
 *  UTC, fenêtre qui bascule toute seule chaque 1er janvier (aucun cron,
 *  aucun reset). Indépendant du mois et du mode filtrés sur /stats. */
export interface LeftGamesYear {
  /** SUM(left_game) depuis le 1er janvier. */
  total: number;
  /** Participations de l'année (dénominateur de la part). */
  participations: number;
  /** total / participations, 0..1. */
  pct: number;
}

/** Saison demandée si connue, sinon la plus récente (repli de /players). */
export function pickSeason(seasons: readonly string[], requested: string | undefined): string {
  return requested && seasons.includes(requested) ? requested : seasons[0];
}

/** Métriques affichées, dans l'ordre de la page. */
export const AVERAGE_METRICS = [
  "unitsBuilt",
  "buildingsBuilt",
  "researches",
  "enemyUnitsKilled",
  "buildingsDestroyed",
  "kills",
  "eliminations",
  "leftGame",
  "resFood",
  "resWood",
  "resIron",
  "duration",
] as const;
export type AverageMetricKey = (typeof AVERAGE_METRICS)[number];

/** Groupes de cartes (ordre d'affichage). */
export const METRIC_GROUPS: ReadonlyArray<{
  key: "army" | "economy" | "match";
  metrics: readonly AverageMetricKey[];
}> = [
  { key: "army", metrics: ["unitsBuilt", "enemyUnitsKilled", "kills", "eliminations", "leftGame", "buildingsDestroyed"] },
  { key: "economy", metrics: ["buildingsBuilt", "researches", "resFood", "resWood", "resIron"] },
  { key: "match", metrics: ["duration"] },
];

/** Colonnes NULL-safe (AVG ignore les NULL, COUNT(col) = parties mesurées). */
const NULLABLE: ReadonlyArray<[AverageMetricKey, string]> = [
  ["unitsBuilt", "units_built"],
  ["buildingsBuilt", "buildings_built"],
  ["researches", "researches"],
  ["enemyUnitsKilled", "enemy_units_killed"],
  ["buildingsDestroyed", "buildings_destroyed"],
  ["eliminations", "eliminations_x100"],
  ["leftGame", "left_game"],
  ["resFood", "res_food"],
  ["resWood", "res_wood"],
  ["resIron", "res_iron"],
];;

const where = (category: StatsCategory) =>
  category === "all" ? "WHERE season = ?" : "WHERE season = ? AND category = ?";

/** Paramètres liés des deux requêtes (saison, puis mode si filtré). */
export const averagesBindings = (season: string, category: StatsCategory): string[] =>
  category === "all" ? [season] : [season, category];

/** Agrégat par participation — UNE ligne, tout calculé en SQL. */
export function participationAveragesSql(category: StatsCategory): string {
  const cols = NULLABLE.map(([k, c]) => `AVG(${c}) AS ${k}_avg, COUNT(${c}) AS ${k}_n`).join(",\n  ");
  return `SELECT
  COUNT(*) AS rows_n,
  COUNT(DISTINCT code) AS matches,
  COUNT(DISTINCT player_name) AS players,
  ${cols},
  AVG(CASE WHEN kills > 0 OR units_lost > 0 THEN kills END) AS kills_avg,
  SUM(CASE WHEN kills > 0 OR units_lost > 0 THEN 1 ELSE 0 END) AS kills_n
FROM replay_player_games ${where(category)}`;
}

/** Durée moyenne PAR PARTIE (une valeur par code ; 0 = inconnue, exclue). */
export function matchDurationSql(category: StatsCategory): string {
  return `SELECT AVG(d) AS duration_avg, COUNT(*) AS duration_n FROM (
  SELECT MAX(duration_s) AS d FROM replay_player_games ${where(category)} GROUP BY code
) WHERE d > 0`;
}

/** Ligne brute d'un agrégat SQL ; tout peut être NULL. */
export type AveragesRaw = Partial<Record<string, number | null>>;

/** Compteur annuel des départs : lecture bornée au 1er janvier UTC
 *  (paramètre lié = borne ISO, même garde que lib/home-live.ts), une
 *  seule ligne d'agrégat. */
export function leftGamesYearSql(): string {
  return `SELECT COALESCE(SUM(left_game), 0) AS left_games, COUNT(*) AS games
FROM replay_player_games WHERE started_at >= ?`;
}

/** Échantillon minimal (parties mesurées) pour publier une moyenne : en
 *  dessous, la vue affiche « trop peu de données » au lieu d'un chiffre
 *  bruité tiré de 2 ou 3 replays. */
export const AVERAGE_MIN_SAMPLE = 10;

/** État d'une métrique : none = jamais mesurée ; few = échantillon
 *  < AVERAGE_MIN_SAMPLE ; ok = moyenne publiée (+ couverture). */
export type AverageState = "none" | "few" | "ok";

export interface MetricAverage {
  key: AverageMetricKey;
  /** Moyenne par joueur et par partie (durée : secondes par partie) ; null
   *  si non publiable (state ≠ ok). */
  value: number | null;
  /** Participations (durée : parties) où la métrique est mesurée. */
  measured: number;
  /** Base de la couverture (participations ou parties). */
  total: number;
  /** measured / total, 0..1 (0 si total = 0). */
  coverage: number;
  state: AverageState;
}

export interface SeasonAverages {
  season: string;
  category: StatsCategory;
  /** Participations (lignes joueur × partie). */
  participations: number;
  /** Parties distinctes. */
  matches: number;
  /** Joueurs distincts. */
  players: number;
  metrics: MetricAverage[];
  /** Compteur annuel des départs avant la fin (null = année vide ou
   *  lecture absente : la note n'est pas affichée). */
  leftGamesYear: LeftGamesYear | null;
}

/** Entier ≥ 0 sûr (NULL, NaN, négatif → 0). */
const n0 = (v: number | null | undefined): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

const finite = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** État d'une métrique (pure, testée). */
export function averageState(measured: number, min: number = AVERAGE_MIN_SAMPLE): AverageState {
  if (measured <= 0) return "none";
  return measured < min ? "few" : "ok";
}

function metric(
  key: AverageMetricKey,
  avg: number | null | undefined,
  measuredRaw: number | null | undefined,
  totalRaw: number,
  scale = 1,
): MetricAverage {
  const total = n0(totalRaw);
  // Incohérence (mesurées > total) → bornée au total.
  const measured = Math.min(n0(measuredRaw), total);
  const raw = finite(avg);
  const state = raw === null ? "none" : averageState(measured);
  return {
    key,
    value: state === "ok" && raw !== null ? raw / scale : null,
    measured,
    total,
    coverage: total > 0 ? measured / total : 0,
    state,
  };
}

/** Modèle de vue depuis les lignes d'agrégat (pure, testée). Le 5e
 *  paramètre (optionnel, mission 15/12) alimente le compteur annuel des
 *  départs : lignes `{left_games, games}` de leftGamesYearSql. */
export function buildSeasonAverages(
  season: string,
  category: StatsCategory,
  participation: AveragesRaw | null,
  duration: AveragesRaw | null,
  leftYear?: AveragesRaw | null,
): SeasonAverages {
  const p = participation ?? {};
  const d = duration ?? {};
  const rows = n0(p.rows_n);
  const matches = n0(p.matches);
  const byKey = new Map<AverageMetricKey, MetricAverage>();
  for (const [key] of NULLABLE)
    byKey.set(key, metric(key, p[`${key}_avg`], p[`${key}_n`], rows, key === "eliminations" ? 100 : 1));
  byKey.set("kills", metric("kills", p.kills_avg, p.kills_n, rows));
  byKey.set("duration", metric("duration", d.duration_avg, d.duration_n, matches));
  // Compteur annuel des départs (défensif, même règle que metric) :
  // année vide → null (rien à afficher) ; incohérence (départs >
  // participations) → total borné au dénominateur.
  const yearGames = n0(leftYear?.games);
  const yearTotal = Math.min(n0(leftYear?.left_games), yearGames);
  const leftGamesYear = yearGames > 0 ? { total: yearTotal, participations: yearGames, pct: yearTotal / yearGames } : null;
  return {
    season,
    category,
    participations: rows,
    matches,
    players: n0(p.players),
    metrics: AVERAGE_METRICS.map((k) => byKey.get(k)!),
    leftGamesYear,
  };
}

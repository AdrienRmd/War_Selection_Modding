/** Lectures D1 du classement et du profil (refonte M5a) — serveur, LECTURE
 *  SEULE. Requêtes bornées et mémoïsées par isolate :
 *   - classement complet d'un mode/saison (player_stats, ≤ ~10 k lignes
 *     légères) : 60 s, 6 entrées max — même fraîcheur que le rang toutes
 *     périodes de lib/player-profile.ts ;
 *   - faits par replay (digest parsé → note + métriques) : LRU 1 500 codes,
 *     un digest publié étant immuable à code égal (republication ⇒ même
 *     contenu ; au pire 1 h de décalage, cf. FACTS_TTL_MS).
 *  La note de forme n'est calculée QUE pour les joueurs affichés (≤ 25 par
 *  page × 8 parties) : jamais de parse d'une saison entière (25 Mo en 10/26). */
import { bindings } from "@/lib/atlas-server";
import type { ReplayCategory } from "@/lib/replay-stats";
import { ladderMetricsFromRows, ladderMetricsSql, type LadderMetric } from "@/lib/insights";

export { ladderMetricsSql };
import { rankRows, type LadderRow } from "./ladder";
import { LADDER_MODES, TEAM_SIZE_OF_MODE, isLadderMode, type LadderMode } from "./modes";
import {
  FORM_WINDOW,
  factsFromDigest,
  parseDigest,
  ratingForm,
  type GamePlayerFacts,
  type RatingForm,
} from "./ratings";
import {
  careerStandingOf,
  standingFromCounts,
  standingOf,
  type CareerStanding,
  type PointsIndex,
  type RankStanding,
} from "./tiers";

interface D1Statement {
  bind: (...values: unknown[]) => D1Statement;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
}
interface D1Like {
  prepare: (sql: string) => D1Statement;
}
const db = (): D1Like => bindings().DB as unknown as D1Like;

/** Limite de paramètres liés par requête D1 (100) — marge. */
const BIND_CHUNK = 90;

/* ------------------------------------------------------------------ */
/* Classement complet d'un mode / saison                               */
/* ------------------------------------------------------------------ */

const LADDER_TTL_MS = 60_000;
const LADDER_MAX_ENTRIES = 9;
const ladderCache = new Map<string, { at: number; rows: LadderRow[]; index: PointsIndex }>();

export function resetRankingCachesForTests(): void {
  ladderCache.clear();
  factsCache.clear();
}

export async function seasonLadder(
  season: string,
  category: ReplayCategory,
): Promise<{ rows: LadderRow[]; index: PointsIndex }> {
  const key = `${season}|${category}`;
  const hit = ladderCache.get(key);
  if (hit && Date.now() - hit.at < LADDER_TTL_MS) return hit;
  const res = await db()
    .prepare(
      "SELECT player_name, games, wins, mvps, kills, losses, points, last_played FROM player_stats WHERE season = ? AND category = ?",
    )
    .bind(season, category)
    .all<{
      player_name: string;
      games: number;
      wins: number;
      mvps: number;
      kills: number;
      losses: number;
      points: number;
      last_played: string;
    }>();
  const ranked = rankRows(res.results ?? []);
  ladderCache.delete(key);
  ladderCache.set(key, { at: Date.now(), ...ranked });
  while (ladderCache.size > LADDER_MAX_ENTRIES)
    ladderCache.delete(ladderCache.keys().next().value as string);
  return ranked;
}

/* ------------------------------------------------------------------ */
/* Modes du classement : Grandes équipes | Solo | Duo (ui-v2, 16/12)    */
/* ------------------------------------------------------------------ */

/** Modes affichés par /players. « big » lit player_stats (inchangé) ;
 *  « solo » (1 joueur par équipe) et « duo » (2 par équipe) sont agrégés
 *  à la volée depuis le registre replay_player_games, filtré par la taille
 *  d'équipe de replay_results (index season + PK code) — la catégorie
 *  stockée « solo » de player_stats regroupe team_size 1 ET 2 et reste
 *  celle du profil joueur (seasonLadder / playerStandings). */
export { LADDER_MODES, TEAM_SIZE_OF_MODE, isLadderMode, type LadderMode };

/** Agrégat par pseudo d'une taille d'équipe — mêmes colonnes que
 *  player_stats (games, wins, mvps, kills, losses, points, last_played). */
export const TEAM_SIZE_LADDER_SQL = `SELECT p.player_name AS player_name, COUNT(*) AS games, SUM(p.won) AS wins, SUM(p.mvp) AS mvps,
  SUM(p.kills) AS kills, SUM(p.units_lost) AS losses, SUM(p.points) AS points, MAX(p.started_at) AS last_played
FROM replay_results r JOIN replay_player_games p ON p.code = r.code
WHERE r.season = ? AND r.team_size = ?
GROUP BY p.player_name`;

/** Classement d'un mode affiché (big → player_stats ; solo/duo → registre). */
export async function modeLadder(
  season: string,
  mode: LadderMode,
): Promise<{ rows: LadderRow[]; index: PointsIndex }> {
  if (mode === "big") return seasonLadder(season, "big");
  const key = `${season}|ts:${mode}`;
  const hit = ladderCache.get(key);
  if (hit && Date.now() - hit.at < LADDER_TTL_MS) return hit;
  const res = await db()
    .prepare(TEAM_SIZE_LADDER_SQL)
    .bind(season, TEAM_SIZE_OF_MODE[mode])
    .all<LadderSourceRow>();
  const ranked = rankRows(
    (res.results ?? []).map((r) => ({
      player_name: r.player_name,
      games: Number(r.games) || 0,
      wins: Number(r.wins) || 0,
      mvps: Number(r.mvps) || 0,
      kills: Number(r.kills) || 0,
      losses: Number(r.losses) || 0,
      points: Number(r.points) || 0,
      last_played: r.last_played ?? "",
    })),
  );
  ladderCache.delete(key);
  ladderCache.set(key, { at: Date.now(), ...ranked });
  while (ladderCache.size > LADDER_MAX_ENTRIES)
    ladderCache.delete(ladderCache.keys().next().value as string);
  return ranked;
}

interface LadderSourceRow {
  player_name: string;
  games: number;
  wins: number;
  mvps: number;
  kills: number;
  losses: number;
  points: number;
  last_played: string | null;
}

/** Nombre de joueurs classés par mode affiché pour une saison. */
export async function categoryCounts(season: string): Promise<Record<LadderMode, number>> {
  const out: Record<LadderMode, number> = { big: 0, solo: 0, duo: 0 };
  const big = await db()
    .prepare("SELECT category, COUNT(*) AS n FROM player_stats WHERE season = ? GROUP BY category")
    .bind(season)
    .all<{ category: string; n: number }>();
  for (const r of big.results ?? []) if (r.category === "big") out.big = Number(r.n) || 0;
  const small = await db()
    .prepare(
      "SELECT r.team_size AS team_size, COUNT(DISTINCT p.player_name) AS n FROM replay_results r JOIN replay_player_games p ON p.code = r.code WHERE r.season = ? AND r.team_size IN (1, 2) GROUP BY r.team_size",
    )
    .bind(season)
    .all<{ team_size: number; n: number }>();
  for (const r of small.results ?? []) {
    if (Number(r.team_size) === 1) out.solo = Number(r.n) || 0;
    else if (Number(r.team_size) === 2) out.duo = Number(r.n) || 0;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Faits par replay (note + métriques), cache LRU                      */
/* ------------------------------------------------------------------ */

const FACTS_MAX = 1500;
const FACTS_TTL_MS = 3_600_000;
const factsCache = new Map<string, { at: number; facts: Map<string, GamePlayerFacts> }>();

async function factsByCodes(
  codes: ReadonlyArray<string>,
): Promise<Map<string, Map<string, GamePlayerFacts>>> {
  const out = new Map<string, Map<string, GamePlayerFacts>>();
  const missing: string[] = [];
  const now = Date.now();
  for (const code of new Set(codes)) {
    const hit = factsCache.get(code);
    if (hit && now - hit.at < FACTS_TTL_MS) {
      factsCache.delete(code);
      factsCache.set(code, hit);
      out.set(code, hit.facts);
    } else missing.push(code);
  }
  for (let i = 0; i < missing.length; i += BIND_CHUNK) {
    const chunk = missing.slice(i, i + BIND_CHUNK);
    const res = await db()
      .prepare(
        `SELECT code, data FROM replay_results WHERE code IN (${chunk.map(() => "?").join(",")})`,
      )
      .bind(...chunk)
      .all<{ code: string; data: string }>();
    for (const row of res.results ?? []) {
      const digest = parseDigest(row.data);
      const facts = digest ? factsFromDigest(digest) : new Map<string, GamePlayerFacts>();
      out.set(row.code, facts);
      factsCache.set(row.code, { at: now, facts });
    }
  }
  while (factsCache.size > FACTS_MAX) factsCache.delete(factsCache.keys().next().value as string);
  return out;
}

/* ------------------------------------------------------------------ */
/* Forme (note moyenne + tendance) des joueurs affichés                */
/* ------------------------------------------------------------------ */

export async function formsFor(
  season: string,
  mode: LadderMode,
  names: ReadonlyArray<string>,
): Promise<Record<string, RatingForm>> {
  const unique = [...new Set(names)].slice(0, 50);
  const result: Record<string, RatingForm> = {};
  if (unique.length === 0) return result;
  const games = new Map<string, Array<{ code: string; at: string }>>();
  for (let i = 0; i < unique.length; i += BIND_CHUNK - 2) {
    const chunk = unique.slice(i, i + BIND_CHUNK - 2);
    const res = await db()
      .prepare(
        `SELECT player_name, code, started_at FROM replay_player_games WHERE player_name IN (${chunk
          .map(() => "?")
          .join(",")}) AND season = ? AND ${
          mode === "big" ? "category = ?" : "team_size = ?"
        } ORDER BY started_at DESC`,
      )
      .bind(...chunk, season, mode === "big" ? "big" : TEAM_SIZE_OF_MODE[mode])
      .all<{ player_name: string; code: string; started_at: string }>();
    for (const r of res.results ?? []) {
      const list = games.get(r.player_name) ?? [];
      if (list.length < FORM_WINDOW) list.push({ code: r.code, at: r.started_at });
      games.set(r.player_name, list);
    }
  }
  const facts = await factsByCodes([...games.values()].flat().map((g) => g.code));
  for (const name of unique) {
    const chronological = [...(games.get(name) ?? [])].reverse();
    result[name] = ratingForm(
      chronological.map((g) => facts.get(g.code)?.get(name)?.rating ?? null),
    );
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Impact moyen + MMR des joueurs affichés (P0-1, 19/12/2026)          */
/* ------------------------------------------------------------------ */

/** Lot UNIQUE par page (pas de N+1) : AVG(impact_pct) et dernier MMR non
 *  nul de la saison et du mode, pour les seuls pseudos affichés (index
 *  (player_name, season)). Affichage seulement : l'ordre du classement
 *  (player_stats / rankRows) n'est pas touché. */
export async function ladderMetrics(
  season: string,
  mode: LadderMode,
  names: ReadonlyArray<string>,
): Promise<Record<string, LadderMetric>> {
  const unique = [...new Set(names)].slice(0, 60);
  const out: Record<string, LadderMetric> = {};
  if (unique.length === 0) return out;
  const filterValue = mode === "big" ? "big" : TEAM_SIZE_OF_MODE[mode];
  try {
    for (let i = 0; i < unique.length; i += BIND_CHUNK - 4) {
      const chunk = unique.slice(i, i + BIND_CHUNK - 4);
      const res = await db()
        .prepare(ladderMetricsSql(mode === "big" ? "category" : "team_size", chunk.length))
        .bind(season, filterValue, ...chunk, season, filterValue)
        .all<{ player_name: string; impact_avg: number | null; impact_max: number | null; mmr: number | null }>();
      Object.assign(out, ladderMetricsFromRows(res.results ?? []));
    }
  } catch {
    // Panne D1 : colonnes affichées « — », classement intact.
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Profil : insigne, historique des saisons, parties notées            */
/* ------------------------------------------------------------------ */

export interface SeasonStanding {
  season: string;
  category: ReplayCategory;
  points: number;
  games: number;
  wins: number;
  standing: RankStanding;
}

/** Saisons × modes d'un joueur, avec l'insigne de chacune (comptages SQL,
 *  index (season, category) ; ≤ 24 lignes). Ordre : saison ↓. */
export async function playerStandings(name: string): Promise<SeasonStanding[]> {
  const res = await db()
    .prepare(
      "SELECT season, category, points, games, wins FROM player_stats WHERE player_name = ? ORDER BY season DESC LIMIT 24",
    )
    .bind(name)
    .all<{ season: string; category: string; points: number; games: number; wins: number }>();
  const out: SeasonStanding[] = [];
  for (const r of res.results ?? []) {
    if (r.category !== "big" && r.category !== "solo") continue;
    const c = await db()
      .prepare(
        "SELECT COUNT(*) AS n, SUM(CASE WHEN points < ? THEN 1 ELSE 0 END) AS below, SUM(CASE WHEN points = ? THEN 1 ELSE 0 END) AS eq FROM player_stats WHERE season = ? AND category = ?",
      )
      .bind(r.points, r.points, r.season, r.category)
      .first<{ n: number; below: number; eq: number }>();
    out.push({
      season: r.season,
      category: r.category,
      points: r.points,
      games: r.games,
      wins: r.wins,
      standing: standingFromCounts(Number(c?.n) || 0, Number(c?.below) || 0, Number(c?.eq) || 0),
    });
  }
  return out;
}

/** Insigne courant : saison la plus récente, mode le plus joué. Le standing
 *  est recalculé sur le classement complet (points vers le palier suivant). */
export async function currentStanding(
  name: string,
  standings: ReadonlyArray<SeasonStanding>,
): Promise<SeasonStanding | null> {
  if (standings.length === 0) return null;
  const latest = standings[0].season;
  const candidates = standings.filter((s) => s.season === latest).sort((a, b) => b.games - a.games);
  const pick = candidates[0];
  const { rows, index } = await seasonLadder(pick.season, pick.category);
  const row = rows.find((r) => r.name === name);
  return { ...pick, standing: standingOf(index, pick.points, row?.rank ?? pick.standing.rank) };
}

/* ------------------------------------------------------------------ */
/* Grade de carrière (XP, player_career — migration 0025)              */
/* ------------------------------------------------------------------ */

interface CareerRow {
  player_name: string;
  xp: number;
  games: number;
  shared: number;
}

const careerOf = (r: CareerRow): CareerStanding =>
  careerStandingOf(Number(r.xp) || 0, Number(r.games) || 0, Number(r.shared) === 1);

/** Grade de carrière d'un joueur. null : aucune XP enregistrée (ou table
 *  absente avant la migration 0025 — jamais d'erreur de page). */
export async function careerStanding(name: string): Promise<CareerStanding | null> {
  try {
    const row = await db()
      .prepare("SELECT player_name, xp, games, shared FROM player_career WHERE player_name = ?")
      .bind(name)
      .first<CareerRow>();
    return row ? careerOf(row) : null;
  } catch {
    return null;
  }
}

/** Grades de carrière d'une liste de joueurs affichés (≤ quelques dizaines). */
export async function careerStandings(
  names: ReadonlyArray<string>,
): Promise<Record<string, CareerStanding>> {
  const out: Record<string, CareerStanding> = {};
  const unique = [...new Set(names)];
  try {
    for (let i = 0; i < unique.length; i += BIND_CHUNK) {
      const chunk = unique.slice(i, i + BIND_CHUNK);
      const res = await db()
        .prepare(
          `SELECT player_name, xp, games, shared FROM player_career WHERE player_name IN (${chunk
            .map(() => "?")
            .join(",")})`,
        )
        .bind(...chunk)
        .all<CareerRow>();
      for (const r of res.results ?? []) out[r.player_name] = careerOf(r);
    }
  } catch {
    // table absente (avant 0025) : aucun grade affiché
  }
  return out;
}

/** Parties munies de faits (records, moyennes de carrière). */
export const withFacts = (games: ReadonlyArray<ProfileGame>) =>
  games.flatMap((g) => (g.facts ? [{ code: g.code, at: g.at, facts: g.facts }] : []));

/** Fenêtre de parties analysées au profil (notes, records v4). */
export const PROFILE_GAMES_WINDOW = 40;

export interface ProfileGame {
  code: string;
  at: string;
  /** null : digest absent ou illisible (partie listée sans note). */
  facts: GamePlayerFacts | null;
  season: string;
  category: string;
  won: number;
  mvp: number;
  impactPct: number;
  durationS: number;
  teamSize: number;
  /** XP gagnées (null : pas encore calculées). */
  xp: number | null;
}

export async function profileGames(name: string): Promise<ProfileGame[]> {
  const res = await db()
    .prepare(
      "SELECT code, season, category, started_at, won, mvp, impact_pct, duration_s, team_size, xp FROM replay_player_games WHERE player_name = ? ORDER BY started_at DESC LIMIT ?",
    )
    .bind(name, PROFILE_GAMES_WINDOW)
    .all<{
      xp?: number | null;
      code: string;
      season: string;
      category: string;
      started_at: string;
      won: number;
      mvp: number;
      impact_pct: number;
      duration_s: number;
      team_size: number;
    }>();
  const rows = res.results ?? [];
  const facts = await factsByCodes(rows.map((r) => r.code));
  const out: ProfileGame[] = [];
  for (const r of rows) {
    out.push({
      code: r.code,
      at: r.started_at,
      facts: facts.get(r.code)?.get(name) ?? null,
      season: r.season,
      category: r.category,
      won: r.won,
      mvp: r.mvp,
      impactPct: r.impact_pct,
      durationS: r.duration_s,
      teamSize: r.team_size,
      xp: typeof r.xp === "number" ? r.xp : null,
    });
  }
  return out;
}

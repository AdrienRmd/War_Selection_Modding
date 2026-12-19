/** Lectures D1 des agrégats « référence » P0 (19/12/2026) — serveur,
 *  LECTURE SEULE, sans migration :
 *   - profil : coéquipiers (saison / carrière) et meilleurs temps par âge
 *     (toutes les parties du joueur, colonnes légères — index
 *     idx_replay_player_games_name) ;
 *   - /season-statistics : agrégats de saison PRÉ-CALCULÉS en mémoire
 *     (stale-while-revalidate 15 min + singleflight, ≤ 4 saisons) : jamais
 *     de lecture par requête. La population est bornée par l'index
 *     idx_replay_results_season puis la PK (code, player_name) — aucun scan
 *     de replay_player_games (piège homeStats, 420 Mo / 45 s).
 *  Agrégations pures : lib/insights.ts. */
import { bindings } from "@/lib/atlas-server";
import { runInBackground } from "@/lib/background";
import { createSwrCache, type SwrCache } from "@/lib/swr-cache";
import {
  SEASON_INSIGHTS_SQL,
  TEAMMATES_SQL,
  computeSeasonInsights,
  fastestByAge,
  teammatesFromRows,
  type AgeBest,
  type AgeReachRow,
  type SeasonGameRow,
  type SeasonInsights,
  type Teammate,
} from "@/lib/insights";

interface D1Statement {
  bind: (...values: unknown[]) => D1Statement;
  all: <T>() => Promise<{ results: T[] }>;
}
interface D1Like {
  prepare: (sql: string) => D1Statement;
}
const db = (): D1Like => bindings().DB as unknown as D1Like;

/* ------------------------------------------------------------------ */
/* Profil                                                              */
/* ------------------------------------------------------------------ */

export interface ScopedPair<T> {
  season: T;
  career: T;
}

export interface PlayerInsights {
  season: string;
  teammates: ScopedPair<Teammate[]>;
  fastest: ScopedPair<AgeBest[]>;
}

/** Plafond de parties lues pour les meilleurs temps (carrière). */
const FASTEST_MAX_ROWS = 5000;

async function teammates(name: string, season: string | null): Promise<Teammate[]> {
  const res = await db()
    .prepare(TEAMMATES_SQL)
    .bind(name, season, season)
    .all<{ player_name: string; games: number; wins: number }>();
  return teammatesFromRows(res.results ?? []);
}

/** Coéquipiers et meilleurs temps du joueur (saison = mois ATLAS courant).
 *  Échec D1 → sections vides (profil servi, jamais d'erreur de page). */
export async function playerInsights(name: string, season: string): Promise<PlayerInsights> {
  const empty: PlayerInsights = {
    season,
    teammates: { season: [], career: [] },
    fastest: { season: [], career: [] },
  };
  try {
    const [tmSeason, tmCareer, reach] = await Promise.all([
      teammates(name, season),
      teammates(name, null),
      db()
        .prepare(
          `SELECT code, season, started_at, age_reach FROM replay_player_games WHERE player_name = ? ORDER BY started_at DESC LIMIT ${FASTEST_MAX_ROWS}`,
        )
        .bind(name)
        .all<AgeReachRow & { season: string }>(),
    ]);
    const rows = reach.results ?? [];
    return {
      season,
      teammates: { season: tmSeason, career: tmCareer },
      fastest: {
        season: fastestByAge(rows.filter((r) => r.season === season)),
        career: fastestByAge(rows),
      },
    };
  } catch {
    return empty;
  }
}

/* ------------------------------------------------------------------ */
/* /season-statistics                                                  */
/* ------------------------------------------------------------------ */

export { SEASON_INSIGHTS_SQL };
export const SEASON_INSIGHTS_TTL_MS = 15 * 60_000;
const SEASON_INSIGHTS_MAX = 4;
const seasonCaches = new Map<string, SwrCache<SeasonInsights & { computedAt: string }>>();

export function resetSeasonInsightsForTests(): void {
  seasonCaches.clear();
}

/** Agrégats de la saison (cache SWR par saison, LRU 4). */
export function seasonInsights(season: string): Promise<SeasonInsights & { computedAt: string }> {
  let cache = seasonCaches.get(season);
  if (cache) {
    seasonCaches.delete(season);
  } else {
    cache = createSwrCache({
      ttlMs: SEASON_INSIGHTS_TTL_MS,
      schedule: runInBackground,
      load: async () => {
        const res = await db().prepare(SEASON_INSIGHTS_SQL).bind(season).all<SeasonGameRow>();
        return { ...computeSeasonInsights(res.results ?? []), computedAt: new Date().toISOString() };
      },
    });
  }
  seasonCaches.set(season, cache);
  while (seasonCaches.size > SEASON_INSIGHTS_MAX) {
    const oldest = seasonCaches.keys().next().value;
    if (oldest === undefined) break;
    seasonCaches.delete(oldest);
  }
  return cache.get();
}

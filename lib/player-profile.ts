/** Profil joueur (/player/[name], V3 01/11/2026) — lectures du registre
 *  replay_player_games (migration 0013) et construction du modèle de vue
 *  « façon wsva » : en-tête (rang toutes périodes, MMR, points, impact
 *  médian, win rate + W/L « Based on N games »), historique de saisons,
 *  onglets de période (Cette saison / Toutes périodes / Saison N), vue
 *  annuelle « year » (parties depuis le 1ᵉʳ janvier UTC de l'année en
 *  cours, ajoutée seulement si ≥ 1 partie — base des préférences de jeu,
 *  09/12/2026), courbe
 *  cumulée de points, médailles, parties récentes, faits saillants
 *  (nations/pays préférés, plus longue série), records de vitesse par âge,
 *  unités favorites par âge.
 *
 *  Sources : registre écrit à la publication (applyReplayStats →
 *  ledgerStatements) et au rebuild. Les digests v1 (soumissions antérieures
 *  au 01/11) ne portent ni médailles ni unités par âge ni records : les
 *  sections correspondantes sont alors vides (dégradation documentée) — la
 *  courbe de points et le W/L restent exacts.
 *
 *  Module serveur pur : requêtes D1 bornées (index idx_replay_player_games_
 *  name), JSON parsé défensivement (jamais de throw sur données sales). */
import { localizedNationLabel, unitsIndex } from "@/lib/units";

import type { Locale } from "@/lib/i18n";
import { UNIT_AGE_BUCKETS, unitAgeBucket, type UnitAgeBucket } from "@/lib/replay/wsva-view";
import type { MedalKey } from "@/lib/replay/medals";

interface D1Statement {
  bind: (...values: unknown[]) => D1Statement;
  run: () => Promise<{ meta: { changes: number } }>;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
}
interface D1Like {
  prepare: (sql: string) => D1Statement;
}

import { bindings } from "@/lib/atlas-server";
import { runInBackground } from "@/lib/background";
import { createSwrCache } from "@/lib/swr-cache";

function db(): D1Like {
  // Binding injecté (même couture que lib/replay-stats.ts).
  return bindings().DB as unknown as D1Like;
}

/* ------------------------------------------------------------------ */
/* Ligne de registre                                                   */
/* ------------------------------------------------------------------ */

export interface LedgerRow {
  code: string;
  season: string;
  category: string;
  player_name: string;
  won: number;
  mvp: number;
  impact_pct: number;
  mmr: number | null;
  kills: number;
  units_lost: number;
  points: number;
  region: string | null;
  bronze_nation: number | null;
  last_nation: number | null;
  last_age_research: number | null;
  medals: string;
  units_by_age: string;
  age_reach: string;
  started_at: string;
  duration_s: number;
  team_size: number;
  mode_key: string;
}

const parseJsonArray = <T>(raw: string): T[] => {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
};

/* ------------------------------------------------------------------ */
/* Vue par période                                                     */
/* ------------------------------------------------------------------ */

export interface PointsStep {
  code: string;
  at: string;
  cumulative: number;
  won: number;
}

export interface MedalCount {
  key: MedalKey;
  count: number;
}

export interface RecentGame {
  code: string;
  won: number;
  impactPct: number;
  region: string | null;
  nationLabel: string; // déjà localisée
  medals: string[];
  at: string;
}

export interface ChoiceCount {
  id: number;
  label: string; // localisé
  count: number;
}

export interface FastestTime {
  researchId: number;
  ms: number;
  code: string;
}

export interface FavouriteUnit {
  gameId: string;
  games: number;
  /** Quantité moyenne produite par partie (mission C 11/12 : métrique
   *  PRINCIPALE — dictée « je vois Ouvrier 499 parties, je préfèrerais le
   *  nombre moyen produit ») : somme des quantités du digest (troisième
   * élément de [bucket, gameId, total]) / nombre de parties. */
  avg: number;
}

export interface PeriodView {
  key: string;
  games: number;
  wins: number;
  losses: number;
  winRatePct: number;
  points: number;
  pointsCurve: PointsStep[];
  medianImpactPct: number | null;
  mmr: number | null;
  topTeamCount: number;
  bestStreak: number;
  medals: MedalCount[];
  recentGames: RecentGame[];
  bronzeNations: ChoiceCount[];
  countries: ChoiceCount[];
  fastest: FastestTime[];
  favouriteUnits: Array<{ bucket: UnitAgeBucket; units: FavouriteUnit[] }>;
}

export interface PlayerProfile {
  name: string;
  found: boolean;
  currentSeason: string;
  seasons: string[]; // saisons ayant des données, desc
  views: PeriodView[];
  rankAllTime: number | null;
}

const currentSeasonKey = (): string => new Date().toISOString().slice(0, 7);

/** Borne de la vue annuelle : 1ᵉʳ janvier 00:00 UTC de l'année de `now`
 *  (heure du rendu). */
export function yearStartMs(now: Date = new Date()): number {
  return Date.UTC(now.getUTCFullYear(), 0, 1);
}

/** Parties de l'année en cours (started_at ISO UTC ≥ 1ᵉʳ janvier 00:00 UTC).
 *  Une date illisible est exclue (jamais comptée par défaut). */
export function gamesOfYear(rows: LedgerRow[], now: Date = new Date()): LedgerRow[] {
  const start = yearStartMs(now);
  return rows.filter((r) => {
    const at = Date.parse(r.started_at);
    return Number.isFinite(at) && at >= start;
  });
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

function nationLabel(id: number, locale: Locale): string {
  return localizedNationLabel(unitsIndex, id, locale) ?? String(id);
}

function buildView(key: string, rows: LedgerRow[], locale: Locale): PeriodView {
  const ordered = [...rows].sort((a, b) => (a.started_at < b.started_at ? -1 : 1));
  const wins = ordered.filter((r) => r.won === 1).length;
  let cumulative = 0;
  const pointsCurve: PointsStep[] = ordered.map((r) => {
    cumulative += r.points;
    return { code: r.code, at: r.started_at, cumulative, won: r.won };
  });
  const medalCounts = new Map<string, number>();
  for (const r of ordered) {
    for (const key of parseJsonArray<string>(r.medals)) {
      if (typeof key === "string") medalCounts.set(key, (medalCounts.get(key) ?? 0) + 1);
    }
  }
  const bronzeTally = new Map<number, number>();
  const countryTally = new Map<number, number>();
  for (const r of ordered) {
    if (r.bronze_nation !== null) bronzeTally.set(r.bronze_nation, (bronzeTally.get(r.bronze_nation) ?? 0) + 1);
    if (r.last_nation !== null && r.last_nation >= 9)
      countryTally.set(r.last_nation, (countryTally.get(r.last_nation) ?? 0) + 1);
  }
  const fastestMap = new Map<number, FastestTime>();
  for (const r of ordered) {
    for (const [id, t] of parseJsonArray<[number, number]>(r.age_reach)) {
      if (typeof id !== "number" || typeof t !== "number") continue;
      const prev = fastestMap.get(id);
      if (!prev || t < prev.ms) fastestMap.set(id, { researchId: id, ms: t, code: r.code });
    }
  }
  // Unités favorites (mission C 11/12) : quantités TOTALES du digest
  // ([bucket, gameId, total], même discipline de validation — entrée
  // écartée si la quantité n'est pas un nombre fini ≥ 0) cumulées avec le
  // nombre de PARTIES où l'unité figure dans le top-3 de son âge.
  const favTally = new Map<UnitAgeBucket, Map<string, { games: number; total: number }>>();
  for (const r of ordered) {
    const seen = new Set<string>();
    for (const entry of parseJsonArray<[string, string, number]>(r.units_by_age)) {
      if (!Array.isArray(entry) || entry.length !== 3) continue;
      const [bucket, gameId, total] = entry;
      if (typeof bucket !== "string" || typeof gameId !== "string") continue;
      if (typeof total !== "number" || !Number.isFinite(total) || total < 0) continue;
      const normalized = unitAgeBucket(gameId);
      if (!normalized || seen.has(gameId)) continue;
      seen.add(gameId);
      const byUnit = favTally.get(normalized) ?? new Map<string, { games: number; total: number }>();
      const agg = byUnit.get(gameId) ?? { games: 0, total: 0 };
      agg.games += 1;
      agg.total += total;
      byUnit.set(gameId, agg);
      favTally.set(normalized, byUnit);
    }
  }
  let bestStreak = 0;
  let streak = 0;
  for (const r of ordered) {
    if (r.won === 1) {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    } else streak = 0;
  }
  const latest = ordered[ordered.length - 1];
  return {
    key,
    games: ordered.length,
    wins,
    losses: ordered.length - wins,
    winRatePct: ordered.length > 0 ? Math.round((wins / ordered.length) * 100) : 0,
    points: cumulative,
    pointsCurve,
    medianImpactPct: median(ordered.map((r) => r.impact_pct)),
    mmr: latest?.mmr ?? null,
    topTeamCount: ordered.filter((r) => r.mvp === 1).length,
    bestStreak,
    medals: [...medalCounts.entries()]
      .map(([k, count]) => ({ key: k as MedalKey, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
    recentGames: [...ordered]
      .reverse()
      .slice(0, 10)
      .map((r) => ({
        code: r.code,
        won: r.won,
        impactPct: r.impact_pct,
        region: r.region,
        nationLabel:
          r.last_nation !== null
            ? nationLabel(r.last_nation, locale)
            : r.bronze_nation !== null
              ? nationLabel(r.bronze_nation, locale)
              : "",
        medals: parseJsonArray<string>(r.medals).filter((k): k is string => typeof k === "string"),
        at: r.started_at,
      })),
    bronzeNations: [...bronzeTally.entries()]
      .map(([id, count]) => ({ id, label: nationLabel(id, locale), count }))
      .sort((a, b) => b.count - a.count),
    countries: [...countryTally.entries()]
      .map(([id, count]) => ({ id, label: nationLabel(id, locale), count }))
      .sort((a, b) => b.count - a.count),
    fastest: [...fastestMap.values()].sort((a, b) => a.ms - b.ms),
    favouriteUnits: UNIT_AGE_BUCKETS.map(({ key }) => key).map(
      (bucket) => ({
        bucket,
        units: [...(favTally.get(bucket) ?? new Map<string, { games: number; total: number }>()).entries()]
          .map(([gameId, agg]) => ({
            gameId,
            games: agg.games,
            avg: agg.games > 0 ? agg.total / agg.games : 0,
          }))
          .sort((a, b) => b.games - a.games || (a.gameId < b.gameId ? -1 : 1))
          .slice(0, 3),
      }),
    ),
  };
}

/* ------------------------------------------------------------------ */
/* Lecture principale                                                  */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Classement toutes périodes (SWR 5 min + singleflight — m35-latence)  */
/* ------------------------------------------------------------------ */

/** Le rang (#N) exige un GROUP BY sur TOUTE la table replay_player_games.
 *  Avant m35 : TTL simple de 60 s → le visiteur qui tombait sur
 *  l'expiration payait un full-scan de ~4 s qui gelait l'isolate unique
 *  (diagnostic 20261218-1103). Désormais :
 *   - index couvrant (player_name, points) (migration 0037) : la requête
 *     lit l'index seul (~0,1 s au lieu de ~1,8 s mesurés sur copie prod) ;
 *   - stale-while-revalidate : au-delà de 5 min la valeur périmée est
 *     servie immédiatement et UNE reconstruction part en tâche de fond ;
 *     seul le tout premier appel de l'isolate attend (partagé, singleflight).
 *  Le classement n'évolue qu'à la publication ou au retrait d'un replay :
 *  5 min de retard maximal sur le rang affiché sont acceptables. */
export const LEADERBOARD_TTL_MS = 5 * 60_000;
export const LEADERBOARD_SQL =
  "SELECT player_name, SUM(points) AS total FROM replay_player_games GROUP BY player_name ORDER BY total DESC LIMIT 2000";

/** Rang 1-based par nom exact (≤ 2000 entrées). */
type RankIndex = Map<string, number>;

const leaderboard = createSwrCache<RankIndex>({
  ttlMs: LEADERBOARD_TTL_MS,
  schedule: runInBackground,
  load: async () => {
    const ranked = await db().prepare(LEADERBOARD_SQL).all<{ player_name: string; total: number }>();
    const index: RankIndex = new Map();
    (ranked.results ?? []).forEach((r, i) => {
      if (!index.has(r.player_name)) index.set(r.player_name, i + 1);
    });
    return index;
  },
});

/** Réinitialise le cache de classement — réservé aux tests. */
export function resetLeaderboardCacheForTests(): void {
  leaderboard.reset();
  profileMemo.clear();
}

/* ------------------------------------------------------------------ */
/* Déduplication page + generateMetadata (m35-latence)                 */
/* ------------------------------------------------------------------ */

/** Une vue de /player/<nom> appelle playerProfile deux fois (metadata +
 *  page) dans la même requête. On partage la promesse quelques secondes :
 *  un seul calcul par vue (et par rafale de crawl sur le même profil).
 *  Borné (LRU par ordre d'insertion), TTL court : aucune donnée périmée
 *  au-delà de PROFILE_MEMO_TTL_MS. Les échecs ne sont pas mémorisés. */
export const PROFILE_MEMO_TTL_MS = 10_000;
const PROFILE_MEMO_MAX = 64;
const profileMemo = new Map<string, { at: number; value: Promise<PlayerProfile> }>();

export function playerProfile(name: string, locale: Locale): Promise<PlayerProfile> {
  const key = `${name.trim().slice(0, 40)}\u0000${locale}`;
  const now = Date.now();
  const hit = profileMemo.get(key);
  if (hit && now - hit.at < PROFILE_MEMO_TTL_MS) return hit.value;
  if (hit) profileMemo.delete(key);
  const value = computePlayerProfile(name, locale);
  profileMemo.set(key, { at: now, value });
  // Rattache le calcul à la requête courante (partage inter-requêtes sûr).
  runInBackground(value.catch(() => undefined));
  value.catch(() => {
    if (profileMemo.get(key)?.value === value) profileMemo.delete(key);
  });
  while (profileMemo.size > PROFILE_MEMO_MAX) {
    const oldest = profileMemo.keys().next().value;
    if (oldest === undefined) break;
    profileMemo.delete(oldest);
  }
  return value;
}

async function computePlayerProfile(name: string, locale: Locale): Promise<PlayerProfile> {
  const trimmed = name.trim().slice(0, 40);
  const rows = await db()
    .prepare(
      "SELECT * FROM replay_player_games WHERE player_name = ? ORDER BY started_at DESC LIMIT 500",
    )
    .bind(trimmed)
    .all<LedgerRow>();
  const games = rows.results ?? [];
  const seasons = [...new Set(games.map((r) => r.season))].sort().reverse();
  const current = currentSeasonKey();
  const views: PeriodView[] = [];
  if (seasons.includes(current)) {
    views.push(buildView("current", games.filter((r) => r.season === current), locale));
  }
  views.push(buildView("all", games, locale));
  // Vue annuelle (préférences de jeu) : seulement si ≥ 1 partie cette année ;
  // sinon la page retombe sur « all ».
  const yearGames = gamesOfYear(games);
  if (yearGames.length > 0) views.push(buildView("year", yearGames, locale));
  for (const season of seasons) {
    if (season !== current) {
      views.push(buildView(season, games.filter((r) => r.season === season), locale));
    }
  }
  let rankAllTime: number | null = null;
  if (games.length > 0) {
    // Panne D1 à froid : profil servi sans rang plutôt qu'en erreur.
    const ranks = await leaderboard.get().catch(() => null);
    rankAllTime = ranks?.get(trimmed) ?? null;
  }
  return {
    name: trimmed,
    found: games.length > 0,
    currentSeason: current,
    seasons,
    views,
    rankAllTime,
  };
}

/** Métadonnées de nations pour la légende (exposées au rendu client). */
export function nationName(id: number, locale: Locale): string {
  return nationLabel(id, locale);
}

export { unitsIndex };

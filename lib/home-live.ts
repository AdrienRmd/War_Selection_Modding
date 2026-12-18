/** Données vivantes de l'accueil (refonte M4, 05/12/2026) — LECTURE SEULE.
 *  Trois agrégats bornés (aucun scan de `data` hors des N derniers replays) :
 *    - compteurs : replays récoltés, joueurs distincts de l'année civile
 *      en cours (depuis le 1er janvier UTC), participations (tout-venant),
 *      replays des dernières 24 h, départs avant la fin
 *      de l'année civile en cours (et des dernières 24 h, mission 15/12) ;
 *    - derniers replays publiés (cartes + arcs du hero 3D) ;
 *    - tête du classement de la saison courante (teaser).
 *  Toute erreur D1 → null : la section concernée affiche son état
 *  « indisponible », jamais une page en erreur. Les fonctions pures
 *  (`summarizeMatch`, `modeOf`) sont testées (tests/home-live.test.ts). */
import { bindings } from "./atlas-server";
import { runInBackground } from "./background";
import { createSwrCache } from "./swr-cache";

export interface HomeStats {
  replays: number;
  players: number;
  playerGames: number;
  last24h: number;
  /** Joueurs distincts vus ces dernières 24 h (fenêtre bornée au
   *  1er janvier : sous-ensemble de `players`). */
  playersLast24h: number;
  /** Départs avant la fin (`left_game` = 1) depuis le 1er janvier UTC de
   *  l'année de `now` — même borne que `players` : la fenêtre bascule
   *  toute seule chaque 1er janvier (aucun cron, aucun reset à écrire).
   *  Une par joueur et par partie (une participation). */
  leftGames: number;
  /** Départs des dernières 24 h — même garde `recentFrom` que
   *  `playersLast24h` : sous-ensemble de `leftGames`. */
  leftGamesLast24h: number;
}

export type HomeMode = "ranked1" | "ranked2" | "team" | "custom";

export interface HomeMatch {
  code: string;
  teamSize: number;
  mode: HomeMode;
  mvp: string | null;
  /** ISO de publication (récolte). */
  createdAt: string;
  /** Durée en secondes, null si le digest manque. */
  durationS: number | null;
  region: string | null;
  /** Nombre de joueurs du digest (0 si absent). */
  players: number;
  /** Les 3 joueurs à plus forte part d'impact (pseudos). */
  top: string[];
  /** Meilleur MMR présent dans la partie (null si aucun). */
  topMmr: number | null;
}

export interface HomeLeader {
  name: string;
  points: number;
  games: number;
  wins: number;
}

export interface HomeLeaders {
  season: string;
  rows: HomeLeader[];
}

/** Clé de mode du jeu → libellé court de l'accueil. */
export function modeOf(modeKey: string): HomeMode {
  if (modeKey === "replayMatchTypeRank1") return "ranked1";
  if (modeKey === "replayMatchTypeRank2") return "ranked2";
  if (modeKey === "replayMatchTypeTeamMatch") return "team";
  return "custom";
}

/** Résumé défensif d'un digest stocké (JSON texte) : jamais de throw. */
export function summarizeMatch(raw: string | null | undefined): Pick<HomeMatch, "players" | "top" | "topMmr"> {
  const empty = { players: 0, top: [] as string[], topMmr: null as number | null };
  if (!raw) return empty;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  const list = (parsed as { players?: unknown })?.players;
  if (!Array.isArray(list)) return empty;
  const players = list.filter(
    (p): p is { n: string; s?: unknown; r?: unknown } =>
      !!p && typeof p === "object" && typeof (p as { n?: unknown }).n === "string",
  );
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const top = [...players]
    .sort((a, b) => (num(b.s) ?? -1) - (num(a.s) ?? -1))
    .slice(0, 3)
    .map((p) => p.n.slice(0, 40));
  const mmrs = players.map((p) => num(p.r)).filter((v): v is number => v !== null && v > 0);
  return { players: players.length, top, topMmr: mmrs.length ? Math.max(...mmrs) : null };
}

/** Instant de référence de la requête (ms) : transmis aux composants
 *  clients pour que les temps relatifs soient identiques au rendu serveur
 *  et à l'hydratation. */
export function requestNow(): number {
  return Date.now();
}

type Row = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/** 1er janvier 00:00 UTC de l'année de `now`, en ISO (comparable
 *  lexicalement à `replay_player_games.started_at`). */
export function yearStartIso(now: number): string {
  return new Date(Date.UTC(new Date(now).getUTCFullYear(), 0, 1)).toISOString();
}

/** Compteurs de l'accueil. `players` = joueurs distincts depuis le
 *  1er janvier UTC de l'année de `now` ; les autres compteurs sont
 *  tout-venant (sauf `last24h`, `playersLast24h` et les départs).
 *  `leftGames` = départs avant la fin sur la même fenêtre annuelle que
 *  `players` (reset automatique chaque 1er janvier) ; `leftGamesLast24h`
 *  utilise la même borne `recentFrom` que `playersLast24h`.
 *  `playersLast24h` =
 *  joueurs distincts dont une partie a démarré dans les 24 h précédant
 *  `now` — borne ISO liée (comparaison lexicale avec `started_at`, PAS
 *  `datetime('now', …)` dont le format « AAAA-MM-JJ HH:MM:SS » fausserait
 *  la comparaison), ramenée au 1er janvier pour rester un sous-ensemble
 *  du compteur annuel. */
export async function homeStats(now = Date.now()): Promise<HomeStats | null> {
  try {
    const db = bindings().DB;
    const since = new Date(now - 24 * 3600 * 1000).toISOString();
    const yearStart = yearStartIso(now);
    const recentFrom = since > yearStart ? since : yearStart;
    const [a, b, c, d, e, f] = await db.batch<Row>([
      db
        .prepare(
          "SELECT COUNT(*) AS replays, SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last24h FROM replays WHERE status = 'published'",
        )
        .bind(since),
      db
        .prepare("SELECT COUNT(DISTINCT player_name) AS players FROM replay_player_games WHERE started_at >= ?")
        .bind(yearStart),
      db.prepare("SELECT COUNT(*) AS games FROM replay_player_games"),
      db
        .prepare("SELECT COUNT(DISTINCT player_name) AS recent FROM replay_player_games WHERE started_at >= ?")
        .bind(recentFrom),
      // Départs avant la fin (mission 15/12) : SUM(left_game) bornée au
      // 1er janvier (compteur annuel) puis à la fenêtre 24 h — même garde
      // `recentFrom`, la valeur reste un sous-ensemble du compteur annuel.
      db
        .prepare("SELECT COALESCE(SUM(left_game), 0) AS left_games FROM replay_player_games WHERE started_at >= ?")
        .bind(yearStart),
      db
        .prepare("SELECT COALESCE(SUM(left_game), 0) AS left_recent FROM replay_player_games WHERE started_at >= ?")
        .bind(recentFrom),
    ]);
    const ra = a?.results?.[0] ?? {};
    const rb = b?.results?.[0] ?? {};
    const rc = c?.results?.[0] ?? {};
    const rd = d?.results?.[0] ?? {};
    const re = e?.results?.[0] ?? {};
    const rf = f?.results?.[0] ?? {};
    return {
      replays: n(ra.replays),
      last24h: n(ra.last24h),
      players: n(rb.players),
      playersLast24h: n(rd.recent),
      playerGames: n(rc.games),
      leftGames: n(re.left_games),
      leftGamesLast24h: n(rf.left_recent),
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Compteurs mémoïsés (SWR 45 s + singleflight — m35-latence)          */
/* ------------------------------------------------------------------ */

/** homeStats = 6 requêtes dont 4 scans d'index (~0,4 s mesurés sur copie
 *  prod) : avant m35, payées à CHAQUE GET / (force-dynamic), sérialisées
 *  sous rafale sur l'isolate unique. Les compteurs tolèrent 45 s de retard
 *  (deltas 24 h, cumuls) : au-delà, valeur périmée servie et UNE
 *  reconstruction de fond. Panne D1 : jamais mise en cache (null à froid →
 *  section « indisponible » ; à chaud → dernière valeur connue). */
export const HOME_STATS_TTL_MS = 45_000;

const homeStatsCache = createSwrCache<HomeStats>({
  ttlMs: HOME_STATS_TTL_MS,
  retryMs: 10_000,
  schedule: runInBackground,
  load: async () => {
    const stats = await homeStats();
    if (!stats) throw new Error("homeStats indisponible");
    return stats;
  },
});

/** Compteurs de l'accueil, servis depuis le cache SWR (voir ci-dessus). */
export async function cachedHomeStats(): Promise<HomeStats | null> {
  return homeStatsCache.get().catch(() => null);
}

/** Réinitialise le cache des compteurs — réservé aux tests. */
export function resetHomeStatsCacheForTests(): void {
  homeStatsCache.reset();
}

export async function homeRecentMatches(limit = 12): Promise<HomeMatch[] | null> {
  try {
    const rows = await bindings()
      .DB.prepare(
        `SELECT r.code, r.team_size, r.mode_key, r.mvp_name, r.created_at,
                rr.duration_s, rr.region, rr.data
           FROM replays r LEFT JOIN replay_results rr ON rr.code = r.code
          WHERE r.status = 'published'
          ORDER BY r.created_at DESC, r.code ASC
          LIMIT ?`,
      )
      .bind(Math.min(20, Math.max(1, limit)))
      .all<Row>();
    return (rows.results ?? []).map((r) => ({
      code: String(r.code),
      teamSize: n(r.team_size),
      mode: modeOf(String(r.mode_key ?? "")),
      mvp: typeof r.mvp_name === "string" && r.mvp_name ? r.mvp_name.slice(0, 40) : null,
      createdAt: String(r.created_at ?? ""),
      durationS: r.duration_s == null ? null : n(r.duration_s),
      region: typeof r.region === "string" ? r.region : null,
      ...summarizeMatch(typeof r.data === "string" ? r.data : null),
    }));
  } catch {
    return null;
  }
}

export async function homeLeaders(limit = 5): Promise<HomeLeaders | null> {
  try {
    const db = bindings().DB;
    const season = await db
      .prepare("SELECT MAX(season) AS s FROM player_stats")
      .first<{ s: string | null }>();
    if (!season?.s) return { season: "", rows: [] };
    const rows = await db
      .prepare(
        `SELECT player_name, points, games, wins FROM player_stats
          WHERE season = ? AND category = 'big'
          ORDER BY points DESC, wins DESC, player_name ASC LIMIT ?`,
      )
      .bind(season.s, limit)
      .all<Row>();
    return {
      season: season.s,
      rows: (rows.results ?? []).map((r) => ({
        name: String(r.player_name),
        points: n(r.points),
        games: n(r.games),
        wins: n(r.wins),
      })),
    };
  } catch {
    return null;
  }
}

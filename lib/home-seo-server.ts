/** Faits chiffrés du bloc SEO de l'accueil — serveur, LECTURE SEULE.
 *  Un seul batch D1 (5 requêtes bornées), mémoïsé SEO_FACTS_TTL_MS par
 *  isolate : la passe json_each des 30 derniers jours (~0,5 s sur la base
 *  actuelle) ne se paie qu'une fois par fenêtre. Panne D1 → null (le bloc
 *  garde son texte explicatif sans chiffres, jamais d'erreur de page).
 *  Modèle pur : lib/home-seo.ts. */
import { bindings } from "@/lib/atlas-server";
import { PLAYER_SITEMAP_MIN_GAMES } from "@/lib/player-sitemap";
import {
  pickTopCombatUnits,
  SEO_RECENT_DAYS,
  type HomeSeoFacts,
  type UnitLookupEntry,
} from "@/lib/home-seo";
import { localizedUnitName, unitsIndex } from "@/lib/units";

export const SEO_FACTS_TTL_MS = 30 * 60_000;
/** Lignes brutes remontées avant filtrage « combat » côté JS (les ouvriers
 *  et bâtiments occupent le haut du classement brut). */
const RAW_TOP = 40;

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

const byId = new Map(unitsIndex.units.map((u) => [u.id, u]));
function lookupUnit(id: string): UnitLookupEntry | undefined {
  const u = byId.get(id);
  if (!u) return undefined;
  return {
    category: u.s?.category,
    names: {
      en: localizedUnitName(u, "en").trim(),
      fr: localizedUnitName(u, "fr").trim(),
      zh: localizedUnitName(u, "zh").trim(),
    },
  };
}

let cache: { at: number; value: HomeSeoFacts } | null = null;

export function resetHomeSeoCacheForTests(): void {
  cache = null;
}

export async function homeSeoFacts(now = Date.now()): Promise<HomeSeoFacts | null> {
  if (cache && now - cache.at < SEO_FACTS_TTL_MS) return cache.value;
  try {
    const db = bindings().DB;
    const since = new Date(now - SEO_RECENT_DAYS * 86_400_000).toISOString();
    const [a, b, c, d, e] = await db.batch<Row>([
      db.prepare(
        "SELECT COUNT(*) AS replays, MAX(created_at) AS updated FROM replays WHERE status = 'published'",
      ),
      db.prepare(
        "SELECT COUNT(*) AS games, COUNT(DISTINCT player_name) AS players, MIN(started_at) AS first FROM replay_player_games",
      ),
      db
        .prepare(
          "SELECT COUNT(DISTINCT player_name) AS active FROM replay_player_games WHERE started_at >= ?",
        )
        .bind(since),
      db
        .prepare(
          "SELECT COUNT(*) AS regulars FROM (SELECT player_name FROM replay_player_games GROUP BY player_name HAVING COUNT(*) >= ?)",
        )
        .bind(PLAYER_SITEMAP_MIN_GAMES),
      db
        .prepare(
          "SELECT json_extract(j.value, '$[1]') AS unit, SUM(json_extract(j.value, '$[2]')) AS total " +
            "FROM replay_player_games, json_each(replay_player_games.units_by_age) AS j " +
            "WHERE started_at >= ? AND json_valid(units_by_age) " +
            // Même discipline que lib/player-profile.ts:226-228 : quantité
            // numérique finie ≥ 0 (NaN → NULL et ±Infinity exclus par BETWEEN).
            "AND json_type(j.value, '$[2]') IN ('integer', 'real') " +
            "AND json_extract(j.value, '$[2]') BETWEEN 0 AND 1e15 " +
            "GROUP BY unit ORDER BY total DESC LIMIT ?",
        )
        .bind(since, RAW_TOP),
    ]);
    const ra = a?.results?.[0] ?? {};
    const rb = b?.results?.[0] ?? {};
    const rc = c?.results?.[0] ?? {};
    const rd = d?.results?.[0] ?? {};
    const value: HomeSeoFacts = {
      replays: num(ra.replays),
      updatedAt: str(ra.updated),
      playerGames: num(rb.games),
      players: num(rb.players),
      firstGameAt: str(rb.first),
      activePlayers30d: num(rc.active),
      regularPlayers: num(rd.regulars),
      topUnits: pickTopCombatUnits(
        (e?.results ?? []) as { unit?: unknown; total?: unknown }[],
        lookupUnit,
      ),
    };
    cache = { at: now, value };
    return value;
  } catch {
    return null;
  }
}

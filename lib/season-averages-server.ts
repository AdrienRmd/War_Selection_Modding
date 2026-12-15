/** Lecture D1 des moyennes par partie d'une saison (page /stats) — serveur,
 *  LECTURE SEULE. Trois requêtes d'agrégat (une ligne chacune : moyennes
 *  par participation, durée par partie, compteur annuel des départs),
 *  jamais de rapatriement de lignes côté JS. Mémoïsées par isolate
 *  (5 min, 12 clés saison × mode) : la page est force-dynamic et le
 *  registre ne change qu'à la publication d'un replay. Panne D1 /
 *  colonnes absentes → null (la page affiche un repli au lieu d'échouer).
 *  Modèle : lib/season-averages.ts. */
import { bindings } from "@/lib/atlas-server";
import { yearStartIso } from "@/lib/home-live";
import {
  averagesBindings,
  buildSeasonAverages,
  leftGamesYearSql,
  matchDurationSql,
  participationAveragesSql,
  type AveragesRaw,
  type SeasonAverages,
  type StatsCategory,
} from "@/lib/season-averages";

interface D1Like {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { first: <T>() => Promise<T | null> };
  };
}

const TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 12;
const cache = new Map<string, { at: number; value: SeasonAverages }>();

export function resetSeasonAveragesCacheForTests(): void {
  cache.clear();
}

/** `now` (ms) fixe l'année civile du compteur de départs — injecté par
 *  les tests, Date.now() en production. La fenêtre annuelle bascule
 *  toute seule chaque 1er janvier UTC (aucun cron). */
export async function seasonAverages(
  season: string,
  category: StatsCategory,
  now: number = Date.now(),
): Promise<SeasonAverages | null> {
  const key = `${season}|${category}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const db = bindings().DB as unknown as D1Like;
    const args = averagesBindings(season, category);
    const [participation, duration, leftYear] = await Promise.all([
      db.prepare(participationAveragesSql(category)).bind(...args).first<AveragesRaw>(),
      db.prepare(matchDurationSql(category)).bind(...args).first<AveragesRaw>(),
      // Compteur annuel des départs (mission 15/12) : même total que la
      // carte de l'accueil, lecture seule bornée au 1er janvier UTC.
      db.prepare(leftGamesYearSql()).bind(yearStartIso(now)).first<AveragesRaw>(),
    ]);
    const value = buildSeasonAverages(season, category, participation, duration, leftYear);
    cache.delete(key);
    cache.set(key, { at: Date.now(), value });
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    return value;
  } catch {
    return null;
  }
}

/** Lecture D1 des unités produites par âge et par communauté (page /stats)
 *  — serveur, LECTURE SEULE. Une requête d'agrégat (≤ 5 × 26 lignes),
 *  jamais de rapatriement des participations côté JS. Mémoïsée par isolate
 *  (5 min, 12 clés saison × mode) comme lib/season-averages-server.ts :
 *  la passe json_each coûte ~1-2 s sur un gros mois. Panne D1 → null (la
 *  page masque le bloc derrière un repli). Modèle :
 *  lib/units-by-age-communities.ts. */
import { bindings } from "@/lib/atlas-server";
import type { StatsCategory } from "@/lib/season-averages";
import {
  buildUnitsByAgeCommunities,
  unitsByAgeCommunitiesBindings,
  unitsByAgeCommunitiesSql,
  type CommunityLabels,
  type CommunityRaw,
  type UnitsByAgeCommunities,
} from "@/lib/units-by-age-communities";
import { BUILDING_CATEGORIES } from "@/lib/replay/digest";
import { unitAgeBucketIcon } from "@/lib/replay/wsva-view";
import { localizedNationLabel, unitsIndex } from "@/lib/units";

interface D1Like {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { all: <T>() => Promise<{ results: T[] }> };
  };
}

/** Ids complets (« WarSelection/1/house ») des bâtiments du dataset —
 *  mêmes catégories que le compteur `b` du digest (carte « Troupes
 *  créées » = bâtiments exclus). */
export const BUILDING_GAME_IDS: readonly string[] = unitsIndex.units
  .filter((u) => typeof u.s?.category === "string" && BUILDING_CATEGORIES.has(u.s.category))
  .map((u) => `WarSelection/${u.id}`)
  .sort();

/** Noms officiels d'une nation (dataset) dans les trois locales. */
export function nationLabels(nation: number): CommunityLabels | null {
  const en = localizedNationLabel(unitsIndex, nation, "en");
  if (!en) return null;
  return {
    en,
    fr: localizedNationLabel(unitsIndex, nation, "fr") ?? en,
    zh: localizedNationLabel(unitsIndex, nation, "zh") ?? en,
  };
}

const TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 12;
const cache = new Map<string, { at: number; value: UnitsByAgeCommunities }>();

export function resetUnitsByAgeCommunitiesCacheForTests(): void {
  cache.clear();
}

export async function unitsByAgeCommunities(
  season: string,
  category: StatsCategory,
): Promise<UnitsByAgeCommunities | null> {
  const key = `${season}|${category}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const db = bindings().DB as unknown as D1Like;
    const { results } = await db
      .prepare(unitsByAgeCommunitiesSql(category))
      .bind(...unitsByAgeCommunitiesBindings(season, category, BUILDING_GAME_IDS))
      .all<CommunityRaw>();
    const value = buildUnitsByAgeCommunities(season, category, results ?? [], {
      labels: nationLabels,
      icon: unitAgeBucketIcon,
    });
    cache.delete(key);
    cache.set(key, { at: Date.now(), value });
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    return value;
  } catch {
    return null;
  }
}

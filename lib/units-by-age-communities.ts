/** Unités produites par âge ET par communauté (page /stats, 12/12/2026) —
 *  partie PURE (types, requête SQL, modèle de vue), importable côté client.
 *  Lecture D1 : lib/units-by-age-communities-server.ts.
 *
 *  Question : « à l'âge du bronze, les joueurs Europe fabriquent en moyenne
 *  ≈ X unités par partie, Asie ≈ Y ». Source : registre
 *  replay_player_games (aucune migration) —
 *  - units_by_age : JSON [[bucket, gameId, total], …] = les 3 TYPES
 *    d'unités les plus produits par âge (DIGEST_MAX_UNITS_PER_AGE) ; le
 *    total d'un âge est donc un PLANCHER (somme des 3 types phares), pas la
 *    production complète — libellé comme tel dans la vue ;
 *  - bâtiments exclus (maisons, dépôts, tours… — mêmes catégories que la
 *    carte « Troupes créées ») : liste d'ids liée en paramètre JSON ;
 *  - communauté selon l'âge : pierre = aucune (âge abstrait, une seule
 *    ligne « tous les joueurs ») ; bronze = bronze_nation (2 Europe,
 *    3 Asie) ; fer / industriel = last_nation (nation FINALE du joueur —
 *    approximation documentée : pour l'âge du fer, un joueur passé à
 *    l'industriel est rangé sous sa nation industrielle).
 *
 *  Dénominateur = participations MESURÉES éligibles : units_by_age non vide
 *  (les digests v1 sans unités par âge sont écartés, jamais comptés 0) et
 *  communauté connue pour l'âge (bronze : bn ∈ {2,3} ; fer : ln ≥ 4 ;
 *  industriel : ln ≥ 8). Une participation mesurée sans unité de l'âge
 *  compte 0 pour cet âge (vrai zéro). Une participation dont UNE entrée a
 *  une quantité non finie / négative / hors bornes est écartée en entier
 *  (discipline mission C : jamais de 0 inventé). */
import { AVERAGE_MIN_SAMPLE, averageState, type AverageState, type StatsCategory } from "@/lib/season-averages";

export type AgeBucket = "stone" | "bronze" | "iron" | "industrial1" | "industrial2";
export const AGE_BUCKETS: readonly AgeBucket[] = ["stone", "bronze", "iron", "industrial1", "industrial2"];

/** Base de la communauté d'un âge : aucune (pierre), nation du bronze,
 *  nation finale (fer, industriel). */
export type CommunityBasis = "none" | "bronze" | "last";
export const BUCKET_BASIS: Record<AgeBucket, CommunityBasis> = {
  stone: "none",
  bronze: "bronze",
  iron: "last",
  industrial1: "last",
  industrial2: "last",
};

/** Bornes d'ids de nation (dataset, lib/replay/age-nation.ts) : 2-3 bronze,
 *  4-7 branches du fer, 8+ nations industrielles ; ln plafonné à 25. */
export const NATION_MAX = 25;
/** Quantité maximale acceptée pour une entrée (au-delà : donnée corrompue). */
export const UNIT_COUNT_MAX = 1_000_000_000;

/** Libellés d'une communauté par locale (noms officiels du dataset). */
export interface CommunityLabels {
  en: string;
  fr: string;
  zh: string;
}

export interface CommunityUnits {
  /** Id de nation ; 0 = tous les joueurs (âge de pierre). */
  nation: number;
  /** null pour la ligne « tous les joueurs » (libellé du catalogue). */
  labels: CommunityLabels | null;
  /** Unités produites en moyenne par partie ; null si non publiable. */
  value: number | null;
  /** Participations mesurées (couverture de la ligne). */
  games: number;
  state: AverageState;
}

export interface AgeCommunities {
  bucket: AgeBucket;
  basis: CommunityBasis;
  /** Icône de l'âge (résolue côté serveur, vide si inconnue). */
  icon: string;
  /** Participations mesurées, toutes communautés de l'âge. */
  games: number;
  /** Classement : moyennes publiées décroissantes, puis échantillons trop
   *  faibles (participations décroissantes). */
  rows: CommunityUnits[];
}

export interface UnitsByAgeCommunities {
  season: string;
  category: StatsCategory;
  ages: AgeCommunities[];
}

/** Ligne brute de la requête (tout peut être sale / NULL). */
export interface CommunityRaw {
  bucket?: unknown;
  nation?: unknown;
  games?: unknown;
  units?: unknown;
}

/** Agrégat en UNE requête (une passe json_each par participation).
 *  Paramètres numérotés : ?1 saison, ?2 ids de bâtiments (JSON), ?3 mode. */
export function unitsByAgeCommunitiesSql(category: StatsCategory): string {
  const modeFilter = category === "all" ? "" : " AND g.category = ?3";
  return `WITH b(bucket) AS (VALUES ('stone'), ('bronze'), ('iron'), ('industrial1'), ('industrial2')),
s AS (
  SELECT g.rowid AS rid, g.bronze_nation AS bn, g.last_nation AS ln,
    json_extract(j.value, '$[0]') AS bucket,
    SUM(CASE WHEN json_extract(j.value, '$[1]') IN (SELECT value FROM json_each(?2)) THEN 0
             ELSE json_extract(j.value, '$[2]') END) AS total,
    MAX(typeof(json_extract(j.value, '$[2]')) NOT IN ('integer', 'real')
        OR json_extract(j.value, '$[2]') < 0
        OR json_extract(j.value, '$[2]') > ${UNIT_COUNT_MAX}) AS bad
  FROM replay_player_games AS g, json_each(g.units_by_age) AS j
  WHERE g.season = ?1${modeFilter} AND json_valid(g.units_by_age)
  GROUP BY g.rowid, bucket
),
p AS (SELECT rid, bn, ln FROM s GROUP BY rid HAVING MAX(bad) = 0)
SELECT b.bucket AS bucket,
  CASE b.bucket WHEN 'stone' THEN 0 WHEN 'bronze' THEN p.bn ELSE p.ln END AS nation,
  COUNT(*) AS games, SUM(COALESCE(s.total, 0)) AS units
FROM p CROSS JOIN b LEFT JOIN s ON s.rid = p.rid AND s.bucket = b.bucket
WHERE b.bucket = 'stone'
  OR (b.bucket = 'bronze' AND p.bn IN (2, 3))
  OR (b.bucket = 'iron' AND p.ln BETWEEN 4 AND ${NATION_MAX})
  OR (b.bucket IN ('industrial1', 'industrial2') AND p.ln BETWEEN 8 AND ${NATION_MAX})
GROUP BY 1, 2`;
}

/** Paramètres liés (ordre des ?N). */
export function unitsByAgeCommunitiesBindings(
  season: string,
  category: StatsCategory,
  buildingIds: readonly string[],
): string[] {
  const ids = JSON.stringify(buildingIds);
  return category === "all" ? [season, ids] : [season, ids, category];
}

const isBucket = (v: unknown): v is AgeBucket =>
  typeof v === "string" && (AGE_BUCKETS as readonly string[]).includes(v);

/** Entier ≥ 0 sûr (NULL, NaN, négatif, non numérique → null). */
function count(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/** Nation valide pour l'âge (re-vérifiée côté JS : défense en profondeur). */
function nationFor(bucket: AgeBucket, v: unknown): number | null {
  const n = count(v);
  if (n === null) return null;
  if (bucket === "stone") return n === 0 ? 0 : null;
  if (bucket === "bronze") return n === 2 || n === 3 ? n : null;
  if (bucket === "iron") return n >= 4 && n <= NATION_MAX ? n : null;
  return n >= 8 && n <= NATION_MAX ? n : null;
}

export interface CommunityResolvers {
  /** Libellés officiels d'une nation (null → repli « #id »). */
  labels: (nation: number) => CommunityLabels | null;
  /** Icône d'un âge. */
  icon: (bucket: AgeBucket) => string;
}

/** Modèle de vue depuis les lignes brutes (pure, testée). Ligne sale
 *  (bucket inconnu, nation hors bornes, compteurs non finis) → ignorée. */
export function buildUnitsByAgeCommunities(
  season: string,
  category: StatsCategory,
  raw: readonly CommunityRaw[] | null,
  resolve: CommunityResolvers,
  min: number = AVERAGE_MIN_SAMPLE,
): UnitsByAgeCommunities {
  const acc = new Map<AgeBucket, Map<number, { games: number; units: number }>>();
  for (const r of raw ?? []) {
    if (!isBucket(r.bucket)) continue;
    const nation = nationFor(r.bucket, r.nation);
    const games = count(r.games);
    const units = count(r.units);
    if (nation === null || games === null || games === 0 || units === null) continue;
    const byNation = acc.get(r.bucket) ?? new Map<number, { games: number; units: number }>();
    const cur = byNation.get(nation) ?? { games: 0, units: 0 };
    byNation.set(nation, { games: cur.games + games, units: cur.units + units });
    acc.set(r.bucket, byNation);
  }
  const ages = AGE_BUCKETS.map((bucket): AgeCommunities => {
    const rows: CommunityUnits[] = [...(acc.get(bucket) ?? new Map()).entries()].map(
      ([nation, { games, units }]) => {
        const state = averageState(games, min);
        return {
          nation,
          labels: nation === 0 ? null : (resolve.labels(nation) ?? fallbackLabels(nation)),
          value: state === "ok" ? units / games : null,
          games,
          state,
        };
      },
    );
    rows.sort((a, b) => {
      if (a.value !== null && b.value !== null) return b.value - a.value || a.nation - b.nation;
      if (a.value !== null) return -1;
      if (b.value !== null) return 1;
      return b.games - a.games || a.nation - b.nation;
    });
    return {
      bucket,
      basis: BUCKET_BASIS[bucket],
      icon: resolve.icon(bucket),
      games: rows.reduce((s, r) => s + r.games, 0),
      rows,
    };
  });
  return { season, category, ages };
}

function fallbackLabels(nation: number): CommunityLabels {
  const l = `#${nation}`;
  return { en: l, fr: l, zh: l };
}

/** Libellé d'une communauté dans la locale (repli anglais). */
export function communityLabel(labels: CommunityLabels, locale: string): string {
  return locale === "fr" ? labels.fr : locale === "zh" ? labels.zh : labels.en;
}

/** Nombre de communautés visibles d'emblée par âge ; le reste est replié
 *  dans un <details> natif (utilisable sans JS). */
export const COMMUNITIES_VISIBLE = 5;

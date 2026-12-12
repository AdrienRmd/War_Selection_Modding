/** Unités produites par âge ET par communauté (page /stats, 12/12/2026) —
 *  partie PURE (types, requête SQL, modèle de vue), importable côté client.
 *  Lecture D1 : lib/units-by-age-communities-server.ts.
 *
 *  Question : « à l'âge du bronze, les joueurs Europe fabriquent en moyenne
 *  ≈ X unités par partie, Asie ≈ Y ». Source : registre
 *  replay_player_games (aucune migration) —
 *  - units_by_age : JSON [[bucket, gameId, total], …] = les 3 TYPES
 *    les plus produits par âge (DIGEST_MAX_UNITS_PER_AGE), BÂTIMENTS
 *    COMPRIS ; le total d'un âge est un PLANCHER (somme des types phares
 *    qui ne sont pas des bâtiments) — libellé comme tel dans la vue ;
 *  - bâtiments exclus du compte (mêmes catégories que la carte « Troupes
 *    créées ») : liste d'ids liée en paramètre JSON ;
 *  - communauté selon l'âge : pierre = aucune (une ligne « tous les
 *    joueurs ») ; bronze = bronze_nation (2 Europe, 3 Asie) ; fer = branche
 *    4-7 lue dans les ids du top-3 fer (« 3/ee/… »), repli last_nation 4-7,
 *    sinon écarté ; industriel = last_nation (nation industrielle, 8+).
 *
 *  Dénominateur (corrections de revue 12/12, B1/R1/R2) = participations
 *  MESURÉES et éligibles pour l'âge :
 *  - units_by_age non vide (digests v1 écartés, jamais comptés 0) ;
 *  - âge ATTEINT (last_age_research ⇒ rang, BUCKET_MIN_RANK) : un âge non
 *    atteint n'entre ni au numérateur ni au dénominateur ;
 *  - top-3 de l'âge composé uniquement de bâtiments ⇒ âge NON mesuré pour
 *    cette participation (les unités sont au-delà du top-3) ⇒ écarté ;
 *  - âge atteint sans aucune entrée = vrai zéro (rien produit de l'âge) ;
 *  - communauté connue pour l'âge.
 *  Une participation dont UNE entrée est invalide (non tableau, quantité
 *  non finie / négative / hors bornes) est écartée en entier (discipline mission C : jamais de 0 inventé). */
import { AVERAGE_MIN_SAMPLE, averageState, type AverageState, type StatsCategory } from "@/lib/season-averages";

export type AgeBucket = "stone" | "bronze" | "iron" | "industrial1" | "industrial2";
export const AGE_BUCKETS: readonly AgeBucket[] = ["stone", "bronze", "iron", "industrial1", "industrial2"];

/** Base de la communauté d'un âge : aucune (pierre), nation du bronze,
 *  branche du fer (4-7), nation finale (industriel). */
export type CommunityBasis = "none" | "bronze" | "iron" | "last";
export const BUCKET_BASIS: Record<AgeBucket, CommunityBasis> = {
  stone: "none",
  bronze: "bronze",
  iron: "iron",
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

/** Rang d'âge atteint depuis last_age_research (dernière recherche de
 *  transition, chronologique — lib/replay/parser.ts) : 1 bronze, 2 fer,
 *  3 Moyen Âge, 4 Moyen Âge tardif, 5 Industriel I, 6 Industriel II
 *  (ids de lib/replay/age-nation.ts). NULL = aucune transition = pierre. */
export const AGE_RANK_RESEARCH: ReadonlyArray<readonly [number, readonly number[]]> = [
  [1, [3, 4, 90, 91]],
  [2, [1, 2]],
  [3, [5, 6, 7, 8]],
  [4, [9, 15, 16, 17, 66]],
  [5, [59, 61, 62, 63, 64, 65, 67, 68, 69, 70, 71, 72, 73]],
  [6, [93, 114, 115, 116, 118, 121, 125, 126, 131, 135, 136, 145, 146]],
];

/** Rang minimal pour qu'un âge d'unités compte (R1 : âge non atteint ⇒ ni
 *  numérateur ni dénominateur). */
export const BUCKET_MIN_RANK: Record<AgeBucket, number> = {
  stone: 0,
  bronze: 1,
  iron: 2,
  industrial1: 5,
  industrial2: 6,
};

/** Branches du fer lues dans le chemin des unités (« WarSelection/3/ee/… ») :
 *  mêmes ids que les nations 4-7 de lib/replay/age-nation.ts. Les unités
 *  communes (3/e, 3/a) ne disent rien de la branche. */
export const IRON_BRANCHES: ReadonlyArray<readonly [string, number]> = [
  ["ew", 4],
  ["ee", 5],
  ["aw", 6],
  ["ae", 7],
];

/** Agrégat en UNE requête (une passe json_each par participation).
 *  Paramètres numérotés : ?1 saison, ?2 ids de bâtiments (JSON), ?3 mode.
 *  Règles (revue 12/12) :
 *  - B1 : un âge présent dont le top-3 ne contient QUE des bâtiments n'est
 *    pas mesuré (ses unités sont au-delà du top-3) ⇒ écarté, jamais 0 ;
 *  - R1 : un âge ne compte que s'il est atteint (rang ≥ BUCKET_MIN_RANK) ;
 *    âge atteint sans AUCUNE entrée = vrai zéro (liste complète, vide) ;
 *  - R2 : nation du fer = branche des unités du top-3 fer (unique), sinon
 *    last_nation si c'est une branche (4-7), sinon écarté ;
 *  - entrée non tableau / quantité non finie, négative ou > max ⇒ toute la
 *    participation est écartée. */
export function unitsByAgeCommunitiesSql(category: StatsCategory): string {
  const modeFilter = category === "all" ? "" : " AND g.category = ?3";
  const rank = AGE_RANK_RESEARCH.map(([r, ids]) => `WHEN lar IN (${ids.join(", ")}) THEN ${r}`).join(" ");
  const branch = IRON_BRANCHES.map(([seg, n]) => `WHEN 'WarSelection/3/${seg}/' THEN ${n}`).join(" ");
  const minRank = (Object.entries(BUCKET_MIN_RANK) as Array<[AgeBucket, number]>)
    .map(([b, r]) => `('${b}', ${r})`)
    .join(", ");
  const isArr = "j.type = 'array'";
  const bucket = `CASE WHEN ${isArr} THEN json_extract(j.value, '$[0]') END`;
  const id = `CASE WHEN ${isArr} THEN json_extract(j.value, '$[1]') END`;
  const n = `CASE WHEN ${isArr} THEN json_extract(j.value, '$[2]') END`;
  const building = `(${id} IN (SELECT value FROM json_each(?2)))`;
  // Une seule extraction de l'id : préfixe de 18 caractères « WarSelection/3/xx/ ».
  const ironBranch = `CASE WHEN ${bucket} = 'iron' THEN CASE substr(${id}, 1, 18) ${branch} END END`;
  return `WITH b(bucket, min_rank) AS (VALUES ${minRank}),
s AS (
  SELECT g.rowid AS rid, ${bucket} AS bucket,
    MIN(g.bronze_nation) AS bn, MIN(g.last_nation) AS ln,
    MIN(g.last_age_research) AS lar,
    SUM(CASE WHEN ${building} THEN 0 ELSE ${n} END) AS total,
    SUM(CASE WHEN ${building} THEN 0 ELSE 1 END) AS units_n,
    MIN(${ironBranch}) AS bmin, MAX(${ironBranch}) AS bmax,
    MAX(NOT ${isArr} OR typeof(${n}) NOT IN ('integer', 'real') OR ${n} < 0
        OR ${n} > ${UNIT_COUNT_MAX}) AS bad
  FROM replay_player_games AS g, json_each(g.units_by_age) AS j
  WHERE g.season = ?1${modeFilter} AND json_valid(g.units_by_age)
  GROUP BY g.rowid, 2
),
p AS (
  SELECT rid, bn, ln, CASE WHEN lar IS NULL THEN 0 ${rank} END AS age_rank
  FROM (SELECT rid, MIN(bn) AS bn, MIN(ln) AS ln, MIN(lar) AS lar FROM s GROUP BY rid HAVING MAX(bad) = 0)
),
q AS (
  SELECT b.bucket AS bucket,
    CASE b.bucket
      WHEN 'stone' THEN 0
      WHEN 'bronze' THEN p.bn
      WHEN 'iron' THEN CASE
        WHEN s.bmin IS NOT NULL THEN CASE WHEN s.bmin = s.bmax THEN s.bmin END
        WHEN p.ln BETWEEN 4 AND 7 THEN p.ln END
      ELSE p.ln END AS nation,
    COALESCE(s.total, 0) AS total
  FROM p CROSS JOIN b LEFT JOIN s ON s.rid = p.rid AND s.bucket = b.bucket
  WHERE (b.min_rank = 0 OR p.age_rank >= b.min_rank)
    AND (s.rid IS NULL OR s.units_n > 0)
)
SELECT bucket, nation, COUNT(*) AS games, SUM(total) AS units
FROM q
WHERE bucket = 'stone'
  OR (bucket = 'bronze' AND nation IN (2, 3))
  OR (bucket = 'iron' AND nation BETWEEN 4 AND 7)
  OR (bucket IN ('industrial1', 'industrial2') AND nation BETWEEN 8 AND ${NATION_MAX})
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
  if (bucket === "iron") return n >= 4 && n <= 7 ? n : null;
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

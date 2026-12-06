/** Fiche de combat — note de match 0–10, lettre S/A/B/C/D, ADN 5 axes en
 *  percentile (refonte M0, 05/12/2026 : SIGNATURES FIGÉES).
 *
 *  Propriété : M0 fige les types et les helpers purs ci-dessous (testés,
 *  tests/replay-rating.test.ts). La mission M1 implémente l'extraction des
 *  métriques depuis le digest v4 / l'analyse (`playerMetrics`), le calcul des
 *  axes (`ratePlayer`) et les exploits (`buildExploits`) — sans changer les
 *  signatures exportées ici (ajouts permis, ruptures interdites).
 *
 *  Règles : rien d'inventé (une métrique absente ⇒ axe `null`, jamais 0) ;
 *  percentile global seulement si n ≥ BENCHMARK_MIN_N, sinon comparaison
 *  intra-partie. Module pur, sans binding serveur (importable par le
 *  récolteur via tsx et par le navigateur). */
import type { CatalogKey } from "@/lib/i18n/catalog/types";
import type { DigestPlayer, ReplayDigest } from "./digest";

/* ------------------------------------------------------------------ */
/* Axes et métriques                                                   */
/* ------------------------------------------------------------------ */

/** Les 5 axes de l'ADN de jeu (ordre FIXE d'affichage du radar). */
export const RATING_AXES = ["economy", "production", "combat", "construction", "technology"] as const;
export type RatingAxis = (typeof RATING_AXES)[number];

/** Métriques benchmarkées (clé `metric` de la table replay_benchmarks). */
export const BENCHMARK_METRICS = [
  "res_total", // rf + rw + ri
  "res_per_min", // res_total / durée (min)
  "units_created", // c
  "kills", // k
  "kd", // k / max(1, l)
  "army_max", // am
  "buildings", // b
  "researches", // rs
  "bronze_ms", // premier passage d'âge (ageReach) — plus bas = meilleur
  "rating", // rt (note ×10)
] as const;
export type BenchmarkMetric = (typeof BENCHMARK_METRICS)[number];

/** Métriques où une valeur PLUS BASSE est meilleure (percentile inversé). */
export const LOWER_IS_BETTER: ReadonlySet<BenchmarkMetric> = new Set(["bronze_ms"]);

/** Composition des axes : métriques et poids (somme = 1 par axe). */
export const AXIS_METRICS: Record<RatingAxis, ReadonlyArray<readonly [BenchmarkMetric, number]>> = {
  economy: [
    ["res_total", 0.5],
    ["res_per_min", 0.5],
  ],
  production: [["units_created", 1]],
  combat: [
    ["kills", 0.4],
    ["kd", 0.35],
    ["army_max", 0.25],
  ],
  construction: [["buildings", 1]],
  technology: [
    ["researches", 0.6],
    ["bronze_ms", 0.4],
  ],
};

/** Valeurs brutes d'un joueur pour une partie (null = non mesuré). */
export type PlayerMetrics = Record<BenchmarkMetric, number | null>;

/* ------------------------------------------------------------------ */
/* Benchmarks                                                          */
/* ------------------------------------------------------------------ */

/** Seuil de démarrage à froid : en dessous, pas de percentile global. */
export const BENCHMARK_MIN_N = 30;

/** Ligne de replay_benchmarks telle qu'exposée par GET /api/replay/benchmarks. */
export interface BenchmarkQuantiles {
  mode: "big" | "solo";
  season: string; // AAAA-MM | "all"
  metric: BenchmarkMetric;
  n: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
}

/** Réponse de GET /api/replay/benchmarks?mode=&season= (contrat M1 ↔ M3). */
export interface BenchmarksResponse {
  mode: "big" | "solo";
  season: string;
  /** Une entrée par métrique disponible (absente ⇒ jamais mesurée). */
  metrics: Partial<Record<BenchmarkMetric, BenchmarkQuantiles>>;
  updatedAt: string | null;
}

const QUANTILE_POINTS: ReadonlyArray<readonly [keyof BenchmarkQuantiles, number]> = [
  ["p10", 10],
  ["p25", 25],
  ["p50", 50],
  ["p75", 75],
  ["p90", 90],
  ["p95", 95],
  ["p99", 99],
];

/** Benchmark exploitable pour un référentiel global : n ≥ seuil ET
 *  distribution non dégénérée (p10 < p99). Des quantiles tous égaux (ex.
 *  units_created/buildings à 0 partout quand les digests ne portent pas
 *  le champ, constaté en prod 2026-12) placeraient n'importe quelle valeur
 *  au top 1 % : on retombe alors sur l'intra-partie (mission m11). */
export function benchmarkUsable(q: BenchmarkQuantiles | undefined, minN: number = BENCHMARK_MIN_N): boolean {
  return !!q && q.n >= minN && Number.isFinite(q.p10) && Number.isFinite(q.p99) && q.p99 > q.p10;
}

/** Percentile (0–100) d'une valeur par interpolation linéaire entre les
 *  quantiles stockés. Sous p10 : interpolation 0→10 depuis 0 (métriques
 *  positives) ; au-delà de p99 : 99→100 plafonné. `null` si n < seuil ou
 *  valeur absente. Inversé pour LOWER_IS_BETTER. */
export function percentileFromQuantiles(
  value: number | null | undefined,
  q: BenchmarkQuantiles | undefined,
  minN: number = BENCHMARK_MIN_N,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || !q || q.n < minN) return null;
  const pts = QUANTILE_POINTS.map(([k, p]) => [q[k] as number, p] as const);
  let pct: number;
  const p10 = pts[0][0];
  if (value <= p10) {
    pct = p10 > 0 ? (10 * Math.max(0, value)) / p10 : value >= p10 ? 10 : 0;
  } else if (value >= pts[pts.length - 1][0]) {
    pct = 99 + (value > pts[pts.length - 1][0] ? 1 : 0);
  } else {
    pct = 50;
    for (let i = 0; i < pts.length - 1; i++) {
      const [v0, p0] = pts[i];
      const [v1, p1] = pts[i + 1];
      if (value >= v0 && value <= v1) {
        pct = v1 === v0 ? p1 : p0 + ((value - v0) / (v1 - v0)) * (p1 - p0);
        break;
      }
    }
  }
  pct = Math.max(0, Math.min(100, pct));
  return LOWER_IS_BETTER.has(q.metric) ? 100 - pct : pct;
}

/** Percentile intra-partie (repli à froid) : rang de `value` parmi `values`
 *  (0 = pire, 100 = meilleur ; égalités au rang moyen). */
export function percentileWithin(
  value: number | null | undefined,
  values: ReadonlyArray<number | null | undefined>,
  lowerIsBetter = false,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const xs = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (xs.length <= 1) return null;
  let below = 0;
  let equal = 0;
  for (const x of xs) {
    if (lowerIsBetter ? x > value : x < value) below++;
    else if (x === value) equal++;
  }
  return (100 * (below + (equal - 1) / 2)) / (xs.length - 1);
}

/* ------------------------------------------------------------------ */
/* Note et lettre                                                      */
/* ------------------------------------------------------------------ */

export type RatingGrade = "S" | "A" | "B" | "C" | "D";

/** Seuils de lettre sur la note 0–10 (bornes basses incluses). */
export const GRADE_THRESHOLDS: ReadonlyArray<readonly [RatingGrade, number]> = [
  ["S", 8.5],
  ["A", 7],
  ["B", 5.5],
  ["C", 4],
  ["D", 0],
];

export function gradeOf(score: number): RatingGrade {
  for (const [grade, min] of GRADE_THRESHOLDS) if (score >= min) return grade;
  return "D";
}

/* --- Notes PAR MÉTRIQUE S+ → E (mission m11, 06/12/2026) ---
 *
 *  Distincte de la lettre de fiche (`gradeOf`, note 0–10 → S…D) : ici une
 *  lettre par métrique, attribuée par SEUILS explicites (« S+ = tel
 *  exploit »), jamais par un percentile flottant affiché tel quel.
 *
 *  Référentiel global (benchmark n ≥ seuil) — percentile ORIENTÉ (déjà
 *  inversé par percentileFromQuantiles pour LOWER_IS_BETTER, donc bronze_ms
 *  « plus bas = mieux » applique les seuils inversés sans cas particulier) :
 *    S+ ≥ 99 (top 1 %) · S ≥ 95 (top 5 %) · A ≥ 90 (top 10 %)
 *    B ≥ 50 (au-dessus de la médiane) · C ≥ 25 (sous la médiane)
 *    D ≥ 5 (quartile bas) · E < 5 (bottom 5 %) ou valeur nulle.
 *  Repli intra-partie (pas de benchmark) :
 *    S+ = 1er de la partie avec écart franc (≥ 25 %) sur le 2e ;
 *    S  = 1er de la partie (égalité comprise) ;
 *    A…D = mêmes seuils sur le percentile de rang intra-partie ;
 *    E  = valeur nulle, ou dernier/bottom 5 % d'une partie d'au moins
 *         METRIC_GRADE_MIN_E_PLAYERS joueurs (en 1v1, le 2e reste D).
 *  Valeur nulle : 0 pour une métrique « plus haut = mieux » (aucune
 *  ressource, aucun kill…). Valeur absente (non mesurée) ⇒ pas de note. */
export const METRIC_GRADES = ["S+", "S", "A", "B", "C", "D", "E"] as const;
export type MetricGrade = (typeof METRIC_GRADES)[number];

/** Seuils sur le percentile orienté 0–100 (bornes basses incluses). */
export const METRIC_GRADE_THRESHOLDS: ReadonlyArray<readonly [MetricGrade, number]> = [
  ["S+", 99],
  ["S", 95],
  ["A", 90],
  ["B", 50],
  ["C", 25],
  ["D", 5],
  ["E", 0],
];

/** Écart « franc » du 1er sur le 2e en intra-partie (S+) : +25 %. */
export const METRIC_GRADE_CLEAR_MARGIN = 0.25;
/** Taille minimale de partie pour un E de rang en intra-partie. */
export const METRIC_GRADE_MIN_E_PLAYERS = 8;

export interface MetricGradeInput {
  metric: BenchmarkMetric;
  value: number | null;
  /** Percentile orienté 0–100 (global ou intra-partie selon `scope`). */
  percentile: number | null;
  scope: ComparisonScope;
  /** Rang dans la partie (1 = meilleur) et nombre de valeurs connues. */
  position: number | null;
  of: number;
  /** Meilleure valeur des AUTRES joueurs (2e si je suis 1er) — S+ intra. */
  runnerUp?: number | null;
}

export interface MetricGradeResult {
  grade: MetricGrade;
  scope: ComparisonScope;
}

/** Lettre d'un percentile orienté selon METRIC_GRADE_THRESHOLDS. */
export function gradeFromPercentile(pct: number): MetricGrade {
  for (const [grade, min] of METRIC_GRADE_THRESHOLDS) if (pct >= min) return grade;
  return "E";
}

/** Écart franc du 1er : (meilleur − 2e) / 2e ≥ marge (sens inversé si
 *  plus bas = mieux). 2e nul et meilleur > 0 ⇒ écart franc. */
function clearLead(metric: BenchmarkMetric, best: number, runnerUp: number): boolean {
  if (LOWER_IS_BETTER.has(metric)) return best > 0 && runnerUp / best >= 1 + METRIC_GRADE_CLEAR_MARGIN;
  if (runnerUp <= 0) return best > 0;
  return best / runnerUp >= 1 + METRIC_GRADE_CLEAR_MARGIN;
}

/** Note S+ → E d'une métrique (null = non mesurée ou incomparable). */
export function metricGrade(input: MetricGradeInput): MetricGradeResult | null {
  const { metric, value, percentile, scope, position, of } = input;
  if (value === null || !Number.isFinite(value)) return null;
  const lower = LOWER_IS_BETTER.has(metric);
  if (!lower && value <= 0) return { grade: "E", scope };
  if (scope === "global") {
    return percentile === null || !Number.isFinite(percentile)
      ? null
      : { grade: gradeFromPercentile(percentile), scope };
  }
  if (of < 2 || position === null) return null;
  if (position === 1) {
    const r = input.runnerUp;
    const clear =
      typeof r === "number" && Number.isFinite(r) && r !== value && clearLead(metric, value, r);
    return { grade: clear ? "S+" : "S", scope };
  }
  const pct = percentile ?? 0;
  let grade = gradeFromPercentile(Math.min(pct, 94.99)); // S/S+ réservés au 1er
  if (grade === "E" && of < METRIC_GRADE_MIN_E_PLAYERS) grade = "D";
  return { grade, scope };
}

/** Note 0–10 (1 décimale) à partir des percentiles d'axes et de la part
 *  d'impact `s` (0–100). Axes null ignorés ; aucun axe ⇒ null.
 *  Formule figée : moyenne des axes (0–100) pondérée 80 %, impact 20 %. */
export function combineScore(axes: Partial<Record<RatingAxis, number | null>>, share?: number): number | null {
  const known = RATING_AXES.map((a) => axes[a]).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (known.length === 0) return null;
  const mean = known.reduce((sum, v) => sum + v, 0) / known.length;
  const impact = typeof share === "number" && Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : mean;
  const raw = (0.8 * mean + 0.2 * impact) / 10;
  return Math.round(Math.max(0, Math.min(10, raw)) * 10) / 10;
}

/** Note ×10 entière pour le champ digest `rt` (7,4 → 74). */
export const toDigestRating = (score: number): number => Math.max(0, Math.min(100, Math.round(score * 10)));
export const fromDigestRating = (rt: number): number => Math.max(0, Math.min(10, rt / 10));

/* ------------------------------------------------------------------ */
/* Résultat (contrat M1 → M3/M5a)                                      */
/* ------------------------------------------------------------------ */

/** Origine de la comparaison affichée : globale (n ≥ seuil) ou intra-partie. */
export type ComparisonScope = "global" | "match";

export interface PlayerRating {
  name: string;
  /** Note 0,0–10,0 ; null si aucune métrique exploitable. */
  score: number | null;
  grade: RatingGrade | null;
  /** Percentile 0–100 par axe (null = non mesuré). */
  axes: Record<RatingAxis, number | null>;
  scope: ComparisonScope;
  /** Taille d'échantillon du benchmark utilisé (0 en intra-partie). */
  sampleSize: number;
  /** Meilleure note de la partie (liseré « Player of the Match »). */
  playerOfTheMatch: boolean;
}

/** Exploit factuel : toujours « valeur + contexte + rang ». */
export interface Exploit {
  /** Clé de catalogue i18n (lib/i18n/catalog) du gabarit de phrase. */
  key: string;
  metric: BenchmarkMetric;
  value: number;
  /** Rang/percentile : « top 4 % » (global) ou « 1er de la partie ». */
  rank: { scope: ComparisonScope; topPercent?: number; position?: number; of?: number };
  /** Record personnel du joueur (profil) — optionnel. */
  personalBest?: boolean;
}

/* --- Extraction des métriques (helper M0, consommé par rateMatch/buildExploits/benchmarks) --- */

/** Extrait les métriques brutes d'un joueur du digest (v4 ; v3 ⇒ partiel). */
export function playerMetrics(p: DigestPlayer, digest: Pick<ReplayDigest, "durationS" | "ageReach">): PlayerMetrics {
  const res = p.rf !== undefined || p.rw !== undefined || p.ri !== undefined ? (p.rf ?? 0) + (p.rw ?? 0) + (p.ri ?? 0) : null;
  const minutes = digest.durationS > 0 ? digest.durationS / 60 : 0;
  const reach = digest.ageReach?.find(([name]) => name === p.n)?.[1];
  const bronze = reach && reach.length > 0 ? Math.min(...reach.map(([, t]) => t)) : null;
  return {
    res_total: res,
    res_per_min: res !== null && minutes > 0 ? res / minutes : null,
    units_created: p.c ?? null,
    kills: p.k,
    kd: p.k / Math.max(1, p.l),
    army_max: p.am ?? null,
    buildings: p.b ?? null,
    researches: p.rs ?? null,
    bronze_ms: bronze,
    rating: p.rt ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* M1 — note de match (axes) et exploits                               */
/* ------------------------------------------------------------------ */

/** Métriques de TOUS les joueurs d'une partie, avec la règle de mesure au
 *  niveau du match : si AUCUN joueur n'a tué ni perdu une seule unité
 *  (Σ k + l = 0), les kills n'ont pas été mesurés par le replay (extraData
 *  des pertes absent — constaté sur 100 % des big de 2026-12 en production)
 *  ⇒ kills et K/D valent null pour tous, jamais 0 inventé. Source unique
 *  pour rateMatch, buildExploits et les benchmarks. */
export function matchPlayerMetrics(digest: RatableDigest): PlayerMetrics[] {
  const players = digest.players ?? [];
  const killsMeasured = players.some((p) => p.k > 0 || p.l > 0);
  const rows = players.map((p) => {
    const m = playerMetrics(p, digest);
    return killsMeasured ? m : { ...m, kills: null, kd: null };
  });
  // Même règle pour les métriques de comptage (mission m10) : une métrique
  // nulle chez TOUS les joueurs de la partie n'a pas été mesurée (digests
  // archivés avec c = b = 0 faute de stats d'unités) ⇒ null, pas 0.
  for (const metric of MATCH_MEASURED_COUNTS) {
    if (!rows.some((m) => (m[metric] ?? 0) > 0)) for (const m of rows) m[metric] = null;
  }
  return rows;
}

/** Métriques de comptage dont le « tout à 0 dans la partie » signifie
 *  « non mesuré » (cf. matchPlayerMetrics). */
const MATCH_MEASURED_COUNTS: ReadonlyArray<BenchmarkMetric> = ["units_created", "buildings", "army_max", "researches"];

/** Métriques de comptage (valeurs ≥ 0, une médiane globale à 0 est
 *  non significative). */
export const COUNT_METRICS: ReadonlySet<BenchmarkMetric> = new Set([
  "res_total",
  "res_per_min",
  "units_created",
  "kills",
  "army_max",
  "buildings",
  "researches",
]);

/** Benchmark exploitable pour un percentile global : présent, de la bonne
 *  métrique, n ≥ seuil, et NON dégénéré (médiane à 0 sur une métrique de
 *  comptage). Sinon le client retombe sur
 *  la comparaison intra-partie : jamais de « P100 / médiane 0 » mensonger. */
export function isUsableBenchmark(
  q: BenchmarkQuantiles | undefined | null,
  metric: BenchmarkMetric,
  minN: number = BENCHMARK_MIN_N,
): q is BenchmarkQuantiles {
  if (!q || q.metric !== metric || !(q.n >= minN)) return false;
  if (!Number.isFinite(q.p50) || !Number.isFinite(q.p10) || !Number.isFinite(q.p99)) return false;
  if (COUNT_METRICS.has(metric) && q.p50 <= 0) return false;
  return true;
}

/** Options communes : benchmarks globaux du mode/saison (GET
 *  /api/replay/benchmarks) ; absents ⇒ comparaison intra-partie. */
export interface RateOptions {
  benchmarks?: BenchmarksResponse | null;
  /** Seuil de démarrage à froid (défaut BENCHMARK_MIN_N). */
  minN?: number;
}

type RatableDigest = Pick<ReplayDigest, "players" | "durationS" | "ageReach">;

const AXIS_METRIC_LIST: ReadonlyArray<BenchmarkMetric> = [
  ...new Set(RATING_AXES.flatMap((axis) => AXIS_METRICS[axis].map(([m]) => m))),
];

/** Référentiel de comparaison d'une partie. Global UNIQUEMENT si chaque
 *  métrique d'axe mesurée chez au moins un joueur dispose d'un benchmark
 *  n ≥ seuil — sinon tout est intra-partie (pas de mélange de référentiels :
 *  les notes d'une même partie restent comparables entre elles). */
function matchScope(
  metrics: ReadonlyArray<PlayerMetrics>,
  opts: RateOptions,
): { scope: ComparisonScope; sampleSize: number } {
  const minN = opts.minN ?? BENCHMARK_MIN_N;
  const bench = opts.benchmarks?.metrics;
  if (!bench) return { scope: "match", sampleSize: 0 };
  let sampleSize = Number.POSITIVE_INFINITY;
  let measured = 0;
  for (const metric of AXIS_METRIC_LIST) {
    if (!metrics.some((m) => m[metric] !== null)) continue;
    measured++;
    const q = bench[metric];
    if (!isUsableBenchmark(q, metric, minN)) return { scope: "match", sampleSize: 0 };
    sampleSize = Math.min(sampleSize, q.n);
  }
  return measured > 0 ? { scope: "global", sampleSize } : { scope: "match", sampleSize: 0 };
}

/** Percentile d'une métrique dans le référentiel choisi (null = non mesuré). */
function metricPercentile(
  metric: BenchmarkMetric,
  index: number,
  metrics: ReadonlyArray<PlayerMetrics>,
  scope: ComparisonScope,
  opts: RateOptions,
): number | null {
  const value = metrics[index][metric];
  if (scope === "global")
    return percentileFromQuantiles(value, opts.benchmarks?.metrics?.[metric], opts.minN ?? BENCHMARK_MIN_N);
  return percentileWithin(
    value,
    metrics.map((m) => m[metric]),
    LOWER_IS_BETTER.has(metric),
  );
}

/** Axe = moyenne pondérée des percentiles de ses métriques mesurées (poids
 *  renormalisés sur les métriques présentes) ; aucune ⇒ null. */
function axisValue(percentiles: ReadonlyArray<readonly [number | null, number]>): number | null {
  let weight = 0;
  let total = 0;
  for (const [pct, w] of percentiles) {
    if (pct === null) continue;
    weight += w;
    total += pct * w;
  }
  return weight > 0 ? total / weight : null;
}

/** Notes de TOUS les joueurs d'une partie (ordre de `digest.players`).
 *  Axes : percentiles (global si benchmarks suffisants, sinon intra-partie).
 *  Impact (20 %) : percentile intra-partie de la part d'impact `s` (la part
 *  est relative à l'équipe : elle ne se compare qu'au sein du match).
 *  « Player of the Match » : meilleure note (ex æquo tous marqués). */
export function rateMatch(digest: RatableDigest, opts: RateOptions = {}): PlayerRating[] {
  const players = digest.players ?? [];
  const metrics = matchPlayerMetrics(digest);
  const { scope, sampleSize } = matchScope(metrics, opts);
  const shares = players.map((p) => (typeof p.s === "number" ? p.s : null));
  const ratings: PlayerRating[] = players.map((p, i) => {
    const axes = {} as Record<RatingAxis, number | null>;
    for (const axis of RATING_AXES) {
      const value = axisValue(
        AXIS_METRICS[axis].map(([metric, w]) => [metricPercentile(metric, i, metrics, scope, opts), w] as const),
      );
      axes[axis] = value === null ? null : Math.round(value * 10) / 10;
    }
    const impact = percentileWithin(shares[i], shares);
    const score = combineScore(axes, impact ?? undefined);
    return {
      name: p.n,
      score,
      grade: score === null ? null : gradeOf(score),
      axes,
      scope,
      sampleSize,
      playerOfTheMatch: false,
    };
  });
  const best = Math.max(...ratings.map((r) => (r.score === null ? Number.NEGATIVE_INFINITY : r.score)));
  if (Number.isFinite(best)) for (const r of ratings) r.playerOfTheMatch = r.score === best;
  return ratings;
}

/** Note d'UN joueur (par objet ou pseudo) dans sa partie ; null si absent.
 *  La note dépend des autres joueurs (repli intra-partie, impact, POTM). */
export function ratePlayer(
  player: DigestPlayer | string,
  digest: RatableDigest,
  opts: RateOptions = {},
): PlayerRating | null {
  const name = typeof player === "string" ? player : player.n;
  const index = (digest.players ?? []).findIndex((p) => p.n === name);
  return index < 0 ? null : rateMatch(digest, opts)[index];
}

/* --- Exploits factuels --- */

/** Gabarits i18n de la valeur d'un exploit (section replay.exploit.metric). */
export const EXPLOIT_METRIC_KEYS = {
  res_total: "replay.exploit.metric.res_total",
  res_per_min: "replay.exploit.metric.res_per_min",
  units_created: "replay.exploit.metric.units_created",
  kills: "replay.exploit.metric.kills",
  kd: "replay.exploit.metric.kd",
  army_max: "replay.exploit.metric.army_max",
  buildings: "replay.exploit.metric.buildings",
  researches: "replay.exploit.metric.researches",
  bronze_ms: "replay.exploit.metric.bronze_ms",
} as const satisfies Partial<Record<BenchmarkMetric, CatalogKey>>;

export type ExploitMetric = keyof typeof EXPLOIT_METRIC_KEYS;
/** Métriques candidates aux exploits (la note a son propre affichage). */
export const EXPLOIT_METRICS = Object.keys(EXPLOIT_METRIC_KEYS) as ExploitMetric[];

/** Seuil d'un exploit global : top 25 % du mode sur la saison. */
export const EXPLOIT_GLOBAL_MAX_TOP = 25;

export interface ExploitOptions extends RateOptions {
  /** Records personnels antérieurs (profil) : battu ⇒ personalBest. */
  personalBests?: Partial<Record<BenchmarkMetric, number>>;
  /** Nombre maximal d'exploits rendus (défaut : tous, triés). */
  limit?: number;
}

const better = (metric: BenchmarkMetric, a: number, b: number): boolean =>
  LOWER_IS_BETTER.has(metric) ? a < b : a > b;

/** Exploits d'un joueur : chaque entrée = valeur mesurée + contexte + rang.
 *  Règle « rien d'inventé » (cf. medals.ts) : métrique absente ou nulle ⇒
 *  aucun exploit ; « meilleur de la partie » exige un joueur strictement
 *  moins bon (pas d'exploit sur une égalité générale) ; « top X % » exige un
 *  benchmark n ≥ seuil. Tri : du plus rare au plus commun ; ressources
 *  totales et par minute dédoublonnées (la plus rare reste). */
export function buildExploits(
  player: DigestPlayer | string,
  digest: RatableDigest,
  opts: ExploitOptions = {},
): Exploit[] {
  const players = digest.players ?? [];
  const name = typeof player === "string" ? player : player.n;
  const index = players.findIndex((p) => p.n === name);
  if (index < 0) return [];
  const all = matchPlayerMetrics(digest);
  const mine = all[index];
  const minN = opts.minN ?? BENCHMARK_MIN_N;
  const found: Array<{ exploit: Exploit; rarity: number }> = [];
  for (const metric of EXPLOIT_METRICS) {
    const value = mine[metric];
    if (value === null || !Number.isFinite(value) || value <= 0) continue;
    const others = all
      .map((m, i) => (i === index ? null : m[metric]))
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const position = 1 + others.filter((v) => better(metric, v, value)).length;
    const of = others.length + 1;
    const strictlyWorse = others.some((v) => better(metric, value, v));
    const previous = opts.personalBests?.[metric];
    const personalBest =
      typeof previous === "number" && Number.isFinite(previous) && better(metric, value, previous);
    const q = opts.benchmarks?.metrics?.[metric];
    const pct = q && q.metric === metric ? percentileFromQuantiles(value, q, minN) : null;
    const topPercent = pct === null ? null : Math.max(1, Math.ceil(100 - pct));
    let rank: Exploit["rank"] | null = null;
    let rarity = 100;
    if (topPercent !== null && topPercent <= EXPLOIT_GLOBAL_MAX_TOP) {
      rank = { scope: "global", topPercent };
      rarity = topPercent;
    } else if (position === 1 && strictlyWorse) {
      rank = { scope: "match", position, of };
      rarity = (100 * position) / of;
    } else if (personalBest && of >= 2) {
      rank = { scope: "match", position, of };
      rarity = (100 * position) / of;
    }
    if (!rank) continue;
    found.push({
      exploit: {
        key: EXPLOIT_METRIC_KEYS[metric],
        metric,
        value,
        rank,
        ...(personalBest ? { personalBest: true } : {}),
      },
      rarity,
    });
  }
  const res = found.filter((f) => f.exploit.metric === "res_total" || f.exploit.metric === "res_per_min");
  if (res.length === 2) {
    const weaker = res[0].rarity <= res[1].rarity ? res[1] : res[0];
    found.splice(found.indexOf(weaker), 1);
  }
  found.sort(
    (a, b) =>
      a.rarity - b.rarity ||
      Number(b.exploit.personalBest ?? false) - Number(a.exploit.personalBest ?? false) ||
      EXPLOIT_METRICS.indexOf(a.exploit.metric as ExploitMetric) -
        EXPLOIT_METRICS.indexOf(b.exploit.metric as ExploitMetric),
  );
  const limit = opts.limit ?? Number.POSITIVE_INFINITY;
  return found.slice(0, Math.max(0, limit)).map((f) => f.exploit);
}

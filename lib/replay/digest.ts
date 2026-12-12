/** Digest statistique public d'un replay — construit CÔTÉ CLIENT (le
 *  navigateur a parsé le replay via l'API officielle) puis joint à la
 *  soumission /api/replay/submit. Module pur, sans binding serveur : le
 *  serveur re-valide ce digest dans lib/replay-stats.ts (cleanDigest).
 *  Saison/catégorie/points : calculés côté serveur (cf. replay-stats). */
import type { ReplayAnalysis } from "./analysis";
import { playerMultiRow, playerSeries } from "./analysis";
import { rateMatch, toDigestRating } from "./rating";
import { computeMedals, medalsOfPlayer } from "./medals";
import getAgeNation from "./age-nation";
import { UNIT_AGE_BUCKETS, unitAgeBucket } from "./wsva-view";
import { researchesIndex } from "@/lib/researches";
import { buildContributions, destructionCategory } from "./contributions";
import type { Player, ReplayParseSuccess } from "./structure";

export interface DigestPlayer {
  /** Pseudo (clé du ladder). */
  n: string;
  /** Victoire (0/1). */
  w: 0 | 1;
  /** MVP du match (0/1). */
  m: 0 | 1;
  /** Unités tuées (dénombrement). */
  k: number;
  /** Unités perdues (dénombrement). */
  l: number;
  /* --- V3 profil joueur (01/11/2026), bornes miroir cleanDigest --- */
  /** MMR (rating du replay), si présent. */
  r?: number;
  /** Part d'impact de l'équipe (0-100). */
  s?: number;
  /** Nation du bronze (2=Europe, 3=Asie). */
  bn?: number;
  /** Dernière nation/branche atteinte. */
  ln?: number;
  /** Dernière recherche d'âge (id). */
  la?: number;
  /** Médailles gagnées (clés lib/replay/medals.ts). Conservées pour la
   *  compatibilité ; plus affichées après la refonte (fiche de combat). */
  md?: string[];
  /* --- V4 fiche de combat (refonte M0, 05/12/2026) — TOUS optionnels,
   *  additifs, bornes miroir cleanDigest (DIGEST_V4_BOUNDS). Un digest v3
   *  (sans ces champs) reste valide. Calcul : mission M1 (digest.ts). --- */
  /** Ressources totales récoltées : nourriture. */
  rf?: number;
  /** Ressources totales récoltées : bois. */
  rw?: number;
  /** Ressources totales récoltées : fer. */
  ri?: number;
  /** Unités créées (dénombrement, faune/décor exclus, bâtiments exclus). */
  c?: number;
  /** Bâtiments construits (dénombrement). */
  b?: number;
  /** Recherches effectuées (dénombrement). */
  rs?: number;
  /** Armée maximale simultanée — en POINTS d'armée (pic de la série
   *  « unit create points », stock courant du replay) : l'API publique ne
   *  fournit aucun décompte d'unités vivantes par tranche (cf.
   *  lib/replay/population.ts) ; métrique honnête = analysis.armyMax. */
  am?: number;
  /** Note de match ×10, entier 0–100 (7,4 → 74) — lib/replay/rating.ts.
   *  Calculée à la construction en référentiel INTRA-PARTIE (le récolteur
   *  n'a pas de benchmarks) : valeur stable, benchmarkée ensuite. */
  rt?: number;
  /* --- Totaux de carrière (09/12/2026) — optionnels, additifs, bornes
   *  miroir cleanDigest (DIGEST_CAREER_BOUNDS). Absents = non mesurés par
   *  le replay (données tués/perdus absentes) : jamais de 0 inventé. --- */
  /** Troupes ENNEMIES tuées (dénombrement) : hors bâtiments, faune/décor,
   *  et hors tirs alliés/autodestruction (k, lui, compte tout). */
  ke?: number;
  /** Bâtiments ENNEMIS détruits (dénombrement, groupe `buildings`). */
  kb?: number;
  /** Éliminations : crédits ×100 (une victime morte en cours de partie =
   *  100, répartis entre ses bourreaux au prorata de la valeur détruite —
   *  même règle que la fiche replay, lib/replay/contributions.ts). */
  el?: number;
  /** Départ volontaire AVANT la fin (mission B 11/12, « abandons ») :
   *  1 = le joueur a quitté la partie en cours (événement
   *  elimination.leftGame, même détection que les médailles Deserter /
   *  The Ghost) ; 0 = mesuré, pas de départ. Absent = éliminations non
   *  mesurées par ce replay (timeline de survie absente) — jamais de 0
   *  inventé. */
  lg?: number;
}

/** Version courante du digest produit par buildReplayDigest.
 *  5 (10/12/2026) : schéma IDENTIQUE à v4 ; marque les digests construits
 *  par un parseur qui résout les ids d'unités (mapping legacy des replays
 *  sans section 7 + ids `asset-…` du jeu ≥ 297). Les digests v4 récoltés
 *  avant ce correctif ont perdu tués/perdus/créés (k=l=0, c/b/ke/kb/el
 *  absents) : la reprise (scripts/backfill-digest-v4.mjs) cible v < 5.
 *  6 (12/12/2026) : unitsByAge distingue les 7 âges du jeu (bronze / fer et
 *  Moyen Âge / Moyen Âge tardif séparés, lib/replay/unit-age.json) — top-3
 *  PAR âge ; v ≤ 5 = top-3 commun aux dossiers 2 (bronze+fer) et 3 (Moyen
 *  Âge + tardif), marqué units_by_age_v NULL dans replay_player_games. */
export const DIGEST_VERSION = 6;
/** Première version dont unitsByAge sépare les 7 âges. */
export const DIGEST_AGES_SPLIT_VERSION = 6;

/** Bornes des champs V4 (miroir exact de cleanDigest, lib/replay-stats.ts). */
export const DIGEST_V4_BOUNDS = {
  rf: [0, 1_000_000_000],
  rw: [0, 1_000_000_000],
  ri: [0, 1_000_000_000],
  c: [0, 1_000_000],
  b: [0, 1_000_000],
  rs: [0, 10_000],
  am: [0, 1_000_000],
  rt: [0, 100],
} as const satisfies Record<string, readonly [number, number]>;

export type DigestV4Field = keyof typeof DIGEST_V4_BOUNDS;
export const DIGEST_V4_FIELDS = Object.keys(DIGEST_V4_BOUNDS) as DigestV4Field[];

/** Bornes des champs « totaux de carrière » (09/12/2026) — ensemble SÉPARÉ
 *  des champs v4 : ils n'alimentent ni les benchmarks ni la note de match
 *  (DIGEST_V4_FIELDS inchangé) ; DIGEST_VERSION reste 4 (présence du champ
 *  = mesuré). Miroir exact de cleanDigest. */
export const DIGEST_CAREER_BOUNDS = {
  ke: [0, 1_000_000],
  kb: [0, 1_000_000],
  el: [0, 3_200],
  lg: [0, 1],
} as const satisfies Record<string, readonly [number, number]>;

export type DigestCareerField = keyof typeof DIGEST_CAREER_BOUNDS;
export const DIGEST_CAREER_FIELDS = Object.keys(DIGEST_CAREER_BOUNDS) as DigestCareerField[];

/** Unités favorites par bucket d'âge (V3) : [bucket, gameId, total]. */
export type DigestUnitByAge = [string, string, number];
/** Record d'âge (V3) : [idRecherche, tempsMs du premier passage]. */
export type DigestAgeReach = [number, number];

export interface ReplayDigest {
  /** Unix secondes du début de partie (data.start) ; null si absent. */
  startedAt: number | null;
  /** Durée en secondes. */
  durationS: number;
  /** Région serveur (ex. « europe ») si connue. */
  region: string | null;
  /** Code de carte personnalisée si la partie n'est pas matchmaking. */
  mapCode: string | null;
  players: DigestPlayer[];
  /** Top unités produites [gameId, total] — animaux/décor exclus. */
  units: Array<[string, number]>;
  /* --- V3 --- */
  /** Par joueur (même ordre/keys que players) : unités top-3 par âge. */
  unitsByAge?: Array<[string, DigestUnitByAge[]]>;
  /** Par joueur : records d'âge (première transition atteinte). */
  ageReach?: Array<[string, DigestAgeReach[]]>;
  /* --- V4 --- */
  /** Version du schéma (absent = v3 ou antérieur). Entier 1–99. */
  v?: number;
}

/** Bornes miroir de la validation serveur (cleanDigest). */
export const DIGEST_MAX_PLAYERS = 32;
export const DIGEST_MAX_UNITS = 12;
/** V3 : top unités par bucket d'âge, et records d'âge par joueur. */
export const DIGEST_MAX_UNITS_PER_AGE = 3;
export const DIGEST_MAX_AGE_REACH = 12;

/** Préfixes exclus du top « unités produites » : faune et décor ne sont pas
 *  des productions de joueur. */
const EXCLUDED_UNIT_PREFIXES = ["WarSelection/animals/", "WarSelection/decor/"];

export function buildReplayDigest(
  result: ReplayParseSuccess,
  analysis: ReplayAnalysis,
): ReplayDigest {
  const players: DigestPlayer[] = [];
  const unitsByAge: Array<[string, DigestUnitByAge[]]> = [];
  const ageReach: Array<[string, DigestAgeReach[]]> = [];
  // Médailles du match (V3) — calque documenté lib/replay/medals.ts.
  const awards = computeMedals(result, analysis);
  const career = careerFieldsOf(result);
  // Départs volontaires (mission B 11/12) : même timeline de survie que les
  // éliminations — mesuré ssi survival présent, valeur 0/1 par joueur.
  const leftFlags = leftGameFlagsOf(result, analysis);
  for (const team of analysis.teams) {
    for (const p of team.players) {
      const nation = nationTrack(p.player.researches ?? []);
      players.push({
        n: p.player.nickname.slice(0, 40),
        w: p.player.isWinner ? 1 : 0,
        m: p.player.isMvp ? 1 : 0,
        k: Math.max(0, Math.round(p.killed)),
        l: Math.max(0, Math.round(p.lost)),
        r: typeof p.player.rating === "number" ? p.player.rating : undefined,
        s: Math.max(0, Math.min(100, Math.round(p.share * 100))),
        bn: nation.bronze,
        ln: nation.last,
        la: p.player.lastAgeResearch,
        md: medalsOfPlayer(awards, p.player.nickname).map((a) => a.key),
        ...v4Fields(result, p.player),
        ...career.get(p.player.id),
        ...(leftFlags?.get(p.player.nickname) !== undefined
          ? { lg: leftFlags.get(p.player.nickname) }
          : {}),
      });
      unitsByAge.push([p.player.nickname.slice(0, 40), topUnitsByAge(p.player)]);
      ageReach.push([p.player.nickname.slice(0, 40), ageReachTimes(p.player)]);
      if (players.length >= DIGEST_MAX_PLAYERS) break;
    }
    if (players.length >= DIGEST_MAX_PLAYERS) break;
  }
  const durationS = Math.max(0, Math.round(result.match.duration / 1000));
  // V4 : note de match intra-partie (rt) — après les métriques de tous les
  // joueurs (percentiles relatifs). Un échec du calcul de note ne doit
  // jamais empêcher la production du digest (contrat de récolte).
  try {
    const ratings = rateMatch({ players, durationS, ageReach });
    ratings.forEach((rating, i) => {
      if (rating.score !== null) players[i].rt = toDigestRating(rating.score);
    });
  } catch {
    // note absente : champ v4 optionnel
  }
  return {
    startedAt: typeof result.match.startTime === "number" ? result.match.startTime : null,
    durationS,
    region: result.match.region ?? null,
    mapCode: result.match.mapCode ?? null,
    players,
    units: topProducedUnits(result.players),
    unitsByAge,
    ageReach,
    v: DIGEST_VERSION,
  };
}

/* ------------------------------------------------------------------ */
/* V4 — fiche de combat (mission M1)                                   */
/* ------------------------------------------------------------------ */

/** Catégories du contexte de jeu comptées comme bâtiments (`b`). */
export const BUILDING_CATEGORIES: ReadonlySet<string> = new Set([
  "unitCategoryEcoBuild",
  "unitCategoryProdBuild",
  "unitCategoryDefBuild",
  "unitCategoryGameplayBuild",
  "unitCategoryTC",
]);
/** Préfixes jamais comptés comme unités créées par le joueur (`c`) :
 *  faune, décor, entités techniques (aides invisibles, éclats de horde). */
const NON_PLAYER_UNIT_PREFIXES = [
  ...EXCLUDED_UNIT_PREFIXES,
  "WarSelection/helpers/",
  "WarSelection/horde/",
];

/** Entier borné selon DIGEST_V4_BOUNDS ; non fini ⇒ undefined (champ omis,
 *  jamais de valeur inventée). */
function v4Int(field: DigestV4Field, value: number | null | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const [min, max] = DIGEST_V4_BOUNDS[field];
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Champs v4 d'un joueur, chacun présent SEULEMENT si sa source existe dans
 *  le replay :
 *  - rf/rw/ri : série cumulée « ResourcesCollected » du parser (charts,
 *    lignes nourriture/bois/fer) → valeur maximale (= finale, la série est
 *    monotone) ; timeline absente ⇒ omis ;
 *  - c / b : `unitsCreated` (stats activées) ventilé par catégorie du
 *    contexte : bâtiments (*Build, TC) → b ; le reste → c, hors faune /
 *    décor / entités techniques. Rien de comptable (table vide) ⇒ omis ;
 *  - rs : nombre de recherches (timeline de recherches activée) ;
 *  - am : pic de la série « UnitCreatePoints » (points d'armée vivante). */
function v4Fields(result: ReplayParseSuccess, player: Player): Partial<Record<DigestV4Field, number>> {
  const out: Partial<Record<DigestV4Field, number>> = {};
  const set = (field: DigestV4Field, value: number | null | undefined) => {
    const v = v4Int(field, value);
    if (v !== undefined) out[field] = v;
  };
  const rows = playerMultiRow(result, "replayDatasetResourcesCollected", player);
  if (rows && rows.length >= 3 && rows.some((row) => row.length > 0)) {
    const peak = (row: number[]) => (row.length > 0 ? Math.max(0, ...row) : 0);
    set("rf", peak(rows[0]));
    set("rw", peak(rows[1]));
    set("ri", peak(rows[2]));
  }
  if (player.unitsCreated) {
    let created = 0;
    let buildings = 0;
    for (const [category, list] of player.unitsCreated) {
      for (const unit of list) {
        const n = Number.isFinite(unit.number) ? Math.max(0, unit.number) : 0;
        if (BUILDING_CATEGORIES.has(category)) buildings += n;
        else if (!NON_PLAYER_UNIT_PREFIXES.some((prefix) => unit.id.startsWith(prefix))) created += n;
      }
    }
    // Table de stats vide (ou sans aucune unité/bâtiment comptable) : la
    // donnée n'est PAS mesurée par le replay (un joueur réel crée toujours
    // au moins des ouvriers) ⇒ champs omis, jamais de 0 inventé — sinon les
    // benchmarks dégénèrent (médiane 0 ⇒ P100 pour tous, mission m10).
    if (created + buildings > 0) {
      set("c", created);
      set("b", buildings);
    }
  }
  if (player.researchOn && Array.isArray(player.researches)) set("rs", player.researches.length);
  const army = playerSeries(result, "replayDatasetUnitCreatePoints", player);
  if (army && army.length > 1) set("am", Math.max(0, ...army));
  return out;
}

/* ------------------------------------------------------------------ */
/* Totaux de carrière (09/12/2026)                                     */
/* ------------------------------------------------------------------ */

/** Destructions ENNEMIES d'un joueur : troupes (armée + économie) et
 *  bâtiments, en dénombrement. Même périmètre que contributions.ts : faune,
 *  décor et victimes de la même équipe (ou soi-même) exclus. */
export function enemyKillTally(
  result: ReplayParseSuccess,
  player: Player,
): { troops: number; buildings: number } {
  const byFaction = new Map(result.players.map((p) => [p.factionId, p]));
  const teamOf = (p: Player) => (typeof p.team === "number" ? `t${p.team}` : `p${p.id}`);
  let troops = 0;
  let buildings = 0;
  for (const entry of player.unitsKilledByFaction ?? []) {
    const victim = byFaction.get(entry.factionId);
    if (!victim || victim.id === player.id || teamOf(victim) === teamOf(player)) continue;
    for (const units of entry.units.values()) {
      for (const u of units) {
        const n = Number.isFinite(u.number) ? Math.max(0, u.number) : 0;
        const cat = destructionCategory(u.id);
        if (cat === "buildings") buildings += n;
        else if (cat) troops += n;
      }
    }
  }
  return { troops, buildings };
}

/** Champs de carrière de chaque joueur (id → champs). Mesurés SEULEMENT si
 *  le replay porte la matrice tués/perdus (au moins un joueur a des tués) ;
 *  les éliminations exigent en plus les temps de survie. Sinon : carte vide
 *  (champs omis, jamais de 0 inventé). */
export function careerFieldsOf(
  result: ReplayParseSuccess,
): Map<number, Partial<Record<DigestCareerField, number>>> {
  const out = new Map<number, Partial<Record<DigestCareerField, number>>>();
  if (!result.players.some((p) => p.unitsKilledOn)) return out;
  const survival = result.players.some((p) => p.survivalOn);
  let contributions: ReturnType<typeof buildContributions> | null = null;
  if (survival) {
    try {
      contributions = buildContributions(result);
    } catch {
      contributions = null; // éliminations omises, le reste reste mesuré
    }
  }
  const clamp = (field: DigestCareerField, v: number) => {
    const [min, max] = DIGEST_CAREER_BOUNDS[field];
    return Math.max(min, Math.min(max, Math.round(v)));
  };
  for (const p of result.players) {
    const tally = enemyKillTally(result, p);
    const fields: Partial<Record<DigestCareerField, number>> = {
      ke: clamp("ke", tally.troops),
      kb: clamp("kb", tally.buildings),
    };
    const elim = contributions?.get(p.id)?.cats.elim.value;
    if (typeof elim === "number" && Number.isFinite(elim)) fields.el = clamp("el", elim * 100);
    out.set(p.id, fields);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Départs volontaires (mission B, 11/12/2026)                        */
/* ------------------------------------------------------------------ */

/** Départs volontaires par joueur (nickname → 1 si départ, 0 sinon) ;
 *  null = non mesuré (le replay n'a pas de timeline de survie : aucun
 *  événement d'élimination calculable). Même détection que les médailles
 *  Deserter / The Ghost (lib/replay/medals.ts) : événements
 *  elimination.leftGame, victime identifiée par pseudo. */
export function leftGameFlagsOf(
  result: ReplayParseSuccess,
  analysis: ReplayAnalysis,
): Map<string, 0 | 1> | null {
  if (!result.players.some((p) => p.survivalOn)) return null;
  const flags = new Map<string, 0 | 1>();
  for (const team of analysis.teams) {
    for (const p of team.players) flags.set(p.player.nickname, 0);
  }
  for (const event of analysis.events) {
    if (event.kind !== "elimination" || !event.elimination?.leftGame) continue;
    flags.set(event.elimination.victim, 1);
  }
  return flags;
}

/* ------------------------------------------------------------------ */
/* V3 — dérivations profil                                             */
/* ------------------------------------------------------------------ */

/** Ids des recherches de transition d'âge (researchTypeAgeTransition),
 *  depuis l'index officiel lib/researches-index.json. */
const AGE_ADVANCE_IDS = new Set(
  (researchesIndex.researches ?? [])
    .filter((r) => r.type === "researchTypeAgeTransition")
    .map((r) => r.gameId),
);

/** Nation du bronze (id 2/3) et dernière nation atteinte, déduites de la
 *  timeline de recherches (lib/replay/age-nation.ts, logique du jeu). */
function nationTrack(
  researches: Array<{ id: number; takenTime: number }>,
): { bronze: number | undefined; last: number | undefined } {
  if (researches.length === 0) return { bronze: undefined, last: undefined };
  const timeline = researches
    .slice()
    .sort((a, b) => a.takenTime - b.takenTime)
    .map((r) => [r.takenTime, r.id] as const);
  let bronze: number | undefined;
  let last: number | undefined;
  let lastAge = -1;
  for (let i = 0; i < timeline.length; i++) {
    const [age, nation] = getAgeNation(timeline[i][0], timeline);
    if (age === 1 && bronze === undefined) bronze = nation;
    if (age >= lastAge) {
      lastAge = age;
      last = nation;
    }
  }
  return { bronze, last };
}

/** Top-3 unités produites par bucket d'âge (7 âges du jeu, unitAgeBucket),
 *  faune/décor exclu — borné : 7 buckets × 3 unités. */
function topUnitsByAge(player: Player): DigestUnitByAge[] {
  const out: DigestUnitByAge[] = [];
  if (!player.unitsCreated) return out;
  const totals = new Map<string, Map<string, number>>();
  for (const [, list] of player.unitsCreated) {
    for (const unit of list) {
      if (EXCLUDED_UNIT_PREFIXES.some((prefix) => unit.id.startsWith(prefix))) continue;
      const bucket = unitAgeBucket(unit.id);
      if (!bucket) continue;
      const byUnit = totals.get(bucket) ?? new Map<string, number>();
      byUnit.set(unit.id, (byUnit.get(unit.id) ?? 0) + unit.number);
      totals.set(bucket, byUnit);
    }
  }
  for (const [bucket, byUnit] of totals) {
    const top = [...byUnit.entries()]
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, DIGEST_MAX_UNITS_PER_AGE);
    for (const [id, count] of top) out.push([bucket, id, count]);
  }
  return out.slice(0, DIGEST_MAX_UNITS_PER_AGE * UNIT_AGE_BUCKETS.length);
}

/** Premiers temps d'atteinte des transitions d'âge du joueur. */
function ageReachTimes(player: Player): DigestAgeReach[] {
  const out: DigestAgeReach[] = [];
  for (const r of player.researches ?? []) {
    if (!AGE_ADVANCE_IDS.has(r.id)) continue;
    out.push([r.id, Math.max(0, Math.round(r.takenTime))]);
    if (out.length >= DIGEST_MAX_AGE_REACH) break;
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** Top unités produites du match (toutes équipes), faune/décor exclu. */
export function topProducedUnits(players: Player[]): Array<[string, number]> {
  const totals = new Map<string, number>();
  for (const player of players) {
    if (!player.unitsCreated) continue;
    for (const [, list] of player.unitsCreated) {
      for (const unit of list) {
        if (EXCLUDED_UNIT_PREFIXES.some((prefix) => unit.id.startsWith(prefix))) continue;
        totals.set(unit.id, (totals.get(unit.id) ?? 0) + unit.number);
      }
    }
  }
  return [...totals.entries()]
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, DIGEST_MAX_UNITS);
}

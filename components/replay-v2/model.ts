/** Fiche de combat — modèle de vue PUR (refonte M3, 05/12/2026).
 *
 *  Entrée : le replay parsé dans le navigateur (`ReplayParseSuccess`) et son
 *  analyse (`ReplayAnalysis`), exactement ce que le portail historique
 *  produit déjà. Sortie : un `MatchSheet` sérialisable, sans classe ni Map,
 *  consommé par toute l'UI replay-v2 (et par les tests sur fixtures).
 *
 *  Règle « rien d'inventé » (plan §3, medals.ts) : une donnée que le replay
 *  n'expose pas reste `null` / liste vide. En particulier, le replay ne donne
 *  AUCUN horodatage de création d'unité ni de bâtiment (totaux seulement) :
 *  les chronologies affichées sont celles que la timeline expose vraiment
 *  (valeur d'armée vivante en points, territoire, points tués), libellées
 *  comme telles.
 *
 *  Le calcul officiel des métriques v4 et de la note appartient à M1
 *  (lib/replay/digest.ts, rating.ts). Ce module en dérive une version
 *  CLIENT équivalente pour l'affichage, en réutilisant `playerMetrics`
 *  (signature figée M0) sur un DigestPlayer reconstruit. */
import type { ReplayAnalysis } from "@/lib/replay/analysis";
import { clampEfficiencyPct, playerMultiRow, playerSeries } from "@/lib/replay/analysis";
import { buildReplayDigest, type DigestPlayer } from "@/lib/replay/digest";
import { xpForMatch, xpPlayersFromDigest, type XpBreakdown } from "@/lib/replay/xp";
import { playerMetrics, type PlayerMetrics } from "@/lib/replay/rating";
import type { Player, ReplayParseSuccess } from "@/lib/replay/structure";
import { researchesIndex } from "@/lib/researches";
import { buildContributions, type PlayerContributions } from "@/lib/replay/contributions";
import { buildSheetEvents, type SheetEvent } from "@/lib/replay/team-events";
import {
  BUILDING_SUBGROUP_ORDER,
  UNIT_GROUP_ORDER,
  groupBuildingCounts,
  groupUnitCounts,
  type BuildingSubgroupId,
  type UnitGroupId,
} from "@/lib/replay/unit-groups";
import { UNIT_AGE_BUCKETS, unitAgeBucket, type UnitAgeBucket } from "@/lib/replay/wsva-view";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** Point temporel : t en SECONDES depuis le début (contrat charts/types). */
export interface SheetPoint {
  t: number;
  v: number;
}

export interface UnitCount {
  gameId: string;
  count: number;
}

export interface ResearchStep {
  id: number;
  /** Secondes de partie. */
  t: number;
  /** Type officiel (researchTypeAgeTransition, researchTypeEco…). */
  type: string;
}

export type ModeBucket = "big" | "solo";

export interface PlayerSheet {
  name: string;
  /** Index du joueur dans le replay (stable, sert de clé). */
  id: number;
  /** 0 = équipe bleue (1re), 1 = rouge (2e), null hors duel d'équipes. */
  side: 0 | 1 | null;
  teamId: number | null;
  squad: number | null;
  win: boolean;
  mvp: boolean;
  /** MMR du replay si présent. */
  mmr: number | null;
  /** Part d'impact dans l'équipe (0–100). */
  share: number;
  /** Dernière transition d'âge (id de recherche) — nation/âge affichés. */
  lastAgeResearch: number | null;
  /** Mort en cours de partie (secondes), null si vivant à la fin. */
  diedAtS: number | null;
  metrics: PlayerMetrics;
  resources: {
    food: SheetPoint[];
    wood: SheetPoint[];
    iron: SheetPoint[];
    totals: { food: number; wood: number; iron: number; total: number } | null;
    perMin: number | null;
    /** Efficacité de récolte (%) : part du rendement théorique max, bornée [0,100]. */
    efficiencyPct: number | null;
  };
  units: {
    total: number;
    byAge: Array<{ bucket: UnitAgeBucket; units: UnitCount[]; total: number }>;
    byGroup: Array<{ group: UnitGroupId; units: UnitCount[]; total: number }>;
    top: UnitCount[];
    /** Valeur d'armée vivante (points) dans le temps — stock courant. */
    armySeries: SheetPoint[];
    armyMaxPoints: number | null;
  };
  kills: {
    total: number;
    lost: number;
    kd: number;
    /** Points d'unités tuées, CUMULÉS dans le temps. */
    pointsSeries: SheetPoint[];
    byGroup: Array<{ group: UnitGroupId; total: number }>;
    byVictim: Array<{ name: string; total: number }>;
    /** Le replay expose-t-il la ventilation par type ? */
    hasBreakdown: boolean;
  };
  buildings: {
    total: number;
    bySubgroup: Array<{ group: BuildingSubgroupId; units: UnitCount[]; total: number }>;
    /** Territoire (points de terre) dans le temps — proxy d'expansion. */
    territorySeries: SheetPoint[];
  };
  researches: {
    steps: ResearchStep[];
    ages: ResearchStep[];
  };
  /** Contributions d'équipe par catégorie de destruction (m13) — optionnel
   *  (fiches sérialisées antérieures). */
  contributions?: PlayerContributions;
  /** Index d'équipe dans l'analyse (= `SheetEvent.team`) — optionnel. */
  teamIdx?: number;
  /** XP de carrière gagnées dans la partie (lib/replay/xp.ts, même calcul
   *  que l'ingestion) — optionnel : fiche sérialisée avant le 10/12. */
  xp?: XpBreakdown | null;
}

export interface MatchSheet {
  code: string;
  durationS: number;
  startedAt: number | null;
  modeKey: string;
  mode: ModeBucket;
  /** Saison AAAA-MM (UTC) dérivée du début de partie, sinon "all". */
  season: string;
  teamSize: number;
  winnerSide: 0 | 1 | null;
  players: PlayerSheet[];
  /** Métadonnées de partie (M12) — optionnelles, rétrocompatibles : une
   *  fiche sérialisée avant M12 ne les porte pas, l'UI les masque alors. */
  meta?: MatchMeta;
  /** Événements décisifs tous modes (m13, lib/replay/team-events) —
   *  optionnel ; `team` = index d'équipe (0 bleue / 1 rouge en duel). */
  events?: SheetEvent[];
  /** Nombre d'équipes avec joueurs (libellés d'équipe des événements). */
  teamCount?: number;
}

export interface MatchMeta {
  /** Région du serveur telle que le replay l'expose (« europe »…). */
  region: string | null;
  /** Version du jeu (« 297.4027.9e91a377d193e3e7_29234.0 »). */
  gameVersion: string | null;
  /** Hall d'entrée : partie de matchmaking ou salon personnalisé. */
  lobby: "matchmaking" | "custom";
  /** Créateur du salon personnalisé (null en matchmaking ou inconnu). */
  creator: string | null;
}

const cleanStr = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null;

/** Métadonnées de partie depuis `result.match` (rien d'inventé : null si absent). */
export function buildMatchMeta(match: ReplayParseSuccess["match"]): MatchMeta {
  const mm = match.isMatchmaking === true;
  return {
    region: cleanStr(match.region),
    gameVersion: cleanStr(match.gameVersion),
    lobby: mm ? "matchmaking" : "custom",
    creator: mm ? null : cleanStr(match.creator === "0" ? null : match.creator),
  };
}

/* ------------------------------------------------------------------ */
/* Aides                                                               */
/* ------------------------------------------------------------------ */

const AGE_TRANSITION_IDS = new Set(
  (researchesIndex.researches ?? [])
    .filter((r) => r.type === "researchTypeAgeTransition")
    .map((r) => r.gameId),
);
const RESEARCH_TYPE = new Map(
  (researchesIndex.researches ?? []).map((r) => [r.gameId, r.type] as const),
);

const EXCLUDED = ["WarSelection/animals/", "WarSelection/decor/"];
const isPlayerUnit = (gameId: string) => !EXCLUDED.some((p) => gameId.startsWith(p));

const round = (n: number) => Math.round(n);

/** Série scalaire (index i ↔ i·T) → points en secondes. */
function scalarPoints(values: number[] | null, periodMs: number): SheetPoint[] {
  if (!values) return [];
  return values.map((v, i) => ({ t: round((i * periodMs) / 1000), v: Number.isFinite(v) ? v : 0 }));
}

/** Série cumulative depuis une série scalaire : si elle est déjà monotone
 *  croissante (compteur du jeu), elle est gardée ; sinon elle est sommée. */
export function cumulative(values: number[]): number[] {
  let monotone = true;
  for (let i = 1; i < values.length; i++) if (values[i] < values[i - 1] - 1e-9) monotone = false;
  if (monotone) return values.slice();
  let acc = 0;
  return values.map((v) => (acc += Math.max(0, v)));
}

/** Ligne multi-rangs (index j ↔ (j+1)·T, sans point initial) → points
 *  cumulés avec un point t=0 ajouté. */
function multiRowPoints(row: number[] | undefined, periodMs: number): SheetPoint[] {
  if (!row || row.length === 0) return [];
  const cum = cumulative(row.map((v) => (Number.isFinite(v) ? v : 0)));
  return [{ t: 0, v: 0 }, ...cum.map((v, j) => ({ t: round(((j + 1) * periodMs) / 1000), v }))];
}

function countMap(
  m: Map<string, Array<{ id: string; number: number }>> | undefined,
): Array<[string, number]> {
  const totals = new Map<string, number>();
  for (const list of m?.values() ?? []) {
    for (const u of list) {
      if (!isPlayerUnit(u.id)) continue;
      totals.set(u.id, (totals.get(u.id) ?? 0) + u.number);
    }
  }
  return [...totals.entries()].filter(([, n]) => n > 0);
}

const sumCounts = (xs: ReadonlyArray<{ count: number }>) => xs.reduce((s, x) => s + x.count, 0);

/** Saison AAAA-MM (UTC) depuis un timestamp Unix en secondes. */
export function seasonOf(startedAt: number | null): string {
  if (!startedAt || !Number.isFinite(startedAt)) return "all";
  const d = new Date(startedAt * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Construction                                                        */
/* ------------------------------------------------------------------ */

function buildPlayer(
  result: ReplayParseSuccess,
  analysis: ReplayAnalysis,
  player: Player,
  digestPlayer: DigestPlayer | undefined,
  digestCtx: Parameters<typeof playerMetrics>[1],
): PlayerSheet {
  const period = result.timeLinePeriod;
  const durationS = Math.max(0, round(result.match.duration / 1000));
  const team = analysis.teams.find((t) => t.players.some((p) => p.player === player));
  const impact = team?.players.find((p) => p.player === player);

  /* Ressources (compteurs cumulés du jeu). */
  const rows = playerMultiRow(result, "replayDatasetResourcesCollected", player);
  const food = multiRowPoints(rows?.[0], period);
  const wood = multiRowPoints(rows?.[1], period);
  const iron = multiRowPoints(rows?.[2], period);
  const last = (s: SheetPoint[]) => (s.length ? s[s.length - 1].v : 0);
  const totals = rows
    ? { food: round(last(food)), wood: round(last(wood)), iron: round(last(iron)), total: 0 }
    : null;
  if (totals) totals.total = totals.food + totals.wood + totals.iron;
  const perMin = totals && durationS > 0 ? totals.total / (durationS / 60) : null;

  /* Unités produites (totaux par gameId, bâtiments à part). */
  const created = countMap(player.unitsCreated as never);
  const grouped = groupUnitCounts(created);
  const buildingsList = grouped.get("buildings") ?? [];
  const unitsOnly = created.filter(([id]) => !buildingsList.some((b) => b.gameId === id));
  const byAgeMap = new Map<UnitAgeBucket, UnitCount[]>();
  for (const [gameId, count] of unitsOnly) {
    const bucket = unitAgeBucket(gameId);
    if (!bucket) continue;
    const list = byAgeMap.get(bucket) ?? [];
    list.push({ gameId, count });
    byAgeMap.set(bucket, list);
  }
  const byAge = UNIT_AGE_BUCKETS.filter((b) => byAgeMap.has(b.key)).map((b) => {
    const units = byAgeMap
      .get(b.key)!
      .sort((x, y) => y.count - x.count || x.gameId.localeCompare(y.gameId));
    return { bucket: b.key, units, total: sumCounts(units) };
  });
  const byGroup = UNIT_GROUP_ORDER.filter((g) => grouped.has(g)).map((g) => {
    const units = grouped.get(g)!;
    return { group: g, units, total: sumCounts(units) };
  });
  const top = unitsOnly
    .map(([gameId, count]) => ({ gameId, count }))
    .sort((a, b) => b.count - a.count || a.gameId.localeCompare(b.gameId))
    .slice(0, 10);
  const armyRaw = playerSeries(result, "replayDatasetUnitCreatePoints", player);
  const armySeries = scalarPoints(armyRaw, period);

  /* Unités tuées : totaux + ventilation si le replay l'expose. */
  const killedCounts = countMap(player.unitsKilledPlain as never);
  const killedGroups = groupUnitCounts(killedCounts);
  const killsByGroup = [...UNIT_GROUP_ORDER, "buildings" as const]
    .filter((g) => killedGroups.has(g))
    .map((g) => ({ group: g, total: sumCounts(killedGroups.get(g)!) }))
    .filter((g) => g.total > 0);
  const byVictim = (player.unitsKilledByFaction ?? [])
    .map((f) => ({
      name: f.name ?? "",
      total: countMap(f.units as never).reduce((s, [, n]) => s + n, 0),
    }))
    .filter((v) => v.name && v.total > 0)
    .sort((a, b) => b.total - a.total);
  const killRaw = playerSeries(result, "replayDatasetUnitKillPoints", player);
  const killCum = killRaw ? cumulative(killRaw) : null;
  const killsTotal = impact ? round(impact.killed) : killedCounts.reduce((s, [, n]) => s + n, 0);
  const lostTotal = impact ? round(impact.lost) : 0;

  /* Bâtiments. */
  const subgroups = groupBuildingCounts(
    buildingsList.map((b) => [b.gameId, b.count] as [string, number]),
  );
  const bySubgroup = BUILDING_SUBGROUP_ORDER.filter((g) => subgroups.has(g)).map((g) => {
    const units = subgroups.get(g)!;
    return { group: g, units, total: sumCounts(units) };
  });
  const territorySeries = scalarPoints(
    playerSeries(result, "replayDatasetLandPoints", player),
    period,
  );

  /* Recherches. */
  const steps: ResearchStep[] = (player.researches ?? [])
    .map((r) => ({
      id: r.id,
      t: round(r.takenTime / 1000),
      type: RESEARCH_TYPE.get(r.id) ?? "researchTypeOther",
    }))
    .sort((a, b) => a.t - b.t || a.id - b.id);
  const ages = steps.filter((s) => AGE_TRANSITION_IDS.has(s.id));

  /* Métriques (contrat rating.ts) — DigestPlayer enrichi des champs v4
   *  dérivés ici (équivalent client du calcul M1). */
  const dp: DigestPlayer = {
    ...(digestPlayer ?? {
      n: player.nickname,
      w: player.isWinner ? 1 : 0,
      m: player.isMvp ? 1 : 0,
      k: killsTotal,
      l: lostTotal,
    }),
    rf: totals?.food,
    rw: totals?.wood,
    ri: totals?.iron,
    c: sumCounts(unitsOnly.map(([, count]) => ({ count }))),
    b: sumCounts(buildingsList),
    rs: steps.length,
  };
  const metrics = playerMetrics(dp, digestCtx);
  // army_max : pic de valeur d'armée (POINTS, cf. analysis.armyMax) — même
  // définition que l'analyse historique ; null si la série manque.
  metrics.army_max = armyRaw && armyRaw.length > 1 ? Math.max(...armyRaw) : null;
  if (!rows) {
    metrics.res_total = null;
    metrics.res_per_min = null;
  }
  if (!player.unitsCreated || player.unitsCreated.size === 0) {
    metrics.units_created = null;
    metrics.buildings = null;
  }
  if (!player.researchOn && steps.length === 0) metrics.researches = null;

  const diedAtS =
    player.isDead && typeof player.survivalTime === "number"
      ? round(player.survivalTime / 1000)
      : null;

  return {
    name: player.nickname,
    id: player.id,
    side: team ? team.side : null,
    teamId: typeof player.team === "number" ? player.team : null,
    squad: impact?.squad ?? null,
    win: player.isWinner,
    mvp: player.isMvp === true,
    mmr: typeof player.rating === "number" ? player.rating : null,
    share: impact ? Math.round(impact.share * 100) : 0,
    lastAgeResearch:
      typeof player.lastAgeResearch === "number"
        ? player.lastAgeResearch
        : (ages.at(-1)?.id ?? null),
    diedAtS,
    metrics,
    resources: {
      food,
      wood,
      iron,
      totals,
      perMin,
      efficiencyPct: clampEfficiencyPct(impact?.efficiencyPct) ?? null,
    },
    units: {
      total: dp.c ?? 0,
      byAge,
      byGroup,
      top,
      armySeries,
      armyMaxPoints: metrics.army_max,
    },
    kills: {
      total: killsTotal,
      lost: lostTotal,
      kd: killsTotal / Math.max(1, lostTotal),
      pointsSeries: killCum ? killCum.map((v, i) => ({ t: round((i * period) / 1000), v })) : [],
      byGroup: killsByGroup,
      byVictim,
      hasBreakdown: killsByGroup.length > 0,
    },
    buildings: { total: dp.b ?? 0, bySubgroup, territorySeries },
    researches: { steps, ages },
  };
}

/** Construit la fiche de match complète depuis le parse + l'analyse. */
export function buildMatchSheet(result: ReplayParseSuccess, analysis: ReplayAnalysis): MatchSheet {
  const digest = buildReplayDigest(result, analysis);
  const ctx = { durationS: digest.durationS, ageReach: digest.ageReach };
  const contributions = buildContributions(result);
  const players = result.players
    .filter((p) => analysis.teams.some((t) => t.players.some((x) => x.player === p)))
    .map((p) =>
      buildPlayer(
        result,
        analysis,
        p,
        digest.players.find((d) => d.n === p.nickname.slice(0, 40)),
        ctx,
      ),
    );
  // XP : MÊMES entrées que l'ingestion (joueurs du digest, durée du digest,
  // mode du replay = verdict.modeKey du récolteur) ⇒ valeur identique à
  // celle enregistrée dans replay_player_games.xp.
  const xp = xpForMatch(xpPlayersFromDigest(digest.players), {
    durationS: digest.durationS,
    modeKey: result.match.mode,
  });
  for (const p of players) {
    p.xp = xp.get(p.name.slice(0, 40)) ?? null;
    p.contributions = contributions.get(p.id);
    p.teamIdx = analysis.teams.findIndex((t) => t.players.some((x) => x.player.id === p.id));
  }
  const teamSize = analysis.verdict.teamSize;
  return {
    code: result.match.replayCode,
    durationS: digest.durationS,
    startedAt: digest.startedAt,
    modeKey: result.match.mode,
    mode: teamSize <= 1 ? "solo" : "big",
    season: seasonOf(digest.startedAt),
    teamSize,
    winnerSide: analysis.verdict.winnerSide,
    players,
    meta: buildMatchMeta(result.match),
    events: buildSheetEvents(result, analysis, contributions),
    teamCount: analysis.teams.length,
  };
}

/** Recherche d'un joueur par pseudo (exact, puis insensible à la casse). */
export function findPlayer(sheet: MatchSheet, name: string | null | undefined): PlayerSheet | null {
  if (!name) return null;
  return (
    sheet.players.find((p) => p.name === name) ??
    sheet.players.find((p) => p.name.toLowerCase() === name.trim().toLowerCase()) ??
    null
  );
}

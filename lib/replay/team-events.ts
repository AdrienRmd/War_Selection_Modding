/** Événements décisifs « tous modes » pour la fiche replay-v2 (mission m13,
 *  06/12/2026).
 *
 *  `buildReplayAnalysis().events` (analysis.ts) reste INCHANGÉ : il n'existe
 *  qu'en duel d'équipes (power + chance de gagner) et alimente le digest
 *  serveur et les médailles — le modifier changerait des données stockées.
 *  Ce module le REPREND tel quel en duel (éliminations, bascules, merveille,
 *  chance de gagner) et l'ÉTEND à tous les modes (FFA, 3+ équipes, relais) :
 *
 *  - swing  : bascule de la PART D'ARMÉE d'une équipe (valeur d'armée vivante
 *             `replayDatasetUnitCreatePoints` ÷ somme de toutes les équipes),
 *             lissée (EMA 4 tranches), hausse ≥ 6 points en ≤ 10 min. En
 *             duel, les bascules de power/chance de gagner d'analysis.ts sont
 *             gardées (jauge « win »). Contributeurs : hausse d'armée vivante
 *             + points tués de chaque joueur de l'équipe pendant la fenêtre,
 *             convertis en « X des Y points du swing ».
 *  - workers: chute des travailleurs d'une équipe (somme des séries joueur
 *             `replayDatasetWorkerPoints`) ≥ 10 % en ≤ 3 min — jusqu'à 2
 *             chutes disjointes par équipe. Nombre ≈ baisse nette ; réparti
 *             entre les ennemis au prorata de leurs points tués dans la
 *             fenêtre × la part « éco » de ce qu'ils ont détruit à cette
 *             équipe (contributions.ts) — d'où « environ ».
 *  - elimination : joueur mort en cours de partie ; bourreaux = crédits
 *             d'élimination de contributions.ts.
 *  - wonder : première merveille.
 *  - age    : premier joueur à franchir le k-ième passage d'âge avec au moins
 *             90 s d'avance sur toute autre équipe.
 *
 *  Pas de « chance de gagner » hors duel (non calculable) : jauge « army »
 *  (part d'armée de l'équipe) ou aucune. Sélection : 10 événements les plus
 *  marquants, affichés dans l'ordre chronologique. Sortie sérialisable. */
import type { ReplayAnalysis } from "./analysis";
import { playerSeries } from "./analysis";
import { buildContributions, type PlayerContributions } from "./contributions";
import type { Player, ReplayParseSuccess } from "./structure";
import { researchesIndex } from "@/lib/researches";

export type SheetEventKind = "elimination" | "swing" | "workers" | "wonder" | "age";

export interface SheetEvent {
  /** Secondes de partie. */
  t: number;
  kind: SheetEventKind;
  /** Index d'équipe (ordre analysis.teams : 0 = bleue, 1 = rouge en duel).
   *  Bénéficiaire (swing, wonder, age) ou victime (elimination, workers). */
  team: number;
  /** Jauge annotée : chance de gagner (duel) ou part d'armée de l'équipe. */
  gauge: "win" | "army" | null;
  /** Valeurs de la jauge (0..1) pour l'équipe bénéficiaire, avant/après. */
  before: number | null;
  after: number | null;
  /** Durée de la fenêtre (minutes). */
  minutes?: number;
  /** Amplitude du swing en points de la jauge. */
  swingPts?: number;
  /** Travailleurs : part perdue (%) et nombre approximatif. */
  lostPct?: number;
  lostApprox?: number;
  victim?: string;
  leftGame?: boolean;
  /** Joueurs encore en vie dans l'équipe de la victime. */
  downTo?: number;
  /** Auteur (merveille, passage d'âge). */
  actor?: string;
  researchId?: number;
  /** Avance (s) sur la meilleure autre équipe (passage d'âge). */
  leadS?: number;
  /** Contributeurs : points du swing (swing), travailleurs tués (workers),
   *  crédit d'élimination en % (elimination). Triés décroissants. */
  contributors: Array<{ name: string; value: number }>;
}

const ARMY_SWING_MIN = 0.06;
const SWING_MAX_MINUTES = 10;
const WORKERS_MIN_DROP = 0.1;
const WORKERS_MAX_MINUTES = 3;
const AGE_MIN_LEAD_MS = 90_000;
const MAX_EVENTS = 10;

/** Ids des recherches de passage d'âge (types officiels). */
const AGE_IDS = new Set(
  (researchesIndex.researches ?? [])
    .filter((r) => r.type === "researchTypeAgeTransition")
    .map((r) => r.gameId),
);

const sumAt = (series: number[][], i: number) => series.reduce((s, a) => s + (a[i] ?? 0), 0);
const emaOf = (a: number[], periods: number) => {
  const alpha = 2 / (periods + 1);
  let e = a[0] ?? 0;
  return a.map((x) => (e += (x - e) * alpha));
};

interface Window {
  fromIdx: number;
  toIdx: number;
  from: number;
  to: number;
}

/** Hausses (creux → crête) d'une série, ≥ minDelta en ≤ maxLen tranches,
 *  sans chevauchement, les plus fortes d'abord. */
export function findRises(
  series: number[],
  minDelta: number,
  maxLen: number,
  lastIdx: number,
): Window[] {
  const found: Window[] = [];
  const end = Math.min(series.length - 1, lastIdx);
  for (let i = 0; i < end; i++) {
    let best = i;
    for (let j = i + 1; j <= Math.min(end, i + maxLen); j++) if (series[j] > series[best]) best = j;
    if (series[best] - series[i] >= minDelta)
      found.push({ fromIdx: i, toIdx: best, from: series[i], to: series[best] });
  }
  found.sort((a, b) => b.to - b.from - (a.to - a.from));
  const kept: Window[] = [];
  for (const w of found) {
    if (kept.some((k) => !(w.toIdx <= k.fromIdx || w.fromIdx >= k.toIdx))) continue;
    kept.push(w);
  }
  return kept;
}

/** Chutes relatives des travailleurs d'une équipe (≥ minDrop en ≤ maxBack
 *  tranches), disjointes. Seuls les joueurs ENCORE PRÉSENTS en fin de
 *  fenêtre comptent : la série d'un joueur éliminé s'arrête (troncature),
 *  ce qui n'est pas une tuerie de travailleurs. */
export function findDrops(
  players: Array<{ series: number[]; aliveUntilIdx: number }>,
  minDrop: number,
  maxBack: number,
  lastIdx: number,
): Window[] {
  const len = Math.max(0, ...players.map((p) => p.series.length));
  const found: Window[] = [];
  for (let i = 2; i <= Math.min(len - 1, lastIdx); i++) {
    const alive = players.filter((p) => p.series.length > i && p.aliveUntilIdx > i);
    const to = alive.reduce((acc, p) => acc + p.series[i], 0);
    for (let back = 2; back <= maxBack; back++) {
      const j = i - back;
      if (j < 1) continue;
      const from = alive.reduce((acc, p) => acc + (p.series[j] ?? 0), 0);
      if (from > 0 && (from - to) / from >= minDrop) found.push({ fromIdx: j, toIdx: i, from, to });
    }
  }
  const rel = (w: Window) => (w.from - w.to) / w.from;
  found.sort((a, b) => rel(b) - rel(a));
  const kept: Window[] = [];
  for (const w of found) {
    if (kept.some((k) => !(w.toIdx <= k.fromIdx || w.fromIdx >= k.toIdx))) continue;
    kept.push(w);
  }
  return kept;
}

/** Répartit `total` (entier) au prorata des poids — plus forts restes. */
function apportion(names: string[], weights: number[], total: number) {
  const sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (sum <= 0 || total <= 0) return [];
  const raw = weights.map((w) => (Math.max(0, w) / sum) * total);
  const floor = raw.map(Math.floor);
  let rest = total - floor.reduce((s, x) => s + x, 0);
  const order = raw.map((r, i) => [r - floor[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    floor[i] += 1;
    rest -= 1;
  }
  return names
    .map((name, i) => ({ name, value: floor[i] }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
}

export function buildSheetEvents(
  result: ReplayParseSuccess,
  analysis: ReplayAnalysis,
  contributions: Map<number, PlayerContributions> = buildContributions(result),
): SheetEvent[] {
  const period = result.timeLinePeriod;
  const duration = result.match.duration;
  const teams = analysis.teams.map((t) => t.players.map((p) => p.player));
  if (teams.length < 2) return [];
  const isDuel = teams.length === 2 && analysis.winChanceBlue !== null;
  const teamOf = new Map<number, number>();
  teams.forEach((ps, k) => ps.forEach((p) => teamOf.set(p.id, k)));
  const nameTeam = new Map<string, number>();
  teams.forEach((ps, k) => ps.forEach((p) => nameTeam.set(p.nickname, k)));
  const series = (p: Player, name: string) => playerSeries(result, name, p) ?? [];
  const toS = (idx: number) => Math.round((idx * period) / 1000);
  const untilMs = analysis.stages?.decidedMs ?? analysis.stages?.cleanupFromMs ?? duration;
  const lastIdx = Math.floor(untilMs / period);
  const events: SheetEvent[] = [];

  /* Séries d'équipe (somme des joueurs, alignées par index de tranche). */
  const army = teams.map((ps) => ps.map((p) => series(p, "replayDatasetUnitCreatePoints")));
  const kills = teams.map((ps) => ps.map((p) => series(p, "replayDatasetUnitKillPoints")));
  const workers = teams.map((ps) => ps.map((p) => series(p, "replayDatasetWorkerPoints")));
  const len = Math.max(0, ...army.flat().map((s) => s.length));
  const teamArmy = army.map((ps) => Array.from({ length: len }, (_, i) => sumAt(ps, i)));
  const armyShare = teamArmy.map((a) =>
    a.map((x, i) => {
      const tot = teamArmy.reduce((s, b) => s + (b[i] ?? 0), 0);
      return tot > 0 ? x / tot : 1 / teams.length;
    }),
  );
  const winOf = (k: number, idx: number) => {
    const w = analysis.winChanceBlue;
    if (!w || !w.length) return null;
    const blue = w[Math.max(0, Math.min(w.length - 1, idx))];
    return k === 0 ? blue : 1 - blue;
  };

  /** Contributeurs d'un swing de l'équipe k sur [from, to]. */
  const swingContributors = (k: number, fromIdx: number, toIdx: number, pts: number) => {
    const ps = teams[k];
    const weights = ps.map((_, j) => {
      const a = army[k][j];
      const growth = Math.max(0, (a[toIdx] ?? a.at(-1) ?? 0) - (a[fromIdx] ?? 0));
      let kp = 0;
      for (let i = fromIdx + 1; i <= toIdx; i++) kp += kills[k][j][i] ?? 0;
      return growth + kp;
    });
    return apportion(
      ps.map((p) => p.nickname),
      weights,
      Math.max(0, Math.round(pts)),
    );
  };

  /* --- Bascules ------------------------------------------------------ */
  if (isDuel) {
    for (const e of analysis.events) {
      if (e.kind !== "swing" || !e.swing) continue;
      const toIdx = Math.round(e.timeMs / period);
      const fromIdx = Math.max(0, toIdx - Math.round((e.swing.minutes * 60_000) / period));
      const pts = Math.abs(e.winAfter - e.winBefore) * 100;
      events.push({
        t: Math.round(e.timeMs / 1000),
        kind: "swing",
        team: e.side,
        gauge: "win",
        before: e.winBefore,
        after: e.winAfter,
        minutes: e.swing.minutes,
        swingPts: Math.round(pts),
        contributors: swingContributors(e.side, fromIdx, toIdx, pts),
      });
    }
  } else {
    const maxLen = Math.round((SWING_MAX_MINUTES * 60_000) / period);
    teams.forEach((_, k) => {
      const smooth = emaOf(armyShare[k], 4);
      for (const w of findRises(smooth, ARMY_SWING_MIN, maxLen, lastIdx).slice(0, 2)) {
        const pts = (w.to - w.from) * 100;
        events.push({
          t: toS(w.toIdx),
          kind: "swing",
          team: k,
          gauge: "army",
          before: w.from,
          after: w.to,
          minutes: Math.max(1, Math.round(((w.toIdx - w.fromIdx) * period) / 60_000)),
          swingPts: Math.round(pts),
          contributors: swingContributors(k, w.fromIdx, w.toIdx, pts),
        });
      }
    });
  }

  /* --- Chutes de travailleurs (tous modes) ---------------------------- */
  const maxBack = Math.round((WORKERS_MAX_MINUTES * 60_000) / period);
  teams.forEach((ps, k) => {
    const victims = new Set(ps.map((p) => p.nickname));
    for (const w of findDrops(
      ps.map((p, j) => ({
        series: workers[k][j],
        aliveUntilIdx:
          p.isDead === true && (p.survivalTime ?? 0) > 0
            ? Math.floor((p.survivalTime ?? 0) / period)
            : Number.POSITIVE_INFINITY,
      })),
      WORKERS_MIN_DROP,
      maxBack,
      lastIdx,
    ).slice(0, 2)) {
      const lost = Math.max(0, Math.round(w.from - w.to));
      const enemies: Array<{ name: string; weight: number }> = [];
      teams.forEach((eps, ek) => {
        if (ek === k) return;
        eps.forEach((p, j) => {
          let kp = 0;
          for (let i = w.fromIdx + 1; i <= w.toIdx; i++) kp += kills[ek][j][i] ?? 0;
          const byVictim =
            contributions.get(p.id)?.byVictim.filter((v) => victims.has(v.name)) ?? [];
          const eco = byVictim.reduce((s, v) => s + v.eco, 0);
          const all = byVictim.reduce((s, v) => s + v.eco + v.army + v.buildings, 0);
          enemies.push({ name: p.nickname, weight: kp * (all > 0 ? eco / all : 0) });
        });
      });
      const gauge = isDuel ? ("win" as const) : null;
      const enemy = isDuel ? 1 - k : -1;
      events.push({
        t: toS(w.toIdx),
        kind: "workers",
        team: k,
        gauge,
        before: gauge ? winOf(enemy, w.fromIdx) : null,
        after: gauge ? winOf(enemy, w.toIdx) : null,
        minutes: Math.max(1, Math.round(((w.toIdx - w.fromIdx) * period) / 60_000)),
        lostPct: Math.round(((w.from - w.to) / w.from) * 100),
        lostApprox: lost,
        contributors: apportion(
          enemies.map((e) => e.name),
          enemies.map((e) => e.weight),
          lost,
        ),
      });
    }
  });

  /* --- Éliminations ---------------------------------------------------- */
  const elimContributors = (victim: string) => {
    const out: Array<{ name: string; value: number }> = [];
    for (const [pid, c] of contributions) {
      const v = c.byVictim.find((b) => b.name === victim);
      if (v && v.elim > 0)
        out.push({
          name: result.players[pid]?.nickname ?? `#${pid}`,
          value: Math.round(v.elim * 100),
        });
    }
    return out.filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  };
  const duelElims = isDuel ? analysis.events.filter((e) => e.kind === "elimination") : [];
  if (isDuel) {
    for (const e of duelElims) {
      if (!e.elimination) continue;
      events.push({
        t: Math.round(e.timeMs / 1000),
        kind: "elimination",
        team: e.side,
        gauge: "win",
        before: e.winBefore,
        after: e.winAfter,
        victim: e.elimination.victim,
        leftGame: e.elimination.leftGame,
        downTo: e.elimination.downTo,
        contributors: e.elimination.leftGame ? [] : elimContributors(e.elimination.victim),
      });
    }
  } else {
    teams.forEach((ps, k) => {
      const deaths = ps
        .filter((p) => p.isDead === true && (p.survivalTime ?? 0) > 0)
        .sort((a, b) => (a.survivalTime ?? 0) - (b.survivalTime ?? 0));
      let alive = ps.length;
      for (const victim of deaths) {
        alive -= 1;
        const contributors = elimContributors(victim.nickname);
        events.push({
          t: Math.round((victim.survivalTime ?? 0) / 1000),
          kind: "elimination",
          team: k,
          gauge: null,
          before: null,
          after: null,
          victim: victim.nickname,
          leftGame: contributors.length === 0,
          downTo: alive,
          contributors,
        });
      }
    });
  }

  /* --- Première merveille --------------------------------------------- */
  const wonder = result.players
    .filter((p) => teamOf.has(p.id) && (p.firstWonderTime ?? 0) > 0)
    .sort((a, b) => (a.firstWonderTime ?? 0) - (b.firstWonderTime ?? 0))[0];
  if (wonder) {
    const k = teamOf.get(wonder.id)!;
    const idx = Math.round((wonder.firstWonderTime ?? 0) / period);
    events.push({
      t: Math.round((wonder.firstWonderTime ?? 0) / 1000),
      kind: "wonder",
      team: k,
      gauge: isDuel ? "win" : null,
      before: isDuel ? winOf(k, idx - 2) : null,
      after: isDuel ? winOf(k, idx + 4) : null,
      actor: wonder.nickname,
      contributors: [],
    });
  }

  /* --- Passages d'âge marquants --------------------------------------- */
  const ageSteps = teams.flat().map((p) => ({
    p,
    steps: [...(p.researches ?? [])]
      .filter((r) => AGE_IDS.has(r.id))
      .sort((a, b) => a.takenTime - b.takenTime),
  }));
  const maxSteps = Math.max(0, ...ageSteps.map((a) => a.steps.length));
  for (let s = 1; s < maxSteps; s++) {
    const reached = ageSteps
      .filter((a) => a.steps[s])
      .map((a) => ({ p: a.p, r: a.steps[s] }))
      .sort((x, y) => x.r.takenTime - y.r.takenTime);
    const first = reached[0];
    if (!first) continue;
    const k = teamOf.get(first.p.id)!;
    const rival = reached.find((x) => teamOf.get(x.p.id) !== k);
    const lead = rival ? rival.r.takenTime - first.r.takenTime : duration - first.r.takenTime;
    if (lead < AGE_MIN_LEAD_MS) continue;
    events.push({
      t: Math.round(first.r.takenTime / 1000),
      kind: "age",
      team: k,
      gauge: null,
      before: null,
      after: null,
      actor: first.p.nickname,
      researchId: first.r.id,
      leadS: Math.round(lead / 1000),
      contributors: [],
    });
  }

  /* --- Sélection ------------------------------------------------------ */
  const weight = (e: SheetEvent) => {
    const g = e.before !== null && e.after !== null ? Math.abs(e.after - e.before) : 0;
    if (e.kind === "wonder") return 2;
    if (e.kind === "elimination") return 0.8 + g + (e.leftGame ? 0 : 0.2);
    if (e.kind === "swing") return 0.4 + (e.swingPts ?? 0) / 25;
    if (e.kind === "workers") return 0.3 + (e.lostPct ?? 0) / 25 + g;
    return 0.3 + Math.min(1, (e.leadS ?? 0) / 600);
  };
  return events
    .filter((e) => Number.isFinite(e.t) && e.t >= 0 && nameTeam.size > 0)
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, MAX_EVENTS)
    .sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind));
}

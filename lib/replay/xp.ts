/** XP de carrière par partie (v1, 10/12/2026) — module PUR, sans binding :
 *  importable par le récolteur (tsx), le serveur (ingestion, backfill) et le
 *  navigateur (annonce « XP gagnées » sur la page replay).
 *
 *  Design de référence : ~/rapports/20261209-1600_claude_design-xp-paliers.md
 *  (§1), RECALIBRÉ sur les bornes arrêtées par l'utilisateur (10–100) :
 *
 *    D   = clamp((durée_s − 300) / 900, 0, 1)   < 5 min : 0 ; pleine valeur dès 20 min
 *    M   = 0,5 en partie personnalisée (mode replayMatchTypeUndef), sinon 1
 *    T   = joueurs de SON équipe (même partie, même issue) — comptés
 *    r   = 1 + #coéquipiers mieux classés (part d'impact) + #égalités / 2
 *    pos = T = 1 ? 0,5 : (T − r) / (T − 1)       1 = 1er de l'équipe, 0 = dernier
 *    P   = 25 × pos                                POSITION (0–25)
 *    K   = 5 × min(kr, 2) + 5 × e                  COMBAT (0–15) si la partie a des
 *          kr = kills / moyenne des kills de la partie (1 si moyenne nulle)
 *          e  = kills / (kills + pertes)  (0,5 si les deux sont nuls)
 *        = 15 × pos                                repli neutre sans données de combat
 *    perf = min(40, P + K)                         PERFORMANCE plafonnée à 40
 *    brut = 10 + 40·victoire + (victoire ? 1 : 0,4)·perf + 10·MVP
 *    XP   = arrondi(D × M × brut)
 *
 *  Bornes (partie complète ≥ 20 min, mode classé) : maximum EXACT 100
 *  (victoire, MVP, 1er, combat ≥ 2× la moyenne sans perte), plancher EXACT 10
 *  (défaite, dernier, aucun kill). Meilleure défaite : 10 + 16 + 10 = 36.
 *
 *  Anti-abus (philosophie du design conservée) : la performance ne compte
 *  qu'à 40 % en défaite, kills RELATIFS à la partie et plafonnés à 2×,
 *  l'efficacité porte un malus léger des pertes, aucun bonus de durée,
 *  parties personnalisées à 50 %.
 *
 *  La formule est FIGÉE pour XP_VERSION = 1 : toute évolution passe par une
 *  nouvelle version (colonne xp_v), jamais par une retouche silencieuse. */

export const XP_VERSION = 1;

/** Coefficients de la v1 (exportés pour la page d'explication et les tests). */
export const XP_RULES = {
  base: 10,
  win: 40,
  mvp: 10,
  positionMax: 25,
  combatMax: 15,
  perfCap: 40,
  lossFactor: 0.4,
  killRatioCap: 2,
  customFactor: 0.5,
  durationFloorS: 300,
  durationRampS: 900,
  customModeKey: "replayMatchTypeUndef",
} as const;

/** Entrée minimale d'un joueur (digest OU ligne du registre). */
export interface XpPlayer {
  name: string;
  won: boolean;
  mvp: boolean;
  /** Unités tuées (0 si la partie n'a pas de données de combat). */
  kills: number;
  /** Unités perdues. */
  lost: number;
  /** Part d'impact dans l'équipe (0–100). */
  share: number;
}

export interface XpContext {
  durationS: number;
  modeKey: string;
}

/** Détail complet (affichage « détail XP » et page replay). Les composantes
 *  position/combat sont APRÈS le facteur défaite ; D et M s'appliquent à la
 *  somme, l'XP finale est l'arrondi de (base+win+position+combat+mvp)·D·M. */
export interface XpBreakdown {
  xp: number;
  version: number;
  base: number;
  win: number;
  position: number;
  combat: number;
  mvp: number;
  /** Somme avant facteurs (10–100). */
  raw: number;
  /** Performance brute P + K plafonnée (0–40), avant facteur défaite. */
  performance: number;
  /** 1 en victoire, 0,4 en défaite. */
  resultFactor: number;
  durationFactor: number;
  modeFactor: number;
  /** Rang moyen dans l'équipe (1 = meilleur ; égalités au rang moyen). */
  rankInTeam: number;
  teamSize: number;
  /** true : composante combat mesurée ; false : repli sur la position. */
  combatData: boolean;
  won: boolean;
  isMvp: boolean;
}

const finite = (v: number) => (Number.isFinite(v) ? v : 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Arrondi d'affichage au dixième (les composantes ne sont jamais sommées
 *  après arrondi : l'XP vient du brut exact). */
const tenth = (v: number) => Math.round(v * 10) / 10;

export function durationFactor(durationS: number): number {
  return clamp((finite(durationS) - XP_RULES.durationFloorS) / XP_RULES.durationRampS, 0, 1);
}

export function modeFactor(modeKey: string): number {
  return modeKey === XP_RULES.customModeKey ? XP_RULES.customFactor : 1;
}

/** XP de chaque joueur d'UNE partie (le rang d'équipe et la moyenne de kills
 *  exigent tous les joueurs). Clé = pseudo ; un pseudo en double dans la même
 *  partie (ne devrait pas arriver : clé unique du registre) garde le premier. */
export function xpForMatch(
  players: ReadonlyArray<XpPlayer>,
  ctx: XpContext,
): Map<string, XpBreakdown> {
  const out = new Map<string, XpBreakdown>();
  if (players.length === 0) return out;
  const D = durationFactor(ctx.durationS);
  const M = modeFactor(ctx.modeKey);
  const kills = players.map((p) => Math.max(0, finite(p.kills)));
  const lost = players.map((p) => Math.max(0, finite(p.lost)));
  const combatData = kills.some((k) => k > 0) || lost.some((l) => l > 0);
  const meanKills = kills.reduce((s, k) => s + k, 0) / players.length;

  players.forEach((p, i) => {
    if (out.has(p.name)) return;
    const mates = players.filter((q) => q.won === p.won);
    const share = finite(p.share);
    const better = mates.filter((q) => finite(q.share) > share).length;
    const ties = mates.filter((q) => q !== p && finite(q.share) === share).length;
    const T = mates.length;
    const r = 1 + better + ties / 2;
    const pos = T <= 1 ? 0.5 : (T - r) / (T - 1);
    const P = XP_RULES.positionMax * pos;
    let K: number;
    if (combatData) {
      const kr = meanKills > 0 ? kills[i] / meanKills : 1;
      const e = kills[i] + lost[i] > 0 ? kills[i] / (kills[i] + lost[i]) : 0.5;
      K = 5 * Math.min(kr, XP_RULES.killRatioCap) + 5 * e;
    } else {
      K = XP_RULES.combatMax * pos;
    }
    const performance = Math.min(XP_RULES.perfCap, P + K);
    const resultFactor = p.won ? 1 : XP_RULES.lossFactor;
    // Plafond appliqué proportionnellement aux deux composantes affichées.
    const scale = P + K > 0 ? (performance / (P + K)) * resultFactor : 0;
    const win = p.won ? XP_RULES.win : 0;
    const mvp = p.mvp ? XP_RULES.mvp : 0;
    const raw = XP_RULES.base + win + resultFactor * performance + mvp;
    out.set(p.name, {
      xp: Math.round(D * M * raw),
      version: XP_VERSION,
      base: XP_RULES.base,
      win,
      position: tenth(P * scale),
      combat: tenth(K * scale),
      mvp,
      raw: tenth(raw),
      performance: tenth(performance),
      resultFactor,
      durationFactor: Math.round(D * 1000) / 1000,
      modeFactor: M,
      rankInTeam: r,
      teamSize: T,
      combatData,
      won: p.won,
      isMvp: p.mvp,
    });
  });
  return out;
}

/** Adaptateur digest (lib/replay/digest.ts DigestPlayer : n, w, m, k, l, s). */
export function xpPlayersFromDigest(
  players: ReadonlyArray<{ n: string; w: number; m: number; k: number; l: number; s?: number }>,
): XpPlayer[] {
  return players.map((p) => ({
    name: p.n,
    won: p.w === 1,
    mvp: p.m === 1,
    kills: p.k,
    lost: p.l,
    share: p.s ?? 0,
  }));
}

/* ------------------------------------------------------------------ */
/* Garde « pseudo partagé »                                            */
/* ------------------------------------------------------------------ */

/** Seuils de la garde (design §3) : ≥ 3 paires de parties qui se
 *  chevauchent dans le temps ET ≥ 1 % des parties du pseudo concernées. */
export const SHARED_MIN_OVERLAPS = 3;
export const SHARED_MIN_RATIO = 0.01;

export interface OverlapStats {
  games: number;
  /** Paires de parties simultanées (début de l'une avant la fin de l'autre). */
  overlaps: number;
  /** Parties impliquées dans au moins un chevauchement. */
  involved: number;
}

/** Chevauchements d'un ensemble d'intervalles [début, fin] (ms ou s, même
 *  unité). Bornes qui se touchent = pas de chevauchement. */
export function overlapStats(intervals: ReadonlyArray<readonly [number, number]>): OverlapStats {
  const list = intervals
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
    .map(([a, b]) => [a, Math.max(a, b)] as const)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const hit = new Array<boolean>(list.length).fill(false);
  let overlaps = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j][0] < list[i][1]; j++) {
      overlaps += 1;
      hit[i] = true;
      hit[j] = true;
    }
  }
  return { games: list.length, overlaps, involved: hit.filter(Boolean).length };
}

/** Pseudo porté simultanément par plusieurs personnes : ses XP sont
 *  calculées mais aucun grade ne lui est attribué. */
export function isSharedName(intervals: ReadonlyArray<readonly [number, number]>): boolean {
  const s = overlapStats(intervals);
  return (
    s.overlaps >= SHARED_MIN_OVERLAPS && s.games > 0 && s.involved / s.games >= SHARED_MIN_RATIO
  );
}

/* ------------------------------------------------------------------ */
/* Adaptateurs registre (backfill, cron)                               */
/* ------------------------------------------------------------------ */

/** Ligne de replay_player_games utile au calcul (mêmes valeurs que celles
 *  écrites par ledgerStatements depuis le digest). */
export interface XpLedgerRow {
  player_name: string;
  won: number;
  mvp: number;
  kills: number;
  units_lost: number;
  impact_pct: number;
  duration_s: number;
  mode_key: string;
}

/** XP de toutes les lignes d'UNE partie du registre (même code). */
export function xpForLedgerGame(rows: ReadonlyArray<XpLedgerRow>): Map<string, XpBreakdown> {
  if (rows.length === 0) return new Map();
  return xpForMatch(
    rows.map((r) => ({
      name: r.player_name,
      won: Number(r.won) === 1,
      mvp: Number(r.mvp) === 1,
      kills: Number(r.kills) || 0,
      lost: Number(r.units_lost) || 0,
      share: Number(r.impact_pct) || 0,
    })),
    { durationS: Number(rows[0].duration_s) || 0, modeKey: String(rows[0].mode_key ?? "") },
  );
}

/** Pseudos partagés d'un registre complet : lignes (pseudo, début ISO,
 *  durée s) dans n'importe quel ordre. */
export function sharedNames(
  rows: Iterable<{ player_name: string; started_at: string; duration_s: number }>,
): Set<string> {
  const byName = new Map<string, Array<[number, number]>>();
  for (const r of rows) {
    const start = Date.parse(r.started_at);
    if (!Number.isFinite(start)) continue;
    const list = byName.get(r.player_name) ?? [];
    list.push([start, start + Math.max(0, Number(r.duration_s) || 0) * 1000]);
    byName.set(r.player_name, list);
  }
  const out = new Set<string>();
  for (const [name, intervals] of byName) if (isSharedName(intervals)) out.add(name);
  return out;
}

/* ------------------------------------------------------------------ */
/* SQL partagé (ingestion lib/replay-stats.ts + scripts backfill/cron)  */
/* ------------------------------------------------------------------ */

/** Recalcul de player_career DEPUIS LE REGISTRE pour les pseudos filtrés
 *  (`filter` : clause SQL sur replay_player_games, « 1 = 1 » = tous).
 *  Paramètre 1 : updated_at. `shared` n'est jamais écrasé par la mise à jour. */
export function careerUpsertSql(filter: string): string {
  return `INSERT INTO player_career (player_name, xp, games, shared, xp_v, updated_at)
       SELECT player_name, COALESCE(SUM(xp), 0), COUNT(*), 0, MIN(COALESCE(xp_v, 0)), ?
       FROM replay_player_games WHERE ${filter} GROUP BY player_name
       ON CONFLICT(player_name) DO UPDATE SET
         xp = excluded.xp, games = excluded.games, xp_v = excluded.xp_v,
         updated_at = excluded.updated_at`;
}

/** Suppression des lignes carrière sans plus aucune partie (filtre idem). */
export function careerOrphansSql(filter: string): string {
  return `DELETE FROM player_career WHERE ${filter} AND NOT EXISTS
         (SELECT 1 FROM replay_player_games g WHERE g.player_name = player_career.player_name)`;
}

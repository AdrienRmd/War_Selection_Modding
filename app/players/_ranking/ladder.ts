/** Classement saisonnier (refonte M5a) — filtrage, tri, pagination : PUR.
 *  Le rang affiché reste TOUJOURS celui du classement aux points (ordre
 *  player_stats : points ↓, victoires ↓, pseudo ↑), quel que soit le tri ou
 *  la recherche. */
import { buildPointsIndex, standingOf, type PointsIndex, type RankStanding } from "./tiers";

export interface LadderSource {
  player_name: string;
  games: number;
  wins: number;
  mvps: number;
  kills: number;
  losses: number;
  points: number;
  last_played: string;
}

export interface LadderRow {
  rank: number;
  name: string;
  points: number;
  games: number;
  wins: number;
  mvps: number;
  winRate: number;
  kd: number | null;
  lastPlayed: string;
  standing: RankStanding;
}

export const LADDER_SORTS = ["points", "games", "winrate", "recent"] as const;
export type LadderSort = (typeof LADDER_SORTS)[number];
export const isLadderSort = (v: unknown): v is LadderSort =>
  typeof v === "string" && (LADDER_SORTS as ReadonlyArray<string>).includes(v);

/** Tri par taux de victoire : les échantillons trop petits passent après. */
export const WINRATE_MIN_GAMES = 5;
export const PAGE_SIZE = 25;
export const SEARCH_MAX = 40;

/** Classement complet ordonné aux points (+ insigne de chacun). */
export function rankRows(source: ReadonlyArray<LadderSource>): {
  rows: LadderRow[];
  index: PointsIndex;
} {
  const ordered = [...source].sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (a.player_name < b.player_name ? -1 : a.player_name > b.player_name ? 1 : 0),
  );
  const index = buildPointsIndex(ordered.map((r) => r.points));
  const rows = ordered.map((r, i) => ({
    rank: i + 1,
    name: r.player_name,
    points: r.points,
    games: r.games,
    wins: r.wins,
    mvps: r.mvps,
    winRate: r.games > 0 ? r.wins / r.games : 0,
    kd: r.losses > 0 ? r.kills / r.losses : null,
    lastPlayed: r.last_played,
    standing: standingOf(index, r.points, i + 1),
  }));
  return { rows, index };
}

/** Normalise la recherche (borne, espaces). */
export function normalizeQuery(q: unknown): string {
  return typeof q === "string"
    ? q
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, SEARCH_MAX)
    : "";
}

export function sortRows(rows: ReadonlyArray<LadderRow>, sort: LadderSort): LadderRow[] {
  const out = [...rows];
  switch (sort) {
    case "points":
      return out;
    case "games":
      return out.sort((a, b) => b.games - a.games || a.rank - b.rank);
    case "winrate":
      return out.sort((a, b) => {
        const ea = a.games >= WINRATE_MIN_GAMES ? 1 : 0;
        const eb = b.games >= WINRATE_MIN_GAMES ? 1 : 0;
        return eb - ea || b.winRate - a.winRate || b.games - a.games || a.rank - b.rank;
      });
    case "recent":
      return out.sort((a, b) =>
        a.lastPlayed < b.lastPlayed ? 1 : a.lastPlayed > b.lastPlayed ? -1 : a.rank - b.rank,
      );
  }
}

export interface LadderPage {
  rows: LadderRow[];
  page: number;
  pages: number;
  total: number;
  /** Lignes correspondant à la recherche (avant pagination). */
  matched: number;
}

export function pageOf(
  ranked: ReadonlyArray<LadderRow>,
  opts: { query?: string; sort?: LadderSort; page?: number; pageSize?: number },
): LadderPage {
  const needle = (opts.query ?? "").toLocaleLowerCase();
  const filtered = needle
    ? ranked.filter((r) => r.name.toLocaleLowerCase().includes(needle))
    : ranked;
  const sorted = sortRows(filtered, opts.sort ?? "points");
  const size = opts.pageSize ?? PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const page = Math.min(pages, Math.max(1, Math.floor(opts.page ?? 1) || 1));
  return {
    rows: sorted.slice((page - 1) * size, page * size),
    page,
    pages,
    total: ranked.length,
    matched: sorted.length,
  };
}

/** Numéros de page compacts : 1 … 4 5 [6] 7 8 … 20 (null = ellipse). */
export function pageWindow(page: number, pages: number, radius = 1): Array<number | null> {
  const set = new Set<number>([1, pages]);
  for (let p = page - radius; p <= page + radius; p++) if (p >= 1 && p <= pages) set.add(p);
  const sorted = [...set].sort((a, b) => a - b);
  const out: Array<number | null> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(p - sorted[i - 1] === 2 ? p - 1 : null);
    out.push(p);
  });
  return out;
}

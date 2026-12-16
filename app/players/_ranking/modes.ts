/** Modes du classement /players (PUR — importable côté client).
 *  Solo (1 joueur par équipe) et duo (2) séparés depuis le 16/12/2026 ;
 *  big = 3 joueurs et plus par équipe (lib/replay-stats categoryOf). */
export const LADDER_MODES = ["big", "solo", "duo"] as const;
export type LadderMode = (typeof LADDER_MODES)[number];
export const isLadderMode = (v: unknown): v is LadderMode =>
  v === "big" || v === "solo" || v === "duo";
export const TEAM_SIZE_OF_MODE = { solo: 1, duo: 2 } as const;

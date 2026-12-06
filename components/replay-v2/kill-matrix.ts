/** Matrice « tués par adversaire » (mission m11) — module PUR.
 *  Pour chaque autre joueur de la partie : unités que je lui ai tuées (ma
 *  ventilation `kills.byVictim`) et unités qu'il m'a tuées (sa ventilation,
 *  entrée à mon pseudo). Les joueurs sans interaction sont omis ; liste vide
 *  si le replay n'expose pas la ventilation par faction (anciens replays). */
import type { MatchSheet, PlayerSheet } from "./model";

export interface KillMatrixRow {
  player: PlayerSheet;
  killed: number;
  killedBy: number;
}

export function killMatrix(sheet: MatchSheet, player: PlayerSheet): KillMatrixRow[] {
  return sheet.players
    .filter((p) => p.name !== player.name)
    .map((p) => ({
      player: p,
      killed: player.kills.byVictim.find((v) => v.name === p.name)?.total ?? 0,
      killedBy: p.kills.byVictim.find((v) => v.name === player.name)?.total ?? 0,
    }))
    .filter((r) => r.killed > 0 || r.killedBy > 0)
    .sort(
      (a, b) =>
        b.killed - a.killed ||
        b.killedBy - a.killedBy ||
        a.player.name.localeCompare(b.player.name),
    );
}

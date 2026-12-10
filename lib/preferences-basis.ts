/** Base d'agrégation des préférences de jeu du profil (09/12/2026) —
 *  module minuscule, sans dépendance, importable côté client sans tirer
 *  lib/units (contrairement à lib/player-preferences).
 *  « year » = parties depuis le 1ᵉʳ janvier UTC (vue annuelle de
 *  playerProfile), « all » = repli sur toutes les parties. */
export type PreferencesBasis = "year" | "all";

/** Clé du libellé de base de la section. */
export function prefNoteKey(
  basis: PreferencesBasis,
): "players.profile.pref.noteYear" | "players.profile.pref.note" {
  return basis === "year" ? "players.profile.pref.noteYear" : "players.profile.pref.note";
}

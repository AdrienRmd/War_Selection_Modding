/** Favoris joueurs + liaison compte ↔ joueur (migration 0033, 16/12/2026) —
 *  module PUR (client et serveur) : validation des noms, motif LIKE,
 *  lecture défensive du repli localStorage, fusion sans doublon.
 *
 *  Identité d'un joueur = player_name EXACT (registre replay_player_games /
 *  player_career) : aucune normalisation (ni trim, ni NFC, ni casse) n'est
 *  appliquée au nom d'un joueur — « 甜酱、咸酱 » doit rester octet pour octet
 *  la clé stockée. Seule la REQUÊTE de recherche est rognée. */

/** Longueur max d'un nom (aligné sur /player/[name] qui tronque à 40). */
export const PLAYER_NAME_MAX = 40;
/** Plafond de favoris par compte (et du repli localStorage). */
export const FAVORITES_MAX = 200;
/** Nombre de résultats de la recherche de joueurs. */
export const PLAYER_SEARCH_LIMIT = 12;
/** Clé localStorage du repli anonyme. */
export const LOCAL_FAVORITES_KEY = "ws-atlas:favorite-players";
/** Budget des mutations favoris/liaison : 60 écritures / minute / compte. */
export const PLAYER_FAV_BUDGET = { limit: 60, windowMs: 60 * 1000 };

export const favoritesAttemptKey = (userId: string) => `player-fav:${userId.slice(0, 64)}`;

// Caractères de contrôle C0/C1 + DEL : jamais dans un nom de joueur.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const CONTROL_ALL = new RegExp(CONTROL.source, "g");

/** Nom de joueur valide (chaîne non vide, ≤ 40 points de code, sans
 *  caractère de contrôle). Retourne le nom INCHANGÉ ou null. */
export function validPlayerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (raw.length === 0 || raw.trim().length === 0) return null;
  if ([...raw].length > PLAYER_NAME_MAX) return null;
  if (CONTROL.test(raw)) return null;
  return raw;
}

/** Requête de recherche : rognée, bornée à 40 points de code ; "" = vide. */
export function normalizeSearchQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.replace(CONTROL_ALL, "").trim();
  return [...trimmed].slice(0, PLAYER_NAME_MAX).join("");
}

/** Échappe une saisie pour `LIKE ? ESCAPE '\'` (%, _ et \ littéraux —
 *  1 923 noms du registre contiennent l'un d'eux, ex. « a_b »). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Lecture défensive d'une liste de noms (localStorage, corps JSON) :
 *  ne garde que des noms valides, sans doublon, ordre conservé, ≤ max. */
export function sanitizeNames(raw: unknown, max = FAVORITES_MAX): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const name = validPlayerName(item);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/** Valeur brute localStorage → liste de noms (JSON corrompu ⇒ []). */
export function parseLocalFavorites(raw: string | null): string[] {
  if (!raw) return [];
  try {
    return sanitizeNames(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Fusion localStorage → compte : noms locaux absents du serveur, dans la
 *  limite de la place restante (le serveur prime, aucun doublon). */
export function namesToImport(local: string[], server: string[], max = FAVORITES_MAX): string[] {
  const known = new Set(server);
  const room = Math.max(0, max - known.size);
  return sanitizeNames(local)
    .filter((n) => !known.has(n))
    .slice(0, room);
}

/** Lien de fiche joueur (un seul encodage : la page décode une fois). */
export const playerHref = (name: string) => `/player/${encodeURIComponent(name)}`;

/** Joueur tel que renvoyé par l'API (compteurs de carrière publics). */
export type PlayerRef = { name: string; games: number | null; xp: number | null };

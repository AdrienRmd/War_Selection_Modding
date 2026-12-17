/**
 * Format des équipes d'une carte (« 6vs6 ») — m14-mapformat (17/12/2026).
 *
 * Saisie libre, OPTIONNELLE, mais validée dès qu'elle est remplie — MÊMES
 * règles côté client (formulaire de soumission, éditeur) et serveur
 * (/api/atlas/submissions, /api/editor/[id]) :
 *   1. motif `XvsX` ou `XvX` : X = entier 1–99, « v » ou « vs » insensible à
 *      la casse, espaces tolérés autour des nombres (« 6 VS 6 », « 6v6 ») ;
 *   2. les deux X sont égaux ;
 *   3. 2 × X = nombre maximal de joueurs de la carte (12 joueurs → 6vs6).
 * Forme stockée (maps.team_format, migration 0034) : canonique `XvsX`, ou
 * NULL si le champ est vide.
 *
 * NOTE d'interprétation : la règle retenue est 2×X = max joueurs. Pour la
 * variante « X = max joueurs » (12 joueurs → 12vs12), seule
 * `teamSizeFor` est à modifier (une ligne).
 */

const PATTERN = /^\s*(\d{1,2})\s*v(?:s)?\s*(\d{1,2})\s*$/i;

/** Longueur maximale acceptée en entrée (borne zod / maxLength du champ). */
export const TEAM_FORMAT_MAX_LENGTH = 20;

export type TeamFormatProblem = "pattern" | "unequal" | "players";

export type TeamFormatCheck =
  | { ok: true; value: string | null }
  | { ok: false; problem: TeamFormatProblem };

/** Taille d'équipe attendue pour un max de joueurs (null si impossible :
 *  nombre impair, hors bornes, non entier). Règle 2×X = players. */
export function teamSizeFor(players: number): number | null {
  if (!Number.isInteger(players) || players < 2 || players % 2 !== 0) return null;
  const x = players / 2;
  return x >= 1 && x <= 99 ? x : null;
}

/** Format canonique attendu pour un max de joueurs (« 6vs6 ») ou null. */
export function expectedTeamFormat(players: number): string | null {
  const x = teamSizeFor(players);
  return x === null ? null : `${x}vs${x}`;
}

/** Valide une saisie. Vide (après trim) ⇒ `{ ok: true, value: null }`. */
export function checkTeamFormat(raw: unknown, players: number): TeamFormatCheck {
  const text = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  if (!text.trim()) return { ok: true, value: null };
  if (text.length > TEAM_FORMAT_MAX_LENGTH) return { ok: false, problem: "pattern" };
  const m = PATTERN.exec(text);
  if (!m) return { ok: false, problem: "pattern" };
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a < 1 || b < 1) return { ok: false, problem: "pattern" };
  if (a !== b) return { ok: false, problem: "unequal" };
  if (teamSizeFor(players) !== a) return { ok: false, problem: "players" };
  return { ok: true, value: `${a}vs${a}` };
}

/** Assainissement à l'AFFICHAGE d'une valeur lue en base : seule une forme
 *  canonique cohérente avec `players` est montrée (une ligne incohérente,
 *  ex. players modifié hors formulaire, n'affiche aucun badge). */
export function displayTeamFormat(stored: unknown, players: number): string | null {
  if (typeof stored !== "string" || !stored) return null;
  const r = checkTeamFormat(stored, players);
  return r.ok ? r.value : null;
}

/** Messages serveur (bilingues zh / en, comme les autres refus de l'API). */
export const teamFormatServerMessages: Record<TeamFormatProblem, string> = {
  pattern:
    "队伍规模格式无效，请填写如 6vs6 或 6v6（1–99）。 / Invalid team format: use e.g. 6vs6 or 6v6 (1–99).",
  unequal: "队伍规模两侧人数必须相同（如 6vs6）。 / Both sides of the team format must be equal (e.g. 6vs6).",
  players:
    "队伍规模与最大玩家数不符：两队人数之和必须等于最大玩家数。 / Team format does not match max players: 2 × team size must equal max players.",
};

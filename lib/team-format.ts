/**
 * Format des équipes d'une carte (« 6vs6 », « 3vs3vs3vs3 ») — m14-mapformat
 * (17/12/2026), étendu au MULTI-ÉQUIPES par m21-teamformat (17/12/2026).
 *
 * Saisie libre, OPTIONNELLE, mais validée dès qu'elle est remplie — MÊMES
 * règles côté client (formulaire de soumission, éditeur) et serveur
 * (/api/atlas/submissions, /api/editor/[id]) :
 *   1. motif `XvsXvs…X` : 2 à 8 équipes, chaque X entier 1–99 ; séparateur
 *      « v » ou « vs » insensible à la casse (« 3Vs3v3VS3 »), espaces tolérés
 *      autour des nombres (« 6 VS 6 ») ;
 *   2. tous les X sont égaux (tailles d'équipes identiques) ;
 *   3. nombre d'équipes × X = nombre maximal de joueurs de la carte
 *      (12 joueurs → 6vs6, 4vs4vs4, 3vs3vs3vs3 ou 2vs2vs2vs2vs2vs2).
 * Forme stockée (maps.team_format TEXT, migration 0034) : canonique
 * minuscule `XvsXvs…X`, ou NULL si le champ est vide. Les lignes existantes
 * « 6vs6 » restent canoniques (rétrocompatibilité stricte, pas de migration).
 */

/** Bornes du nombre d'équipes et de la taille d'une équipe. */
export const TEAM_COUNT_MIN = 2;
export const TEAM_COUNT_MAX = 8;
export const TEAM_SIZE_MIN = 1;
export const TEAM_SIZE_MAX = 99;

/** Longueur maximale acceptée en entrée (borne zod / maxLength du champ /
 *  brouillon). « 99vs99vs99vs99vs99vs99vs99vs99 » = 30 caractères ; marge
 *  pour les espaces tolérés. */
export const TEAM_FORMAT_MAX_LENGTH = 40;

/** Nombres de 1–2 chiffres séparés par « v »/« vs » (casse libre). La
 *  répétition est bornée en pratique par TEAM_FORMAT_MAX_LENGTH. */
const PATTERN = /^\s*\d{1,2}\s*(?:vs?\s*\d{1,2}\s*)+$/i;
const SEPARATOR = /vs?/i;

export type TeamFormatProblem = "pattern" | "unequal" | "players";

export type TeamFormatCheck =
  | { ok: true; value: string | null }
  | { ok: false; problem: TeamFormatProblem };

/** Forme canonique pour `teams` équipes de `size` joueurs. */
export function formatTeams(teams: number, size: number): string {
  return Array.from({ length: teams }, () => String(size)).join("vs");
}

/** Taille d'équipe pour un max de joueurs et un nombre d'équipes (null si
 *  impossible : non divisible, hors bornes, non entier). */
export function teamSizeFor(players: number, teams = 2): number | null {
  if (!Number.isInteger(players) || !Number.isInteger(teams)) return null;
  if (teams < TEAM_COUNT_MIN || teams > TEAM_COUNT_MAX) return null;
  if (players < teams || players % teams !== 0) return null;
  const x = players / teams;
  return x >= TEAM_SIZE_MIN && x <= TEAM_SIZE_MAX ? x : null;
}

/** Toutes les formes canoniques valides pour un max de joueurs, de 2 à 8
 *  équipes dans l'ordre (12 → 6vs6, 4vs4vs4, 3vs3vs3vs3, 2vs2vs2vs2vs2vs2). */
export function teamFormatsFor(players: number): string[] {
  const out: string[] = [];
  for (let teams = TEAM_COUNT_MIN; teams <= TEAM_COUNT_MAX; teams++) {
    const x = teamSizeFor(players, teams);
    if (x !== null) out.push(formatTeams(teams, x));
  }
  return out;
}

/** Formats attendus pour un max de joueurs, joints pour l'aide/les messages
 *  (« 6vs6, 4vs4vs4, … »), ou null si aucune répartition égale n'existe. */
export function expectedTeamFormat(players: number): string | null {
  const all = teamFormatsFor(players);
  return all.length ? all.join(", ") : null;
}

/** Valide une saisie. Vide (après trim) ⇒ `{ ok: true, value: null }`. */
export function checkTeamFormat(raw: unknown, players: number): TeamFormatCheck {
  const text = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  if (!text.trim()) return { ok: true, value: null };
  if (text.length > TEAM_FORMAT_MAX_LENGTH) return { ok: false, problem: "pattern" };
  if (!PATTERN.test(text)) return { ok: false, problem: "pattern" };
  const sizes = text.split(SEPARATOR).map((part) => Number(part.trim()));
  if (sizes.length < TEAM_COUNT_MIN || sizes.length > TEAM_COUNT_MAX) return { ok: false, problem: "pattern" };
  if (sizes.some((x) => !Number.isInteger(x) || x < TEAM_SIZE_MIN || x > TEAM_SIZE_MAX))
    return { ok: false, problem: "pattern" };
  const x = sizes[0];
  if (sizes.some((s) => s !== x)) return { ok: false, problem: "unequal" };
  if (teamSizeFor(players, sizes.length) !== x) return { ok: false, problem: "players" };
  return { ok: true, value: formatTeams(sizes.length, x) };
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
    "队伍规模格式无效，请填写如 6vs6、6v6 或多队 3v3v3v3（2–8 队，每队 1–99 人）。 / Invalid team format: use e.g. 6vs6, 6v6 or multi-team 3v3v3v3 (2–8 teams, 1–99 each).",
  unequal:
    "各队人数必须相同（如 6vs6、3vs3vs3vs3）。 / All teams must have the same size (e.g. 6vs6, 3vs3vs3vs3).",
  players:
    "队伍规模与最大玩家数不符：队伍数 × 每队人数必须等于最大玩家数。 / Team format does not match max players: number of teams × team size must equal max players.",
};

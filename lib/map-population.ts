/**
 * Population d'une carte (« 185% ») — mission m25-population (17/12/2026).
 *
 * Saisie à l'étape 04 « Partage et fichiers » du formulaire de carte, à côté
 * du code de partage en jeu. Texte libre COURT et FACULTATIF : l'auteur peut
 * écrire « 185% », « 200 % », « default »… — aucun format imposé. MÊMES
 * règles côté client (formulaire, éditeur) et serveur
 * (/api/atlas/submissions, /api/editor/[id]) :
 *   - espaces de bord retirés, blancs internes réduits à un seul espace ;
 *   - vide ⇒ NULL (rien d'affiché) ;
 *   - 1 à POPULATION_MAX_LENGTH caractères après normalisation ;
 *   - caractères de contrôle / sauts de ligne refusés.
 * Forme stockée : maps.population TEXT (migration 0036), normalisée, ou NULL.
 */

/** Longueur maximale (borne zod côté serveur, maxLength du champ, brouillon). */
export const POPULATION_MAX_LENGTH = 20;

export type PopulationProblem = "length" | "chars";

export type PopulationCheck =
  { ok: true; value: string | null } | { ok: false; problem: PopulationProblem };

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** Valide une saisie. Vide (après trim) ⇒ `{ ok: true, value: null }`. */
export function checkPopulation(raw: unknown): PopulationCheck {
  const text = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  // Tabulations/sauts de ligne : refusés tels quels (texte d'une ligne).
  if (CONTROL.test(text.replace(/^\s+|\s+$/g, ""))) return { ok: false, problem: "chars" };
  const value = text.trim().replace(/\s+/g, " ");
  if (!value) return { ok: true, value: null };
  if ([...value].length > POPULATION_MAX_LENGTH) return { ok: false, problem: "length" };
  return { ok: true, value };
}

/** Assainissement à l'AFFICHAGE d'une valeur lue en base (ligne modifiée
 *  hors formulaire, colonne absente avant apply-0036) : null si invalide. */
export function displayPopulation(stored: unknown): string | null {
  if (typeof stored !== "string" || !stored) return null;
  const r = checkPopulation(stored);
  return r.ok ? r.value : null;
}

/** Messages serveur (bilingues zh / en, comme les autres refus de l'API). */
export const populationServerMessages: Record<PopulationProblem, string> = {
  length: `人口设置最多 ${POPULATION_MAX_LENGTH} 个字符（如 185%）。 / Population must be at most ${POPULATION_MAX_LENGTH} characters (e.g. 185%).`,
  chars:
    "人口设置只能填写一行文字（如 185%）。 / Population must be a single line of text (e.g. 185%).",
};

/** Code d'erreur API → problème (null si le code ne concerne pas la population). */
export function populationProblemFromCode(code: unknown): PopulationProblem | null {
  return code === "population_length" ? "length" : code === "population_chars" ? "chars" : null;
}

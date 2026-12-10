import { translate, type Locale } from "@/lib/i18n";
import { hasHan } from "@/lib/bilingual";

/** « Mods requis et ordre de chargement » d'une carte communautaire.
 *
 *  Stockage inchangé : `maps.mods` reste un TEXT ≤ 4000. Format canonique :
 *  UNE ligne par mod, l'ordre des lignes = ordre de chargement. Les anciens
 *  textes libres sont relus ligne par ligne (dégradation documentée : un
 *  paragraphe multi-lignes s'affiche en liste numérotée, une ligne = un
 *  item ; un paragraphe sur une seule ligne reste un item unique). */
export const MAX_MAP_MODS = 20;
export const MAX_MAP_MOD_LENGTH = 80;
export const MAX_MAP_MODS_TEXT = 4000;

/** Texte stocké → liste (trim, lignes vides retirées). */
export function parseModList(text: string | null | undefined): string[] {
  return String(text ?? "")
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Liste éditée → texte stocké (trim, entrées vides retirées). */
export function serializeModList(list: readonly string[]): string {
  return list
    .map((item) => item.replace(/[\r\n]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Normalisation serveur du champ (API) : même règle que le client. */
export const normalizeModsText = (text: string) => serializeModList(parseModList(text));

export type ModListError =
  | { code: "too_many"; max: number }
  | { code: "too_long"; index: number; max: number };

/** Validation de l'éditeur : 20 mods max, 80 caractères par mod. */
export function validateModList(list: readonly string[]): ModListError | null {
  const items = list.map((item) => item.trim()).filter(Boolean);
  if (items.length > MAX_MAP_MODS) return { code: "too_many", max: MAX_MAP_MODS };
  const index = items.findIndex((item) => [...item].length > MAX_MAP_MOD_LENGTH);
  if (index >= 0) return { code: "too_long", index, max: MAX_MAP_MOD_LENGTH };
  return null;
}

/** Réordonnancement (flèches haut/bas) : copie, bornes ignorées. */
export function moveModItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Suggestions (noms des mods publiés du site) : trim, ≤ 80, dédoublonnées,
 *  triées, bornées. */
export function modSuggestions(names: readonly string[], limit = 300): string[] {
  const seen = new Set<string>();
  for (const raw of names) {
    const name = raw.trim();
    if (name && [...name].length <= MAX_MAP_MOD_LENGTH) seen.add(name);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "zh-CN")).slice(0, limit);
}

/** Menu « choisir un mod du site » : candidats = suggestions publiées NON
 *  déjà présentes dans la liste (comparaison insensible à la casse),
 *  filtrées par la recherche, ordre alphabétique du catalogue conservé. */
export function availableModSuggestions(
  suggestions: readonly string[],
  taken: readonly string[],
  query = "",
  limit = 30,
): string[] {
  const used = new Set(
    taken.map((name) => name.trim().toLowerCase()).filter(Boolean),
  );
  const needle = query.trim().toLowerCase();
  return suggestions
    .filter((name) => !used.has(name.trim().toLowerCase()))
    .filter((name) => !needle || name.toLowerCase().includes(needle))
    .slice(0, limit);
}

/** Libellé d'un item saisi par un auteur : sans Han → tel quel (nom de mod,
 *  jamais passé aux modèles du dictionnaire, ex. « A / B » ↛ « A sur B ») ;
 *  avec Han → traduit seulement si la traduction est complète (jamais de
 *  texte mixte), sinon texte d'origine. */
export function localizeModLine(line: string, locale: Locale): string {
  if (locale === "zh" || !hasHan(line)) return line;
  const out = translate(line, locale);
  return hasHan(out) ? line : out;
}

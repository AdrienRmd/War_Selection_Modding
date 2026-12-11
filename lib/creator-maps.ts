/** Pages créateurs (mission createurs-ui, 11/12/2026) — logique PURE
 *  (client/serveur, testée) : libellé localisé des catégories de cartes,
 *  tri/filtre des cartes d'un profil, tri de l'annuaire /createurs.
 *
 *  Même motif que parseCollectionSort (lib/collection.ts) : valeur d'URL
 *  partageable (?sort=…) validée côté serveur, rendue telle quelle dans le
 *  HTML (SSR cohérent) ; le module ne porte NI "use client" NI hook, donc une
 *  page serveur peut l'appeler (leçon RSC 85ae695). */
import type { CatalogKey } from "@/lib/i18n/catalog";

/* ─── Catégories de cartes ─────────────────────────────────────────────── */

/** Les cartes communautaires stockent leur catégorie en chinois canonique
 *  (vocabulaire fermé des formulaires : 历史战役 / 团队对抗 / 生存合作 /
 *  自定义玩法). On les relie aux libellés de mode existants (home.modes.*)
 *  quand ils correspondent, sinon à des clés dédiées. Les alias latins
 *  couvrent d'éventuelles valeurs déjà normalisées. */
const CATEGORY_KEYS: Record<string, CatalogKey> = {
  历史战役: "pages.creators.categories.historical",
  团队对抗: "home.modes.team",
  生存合作: "pages.creators.categories.survival",
  自定义玩法: "home.modes.custom",
  historical: "pages.creators.categories.historical",
  team: "home.modes.team",
  survival: "pages.creators.categories.survival",
  custom: "home.modes.custom",
};

/** Longueur max d'un libellé de catégorie inconnu (repli lisible). */
export const CATEGORY_FALLBACK_MAX = 24;

export function mapCategoryKey(category: string | null | undefined): CatalogKey | null {
  const raw = (category ?? "").trim();
  if (!raw) return null;
  return CATEGORY_KEYS[raw] ?? CATEGORY_KEYS[raw.toLowerCase()] ?? null;
}

/** Libellé affichable : clé i18n si la catégorie est reconnue ; sinon la
 *  valeur brute nettoyée (espaces compactés) et tronquée proprement ; vide
 *  → « Mode inconnu » localisé. */
export function mapCategoryLabel(
  category: string | null | undefined,
  t: (key: CatalogKey) => string,
): string {
  const key = mapCategoryKey(category);
  if (key) return t(key);
  const clean = (category ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return t("pages.creators.categories.unknown");
  const chars = Array.from(clean); // ne coupe jamais un caractère multi-octet
  return chars.length > CATEGORY_FALLBACK_MAX
    ? `${chars.slice(0, CATEGORY_FALLBACK_MAX - 1).join("").trimEnd()}…`
    : clean;
}

/* ─── Cartes d'un profil créateur ──────────────────────────────────────── */

export interface CreatorMapItem {
  id: string;
  title: string;
  players: number;
  category: string;
  /** ISO — date de dépôt de la carte (tri « Plus récentes »). */
  createdAt: string;
  hasCover: boolean;
  /** Association manuelle (contenu d'autrui validé en modération). */
  manual: boolean;
  votes: number;
  voted: boolean;
}

export const CREATOR_MAP_SORTS = ["votes", "recent", "az", "players"] as const;
export type CreatorMapSort = (typeof CREATOR_MAP_SORTS)[number];

export function parseCreatorMapSort(raw: unknown): CreatorMapSort {
  return raw === "recent" || raw === "az" || raw === "players" ? raw : "votes";
}

const collatorLocale = (locale: string) => (locale === "zh" ? "zh-Hans-CN" : locale);

const byTitle = (locale: string) => {
  const coll = collatorLocale(locale);
  return (a: { title: string }, b: { title: string }) =>
    a.title.localeCompare(b.title, coll, { numeric: true, sensitivity: "base" });
};

/** Tri (copie, stable) : votes décroissants (ex æquo → plus récentes) ;
 *  plus récentes d'abord ; nom A→Z selon la locale ; joueurs décroissants
 *  (ex æquo → nom). */
export function sortCreatorMaps<T extends CreatorMapItem>(
  items: readonly T[],
  sort: CreatorMapSort,
  locale: string,
): T[] {
  const list = [...items];
  const title = byTitle(locale);
  const recent = (a: T, b: T) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  if (sort === "az") list.sort(title);
  else if (sort === "recent") list.sort((a, b) => recent(a, b) || title(a, b));
  else if (sort === "players") list.sort((a, b) => (b.players ?? 0) - (a.players ?? 0) || title(a, b));
  else list.sort((a, b) => b.votes - a.votes || recent(a, b) || title(a, b));
  return list;
}

/** Normalisation de recherche : minuscules, sans diacritiques, espaces
 *  compactés (« Éurope » trouve « europe »). */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Filtre plein texte : chaque mot de la requête doit apparaître dans le
 *  nom, la catégorie brute, son libellé localisé ou le nombre de joueurs. */
export function filterCreatorMaps<T extends CreatorMapItem>(
  items: readonly T[],
  query: string,
  categoryLabel: (category: string) => string,
): T[] {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (!words.length) return [...items];
  return items.filter((m) => {
    const hay = normalizeSearch(
      [m.title, m.category, categoryLabel(m.category), String(m.players ?? "")].join(" "),
    );
    return words.every((w) => hay.includes(w));
  });
}

/* ─── Annuaire /createurs ──────────────────────────────────────────────── */

export const CREATOR_LIST_SORTS = ["votes", "maps", "name"] as const;
export type CreatorListSort = (typeof CREATOR_LIST_SORTS)[number];

export function parseCreatorListSort(raw: unknown): CreatorListSort {
  return raw === "maps" || raw === "name" ? raw : "votes";
}

/** Tri de la section communauté (le bloc « À la une » garde l'ordre des
 *  admins). Votes : ordre historique d'orderCreatorCards (stable). Cartes :
 *  nb de cartes puis de mods décroissants, puis votes. Nom : A→Z locale. */
export function sortCreatorList<
  T extends { name: string; votes: number; mapsCount: number; modsCount: number },
>(cards: readonly T[], sort: CreatorListSort, locale: string): T[] {
  const list = [...cards];
  const coll = collatorLocale(locale);
  const name = (a: T, b: T) => a.name.localeCompare(b.name, coll, { numeric: true, sensitivity: "base" });
  if (sort === "name") list.sort(name);
  else if (sort === "maps")
    list.sort((a, b) => b.mapsCount - a.mapsCount || b.modsCount - a.modsCount || b.votes - a.votes || name(a, b));
  else list.sort((a, b) => b.votes - a.votes);
  return list;
}

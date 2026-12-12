/* Vue « Champs de bataille communautaires » (/maps, mission 12/12/2026 —
 * soumissions des joueurs en premier plan). Module PUR, sans "use client" :
 * importable par la page serveur (état initial lu dans l'URL, SSR cohérent)
 * et par le composant client (filtrage instantané, URL partageable).
 *
 * Paramètres d'URL (préfixe-libres mais distincts de `sort`, déjà pris par la
 * collection) : q, cat, test, players, order. Toute valeur inconnue retombe
 * sur le défaut — jamais d'état invalide servi. */
import { mapTestStates, type MapTestState } from "@/lib/map-code";

export const communityOrders = ["featured", "votes", "recent", "name", "players"] as const;
export type CommunityOrder = (typeof communityOrders)[number];

export const playerBuckets = ["all", "small", "medium", "large"] as const;
export type PlayerBucket = (typeof playerBuckets)[number];

export type CommunityFilters = {
  q: string;
  cat: string; // "all" ou catégorie canonique (stockée en chinois)
  test: "all" | MapTestState;
  players: PlayerBucket;
  order: CommunityOrder;
};

export const defaultCommunityFilters: CommunityFilters = {
  q: "",
  cat: "all",
  test: "all",
  players: "all",
  order: "featured",
};

/** Sous-ensemble de PublicMap utilisé par la vue (testable sans composant). */
export type CommunityMapLike = {
  id: string;
  title: string;
  author: string;
  summary: string;
  category: string;
  players: number;
  reviewed_at: string | null;
  created_at: string;
  test_status?: string;
  votes?: number;
  featured_rank?: number | null;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Filtres lus dans l'URL (serveur : searchParams ; client : location). */
export function parseCommunityFilters(
  sp: Record<string, string | string[] | undefined> | URLSearchParams,
): CommunityFilters {
  const get = (k: string) => (sp instanceof URLSearchParams ? (sp.get(k) ?? "") : first(sp[k]));
  const test = get("test");
  const players = get("players");
  const order = get("order");
  return {
    q: get("q").slice(0, 80),
    cat: get("cat").trim().slice(0, 40) || "all",
    test: (mapTestStates as readonly string[]).includes(test) ? (test as MapTestState) : "all",
    players: (playerBuckets as readonly string[]).includes(players)
      ? (players as PlayerBucket)
      : "all",
    order: (communityOrders as readonly string[]).includes(order)
      ? (order as CommunityOrder)
      : "featured",
  };
}

/** Applique les filtres à une URL existante (les autres paramètres, dont
 *  `sort` de la collection, sont conservés ; défauts retirés). */
export function writeCommunityFilters(url: URL, f: CommunityFilters): URL {
  const out = new URL(url.toString());
  const set = (k: keyof CommunityFilters, v: string) => {
    if (!v || v === defaultCommunityFilters[k]) out.searchParams.delete(k);
    else out.searchParams.set(k, v);
  };
  set("q", f.q.trim());
  set("cat", f.cat);
  set("test", f.test);
  set("players", f.players);
  set("order", f.order);
  return out;
}

export function playerBucketOf(n: number): Exclude<PlayerBucket, "all"> {
  if (n <= 8) return "small";
  if (n <= 16) return "medium";
  return "large";
}

/** Recherche insensible à la casse ET aux accents (« Europe » = « europé »). */
export function foldText(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Filtre + tri. `haystack` fournit le texte cherché (traductions incluses,
 *  calculé côté composant) ; `label` le nom affiché pour le tri alphabétique. */
export function applyCommunityView<T extends CommunityMapLike>(
  items: readonly T[],
  f: CommunityFilters,
  haystack: (m: T) => string = (m) => [m.title, m.author, m.summary, m.category].join(" "),
  label: (m: T) => string = (m) => m.title,
): T[] {
  const needle = foldText(f.q.trim());
  const kept = items.filter(
    (m) =>
      (f.cat === "all" || m.category === f.cat) &&
      (f.test === "all" || (m.test_status || "untested") === f.test) &&
      (f.players === "all" || playerBucketOf(m.players) === f.players) &&
      (!needle || foldText(haystack(m)).includes(needle)),
  );
  if (f.order === "featured") return kept; // ordre serveur : à la une d'abord
  const featuredFirst = (a: T, b: T) =>
    Number(a.featured_rank == null) - Number(b.featured_rank == null);
  const time = (m: T) => Date.parse(m.reviewed_at || m.created_at) || 0;
  const cmp: Record<Exclude<CommunityOrder, "featured">, (a: T, b: T) => number> = {
    votes: (a, b) => (b.votes ?? 0) - (a.votes ?? 0) || featuredFirst(a, b),
    recent: (a, b) => time(b) - time(a),
    name: (a, b) => label(a).localeCompare(label(b)),
    players: (a, b) => b.players - a.players || (b.votes ?? 0) - (a.votes ?? 0),
  };
  return [...kept].sort(cmp[f.order]);
}

export type CommunityStats = {
  total: number;
  authors: number;
  working: number;
  featured: number;
  /** Catégories triées par effectif décroissant (puis nom), pour la barre. */
  categories: Array<{ category: string; count: number }>;
};

export function communityStats(items: readonly CommunityMapLike[]): CommunityStats {
  const cats = new Map<string, number>();
  for (const m of items) cats.set(m.category, (cats.get(m.category) ?? 0) + 1);
  return {
    total: items.length,
    authors: new Set(items.map((m) => m.author.trim().toLowerCase())).size,
    working: items.filter((m) => m.test_status === "working").length,
    featured: items.filter((m) => m.featured_rank != null).length,
    categories: [...cats]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
  };
}

export function isDefaultView(f: CommunityFilters): boolean {
  return (Object.keys(defaultCommunityFilters) as Array<keyof CommunityFilters>).every((k) =>
    k === "q" ? f.q.trim() === "" : f[k] === defaultCommunityFilters[k],
  );
}

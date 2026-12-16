"use client";
/** Store client des favoris joueurs (0033) — une source unique par onglet,
 *  partagée par l'étoile des fiches, la page /players/favorites et le menu
 *  compte (useSyncExternalStore).
 *   - connecté  : favoris côté serveur (/api/favorites), liés au compte ;
 *   - anonyme   : repli localStorage (LOCAL_FAVORITES_KEY) ;
 *   - connexion : migration douce localStorage → compte (POST
 *     /api/favorites/import, sans doublon, le serveur prime ensuite), puis
 *     la copie locale est vidée. Une 401 inattendue (session expirée)
 *     replie sur le mode local sans perdre la liste locale. */
import { useEffect, useSyncExternalStore } from "react";
import {
  LOCAL_FAVORITES_KEY,
  FAVORITES_MAX,
  parseLocalFavorites,
  type PlayerRef,
} from "@/lib/player-favorites";

export type FavoritesMode = "account" | "local";
export type FavoritesError = "generic" | "rateLimited" | "full" | "unknown" | "unavailable";

type State = {
  ready: boolean;
  mode: FavoritesMode;
  items: PlayerRef[];
  error: FavoritesError | null;
};

let state: State = { ready: false, mode: "local", items: [], error: null };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
let loadedFor: boolean | null = null;

const SERVER_STATE: State = state;
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  emit();
};

function readLocal(): string[] {
  try {
    return parseLocalFavorites(window.localStorage.getItem(LOCAL_FAVORITES_KEY));
  } catch {
    return [];
  }
}
function writeLocal(names: string[]) {
  try {
    if (names.length === 0) window.localStorage.removeItem(LOCAL_FAVORITES_KEY);
    else
      window.localStorage.setItem(
        LOCAL_FAVORITES_KEY,
        JSON.stringify(names.slice(0, FAVORITES_MAX)),
      );
  } catch {
    /* stockage plein ou interdit : la liste reste en mémoire */
  }
}
const localItems = (names: string[]): PlayerRef[] =>
  names.map((name) => ({ name, games: null, xp: null }));

export function errorOf(status: number, code?: string): FavoritesError {
  if (status === 429) return "rateLimited";
  if (code === "favorites_full") return "full";
  if (code === "unknown_player") return "unknown";
  if (code === "migration_pending") return "unavailable";
  return "generic";
}

async function api(method: string, url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, data };
}

function enterLocalMode() {
  set({ ready: true, mode: "local", items: localItems(readLocal()), error: null });
}

/** Charge (une fois par onglet) les favoris du lecteur ; `signedIn` vient du
 *  rendu serveur (session). Connecté : importe d'abord la copie locale. */
export function loadFavorites(signedIn: boolean): Promise<void> {
  if (loading && loadedFor === signedIn) return loading;
  loadedFor = signedIn;
  loading = (async () => {
    if (!signedIn) return enterLocalMode();
    try {
      const local = readLocal();
      const { res, data } =
        local.length > 0
          ? await api("POST", "/api/favorites/import", { players: local })
          : await api("GET", "/api/favorites");
      if (res.status === 401) return enterLocalMode();
      if (!res.ok) {
        // Serveur indisponible (migration en attente…) : on reste en mode
        // COMPTE (jamais d'écriture locale pour un lecteur connecté — elle
        // serait importée dans le prochain compte connecté sur ce navigateur) ;
        // la copie locale éventuelle reste intacte pour un import ultérieur.
        set({
          ready: true,
          mode: "account",
          items: localItems(local),
          error: errorOf(res.status, data.code as string | undefined),
        });
        return;
      }
      if (local.length > 0) writeLocal([]);
      set({ ready: true, mode: "account", items: (data.items as PlayerRef[]) ?? [], error: null });
    } catch {
      set({ ready: true, mode: "account", items: localItems(readLocal()), error: "generic" });
    }
  })();
  return loading;
}

export function isFavorite(name: string) {
  return state.items.some((i) => i.name === name);
}

const pending = new Set<string>();

/** Nom en cours d'écriture serveur (étoile désactivée pendant la requête). */
export const isPending = (name: string) => pending.has(name);

/** Annule l'effet optimiste sur CE nom seulement (les autres favoris
 *  modifiés entre-temps ne sont pas touchés). */
function revert(name: string, was: boolean, error: FavoritesError) {
  const items = state.items.filter((i) => i.name !== name);
  set({ items: was ? [{ name, games: null, xp: null }, ...items] : items, error });
}

/** Ajoute / retire (optimiste, annulé en cas d'échec serveur). Une seule
 *  requête en vol par nom (double clic ignoré) ; attend le chargement. */
export async function toggleFavorite(name: string): Promise<boolean> {
  if (pending.has(name)) return isFavorite(name);
  if (!state.ready && loading) await loading;
  const was = isFavorite(name);
  const next = was
    ? state.items.filter((i) => i.name !== name)
    : [{ name, games: null, xp: null }, ...state.items];
  if (!was && next.length > FAVORITES_MAX) {
    set({ error: "full" });
    return was;
  }
  if (state.mode === "local") {
    set({ items: next, error: null });
    writeLocal(next.map((i) => i.name));
    return !was;
  }
  pending.add(name);
  set({ items: next, error: null });
  try {
    const { res, data } = await api(was ? "DELETE" : "POST", "/api/favorites", { player: name });
    if (!res.ok) {
      revert(name, was, errorOf(res.status, data.code as string | undefined));
      return was;
    }
    if (!was && data.player) {
      const ref = data.player as PlayerRef;
      set({ items: state.items.map((i) => (i.name === name ? ref : i)) });
    }
    return !was;
  } catch {
    revert(name, was, "generic");
    return was;
  } finally {
    pending.delete(name);
    set({}); // nouvel instantané : l'étoile se réactive
  }
}

/** Ajout seul (recherche de la page favoris) : après chargement, ne retire
 *  jamais un nom déjà favori. */
export async function addFavoriteName(name: string): Promise<void> {
  if (!state.ready && loading) await loading;
  if (!isFavorite(name)) await toggleFavorite(name);
}

export function clearFavoritesError() {
  if (state.error) set({ error: null });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_FAVORITES_KEY && state.mode === "local")
      set({ items: localItems(readLocal()) });
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Hook : état courant + chargement déclenché au montage. */
export function useFavorites(signedIn: boolean): State {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
  useEffect(() => {
    void loadFavorites(signedIn);
  }, [signedIn]);
  return snapshot;
}

/** Migration douce seule (menu compte, à chaque page connectée) : ne fait
 *  une requête QUE si une copie locale existe. */
export function syncLocalFavoritesToAccount() {
  if (readLocal().length > 0) void loadFavorites(true);
}

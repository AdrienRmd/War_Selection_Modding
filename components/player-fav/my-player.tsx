"use client";
/** Entrées « Mes stats » / « Mes favoris » du menu compte (0033) —
 *  insérées dans AccountMenu (rendu seulement pour une session active).
 *  Le joueur lié est lu une fois par onglet (GET /api/me/link) puis mis en
 *  cache sessionStorage ; PlayerLinkPanel publie les changements
 *  (MY_PLAYER_EVENT). Au montage, migre aussi en douceur les favoris
 *  localStorage vers le compte (requête seulement si une copie locale existe). */
import { useEffect, useSyncExternalStore } from "react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import { playerHref } from "@/lib/player-favorites";
import { currentViewer } from "@/lib/vote-sync";
import { syncLocalFavoritesToAccount } from "./favorites-store";

const MY_PLAYER_EVENT = "ws-atlas:my-player";

type Cached = { name: string | null; viewer: string | null };

// Le cache est attaché à l'empreinte du compte (VIEWER_ATTR posé par le
// shell, jamais l'id brut) : après un changement de compte dans le même
// onglet, le joueur lié du compte précédent n'est jamais réaffiché.
const CACHE_KEY = "ws-atlas:my-player";

export function publishMyPlayer(name: string | null) {
  try {
    writeCache(name);
  } catch {
    /* stockage indisponible : l'événement suffit pour cette page */
  }
  window.dispatchEvent(
    new CustomEvent<Cached>(MY_PLAYER_EVENT, { detail: { name, viewer: currentViewer() } }),
  );
}

function writeCache(name: string | null) {
  window.sessionStorage.setItem(
    CACHE_KEY,
    JSON.stringify({ name, viewer: currentViewer() } satisfies Cached),
  );
}

function readCache(): Cached | null {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Cached;
    const viewer = currentViewer();
    if (!viewer || parsed?.viewer !== viewer) return null;
    return typeof parsed.name === "string" || parsed.name === null ? parsed : null;
  } catch {
    return null;
  }
}

let inflight: Promise<void> | null = null;

const cachedName = (): string | null => readCache()?.name ?? null;
function subscribeMyPlayer(listener: () => void) {
  window.addEventListener(MY_PLAYER_EVENT, listener);
  return () => window.removeEventListener(MY_PLAYER_EVENT, listener);
}

/** Lit le joueur lié une fois par onglet/compte (cache sessionStorage),
 *  puis publie le résultat (MY_PLAYER_EVENT). */
function loadMyPlayer(): Promise<void> {
  if (readCache()) return Promise.resolve();
  inflight ??= fetch("/api/me/link", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: unknown) => {
      if (!data || typeof data !== "object") return;
      const player = (data as { player?: { name?: unknown } | null }).player;
      publishMyPlayer(typeof player?.name === "string" ? player.name : null);
    })
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Composant SANS rendu, monté en permanence dans le déclencheur du menu
 *  compte (donc sur toute page connectée) : migration douce des favoris
 *  localStorage → compte dès la connexion, et préchargement du joueur lié. */
export function MyPlayerSync() {
  useEffect(() => {
    syncLocalFavoritesToAccount();
    void loadMyPlayer();
  }, []);
  return null;
}

export function MyPlayerMenuItems({ isActive }: { isActive: (href: string) => boolean }) {
  const t = useT();
  const name = useSyncExternalStore(subscribeMyPlayer, cachedName, () => null);

  useEffect(() => {
    void loadMyPlayer();
  }, []);

  const statsHref = name ? playerHref(name) : null;
  return (
    <>
      {statsHref ? (
        <Link
          role="menuitem"
          className="nav-menu-item"
          href={statsHref}
          data-my-stats=""
          aria-current={isActive(statsHref) ? "page" : undefined}
        >
          {t("playerFav.menu.myStats")}
        </Link>
      ) : null}
      <Link
        role="menuitem"
        className="nav-menu-item"
        href="/players/favorites"
        aria-current={isActive("/players/favorites") ? "page" : undefined}
      >
        {t("playerFav.menu.favorites")}
      </Link>
    </>
  );
}

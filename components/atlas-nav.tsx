"use client";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { HeaderMenu } from "@/components/header-menu";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import Link from "@/components/site-link";

/** Navigation principale (refonte M0, 05/12/2026).
 *  Ordre imposé : WS ATLAS · REPLAY (pilule ambre, en premier) · Archives ·
 *  Leaderboard · Créateurs · Mods · Live (ex-« Steam », chemin /steam conservé)
 *  · Labo de bataille (BÊTA, 16/12/2026).
 *  ≥ 1100 px : barre en ligne + menus déroulants (HeaderMenu, a11y clavier
 *  existante). < 1100 px : pilule + bouton Menu → panneau déroulant à plat. */

interface NavItem {
  href: string;
  k: CatalogKey;
  /** Préfixes supplémentaires considérés « actifs ». */
  also?: string[];
}

const ARCHIVES: NavItem[] = [
  { href: "/maps", k: "nav.maps" },
  { href: "/units", k: "nav.units" },
  { href: "/researches", k: "nav.researches" },
  { href: "/modding", k: "nav.modding" },
  { href: "/stats", k: "nav.stats" },
];
// Bibliothèque /mods retirée de la navigation (nettoyage 16/12/2026,
// lib/catalog-exposure.ts) : la page reste joignable en direct, vide.
const MODS: NavItem[] = [{ href: "/workbench", k: "nav.workbench" }];
const LEADERBOARD: NavItem = {
  href: "/players",
  k: "nav.leaderboard",
  also: ["/season-statistics", "/player"],
};
const CREATORS: NavItem = { href: "/createurs", k: "nav.creators" };
const LIVE: NavItem = { href: "/steam", k: "nav.live" };
/** Laboratoire de bataille (BÊTA) : page autonome statique (public/lab),
 *  hors routeur — lien natif, badge BÊTA sobre (palette ambre existante). */
const BATTLE_LAB: NavItem = { href: "/lab/battle-table", k: "nav.battleLab", also: ["/lab"] };

export function AtlasNav() {
  const t = useT();
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Changement de route → refermer le panneau mobile (ajustement au rendu).
  if (lastPath !== path) {
    setLastPath(path);
    if (open) setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (item: Pick<NavItem, "href" | "also">) =>
    [item.href, ...(item.also ?? [])].some(
      (h) => path === h || path.startsWith(h + "/") || path.startsWith(h + "?"),
    );
  const current = (item: Pick<NavItem, "href" | "also">) => (isActive(item) ? "page" : undefined);
  const replayActive = isActive({ href: "/replay" });

  const link = (item: NavItem, className = "atlas-nav-link") => (
    <Link key={item.href} href={item.href} className={className} aria-current={current(item)}>
      {item.href === "/steam" ? <span className="atlas-live-dot" aria-hidden="true" /> : null}
      {t(item.k)}
    </Link>
  );
  const labLink = (className: string, short: boolean) => (
    <Link
      href={BATTLE_LAB.href}
      className={className + " atlas-nav-lab"}
      aria-current={current(BATTLE_LAB)}
      title={t("nav.battleLab") + " · " + t("nav.beta")}
    >
      {short ? (
        <>
          <span className="atlas-lab-long">{t("nav.battleLabShort")}</span>
          <span className="atlas-lab-short">{t("nav.battleLabTiny")}</span>
        </>
      ) : (
        t("nav.battleLab")
      )}
      <span className="atlas-beta">{t("nav.beta")}</span>
    </Link>
  );
  const menuItems = (items: NavItem[]) =>
    items.map((i) => (
      <Link
        key={i.href}
        role="menuitem"
        className="nav-menu-item"
        href={i.href}
        aria-current={current(i)}
      >
        {t(i.k)}
      </Link>
    ));

  return (
    <nav className="atlas-nav" aria-label={t("nav.main")}>
      <Link
        href="/replay"
        className="atlas-replay-pill"
        aria-current={replayActive ? "page" : undefined}
      >
        <span className="atlas-replay-pill-glow" aria-hidden="true" />
        <span className="atlas-replay-pill-full">{t("nav.replayPill")}</span>
        <span className="atlas-replay-pill-short">{t("nav.replay")}</span>
      </Link>

      <div className="atlas-nav-inline">
        <HeaderMenu
          ariaLabel={t("nav.archives")}
          trigger={<span className="nav-menu-label">{t("nav.archives")}</span>}
          active={ARCHIVES.some(isActive)}
        >
          {menuItems(ARCHIVES)}
        </HeaderMenu>
        {link(LEADERBOARD)}
        {link(CREATORS)}
        <HeaderMenu
          ariaLabel={t("nav.mods")}
          trigger={<span className="nav-menu-label">{t("nav.mods")}</span>}
          active={MODS.some(isActive)}
        >
          {menuItems(MODS)}
        </HeaderMenu>
        {link(LIVE)}
        {labLink("atlas-nav-link", true)}
      </div>

      <button
        ref={buttonRef}
        type="button"
        className="atlas-nav-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        <span className="ds-sr-only">{open ? t("common.closeMenu") : t("common.menu")}</span>
      </button>
      <div id={panelId} className="atlas-nav-sheet" hidden={!open}>
        <p className="atlas-nav-sheet-title">{t("nav.archives")}</p>
        {ARCHIVES.map((i) => link(i, "atlas-nav-sheet-link"))}
        <p className="atlas-nav-sheet-title">WS ATLAS</p>
        {link(LEADERBOARD, "atlas-nav-sheet-link")}
        {link(CREATORS, "atlas-nav-sheet-link")}
        {link(LIVE, "atlas-nav-sheet-link")}
        {labLink("atlas-nav-sheet-link", false)}
        <p className="atlas-nav-sheet-title">{t("nav.mods")}</p>
        {MODS.map((i) => link(i, "atlas-nav-sheet-link"))}
      </div>
    </nav>
  );
}

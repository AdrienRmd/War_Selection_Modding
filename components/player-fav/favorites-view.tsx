"use client";
/** Page /players/favorites (0033) : liste des joueurs favoris du lecteur
 *  (compte si connecté, appareil sinon), filtre instantané, retrait, et
 *  recherche dans tout le registre pour en ajouter. */
import { useMemo, useState } from "react";
import { Star, X } from "lucide-react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import { playerHref, PLAYER_NAME_MAX } from "@/lib/player-favorites";
import {
  addFavoriteName,
  clearFavoritesError,
  toggleFavorite,
  useFavorites,
} from "./favorites-store";
import { PlayerSearch } from "./player-search";

export function FavoritesView({ signedIn, signInHref }: { signedIn: boolean; signInHref: string }) {
  const t = useT();
  const { ready, mode, items, error } = useFavorites(signedIn);
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? items.filter((i) => i.name.toLowerCase().includes(needle)) : items),
    [items, needle],
  );
  const names = new Set(items.map((i) => i.name));

  return (
    <div className="pf pf-page">
      <Link className="pl-back" href="/players">
        <span aria-hidden="true">←</span> {t("playerFav.page.back")}
      </Link>
      <header className="pf-page-head">
        <p className="ds-eyebrow">{t("playerFav.page.eyebrow")}</p>
        <h1 className="pf-title">{t("playerFav.page.title")}</h1>
        <p className="pf-lead">{t("playerFav.page.lead")}</p>
        {ready ? (
          <p className="pf-note" data-mode={mode}>
            {mode === "account" ? t("playerFav.page.accountNote") : t("playerFav.page.localNote")}
            {mode === "local" && !signedIn ? (
              <>
                {" "}
                <a href={signInHref} target="_top" className="pf-inline-link">
                  {t("playerFav.page.signIn")}
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      {error ? (
        <p className="pf-error" role="alert">
          {t(`playerFav.errors.${error}`)}
          <button
            type="button"
            className="pf-icon-btn"
            onClick={clearFavoritesError}
            aria-label="OK"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </p>
      ) : null}

      <section className="pf-card ds-card" aria-labelledby="pf-list-title">
        <div className="pf-card-head">
          <h2 id="pf-list-title">
            {needle
              ? t("playerFav.page.filtered", { matched: shown.length, total: items.length })
              : t(items.length === 1 ? "playerFav.page.countOne" : "playerFav.page.count", {
                  n: items.length,
                })}
          </h2>
          {items.length > 0 ? (
            <div className="pf-field pf-filter">
              <label className="ds-sr-only" htmlFor="pf-filter">
                {t("playerFav.page.filterLabel")}
              </label>
              <input
                id="pf-filter"
                type="search"
                value={filter}
                maxLength={PLAYER_NAME_MAX}
                placeholder={t("playerFav.page.filterPlaceholder")}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
          ) : null}
        </div>
        {!ready ? (
          <p className="pf-status">…</p>
        ) : items.length === 0 ? (
          <div className="pf-empty">
            <Star size={24} aria-hidden="true" />
            <p className="pf-empty-title">{t("playerFav.page.emptyTitle")}</p>
            <p>{t("playerFav.page.emptyBody")}</p>
          </div>
        ) : shown.length === 0 ? (
          <p className="pf-status">{t("playerFav.page.noMatch", { q: filter.trim() })}</p>
        ) : (
          <ul className="pf-list">
            {shown.map((p) => (
              <li key={p.name} className="pf-row">
                <Link className="pf-row-link" href={playerHref(p.name)}>
                  <Star size={16} aria-hidden="true" fill="currentColor" className="pf-row-star" />
                  <span className="pf-name" translate="no">
                    {p.name}
                  </span>
                  {p.games !== null ? (
                    <span className="pf-meta ds-num">
                      {t("playerFav.page.games", { n: p.games })}
                    </span>
                  ) : null}
                </Link>
                <button
                  type="button"
                  className="pf-icon-btn"
                  aria-label={t("playerFav.page.remove", { name: p.name })}
                  title={t("playerFav.page.remove", { name: p.name })}
                  onClick={() => void toggleFavorite(p.name)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pf-card ds-card" aria-labelledby="pf-add-title">
        <div className="pf-card-head">
          <h2 id="pf-add-title">{t("playerFav.page.addTitle")}</h2>
        </div>
        <PlayerSearch
          onSelect={(p) => {
            void addFavoriteName(p.name);
          }}
          action={(p) =>
            names.has(p.name) ? (
              <span className="pf-added">
                <Star size={14} aria-hidden="true" fill="currentColor" />{" "}
                {t("playerFav.search.added")}
              </span>
            ) : (
              <span className="pf-add-hint" aria-hidden="true">
                + {t("playerFav.search.add")}
              </span>
            )
          }
        />
      </section>
    </div>
  );
}

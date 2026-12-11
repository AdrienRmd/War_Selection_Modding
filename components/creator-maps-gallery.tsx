"use client";
/** Grille « vitrine » des cartes d'un profil créateur (mission createurs-ui,
 *  11/12/2026) : même famille visuelle que /maps (ShowcaseCard), recherche
 *  plein texte (nom, mode, joueurs) et tri (votes / date / nom / joueurs),
 *  côté client — volume faible (≤ 24 cartes auto + associations manuelles).
 *
 *  Tri partageable comme la collection /maps : ?sort=… validé côté serveur
 *  (parseCreatorMapSort) puis mis à jour par replaceState, sans rechargement.
 *  Le like (VoteButton) reste HORS du lien de la carte. */
import { useId, useMemo, useState } from "react";
import { Map as MapIcon, Search, X } from "lucide-react";
import { ShowcaseCard } from "@/components/showcase-card";
import { VoteButton } from "@/components/vote-button";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import {
  CREATOR_MAP_SORTS,
  filterCreatorMaps,
  mapCategoryLabel,
  parseCreatorMapSort,
  sortCreatorMaps,
  type CreatorMapItem,
  type CreatorMapSort,
} from "@/lib/creator-maps";

/** Champ de recherche affiché à partir de ce nombre de cartes (en dessous,
 *  la grille se lit d'un coup d'œil ; le tri reste proposé dès 2 cartes). */
const SEARCH_MIN_ITEMS = 4;

export function CreatorMapsGallery({
  items,
  creatorId,
  signedIn,
  mine,
  initialSort,
}: {
  items: CreatorMapItem[];
  creatorId: string;
  signedIn: boolean;
  /** Le lecteur est le créateur : ses cartes automatiques sont « own ». */
  mine: boolean;
  initialSort: CreatorMapSort;
}) {
  const { locale } = useI18n();
  const t = useT();
  const uid = useId();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CreatorMapSort>(initialSort);
  const categoryOf = (category: string) => mapCategoryLabel(category, t);

  const visible = useMemo(
    () => sortCreatorMaps(filterCreatorMaps(items, query, (c) => mapCategoryLabel(c, t)), sort, locale),
    [items, query, sort, locale, t],
  );

  const applySort = (value: string) => {
    const next = parseCreatorMapSort(value);
    setSort(next);
    try {
      const url = new URL(window.location.href);
      if (next === "votes") url.searchParams.delete("sort");
      else url.searchParams.set("sort", next);
      window.history.replaceState(null, "", url);
    } catch {
      /* historique indisponible : tri actif mais non partageable */
    }
  };

  const playersLabel = (n: number) =>
    n > 0 ? t("pages.creators.players", { n }) : t("pages.creators.playersUnknown");

  return (
    <>
      {items.length > 1 ? (
        <div className="pg-cmaps-toolbar" role="search" aria-label={t("pages.creators.mapsSearch")}>
          {items.length >= SEARCH_MIN_ITEMS ? (
            <div className="pg-cmaps-search">
              <Search size={17} aria-hidden="true" />
              <input
                id={`${uid}-q`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("pages.creators.mapsSearchPlaceholder")}
                aria-label={t("pages.creators.mapsSearch")}
                autoComplete="off"
                enterKeyHint="search"
              />
              {query ? (
                <button
                  type="button"
                  className="pg-cmaps-clear"
                  onClick={() => setQuery("")}
                  aria-label={t("pages.creators.clearSearch")}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
          <select
            className="pg-cmaps-sort"
            value={sort}
            onChange={(e) => applySort(e.target.value)}
            aria-label={t("pages.creators.mapsSort")}
          >
            {CREATOR_MAP_SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`pages.creators.mapSort.${s}`)}
              </option>
            ))}
          </select>
          <span className="pg-cmaps-count" aria-live="polite">
            {t("pages.creators.mapsResults", { n: visible.length, total: items.length })}
          </span>
        </div>
      ) : null}

      {visible.length ? (
        <ul className="pg-showcase-grid pg-cmaps-grid">
          {visible.map((m) => {
            const category = categoryOf(m.category);
            return (
              <li key={`map-${m.id}-${m.manual ? "m" : "a"}`}>
                <ShowcaseCard
                  idBase={`cmap-${m.id}-${m.manual ? "m" : "a"}`}
                  href={`/maps/${m.id}`}
                  artEmpty={!m.hasCover}
                  art={
                    m.hasCover ? (
                      /* Couverture décorative (titre dans le corps) ; ratio
                         fixe CSS + dimensions déclarées : aucun CLS. */
                      <img
                        src={`/api/atlas/files/${m.id}?type=cover`}
                        alt=""
                        loading="lazy"
                        width={640}
                        height={360}
                      />
                    ) : (
                      <span className="pg-showcase-noimg">
                        <MapIcon size={30} aria-hidden="true" />
                        <span>{t("pages.creators.noCover")}</span>
                      </span>
                    )
                  }
                  badges={
                    m.manual ? (
                      <span className="pg-showcase-tag" title={t("pages.creators.creditedHint")}>
                        {t("pages.creators.credited")}
                      </span>
                    ) : null
                  }
                  eyebrow={category}
                  titleAs="h3"
                  title={m.title}
                  meta={
                    <>
                      <span>{playersLabel(m.players)}</span>
                      {m.createdAt ? (
                        <time dateTime={m.createdAt}>{formatDate(m.createdAt, locale)}</time>
                      ) : null}
                    </>
                  }
                  cta={t("pages.archives.showcaseCta")}
                  footer={
                    <VoteButton
                      type="map"
                      id={m.id}
                      count={m.votes}
                      voted={m.voted}
                      signedIn={signedIn}
                      own={mine && !m.manual}
                      name={m.title}
                      returnTo={`/createurs/${creatorId}`}
                    />
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="pg-cmaps-nomatch" role="status">
          <p>{t("pages.creators.mapsNoMatch", { q: query.trim() })}</p>
          <button type="button" className="pg-btn" onClick={() => setQuery("")}>
            <X size={16} aria-hidden="true" />
            {t("pages.creators.clearSearch")}
          </button>
        </div>
      )}
    </>
  );
}

/** Date courte localisée (jour mois année) — ISO invalide → chaîne vide. */
function formatDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

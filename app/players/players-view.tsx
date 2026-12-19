"use client";
/** Vue du classement joueurs (refonte M5a) : en-tête, compteurs, filtres
 *  (mode, saison, tri, recherche), podium en cartes inclinables, tableau
 *  riche (rang, insigne, note moyenne + forme, parties, victoires),
 *  pagination. Toute la navigation passe par des liens / formulaire GET :
 *  utilisable sans JS et au clavier. */
import { Suspense } from "react";
import { Search, X, Star } from "lucide-react";
import { Counter, Reveal, Spotlight, Tilt } from "@/components/motion";
import { SurveyField } from "@/components/motion/survey-field";
import { HeroShimmerTk } from "@/components/pages-ds/hero-shimmer-t";
import { useT } from "@/components/i18n-catalog";
import { MethodLink } from "@/components/method-link";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { LADDER_MODES, type LadderMode } from "./_ranking/modes";
import {
  LADDER_SORTS,
  WINRATE_MIN_GAMES,
  pageWindow,
  type LadderPage,
  type LadderRow,
  type LadderSort,
} from "./_ranking/ladder";
import type { RatingForm } from "./_ranking/ratings";
import { RankInsignia, RankProgress, useCareerLines } from "./_ranking/insignia";
import type { CareerStanding } from "./_ranking/tiers";
import type { LadderMetric } from "@/lib/insights";
import { FormSkeleton, StreamedFormCell, useFormatters } from "./_ranking/form";

interface Props {
  seasons: string[];
  season: string;
  mode: LadderMode;
  sort: LadderSort;
  query: string;
  counts: Record<LadderMode, number>;
  lastGame: string;
  page: LadderPage;
  podium: LadderRow[];
  /** Grades de carrière (XP) des joueurs affichés, par pseudo. */
  careers: Record<string, CareerStanding>;
  /** Impact moyen + dernier MMR de la saison (P0-1), par pseudo affiché. */
  metrics: Record<string, LadderMetric>;
  forms: Promise<Record<string, RatingForm>>;
  formWindow: number;
}

type HrefParams = {
  season: string;
  cat: LadderMode;
  sort: LadderSort;
  q: string;
  page: number;
};

function href(p: HrefParams): string {
  const qs = new URLSearchParams({ season: p.season, cat: p.cat });
  if (p.sort !== "points") qs.set("sort", p.sort);
  if (p.q) qs.set("q", p.q);
  if (p.page > 1) qs.set("page", String(p.page));
  return `/players?${qs.toString()}`;
}

const profileHref = (name: string) => `/player/${encodeURIComponent(name)}`;

export function PlayersView(props: Props) {
  const t = useT();
  const f = useFormatters();
  const { season, mode, sort, query, page, counts } = props;
  const base: HrefParams = { season, cat: mode, sort, q: query, page: 1 };
  const modeLabel = t(`players.ladderModes.${mode}` as CatalogKey);
  const total = page.total;

  return (
    <div className="pl-ladder">
      {/* m16b-visuals (17/12/2026) : même famille visuelle que /createurs —
          décor « relevé cartographique » (SurveyField) + titre à balayage. */}
      <header className="pl-hero pl-hero--survey">
        <SurveyField className="pl-hero-survey" />
        <p className="ds-eyebrow">{t("players.eyebrow")}</p>
        <h1 className="pl-title">
          <HeroShimmerTk k="players.title" />
        </h1>
        <p className="pl-lead">{t("players.lead")}</p>
        <MethodLink anchor="ladder" labelKey="methodology.link.ladder" className="pl-method" />
      </header>

      <dl className="pl-stats">
        <div className="pl-stat">
          <dt>{t("players.stats.ranked")}</dt>
          <dd>
            <Counter value={total} />
          </dd>
        </div>
        {/* Audit pro 11/12 : la répartition par mode n'est affichée que si
            au moins DEUX modes ont des joueurs — sinon une carte duplique
            le total. Solo et duo séparés depuis le 16/12/2026. */}
        {LADDER_MODES.filter((m) => counts[m] > 0).length >= 2 ? (
          <>
            {LADDER_MODES.map((m) => (
              <div key={m} className="pl-stat">
                <dt>{t(`players.ladderModes.${m}` as CatalogKey)}</dt>
                <dd>
                  <Counter value={counts[m]} />
                </dd>
              </div>
            ))}
          </>
        ) : null}
        <div className="pl-stat">
          <dt>{t("players.stats.lastGame")}</dt>
          <dd className="pl-stat-date">{props.lastGame ? f.day(props.lastGame) : "—"}</dd>
        </div>
      </dl>

      <section className="pl-toolbar" aria-label={t("players.filters")}>
        <div className="pl-filter-row">
          <nav className="pl-segment" aria-label={t("players.mode")}>
            {LADDER_MODES.map((cat) => (
              <a
                key={cat}
                className="pl-segment-item"
                href={href({ ...base, cat, q: "" })}
                aria-current={cat === mode ? "page" : undefined}
              >
                {t(`players.ladderModes.${cat}` as CatalogKey)}
                <span className="pl-count ds-num">{f.int(counts[cat])}</span>
              </a>
            ))}
          </nav>
          <form className="pl-search" role="search" method="get" action="/players">
            <input type="hidden" name="season" value={season} />
            <input type="hidden" name="cat" value={mode} />
            {sort !== "points" ? <input type="hidden" name="sort" value={sort} /> : null}
            <label className="ds-sr-only" htmlFor="pl-search-input">
              {t("players.search.label")}
            </label>
            <Search size={16} aria-hidden="true" className="pl-search-icon" />
            <input
              id="pl-search-input"
              type="search"
              name="q"
              defaultValue={query}
              maxLength={40}
              placeholder={t("players.search.placeholder")}
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <a
                className="pl-search-clear"
                href={href({ ...base, q: "" })}
                aria-label={t("players.search.clear")}
              >
                <X size={14} aria-hidden="true" />
              </a>
            ) : null}
            <button type="submit" className="pl-search-submit">
              {t("players.search.submit")}
            </button>
          </form>
          {/* 0033 — accès aux joueurs favoris (compte ou appareil). */}
          <a className="pf-fav-link" href="/players/favorites">
            <Star size={16} aria-hidden="true" />
            {t("playerFav.page.link")}
          </a>
        </div>

        <div className="pl-filter-row pl-filter-row--secondary">
          <nav className="pl-seasons" aria-label={t("players.season")}>
            <span className="pl-filter-label" aria-hidden="true">
              {t("players.season")}
            </span>
            <ul>
              {props.seasons.map((s) => (
                <li key={s}>
                  <a
                    className="pl-chip ds-num"
                    href={href({ ...base, season: s, q: query })}
                    aria-current={s === season ? "page" : undefined}
                  >
                    {s}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav className="pl-sorts" aria-label={t("players.sort.label")}>
            <span className="pl-filter-label" aria-hidden="true">
              {t("players.sort.label")}
            </span>
            <ul>
              {LADDER_SORTS.map((s) => (
                <li key={s}>
                  <a
                    className="pl-chip"
                    href={href({ ...base, sort: s })}
                    aria-current={s === sort ? "true" : undefined}
                  >
                    {t(`players.sort.${s}` as CatalogKey)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {sort === "winrate" ? (
          <p className="pl-hint">{t("players.sort.winrateHint", { n: WINRATE_MIN_GAMES })}</p>
        ) : null}
      </section>

      {props.podium.length === 3 ? (
        <section className="pl-podium" aria-labelledby="pl-podium-title">
          <h2 id="pl-podium-title" className="ds-sr-only">
            {t("players.podium")}
          </h2>
          <ol className="pl-podium-list">
            {props.podium.map((row, i) => (
              <Reveal
                key={row.name}
                as="li"
                index={i}
                className={`pl-podium-slot pl-podium-slot--${row.rank}`}
              >
                <Tilt max={7} className="pl-podium-card ds-card">
                  <span className="pl-podium-rank ds-num" aria-hidden="true">
                    {row.rank}
                  </span>
                  <RankInsignia career={props.careers[row.name] ?? null} size={56} interactive />
                  <a className="pl-podium-name" href={profileHref(row.name)}>
                    <span className="ds-sr-only">#{row.rank} </span>
                    {row.name}
                  </a>
                  <p className="pl-podium-tier">
                    <CareerName career={props.careers[row.name] ?? null} />
                  </p>
                  <p className="pl-podium-points">
                    <span className="ds-num">{f.int(row.points)}</span>{" "}
                    <span>{t("players.col.points")}</span>
                  </p>
                  <div className="pl-podium-form">
                    <Suspense fallback={<FormSkeleton />}>
                      <StreamedFormCell forms={props.forms} name={row.name} />
                    </Suspense>
                  </div>
                </Tilt>
              </Reveal>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="pl-board" aria-labelledby="pl-board-title">
        <div className="pl-board-head">
          <h2 id="pl-board-title" className="pl-board-title">
            {modeLabel} · <span className="ds-num">{season}</span>
          </h2>
          <p className="pl-board-count" aria-live="polite">
            {query
              ? t("players.searchResults", {
                  matched: f.int(page.matched),
                  total: f.int(total),
                  q: query,
                })
              : t("players.results", { total: f.int(total) })}
          </p>
        </div>

        {total === 0 ? (
          <div className="pl-empty ds-card">
            <EmptyGlyph />
            <h3>{t("players.empty.title")}</h3>
            <p>{t("players.empty.body")}</p>
            <a className="pl-cta" href="/replay">
              {t("players.empty.cta")}
            </a>
          </div>
        ) : page.matched === 0 ? (
          <div className="pl-empty ds-card">
            <EmptyGlyph />
            <h3>{t("players.noMatch.title", { q: query })}</h3>
            <p>{t("players.noMatch.body")}</p>
            <a className="pl-cta pl-cta--ghost" href={href({ ...base, q: "" })}>
              {t("players.search.clear")}
            </a>
          </div>
        ) : (
          <Spotlight className="pl-table-wrap ds-card">
            <table className="pl-table">
              <caption className="ds-sr-only">
                {t("players.caption", { mode: modeLabel, season })}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="pl-c-rank">
                    {t("players.col.rank")}
                  </th>
                  <th scope="col" className="pl-c-player">
                    {t("players.col.player")}
                  </th>
                  <th
                    scope="col"
                    className="pl-c-num"
                    aria-sort={sort === "points" ? "descending" : undefined}
                  >
                    {t("players.col.points")}
                  </th>
                  <th scope="col" className="pl-c-num pl-c-impact">
                    <abbr title={t("insights.ladder.impactHint")}>{t("insights.ladder.impact")}</abbr>
                  </th>
                  <th scope="col" className="pl-c-form">
                    {t("players.col.rating")}{" "}
                    <a
                      className="pl-th-help"
                      href="/methodologie#grades"
                      title={t("methodology.link.grades")}
                      aria-label={t("methodology.link.grades")}
                    >
                      ?
                    </a>
                  </th>
                  <th
                    scope="col"
                    className="pl-c-num"
                    aria-sort={sort === "games" ? "descending" : undefined}
                  >
                    {t("players.col.games")}
                  </th>
                  <th
                    scope="col"
                    className="pl-c-num"
                    aria-sort={sort === "winrate" ? "descending" : undefined}
                  >
                    {t("players.col.winrate")}
                  </th>
                  <th scope="col" className="pl-c-num pl-c-mmr">
                    <abbr title={t("insights.ladder.mmrHint")}>{t("insights.ladder.mmr")}</abbr>
                  </th>
                  <th
                    scope="col"
                    className="pl-c-last"
                    aria-sort={sort === "recent" ? "descending" : undefined}
                  >
                    {t("players.col.last")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => (
                  <tr key={row.name} data-top={row.rank <= 3 ? row.rank : undefined}>
                    <td className="pl-c-rank">
                      <span className="pl-rank ds-num">{row.rank}</span>
                    </td>
                    <th scope="row" className="pl-c-player">
                      <span className="pl-player">
                        <RankInsignia career={props.careers[row.name] ?? null} size={28} />
                        <span className="pl-player-text">
                          <a className="pl-player-link" href={profileHref(row.name)}>
                            {row.name}
                          </a>
                          <span className="pl-player-tier">
                            <CareerName career={props.careers[row.name] ?? null} />
                            {row.standing.topPercent !== null ? (
                              <span className="ds-num">{t("rank.topShort", { pct: row.standing.topPercent })}</span>
                            ) : null}
                          </span>
                          <RankProgress career={props.careers[row.name] ?? null} compact />
                        </span>
                      </span>
                    </th>
                    <td className="pl-c-num pl-points" data-label={t("players.col.points")}>
                      <span className="ds-num">{f.int(row.points)}</span>
                    </td>
                    <td className="pl-c-num pl-c-impact" data-label={t("insights.ladder.impact")}>
                      <MetricValue value={props.metrics[row.name]?.impactAvg ?? null} format={(v) => `${f.one(v)} %`} />
                    </td>
                    <td className="pl-c-form" data-label={t("players.col.rating")}>
                      <Suspense fallback={<FormSkeleton />}>
                        <StreamedFormCell forms={props.forms} name={row.name} />
                      </Suspense>
                    </td>
                    <td className="pl-c-num pl-c-games" data-label={t("players.col.games")}>
                      <span className="ds-num">{f.int(row.games)}</span>
                    </td>
                    <td className="pl-c-num pl-c-win" data-label={t("players.col.winrate")}>
                      <span className="pl-winrate">
                        <span className="ds-num">{f.pct(row.winRate)}</span>
                        <span className="pl-winbar" aria-hidden="true">
                          <span style={{ width: `${Math.round(row.winRate * 100)}%` }} />
                        </span>
                      </span>
                    </td>
                    <td className="pl-c-num pl-c-mmr" data-label={t("insights.ladder.mmr")}>
                      <MetricValue value={props.metrics[row.name]?.mmr ?? null} format={(v) => f.int(v)} />
                    </td>
                    <td className="pl-c-last" data-label={t("players.col.last")}>
                      <time dateTime={row.lastPlayed} className="ds-num">
                        {f.dayShort(row.lastPlayed)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Spotlight>
        )}

        {page.pages > 1 ? <Pagination page={page.page} pages={page.pages} base={base} /> : null}
        {LADDER_MODES.some((m) => m !== mode && counts[m] > 0) ? (
          <p className="pl-note">{t("players.otherMode")}</p>
        ) : null}
      </section>

      <details className="pl-method ds-card">
        <summary>{t("players.method.title")}</summary>
        <div className="pl-method-body">
          <p>{t("players.method.formula")}</p>
          <p>{t("players.method.rank")}</p>
          <p>{t("players.method.rating", { n: props.formWindow })}</p>
          <p>
            {t("players.method.harvest")} {t("players.method.coverage")}
          </p>
          <p className="pl-method-links">
            <a href="https://ws-stats.pl/saves" target="_blank" rel="noopener noreferrer">
              {t("players.method.wsStats")}
            </a>
            <a href="/players/xp">{t("xp.how")}</a>
            <a href="/methodologie">{t("players.method.methodology")}</a>
            <a href="/season-statistics">{t("players.method.seasonStats")}</a>
          </p>
        </div>
      </details>
    </div>
  );
}

/** Valeur mesurée, ou « — » + libellé « non mesuré » (jamais de 0 inventé). */
function MetricValue({ value, format }: { value: number | null; format: (v: number) => string }) {
  const t = useT();
  if (value === null)
    return (
      <span className="pl-metric-none" title={t("insights.ladder.notMeasured")}>
        <span aria-hidden="true">—</span>
        <span className="ds-sr-only">{t("insights.ladder.notMeasured")}</span>
      </span>
    );
  return <span className="ds-num">{format(value)}</span>;
}

/** Nom du grade de carrière (ou « pas encore de grade »). */
function CareerName({ career }: { career: CareerStanding | null }) {
  const { tierName } = useCareerLines(career);
  return <>{tierName}</>;
}

function Pagination({ page, pages, base }: { page: number; pages: number; base: HrefParams }) {
  const t = useT();
  const items = pageWindow(page, pages);
  return (
    <nav className="pl-pager" aria-label={t("players.pagination.label")}>
      {page > 1 ? (
        <a className="pl-pager-step" href={href({ ...base, page: page - 1 })} rel="prev">
          <span aria-hidden="true">←</span> {t("players.pagination.prev")}
        </a>
      ) : (
        <span className="pl-pager-step" aria-disabled="true">
          <span aria-hidden="true">←</span> {t("players.pagination.prev")}
        </span>
      )}
      <ul className="pl-pager-pages">
        {items.map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} className="pl-pager-gap" aria-hidden="true">
              …
            </li>
          ) : (
            <li key={p}>
              <a
                className="pl-pager-num ds-num"
                href={href({ ...base, page: p })}
                aria-current={p === page ? "page" : undefined}
                aria-label={t("players.pagination.page", { n: p })}
              >
                {p}
              </a>
            </li>
          ),
        )}
      </ul>
      <span className="pl-pager-status ds-num">
        {t("players.pagination.pageOf", { page, pages })}
      </span>
      {page < pages ? (
        <a className="pl-pager-step" href={href({ ...base, page: page + 1 })} rel="next">
          {t("players.pagination.next")} <span aria-hidden="true">→</span>
        </a>
      ) : (
        <span className="pl-pager-step" aria-disabled="true">
          {t("players.pagination.next")} <span aria-hidden="true">→</span>
        </span>
      )}
    </nav>
  );
}

function EmptyGlyph() {
  return (
    <svg
      className="pl-empty-glyph"
      width="56"
      height="56"
      viewBox="0 0 56 56"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="28" cy="28" r="22" />
      <circle cx="28" cy="28" r="13" />
      <path d="M28 2 V14 M28 42 V54 M2 28 H14 M42 28 H54" />
    </svg>
  );
}

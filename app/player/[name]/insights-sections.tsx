/** Sections profil P0 (19/12/2026, spéc 20261219-1728) — COMPOSANTS
 *  SERVEUR (aucun "use client", aucun hook) passés en slots à ProfileView :
 *  zéro JS client ajouté. Libellés via makeT(locale) (même patron que
 *  /steam, /createurs) ; dates via lib/intl-cache (UTC fixe).
 *   - P0-2 « Points cette saison » : courbe cumulative SVG à viewBox fixe
 *     (géométrie pure lib/insights pointsCurveGeometry, modèle Sparkline),
 *     figure + role="img" + résumé ds-sr-only + tableau de repli ; chaque
 *     point est un lien /replay/<code>?p=<nom> ;
 *   - P0-3 « Coéquipiers (même équipe) » ;
 *   - P0-4 « Meilleurs temps » (une ligne par âge atteint).
 *  Bascule saison / carrière SANS JS : deux boutons radio + :has() en CSS
 *  (sans :has, les deux panneaux restent visibles, chacun titré). */
import type { ReactNode } from "react";
import { makeT, type CatalogKey } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n";
import { formattersFor } from "@/lib/intl-cache";
import { replayHref } from "@/lib/replay-url";
import {
  TEAMMATE_MIN_GAMES,
  clockMs,
  pointsCurveGeometry,
  type AgeBest,
  type CurveStep,
  type Teammate,
} from "@/lib/insights";
import type { ScopedPair } from "@/lib/insights-server";

type Scope = "season" | "career";
const profileHref = (name: string) => `/player/${encodeURIComponent(name)}`;

/* ------------------------------------------------------------------ */
/* Bascule saison / carrière (CSS seul)                                */
/* ------------------------------------------------------------------ */

function ScopeToggle({
  id,
  locale,
  initial,
}: {
  id: string;
  locale: Locale;
  initial: Scope;
}) {
  const t = makeT(locale);
  return (
    <fieldset className="ins-toggle">
      <legend className="ds-sr-only">{t("insights.scope.label")}</legend>
      {(["season", "career"] as const).map((scope) => (
        <span key={scope} className="ins-toggle-item">
          <input
            type="radio"
            id={`${id}-${scope}`}
            name={id}
            value={scope}
            className={`ins-toggle-input ins-in-${scope}`}
            defaultChecked={scope === initial}
          />
          <label htmlFor={`${id}-${scope}`}>{t(`insights.scope.${scope}` as CatalogKey)}</label>
        </span>
      ))}
    </fieldset>
  );
}

function ScopedSection({
  id,
  title,
  lead,
  locale,
  initial,
  season,
  career,
}: {
  id: string;
  title: string;
  lead: string;
  locale: Locale;
  initial: Scope;
  season: ReactNode;
  career: ReactNode;
}) {
  return (
    <section className="pl-section ins-scoped" aria-labelledby={`${id}-title`}>
      <div className="pl-section-head">
        <h2 id={`${id}-title`}>{title}</h2>
        <p>{lead}</p>
      </div>
      <ScopeToggle id={id} locale={locale} initial={initial} />
      <div className="ins-panel ins-panel--season">{season}</div>
      <div className="ins-panel ins-panel--career">{career}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* P0-2 — Points cette saison                                          */
/* ------------------------------------------------------------------ */

export function PointsCurveSection({
  name,
  season,
  steps,
  locale,
}: {
  name: string;
  season: string;
  steps: ReadonlyArray<CurveStep>;
  locale: Locale;
}) {
  const t = makeT(locale);
  const f = formattersFor(locale);
  const seasonLabel = f.season(season);
  const total = steps.length > 0 ? steps[steps.length - 1].cumulative : 0;
  const g = pointsCurveGeometry(steps);
  const descId = "ins-curve-desc";
  return (
    <section className="pl-section ins-curve-section" aria-labelledby="ins-curve-title">
      <div className="pl-section-head">
        <h2 id="ins-curve-title">{t("insights.curve.title")}</h2>
        <p>{t("insights.curve.lead", { season: seasonLabel })}</p>
      </div>
      {steps.length === 0 ? (
        <p className="pl-notice">{t("insights.curve.empty")}</p>
      ) : (
        <figure className="ins-curve ds-card" data-games={steps.length} data-total={total}>
          <p id={descId} className="ds-sr-only">
            {t("insights.curve.summary", { games: f.int(steps.length), points: f.int(total) })}
          </p>
          <div className="ins-curve-stage">
            <div
              className="ins-curve-plot"
              role="img"
              aria-label={t("insights.curve.aria", { points: f.int(total), games: f.int(steps.length) })}
              aria-describedby={descId}
            >
              <svg
                className="ins-curve-svg"
                viewBox={`0 0 ${g.width} ${g.height}`}
                aria-hidden="true"
                focusable="false"
              >
                {g.yTicks.map((tick, i) => (
                  <g key={tick.value}>
                    <line
                      x1={g.plot.left}
                      x2={g.plot.right}
                      y1={tick.y}
                      y2={tick.y}
                      className={i === 0 ? "ins-axis" : "ins-grid"}
                    />
                    <text x={g.plot.left - 8} y={tick.y + 4} textAnchor="end" className="ins-label">
                      {f.int(tick.value)}
                    </text>
                  </g>
                ))}
                {g.xTickIndices.map((i, k) => (
                  <text
                    key={i}
                    x={g.points[i].x}
                    y={g.height - 8}
                    textAnchor={
                      g.xTickIndices.length === 1
                        ? "middle"
                        : k === 0
                          ? "start"
                          : k === g.xTickIndices.length - 1
                            ? "end"
                            : "middle"
                    }
                    className="ins-label"
                  >
                    {f.dayShort(g.points[i].at)}
                  </text>
                ))}
                <polygon points={g.area} className="ins-area" />
                <polyline points={g.line} className="ins-line" />
              </svg>
            </div>
            {/* Calque des liens (même viewBox) : un point = une partie. */}
            <svg
              className="ins-curve-links"
              viewBox={`0 0 ${g.width} ${g.height}`}
              role="group"
              aria-label={t("insights.curve.caption", { season: seasonLabel })}
            >
              {g.points.map((p) => {
                const label = t("insights.curve.point", {
                  date: f.day(p.at),
                  points: f.int(p.cumulative),
                  n: p.index + 1,
                });
                return (
                  <a key={p.code} href={replayHref(p.code, name)} aria-label={label} className="ins-dot-link">
                    <title>{label}</title>
                    <circle cx={p.x} cy={p.y} r={9} className="ins-dot-hit" />
                    <circle cx={p.x} cy={p.y} r={4} className="ins-dot" />
                  </a>
                );
              })}
            </svg>
          </div>
          <table className="ds-sr-only">
            <caption>{t("insights.curve.caption", { season: seasonLabel })}</caption>
            <thead>
              <tr>
                <th scope="col">{t("insights.curve.colGame")}</th>
                <th scope="col">{t("insights.curve.colDate")}</th>
                <th scope="col">{t("insights.curve.colPoints")}</th>
              </tr>
            </thead>
            <tbody>
              {g.points.map((p) => (
                <tr key={p.code}>
                  <td>{p.index + 1}</td>
                  <td>{f.day(p.at)}</td>
                  <td>{f.int(p.cumulative)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* P0-3 — Coéquipiers (même équipe)                                    */
/* ------------------------------------------------------------------ */

function TeammatesTable({
  rows,
  scope,
  locale,
}: {
  rows: Teammate[];
  scope: Scope;
  locale: Locale;
}) {
  const t = makeT(locale);
  const f = formattersFor(locale);
  if (rows.length === 0)
    return (
      <p className="pl-notice">
        {t(scope === "season" ? "insights.teammates.emptySeason" : "insights.teammates.emptyCareer", {
          n: TEAMMATE_MIN_GAMES,
        })}
      </p>
    );
  return (
    <div className="ins-table-wrap ds-card">
      <table className="ins-table">
        <caption className="ds-sr-only">
          {t("insights.teammates.caption", { scope: t(`insights.scope.${scope}` as CatalogKey) })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("insights.teammates.colPlayer")}</th>
            <th scope="col" className="ins-num">
              {t("insights.teammates.colGames")}
            </th>
            <th scope="col" className="ins-num">
              {t("insights.teammates.colWins")}
            </th>
            <th scope="col" className="ins-num">
              {t("insights.teammates.colWinrate")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">
                <a className="ins-player" href={profileHref(r.name)}>
                  {r.name}
                </a>
              </th>
              <td className="ins-num ds-num">{f.int(r.games)}</td>
              <td className="ins-num ds-num">{f.int(r.wins)}</td>
              <td className="ins-num ds-num">{f.pct(r.winRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Section masquée si aucun coéquipier récurrent, ni cette saison ni en
 *  carrière. Vue initiale : saison si elle a des données, sinon carrière. */
export function TeammatesSection({
  data,
  locale,
}: {
  data: ScopedPair<Teammate[]>;
  locale: Locale;
}) {
  if (data.season.length === 0 && data.career.length === 0) return null;
  const t = makeT(locale);
  return (
    <ScopedSection
      id="ins-tm"
      title={t("insights.teammates.title")}
      lead={t("insights.teammates.method")}
      locale={locale}
      initial={data.season.length > 0 ? "season" : "career"}
      season={<TeammatesTable rows={data.season} scope="season" locale={locale} />}
      career={<TeammatesTable rows={data.career} scope="career" locale={locale} />}
    />
  );
}

/* ------------------------------------------------------------------ */
/* P0-4 — Meilleurs temps                                              */
/* ------------------------------------------------------------------ */

function FastestTable({
  rows,
  scope,
  name,
  locale,
}: {
  rows: AgeBest[];
  scope: Scope;
  name: string;
  locale: Locale;
}) {
  const t = makeT(locale);
  const f = formattersFor(locale);
  if (rows.length === 0)
    return (
      <p className="pl-notice">
        {t(scope === "season" ? "insights.fastest.emptySeason" : "insights.fastest.emptyCareer")}
      </p>
    );
  return (
    <div className="ins-table-wrap ds-card">
      <table className="ins-table">
        <caption className="ds-sr-only">
          {t("insights.fastest.caption", { scope: t(`insights.scope.${scope}` as CatalogKey) })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("insights.fastest.colAge")}</th>
            <th scope="col" className="ins-num">
              {t("insights.fastest.colTime")}
            </th>
            <th scope="col">{t("insights.fastest.colDate")}</th>
            <th scope="col">{t("insights.fastest.colReplay")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const age = t(`insights.ages.${r.age}` as CatalogKey);
            return (
              <tr key={r.age} data-age={r.age}>
                <th scope="row">{age}</th>
                <td className="ins-num ds-num ins-time">{clockMs(r.ms)}</td>
                <td className="ds-num">
                  <time dateTime={r.at}>{f.day(r.at)}</time>
                </td>
                <td>
                  <a
                    className="ins-replay"
                    href={replayHref(r.code, name)}
                    aria-label={t("insights.fastest.viewAria", { age, time: clockMs(r.ms) })}
                  >
                    {t("insights.fastest.view")}
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function FastestSection({
  name,
  data,
  locale,
}: {
  name: string;
  data: ScopedPair<AgeBest[]>;
  locale: Locale;
}) {
  const t = makeT(locale);
  return (
    <ScopedSection
      id="ins-ft"
      title={t("insights.fastest.title")}
      lead={t("insights.fastest.lead")}
      locale={locale}
      initial={data.season.length > 0 ? "season" : "career"}
      season={<FastestTable rows={data.season} scope="season" name={name} locale={locale} />}
      career={<FastestTable rows={data.career} scope="career" name={name} locale={locale} />}
    />
  );
}

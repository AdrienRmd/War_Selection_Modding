/** /season-statistics — repères « référence » P0-5 (19/12/2026) —
 *  COMPOSANT SERVEUR (zéro JS client) :
 *   (a) médianes d'atteinte des âges, top performers vs tous ;
 *   (b) top 10 par impact (≥ 10 parties) ;
 *   (c) records d'âge les plus rapides (détenteur + replay) ;
 *   (d) pays les plus choisis + % top performer (id 20 = Italie, cf.
 *       lib/insights countryLabel).
 *  Population : parties matchmaking (TeamMatch) en grandes équipes de la
 *  saison ; agrégats pré-calculés (lib/insights-server seasonInsights, SWR
 *  15 min) — jamais de scan par requête. */
import { makeT, type CatalogKey } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n";
import { formattersFor } from "@/lib/intl-cache";
import { replayHref } from "@/lib/replay-url";
import {
  TOP_IMPACT_MIN_GAMES,
  clockMs,
  countryLabel,
  type SeasonInsights,
} from "@/lib/insights";

const profileHref = (name: string) => `/player/${encodeURIComponent(name)}`;

export function SeasonInsightsBlocks({
  data,
  locale,
}: {
  data: SeasonInsights;
  locale: Locale;
}) {
  const t = makeT(locale);
  const f = formattersFor(locale);
  const ageLabel = (age: string) => t(`insights.ages.${age}` as CatalogKey);
  const agesMeasured = data.measuredPlayerGames > 0;
  return (
    <section className="ins-season" aria-labelledby="ins-season-title">
      <div className="ins-season-head">
        <h2 id="ins-season-title">{t("insights.season.title")}</h2>
        <p>
          {t("insights.season.basis")} ·{" "}
          {t("insights.season.based", { games: f.int(data.games), rows: f.int(data.playerGames) })}
        </p>
        <p>{t("insights.season.seasonNote")}</p>
      </div>
      <div className="ins-season-grid">
        {/* (a) Médianes d'atteinte des âges */}
        <div className="panel stat-panel ins-block" data-block="age-medians">
          <h3>{t("insights.season.ages.title")}</h3>
          <p className="ins-block-lead">
            {t("insights.season.basis")}. {t("insights.season.ages.lead")}
          </p>
          {agesMeasured ? (
            <div className="ins-table-wrap">
              <table className="ins-table">
                <caption className="ds-sr-only">{t("insights.season.ages.caption")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("insights.season.ages.colAge")}</th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.ages.colTop")}
                    </th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.ages.colAll")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.medians.map((m) => (
                    <tr key={m.age} data-age={m.age}>
                      <th scope="row">{ageLabel(m.age)}</th>
                      <td className="ins-num ds-num" data-col="top">
                        {m.top.ms !== null ? clockMs(m.top.ms) : <span className="ins-muted">—</span>}
                        <span className="ins-sample">
                          {t("insights.season.ages.sample", { n: f.int(m.top.n) })}
                        </span>
                      </td>
                      <td className="ins-num ds-num" data-col="all">
                        {m.all.ms !== null ? clockMs(m.all.ms) : <span className="ins-muted">—</span>}
                        <span className="ins-sample">
                          {t("insights.season.ages.sample", { n: f.int(m.all.n) })}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ins-notice">{t("insights.season.notMeasured")}</p>
          )}
        </div>

        {/* (b) Top 10 par impact */}
        <div className="panel stat-panel ins-block" data-block="top-impact">
          <h3>{t("insights.season.topImpact.title")}</h3>
          <p className="ins-block-lead">
            {t("insights.season.topImpact.lead", { n: TOP_IMPACT_MIN_GAMES })}
          </p>
          {data.topImpact.length > 0 ? (
            <div className="ins-table-wrap">
              <table className="ins-table">
                <caption className="ds-sr-only">{t("insights.season.topImpact.caption")}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="ins-num">
                      {t("insights.season.topImpact.colRank")}
                    </th>
                    <th scope="col">{t("insights.season.topImpact.colPlayer")}</th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.topImpact.colImpact")}
                    </th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.topImpact.colGames")}
                    </th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.topImpact.colWinrate")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.topImpact.map((p, i) => (
                    <tr key={p.name}>
                      <td className="ins-num ds-num">{i + 1}</td>
                      <th scope="row">
                        <a className="ins-player" href={profileHref(p.name)}>
                          {p.name}
                        </a>
                      </th>
                      <td className="ins-num ds-num">{f.one(p.impactAvg)} %</td>
                      <td className="ins-num ds-num" data-col="games">
                        {f.int(p.games)}
                      </td>
                      <td className="ins-num ds-num">{f.pct(p.winRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ins-notice">
              {t("insights.season.topImpact.empty", { n: TOP_IMPACT_MIN_GAMES })}
            </p>
          )}
        </div>

        {/* (c) Records d'âge */}
        <div className="panel stat-panel ins-block" data-block="age-records">
          <h3>{t("insights.season.records.title")}</h3>
          <p className="ins-block-lead">{t("insights.season.records.lead")}</p>
          {data.records.length > 0 ? (
            <div className="ins-table-wrap">
              <table className="ins-table">
                <caption className="ds-sr-only">{t("insights.season.records.caption")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("insights.season.records.colAge")}</th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.records.colTime")}
                    </th>
                    <th scope="col">{t("insights.season.records.colHolder")}</th>
                    <th scope="col">{t("insights.season.records.colReplay")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.records.map((r) => (
                    <tr key={r.age} data-age={r.age}>
                      <th scope="row">{ageLabel(r.age)}</th>
                      <td className="ins-num ds-num ins-time">{clockMs(r.ms)}</td>
                      <td>
                        <a className="ins-player" href={profileHref(r.name)}>
                          {r.name}
                        </a>
                      </td>
                      <td>
                        <a className="ins-replay" href={replayHref(r.code)}>
                          {t("insights.season.records.view")}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ins-notice">
              {agesMeasured ? t("insights.season.records.empty") : t("insights.season.notMeasured")}
            </p>
          )}
        </div>

        {/* (d) Pays les plus choisis */}
        <div className="panel stat-panel ins-block" data-block="countries">
          <h3>{t("insights.season.countries.title")}</h3>
          <p className="ins-block-lead">{t("insights.season.countries.lead")}</p>
          {data.countries.length > 0 ? (
            <div className="ins-table-wrap">
              <table className="ins-table">
                <caption className="ds-sr-only">{t("insights.season.countries.caption")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("insights.season.countries.colCountry")}</th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.countries.colPicks")}
                    </th>
                    <th scope="col" className="ins-num">
                      {t("insights.season.countries.colTop")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.countries.map((c) => (
                    <tr key={c.nationId} data-nation={c.nationId}>
                      <th scope="row">{countryLabel(c.nationId, locale)}</th>
                      <td className="ins-num ds-num">{f.int(c.picks)}</td>
                      <td className="ins-num ds-num">{f.pct(c.topShare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ins-notice">{t("insights.season.countries.empty")}</p>
          )}
        </div>
      </div>
    </section>
  );
}

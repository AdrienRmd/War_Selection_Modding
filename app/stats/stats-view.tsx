"use client";
/** Vue de /stats (11/12/2026) : en-tête, filtres mois + mode (liens GET,
 *  utilisables sans JS), échantillon du mois, cartes de moyennes groupées
 *  (armée, économie, partie) avec couverture par métrique, note de méthode.
 *  Rendu pur depuis le modèle lib/season-averages (aucune requête ici). */
import { BarChart3, ChevronDown, DatabaseZap, History, Layers, Sigma } from "lucide-react";
import Link from "@/components/site-link";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerTk } from "@/components/pages-ds/hero-shimmer-t";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { formattersFor, type Formatters, type LocaleKey } from "@/lib/intl-cache";
import {
  AVERAGE_MIN_SAMPLE,
  METRIC_GROUPS,
  STATS_CATEGORIES,
  type AverageMetricKey,
  type LeftGamesYear,
  type MetricAverage,
  type SeasonAverages,
  type StatsCategory,
} from "@/lib/season-averages";
import {
  COMMUNITIES_VISIBLE,
  communityLabel,
  type AgeCommunities,
  type CommunityUnits,
  type UnitsByAgeCommunities,
} from "@/lib/units-by-age-communities";

interface Props {
  seasons: string[];
  season: string;
  category: StatsCategory;
  /** null = lecture impossible (panne D1) → repli « indisponible ». */
  averages: SeasonAverages | null;
  /** Unités par âge × communauté ; null = lecture impossible (repli local
   *  au bloc), absent = bloc non rendu. */
  communities?: UnitsByAgeCommunities | null;
}

export function statsHref(season: string, category: StatsCategory): string {
  const qs = new URLSearchParams({ season });
  if (category !== "all") qs.set("cat", category);
  return `/stats?${qs.toString()}`;
}

type T = ReturnType<typeof useT>;

/** Valeur moyenne lisible : 1 décimale sous 100 (« 12,4 »), entier au-delà ;
 *  durée en minutes / heures ; part de départs en pourcentage. */
export function averageLabel(
  metric: Pick<MetricAverage, "key" | "value">,
  f: Formatters,
  t: T,
): string {
  const v = metric.value;
  if (v === null) return "—";
  if (metric.key === "duration") {
    const minutes = Math.round(v / 60);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0
      ? t("stats.duration.hours", { h, m: String(m).padStart(2, "0") })
      : t("stats.duration.minutes", { m });
  }
  // Part (0–1) : toujours en pourcentage, jamais « 0,1 » brut.
  if (metric.key === "leftGame") return f.pct(v);
  return Math.abs(v) < 100 ? f.one(v) : f.int(Math.round(v));
}

/** Icône par métrique (dictée 11/12 « on doit voir les infos d'un
 *  premier coup d'œil ») — pictos du dossier public/icons, teinte encrée,
 *  jamais une couleur de texte. Unités/bâtiments/bâtiments/bataille… */
const METRIC_ICONS: Record<AverageMetricKey, string> = {
  unitsBuilt: "/icons/worker.png",
  buildingsBuilt: "/icons/industrial.png",
  researches: "/icons/sparkles.png",
  enemyUnitsKilled: "/icons/swords.png",
  buildingsDestroyed: "/icons/fire.png",
  kills: "/icons/battle.png",
  eliminations: "/icons/skull.png",
  leftGame: "/icons/flag.png",
  resFood: "/icons/food.png",
  resWood: "/icons/wood.png",
  resIron: "/icons/iron.png",
  duration: "/icons/stopwatch.png",
};

/** Part de départs au-delà de laquelle la carte est mise en avant
 *  (dictée 11/12 : « si ça veut dire beaucoup d'abandons, mets-le en
 *  avant ») — mesuré : ≈ 15 % des participations. */
const LEFT_GAME_HIGHLIGHT = 0.1;

function MetricCard({
  metric,
  f,
  t,
  leftYear,
}: {
  metric: MetricAverage;
  f: Formatters;
  t: T;
  /** Compteur annuel des départs (mission 15/12) — fourni uniquement
   *  pour la carte leftGame : total de l'année civile en cours, même
   *  chiffre que la carte de l'accueil, reset chaque 1er janvier. */
  leftYear?: LeftGamesYear | null;
}) {
  const perMatch = metric.key === "duration";
  const isLeftGame = metric.key === "leftGame";
  const pct = f.pct(metric.coverage);
  const coverage = t(perMatch ? "stats.coverage.matches" : "stats.coverage.participations", {
    n: f.int(metric.measured),
    total: f.int(metric.total),
    pct,
  });
  // Dictée 11/12 : « Mesuré sur X/Y » devient une note discrète — phrase
  // complète au survol (title), compacte à l'écran uniquement quand la
  // couverture est partielle (à 100 %, rien : pas de bruit par carte).
  const showCompactCoverage = metric.coverage < 0.999 && metric.state === "ok";
  // Mise en avant des départs (≈ 1 joueur sur N) : uniquement si la part
  // mesurée dépasse le seuil — sinon la carte reste standard.
  const oneIn =
    isLeftGame && metric.state === "ok" && metric.value !== null && metric.value >= LEFT_GAME_HIGHLIGHT
      ? t("stats.leftGameOneIn", { n: String(Math.max(2, Math.round(1 / metric.value))) })
      : null;
  // Total annuel des départs (mission 15/12) : affiché quelle que soit la
  // couverture du mois consulté — c'est un compteur live de l'année civile,
  // pas une moyenne du mois filtré. null = année vide → note masquée.
  const yearNote =
    isLeftGame && leftYear
      ? t("stats.leftGameYear", { n: f.int(leftYear.total), pct: f.pct(leftYear.pct) })
      : null;
  return (
    <li
      className="st-card"
      data-metric={metric.key}
      data-state={metric.state}
      data-coverage={metric.coverage < 0.95 ? "partial" : "full"}
      data-highlight={metric.state === "ok" && oneIn !== null ? "true" : undefined}
      title={coverage}
    >
      <p className="st-card-label">
        <img
          className="st-card-icon"
          src={METRIC_ICONS[metric.key]}
          alt=""
          aria-hidden="true"
          width={20}
          height={20}
          loading="lazy"
          decoding="async"
        />
        {t(`stats.metrics.${metric.key}` as CatalogKey)}
      </p>
      {metric.state === "ok" ? (
        <>
          <p className="st-card-value ds-num">{averageLabel(metric, f, t)}</p>
          <p className="st-card-unit">
            {t(isLeftGame ? "stats.leftGameUnit" : perMatch ? "stats.perGame" : "stats.perPlayerGame")}
          </p>
          {oneIn ? <p className="st-card-note">{oneIn}</p> : null}
        </>
      ) : (
        <>
          <p className="st-card-value st-card-value--empty ds-num" aria-hidden="true">
            —
          </p>
          <p className="st-card-unit">
            {metric.state === "few"
              ? t("stats.state.few", { n: f.int(metric.measured) })
              : t("stats.state.none")}
          </p>
        </>
      )}
      {/* Compteur annuel des départs (mission 15/12) : même total que la
          5e carte de l'accueil, affiché quel que soit l'état du mois
          consulté — c'est un compteur de l'année civile, pas du filtre. */}
      {yearNote ? <p className="st-card-note">{yearNote}</p> : null}
      {/* Audit 11/12 : jauge de couverture affichée SEULEMENT sous 95 % —
          périmètre complet = barre pleine systématique, bruit visuel ; le
          texte de couverture reste toujours affiché. */}
      {metric.coverage < 0.95 ? (
        <div
          className="st-meter"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(metric.coverage * 100)}
          aria-label={t("stats.coverage.meter", { pct })}
        >
          <span style={{ width: `${Math.round(metric.coverage * 1000) / 10}%` }} />
        </div>
      ) : null}
      {showCompactCoverage ? (
        <p className="st-card-coverage">{t("stats.coverage.compact", { pct })}</p>
      ) : (
        <span className="ds-sr-only">{coverage}</span>
      )}
    </li>
  );
}

/** Moyenne d'unités : même règle que les cartes (1 décimale sous 100). */
export function unitsAvgLabel(v: number, f: Formatters): string {
  if (v === 0) return f.int(0);
  return Math.abs(v) < 100 ? f.one(v) : f.int(Math.round(v));
}

/** Largeur de barre (%) : proportionnelle au meneur ; un vrai zéro reste
 *  vide, une petite valeur garde 2 % pour rester visible. */
export function rankBarWidth(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(2, Math.round((value / max) * 1000) / 10);
}

function CommunityRow({
  row,
  rank,
  max,
  locale,
  f,
  t,
}: {
  row: CommunityUnits;
  rank: number;
  max: number;
  locale: string;
  f: Formatters;
  t: T;
}) {
  const name = row.labels ? communityLabel(row.labels, locale) : t("stats.communities.allPlayers");
  const ok = row.state === "ok" && row.value !== null;
  const games = t("stats.communities.games", { n: f.int(row.games) });
  return (
    <li
      className="st-rank-row"
      data-nation={row.nation}
      data-state={row.state}
      data-leader={ok && rank === 1 ? "true" : undefined}
    >
      <span className="st-rank-pos ds-num" aria-hidden="true">
        {ok ? rank : "·"}
      </span>
      <span className="st-rank-name">{name}</span>
      <span className="st-rank-value ds-num">
        {ok ? t("stats.communities.value", { n: unitsAvgLabel(row.value!, f) }) : "—"}
      </span>
      {ok ? (
        <span className="st-rank-bar" aria-hidden="true">
          <span style={{ width: `${rankBarWidth(row.value!, max)}%` }} />
        </span>
      ) : null}
      <span className="st-rank-games">
        {ok ? games : t("stats.state.few", { n: f.int(row.games) })}
      </span>
    </li>
  );
}

function AgeCard({ age, locale, f, t }: { age: AgeCommunities; locale: string; f: Formatters; t: T }) {
  const max = age.rows.reduce((m, r) => (r.value !== null && r.value > m ? r.value : m), 0);
  const visible = age.rows.slice(0, COMMUNITIES_VISIBLE);
  const rest = age.rows.slice(COMMUNITIES_VISIBLE);
  const leader = age.rows[0]?.state === "ok" ? age.rows[0] : null;
  const title = t(`stats.communities.ages.${age.bucket}` as CatalogKey);
  return (
    <li className="st-age" data-bucket={age.bucket} data-basis={age.basis}>
      <header className="st-age-head">
        {age.icon ? (
          <img
            className="st-age-icon"
            src={age.icon}
            alt=""
            aria-hidden="true"
            width={28}
            height={28}
            loading="lazy"
            decoding="async"
          />
        ) : null}
        <div className="st-age-title">
          <h3>{title}</h3>
          <p>{t(`stats.communities.basis.${age.basis}` as CatalogKey)}</p>
        </div>
      </header>
      {age.rows.length === 0 ? (
        <p className="st-age-empty">{t("stats.state.none")}</p>
      ) : (
        <>
          {leader && leader.labels && age.rows.length > 1 ? (
            <p className="st-age-lead">
              {t("stats.communities.leader", {
                name: communityLabel(leader.labels, locale),
                n: unitsAvgLabel(leader.value!, f),
              })}
            </p>
          ) : null}
          <ol className="st-rank" aria-label={t("stats.communities.rankLabel", { age: title })}>
            {visible.map((row, i) => (
              <CommunityRow key={row.nation} row={row} rank={i + 1} max={max} locale={locale} f={f} t={t} />
            ))}
          </ol>
          {rest.length > 0 ? (
            <details className="st-rank-more">
              <summary>{t("stats.communities.more", { n: rest.length })}</summary>
              <ol className="st-rank" start={COMMUNITIES_VISIBLE + 1}>
                {rest.map((row, i) => (
                  <CommunityRow
                    key={row.nation}
                    row={row}
                    rank={COMMUNITIES_VISIBLE + i + 1}
                    max={max}
                    locale={locale}
                    f={f}
                    t={t}
                  />
                ))}
              </ol>
            </details>
          ) : null}
        </>
      )}
    </li>
  );
}

/** Bloc « Unités par âge & communautés » (12/12/2026) : par âge, classement
 *  des communautés qui produisent le plus d'unités en moyenne par partie. */
export function CommunitiesBlock({
  communities,
  locale,
  f,
  t,
}: {
  communities: UnitsByAgeCommunities | null;
  locale: string;
  f: Formatters;
  t: T;
}) {
  return (
    <section className="st-group st-communities" aria-labelledby="st-group-communities">
      <header className="st-group-head">
        <h2 id="st-group-communities">{t("stats.communities.title")}</h2>
        <p>{t("stats.communities.hint")}</p>
      </header>
      {communities === null ? (
        <p className="st-age-empty" data-state="unavailable" role="status">
          {t("stats.communities.unavailable")}
        </p>
      ) : (
        <ul className="st-ages" role="list">
          {communities.ages.map((age) => (
            <AgeCard key={age.bucket} age={age} locale={locale} f={f} t={t} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function StatsView({ seasons, season, category, averages, communities }: Props) {
  const t = useT();
  const { locale } = useI18n();
  const f = formattersFor(locale as LocaleKey);
  const byKey = new Map<AverageMetricKey, MetricAverage>(
    (averages?.metrics ?? []).map((m) => [m.key, m]),
  );

  return (
    <div className="st-stats">
      {/* m16b-visuals (17/12/2026) : fond « ambient » (famille de l'ancien
          hero /replay, retiré) → décor « relevé cartographique », famille
          unique des grandes sections (référence /createurs). */}
      <PageHero
        animated
        eyebrow={t("stats.eyebrow")}
        title={<HeroShimmerTk k="stats.title" />}
        lead={t("stats.lead")}
      />
      {/* Audit pro 11/12 — lien croisé vers /season-statistics (modes,
          top unités) : les deux pages se répondent. */}
      <p className="st-related">
        <Link href="/season-statistics">{t("stats.related")}</Link>
      </p>
      {/* SEO 12/12 (anti-cannibalisation) : /stats = moyennes par partie ;
          la requête « War Selection stats » pointe vers l'accueil. */}
      <p className="st-related st-related--home">
        {t("stats.homeLead")} <Link href="/">{t("stats.homeLink")}</Link>
      </p>

      <section className="pl-toolbar st-toolbar" aria-label={t("stats.filters")}>
        <div className="pl-filter-row">
          <nav className="pl-segment" aria-label={t("stats.mode")}>
            {STATS_CATEGORIES.map((cat) => (
              <a
                key={cat}
                className="pl-segment-item"
                href={statsHref(season, cat)}
                aria-current={cat === category ? "page" : undefined}
              >
                {t(`stats.modes.${cat}` as CatalogKey)}
              </a>
            ))}
          </nav>
        </div>
        <div className="pl-filter-row pl-filter-row--secondary">
          <nav className="pl-seasons" aria-label={t("stats.season")}>
            <span className="pl-filter-label" aria-hidden="true">
              {t("stats.season")}
            </span>
            <ul>
              {seasons.map((s) => (
                <li key={s}>
                  <a
                    className="pl-chip"
                    href={statsHref(s, category)}
                    aria-current={s === season ? "page" : undefined}
                    data-season={s}
                  >
                    {f.season(s)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      {averages === null ? (
        <div className="pg-empty st-fallback" data-state="unavailable" role="status">
          <DatabaseZap size={28} aria-hidden="true" />
          <h2>{t("stats.unavailable.title")}</h2>
          <p>{t("stats.unavailable.body")}</p>
        </div>
      ) : averages.participations === 0 ? (
        <div className="pg-empty st-fallback" data-state="empty">
          <BarChart3 size={28} aria-hidden="true" />
          <h2>{t("stats.empty.title")}</h2>
          <p>{t("stats.empty.body")}</p>
        </div>
      ) : (
        <>
          <dl className="st-summary" aria-label={t("stats.summary.label")}>
            <div className="st-summary-item">
              <dt>{t("stats.summary.participations")}</dt>
              <dd className="ds-num">{f.int(averages.participations)}</dd>
            </div>
            <div className="st-summary-item">
              <dt>{t("stats.summary.matches")}</dt>
              <dd className="ds-num">{f.int(averages.matches)}</dd>
            </div>
            <div className="st-summary-item">
              <dt>{t("stats.summary.players")}</dt>
              <dd className="ds-num">{f.int(averages.players)}</dd>
            </div>
          </dl>

          {METRIC_GROUPS.map((group) => (
            <section key={group.key} className="st-group" aria-labelledby={`st-group-${group.key}`}>
              <header className="st-group-head">
                <h2 id={`st-group-${group.key}`}>{t(`stats.groups.${group.key}` as CatalogKey)}</h2>
                <p>{t(`stats.groups.${group.key}Hint` as CatalogKey)}</p>
              </header>
              <ul className="st-grid" role="list">
                {group.metrics.map((key) => {
                  const metric = byKey.get(key);
                  return metric ? (
                    <MetricCard
                      key={key}
                      metric={metric}
                      f={f}
                      t={t}
                      leftYear={metric.key === "leftGame" ? averages.leftGamesYear : undefined}
                    />
                  ) : null;
                })}
              </ul>
            </section>
          ))}

          {communities !== undefined ? (
            <CommunitiesBlock communities={communities} locale={locale} f={f} t={t} />
          ) : null}
        </>
      )}

      {/* Méthode (ui-v2 16/12) : le paragraphe unique devient trois blocs
          lisibles — couverture (ouvert), unités par âge et historique
          (repliables). Texte identique, découpé en puces. */}
      <aside className="st-method" aria-labelledby="st-method-title">
        <h2 id="st-method-title">{t("stats.method.title")}</h2>
        <div className="st-method-blocks">
          <section className="st-method-block" aria-labelledby="st-method-coverage">
            <h3 id="st-method-coverage" className="st-method-h">
              <Sigma size={16} aria-hidden="true" />
              {t("stats.method.coverageTitle")}
            </h3>
            <ul className="st-method-list">
              <li>{t("stats.method.coverage.participation")}</li>
              <li>{t("stats.method.coverage.coverage")}</li>
              <li>{t("stats.method.coverage.duration")}</li>
              <li>{t("stats.method.coverage.minimum", { min: AVERAGE_MIN_SAMPLE })}</li>
              <li>{t("stats.method.coverage.modes")}</li>
            </ul>
          </section>
          <details className="st-method-block st-method-fold">
            <summary className="st-method-h">
              <Layers size={16} aria-hidden="true" />
              <span>{t("stats.method.communitiesTitle")}</span>
              <ChevronDown size={16} aria-hidden="true" className="st-method-chev" />
            </summary>
            <div className="st-method-body">
              <p className="st-method-lead">{t("stats.method.communitiesLead")}</p>
              <h4 className="st-method-sub">{t("stats.method.whoTitle")}</h4>
              <ul className="st-method-list">
                <li>{t("stats.method.who.reached")}</li>
                <li>{t("stats.method.who.buildingsOnly")}</li>
                <li>{t("stats.method.who.zero")}</li>
                <li>{t("stats.method.who.noData")}</li>
              </ul>
              <h4 className="st-method-sub">{t("stats.method.agesTitle")}</h4>
              <ul className="st-method-list">
                <li>{t("stats.method.ages.seven")}</li>
                <li>{t("stats.method.ages.unlock")}</li>
              </ul>
              <h4 className="st-method-sub">{t("stats.method.basisTitle")}</h4>
              <ul className="st-method-list">
                <li>{t("stats.method.basis.stone")}</li>
                <li>{t("stats.method.basis.bronzeIron")}</li>
                <li>{t("stats.method.basis.medieval")}</li>
                <li>{t("stats.method.basis.industrial")}</li>
              </ul>
            </div>
          </details>
          <details className="st-method-block st-method-fold">
            <summary className="st-method-h">
              <History size={16} aria-hidden="true" />
              <span>{t("stats.method.historyTitle")}</span>
              <ChevronDown size={16} aria-hidden="true" className="st-method-chev" />
            </summary>
            <div className="st-method-body">
              <p className="st-method-lead">{t("stats.method.history")}</p>
            </div>
          </details>
        </div>
        <a className="pg-link" href={`/players?season=${encodeURIComponent(season)}`}>
          {t("stats.method.ladder")}
        </a>
      </aside>
    </div>
  );
}

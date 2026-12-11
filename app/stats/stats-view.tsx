"use client";
/** Vue de /stats (11/12/2026) : en-tête, filtres mois + mode (liens GET,
 *  utilisables sans JS), échantillon du mois, cartes de moyennes groupées
 *  (armée, économie, partie) avec couverture par métrique, note de méthode.
 *  Rendu pur depuis le modèle lib/season-averages (aucune requête ici). */
import { BarChart3, DatabaseZap } from "lucide-react";
import Link from "@/components/site-link";
import { PageHero } from "@/components/pages-ds/page-hero";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { formattersFor, type Formatters, type LocaleKey } from "@/lib/intl-cache";
import {
  AVERAGE_MIN_SAMPLE,
  METRIC_GROUPS,
  STATS_CATEGORIES,
  type AverageMetricKey,
  type MetricAverage,
  type SeasonAverages,
  type StatsCategory,
} from "@/lib/season-averages";

interface Props {
  seasons: string[];
  season: string;
  category: StatsCategory;
  /** null = lecture impossible (panne D1) → repli « indisponible ». */
  averages: SeasonAverages | null;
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

function MetricCard({ metric, f, t }: { metric: MetricAverage; f: Formatters; t: T }) {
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

export function StatsView({ seasons, season, category, averages }: Props) {
  const t = useT();
  const { locale } = useI18n();
  const f = formattersFor(locale as LocaleKey);
  const byKey = new Map<AverageMetricKey, MetricAverage>(
    (averages?.metrics ?? []).map((m) => [m.key, m]),
  );

  return (
    <div className="st-stats">
      <PageHero eyebrow={t("stats.eyebrow")} title={t("stats.title")} lead={t("stats.lead")} />
      {/* Audit pro 11/12 — lien croisé vers /season-statistics (modes,
          top unités) : les deux pages se répondent. */}
      <p className="st-related">
        <Link href="/season-statistics">{t("stats.related")}</Link>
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
                  return metric ? <MetricCard key={key} metric={metric} f={f} t={t} /> : null;
                })}
              </ul>
            </section>
          ))}
        </>
      )}

      <aside className="st-method">
        <h2>{t("stats.method.title")}</h2>
        <p>{t("stats.method.body", { min: AVERAGE_MIN_SAMPLE })}</p>
        <a className="pg-link" href={`/players?season=${encodeURIComponent(season)}`}>
          {t("stats.method.ladder")}
        </a>
      </aside>
    </div>
  );
}

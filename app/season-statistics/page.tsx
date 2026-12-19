import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { translate } from "@/lib/i18n";
import Link from "@/components/site-link";
import {
  aggregateSeasonStats,
  listSeasons,
  replayResultsForSeason,
} from "@/lib/replay-stats";
import { unitsIndex, type UnitLocalizedNames } from "@/lib/units";
import { seasonInsights } from "@/lib/insights-server";
import { SeasonInsightsBlocks } from "./insights-blocks";
import "../insights.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("seasonStats");
}

/** Libellé d'un mode de match localisé (clés zh du dictionnaire).
 *  Clé inconnue (ex. replayMatchTypeUndef, 21 parties 12/2026) → libellé
 *  « mode inconnu » traduit, JAMAIS la clé brute servie à l'écran (audit
 *  pro 11/12/2026). */
const MODE_LABELS: Record<string, string> = {
  replayMatchTypeTeamMatch: "团队赛",
  replayMatchTypeFFA: "混战",
  replayMatchTypeArmageddon: "末日审判",
  replayMatchTypeSurvival: "生存",
  replayMatchTypeCustom: "自定义",
  replayMatchTypeRank1: "排位 1v1",
  replayMatchTypeRank2: "排位 2v2",
  replayMatchTypeSandbox: "沙盒",
  replayMatchTypeTOW: "TOW",
  replayMatchTypeMafia: "Mafia",
  replayMatchTypeUndef: "未知模式",
};
const UNKNOWN_MODE_LABEL = "未知模式";

/** Format de nombres locale-pilote (audit pro 11/12/2026) : « 2 847 » en
 *  FR, « 2,847 » en EN, séparateur ZH — remplace les toLocaleString("en-US")
 *  en dur et les nombres bruts (2847) selon la langue servie. */
const numberFmt = (locale: string): ((n: number) => string) =>
  n => n.toLocaleString(locale === "zh" ? "zh-CN" : locale || "en");

const durationLabel = (seconds: number, locale: string): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours <= 0) return `${rest} min`;
  return locale === "fr" ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours}h${String(rest).padStart(2, "0")}`;
};

/** Nom d'unité localisé depuis l'index embarqué (WarSelection/1/worker →
 *  « Worker » / « Travailleur » / « 工人 »), repli sur l'identifiant court. */
function unitLabel(unitId: string, locale: string): string {
  const short = unitId.replace(/^WarSelection\//, "");
  const entry = unitsIndex.units.find((u) => u.id === short);
  const names = entry?.names as UnitLocalizedNames | undefined;
  if (!names) return short.split("/").pop() ?? short;
  const pick = locale === "fr" ? names.fr : locale === "zh" ? (names.cn ?? names.tw) : names.en;
  return pick ?? names.en ?? short.split("/").pop() ?? short;
}

/** Page /season-statistics — cartes stats épurées de la saison : replays
 *  publiés, joueurs, durée moyenne, modes populaires, régions serveur et
 *  top unités produites (digests agrégés). Même DA que le classement. */
export default async function SeasonStatistics({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const params = await searchParams;
  const locale = await requestLocale();
  const seasons = await listSeasons();
  const validSeason = seasons.includes(params.season ?? "") ? params.season! : seasons[0];
  // P0-5 : agrégats pré-calculés (SWR 15 min) lancés en parallèle ; panne
  // D1 → blocs omis, page servie.
  const insightsPromise = seasonInsights(validSeason).catch(() => null);
  const rows = await replayResultsForSeason(validSeason);
  const insights = await insightsPromise;
  const stats = aggregateSeasonStats(validSeason, rows);
  const maxMode = Math.max(1, ...stats.modes.map((m) => m.count));
  const fmt = numberFmt(locale);
  // Top unités REGROUPÉES par libellé localisé (audit pro 11/12/2026) :
  // les « workers » de plusieurs nations/âges portent le même nom traduit
  // (« Ouvrier » ×3 rangs) — on somme par libellé, ordre = total décroissant.
  const topUnitsByLabel = Array.from(
    stats.topUnits.reduce((acc, unit) => {
      const label = unitLabel(unit.unitId, locale);
      acc.set(label, (acc.get(label) ?? 0) + unit.count);
      return acc;
    }, new Map<string, number>()),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return (
    <>
      <AtlasHeader />
      <main className="shell">
        <PageTitle
          eyebrow="SEASON STATISTICS"
          title="赛期统计"
          text="已公开回放汇总：流行模式、平均时长、服务器地区与产量最高的单位。"
        />
        <div className="ladder-layout">
          <aside className="ladder-side">
            <p className="site-footer-title">
              <T text="赛季" />
            </p>
            <nav aria-label={translate("赛季", locale)}>
              <ul className="season-list">
                {seasons.map((s) => (
                  <li key={s}>
                    <Link
                      className={"season-chip" + (s === validSeason ? " active" : "")}
                      href={`/season-statistics?season=${encodeURIComponent(s)}`}
                      aria-current={s === validSeason ? "page" : undefined}
                    >
                      {s}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <p className="caption">
              <Link className="ladder-link" href="/players">
                <T text="玩家排行榜" />
              </Link>
            </p>
            {/* Audit pro 11/12 — lien croisé vers la page « Statistique »
                (moyennes par partie, même nav Archives) : les deux pages se
                répondent sans fusion prématurée. */}
            <p className="caption">
              <Link className="ladder-link" href="/stats">
                <T text="平均数据" />
              </Link>
            </p>
          </aside>
          <section className="ladder-main" aria-label={translate("赛期统计", locale)}>
            {stats.replays === 0 ? (
              <div className="empty-surface">
                <h2>
                  <T text="本赛期还没有已公开的回放。" />
                </h2>
                <Link className="button primary" href="/replay">
                  <T text="提交第一个回放" />
                </Link>
              </div>
            ) : (
              <>
                <div className="stat-cards">
                  <div className="stat-card">
                    <span className="stat-value">{fmt(stats.replays)}</span>
                    <span className="stat-label">
                      <T text="已公开回放" />
                    </span>
                  </div>
                  <div className="stat-card">
                    <span className="stat-value">{fmt(stats.players)}</span>
                    <span className="stat-label">
                      {/* Audit pro 11/12 : périmètre ≠ « joueurs classés » du
                          ladder (dénombré différemment) — libellé explicite
                          « vus dans les replays publiés » pour lever la
                          contradiction apparente 2847 vs 2835. */}
                      <T text="对局玩家" />
                    </span>
                  </div>
                  <div className="stat-card">
                    <span className="stat-value">
                      {stats.avgDurationS !== null ? durationLabel(stats.avgDurationS, locale) : "—"}
                    </span>
                    <span className="stat-label">
                      <T text="平均时长" />
                    </span>
                  </div>
                </div>

                <div className="stat-columns">
                  <div className="panel stat-panel">
                    <h2>
                      <T text="流行模式" />
                    </h2>
                    <ul className="stat-bars">
                      {stats.modes.map((mode) => (
                        <li key={mode.modeKey}>
                          <span className="bar-label">
                            {translate(
                              MODE_LABELS[mode.modeKey] ?? UNKNOWN_MODE_LABEL,
                              locale,
                            )}
                          </span>
                          <span
                            className="bar-track"
                            aria-hidden="true"
                          >
                            <span
                              className="bar-fill"
                              style={{ width: `${Math.round((mode.count / maxMode) * 100)}%` }}
                            />
                          </span>
                          <span className="bar-value">{fmt(mode.count)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="panel stat-panel">
                    <h2>
                      <T text="服务器地区" />
                    </h2>
                    {stats.regions.length > 0 ? (
                      <ul className="stat-bars">
                        {stats.regions.map((region) => (
                          <li key={region.region}>
                            <span className="bar-label">{region.region}</span>
                            <span className="bar-value">{fmt(region.count)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="caption">
                        <T text="暂无地区数据。" />
                      </p>
                    )}
                    {stats.maps.length > 0 ? (
                      <>
                        <h2>
                          <T text="自定义地图" />
                        </h2>
                        <ul className="stat-bars">
                          {stats.maps.map((map) => (
                            <li key={map.mapCode}>
                              <span className="bar-label">{map.mapCode}</span>
                              <span className="bar-value">{fmt(map.count)}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="panel stat-panel">
                  <h2>
                    <T text="产量最高的单位" />
                  </h2>
                  <ol className="unit-ranks">
                    {topUnitsByLabel.map(([label, count], index) => (
                      <li key={label}>
                        <span className="unit-rank">{index + 1}</span>
                        <span className="unit-name">{label}</span>
                        <span className="unit-count">{fmt(count)}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {insights && insights.playerGames > 0 ? (
                  <SeasonInsightsBlocks data={insights} locale={locale} />
                ) : null}

                <p className="caption ladder-updated">
                  {stats.lastStarted
                    ? translate(`数据更新至 ${stats.lastStarted.slice(0, 10)}。`, locale)
                    : null}
                </p>
              </>
            )}
          </section>
        </div>
      </main>
      <AtlasFooter />
    </>
  );
}

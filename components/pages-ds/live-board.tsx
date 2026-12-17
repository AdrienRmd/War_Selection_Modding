"use client";
/** Page Live (/steam) — en-tête + état du jeu + KPI en direct (refonte M5b).
 *  Lecture seule : réutilise useSteamLive (GET /api/steam/live toutes les
 *  60 s onglet visible, au plus 1 requête / 30 s) — un seul polling par page.
 *  État du jeu : fraîcheur du dernier relevé (≤ 30 min = en ligne), libellé
 *  + icône (jamais la couleur seule). Tendance : moyenne du mois en cours vs
 *  dernier mois complet, calculée côté serveur (props). */
import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Clock, ExternalLink, Minus } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Counter, Spotlight } from "@/components/motion";
import { useSteamLive } from "@/components/steam-live";
import { PageHero } from "@/components/pages-ds/page-hero";
import type { SteamSummary } from "@/lib/steam";

const FRESH_SEC = 30 * 60;
const INTL = { zh: "zh-CN", en: "en-GB", fr: "fr-FR", ru: "ru-RU" } as const;

export interface LiveTrend {
  /** Variation en % (mois en cours vs dernier mois complet). */
  pct: number;
  /** Mois de comparaison « AAAA-MM ». */
  against: string;
}

export function LiveBoard({
  initial,
  nowSec,
  steamUrl,
  trend,
}: {
  initial: SteamSummary | null;
  nowSec: number;
  steamUrl: string;
  trend: LiveTrend | null;
}) {
  const t = useT();
  const { locale } = useI18n();
  const { summary, pulse } = useSteamLive(initial);
  // Horloge : SSR = nowSec serveur (zéro écart d'hydratation), puis client.
  const [now, setNow] = useState(nowSec);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);

  const intl = INTL[locale];
  const n0 = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const pctFmt = new Intl.NumberFormat(intl, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const stampFmt = new Intl.DateTimeFormat(intl, {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const monthFmt = new Intl.DateTimeFormat(intl, { timeZone: "UTC", month: "long", year: "numeric" });
  const current = summary?.current ?? null;
  const fresh = current ? now - current.ts <= FRESH_SEC : false;
  const status = !current ? "none" : fresh ? "live" : "stale";
  const share =
    current && summary?.record ? Math.round((current.players / summary.record) * 100) : null;
  const dash = "—";
  const TrendIcon = !trend || Math.abs(trend.pct) < 0.05 ? Minus : trend.pct > 0 ? ArrowUpRight : ArrowDownRight;

  const statusCard = (
    <div className="pg-live-status ds-glass" data-status={status} role="status">
      <p className="pg-live-status-line">
        <span className="pg-live-status-dot" aria-hidden="true" />
        {status === "live" ? (
          <Activity size={16} aria-hidden="true" />
        ) : (
          <Clock size={16} aria-hidden="true" />
        )}
        <strong>
          {t(
            status === "live"
              ? "pages.live.statusLive"
              : status === "stale"
                ? "pages.live.statusStale"
                : "pages.live.statusNone",
          )}
        </strong>
      </p>
      {current ? (
        <p className="pg-live-status-time">
          {t("pages.live.statusUpdated", { time: stampFmt.format(new Date(current.ts * 1000)) })}
        </p>
      ) : null}
      <a className="pg-btn pg-btn--primary" href={steamUrl} target="_blank" rel="noopener noreferrer">
        {t("pages.live.steamCta")}
        <ExternalLink size={16} aria-hidden="true" />
        <span className="ds-sr-only">({t("pages.common.external")})</span>
      </a>
    </div>
  );

  return (
    <>
      <PageHero
        eyebrow={t("pages.live.eyebrow")}
        title={t("pages.live.title")}
        lead={t("pages.live.lead")}
        aside={statusCard}
      />
      <dl className="pg-live-kpis" aria-live="polite">
        <Spotlight className={"pg-kpi pg-kpi--live" + (pulse ? " is-pulse" : "")}>
          <dt>
            <span className="pg-live-status-dot" aria-hidden="true" data-status={status} />
            {t("pages.live.playersNow")}
          </dt>
          <dd className="pg-kpi-value ds-num">{current ? n0.format(current.players) : dash}</dd>
          <dd className="pg-kpi-note">
            {share !== null ? t("pages.live.ofRecord", { pct: share }) : t("pages.live.samplingNote")}
          </dd>
          {share !== null ? (
            <dd className="pg-kpi-meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, share)}%` }} />
            </dd>
          ) : null}
        </Spotlight>
        <Spotlight className="pg-kpi">
          <dt>{t("pages.live.peak24h")}</dt>
          <dd className="pg-kpi-value">
            {summary?.peak24h != null ? <Counter value={summary.peak24h} /> : dash}
          </dd>
          <dd className="pg-kpi-note">{t("pages.live.peakNote")}</dd>
        </Spotlight>
        <Spotlight className="pg-kpi">
          <dt>{t("pages.live.record")}</dt>
          <dd className="pg-kpi-value">
            {summary?.record != null ? <Counter value={summary.record} /> : dash}
          </dd>
          <dd className="pg-kpi-note">{t("pages.live.samplingNote")}</dd>
        </Spotlight>
        <Spotlight className="pg-kpi">
          <dt>{t("pages.live.monthTrend")}</dt>
          <dd className="pg-kpi-value pg-kpi-trend" data-dir={!trend ? "flat" : trend.pct > 0 ? "up" : trend.pct < 0 ? "down" : "flat"}>
            <TrendIcon size={22} aria-hidden="true" />
            <span className="ds-num">{trend ? `${pctFmt.format(trend.pct)} %` : dash}</span>
          </dd>
          <dd className="pg-kpi-note">
            {trend
              ? t("pages.live.trendNote", {
                  month: monthFmt.format(new Date(`${trend.against}-01T00:00:00Z`)),
                })
              : t("pages.live.trendNone")}
          </dd>
        </Spotlight>
      </dl>
    </>
  );
}

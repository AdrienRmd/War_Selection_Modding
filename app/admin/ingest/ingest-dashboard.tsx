"use client";
/** Tableau de bord /admin/ingest (refonte M6). Données calculées côté
 *  serveur (IngestOverview) ; seul le bouton « relancer le backfill » parle
 *  au réseau (POST même origine, session admin). Heures affichées en UTC,
 *  format AAAA-MM-JJ HH:MM indépendant de la locale (pas d'écart
 *  d'hydratation entre fuseaux serveur et navigateur). */
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { IngestOverview } from "./ingest-lib";
import { Sparkline } from "./sparkline";

const INTL: Record<string, string> = { en: "en-US", fr: "fr-FR", zh: "zh-CN", ru: "ru-RU" };

function utc(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

type BackfillState =
  | { phase: "idle" }
  | { phase: "sending" }
  | { phase: "error"; status: number | string };

export function IngestDashboard({ data }: { data: IngestOverview }) {
  const t = useT();
  const { locale } = useI18n();
  const nf = new Intl.NumberFormat(INTL[locale] ?? "en-US");
  const n = (v: number) => nf.format(v);
  const pct = new Intl.NumberFormat(INTL[locale] ?? "en-US", { style: "percent", maximumFractionDigits: 1 });
  const [request, setRequest] = useState(data.backfill.request);
  const [bf, setBf] = useState<BackfillState>({ phase: "idle" });

  async function runBackfill() {
    setBf({ phase: "sending" });
    try {
      const res = await fetch("/admin/ingest/api/backfill", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = (await res.json().catch(() => null)) as { requestedAt?: string } | null;
      if (res.status !== 202 || typeof body?.requestedAt !== "string") {
        setBf({ phase: "error", status: res.status });
        return;
      }
      setRequest({ requestedAt: body.requestedAt });
      setBf({ phase: "idle" });
    } catch {
      setBf({ phase: "error", status: "network" });
    }
  }

  const totals = data.nightly24h;
  const hourlyTotal = data.hourly.reduce((s, p) => s + p.count, 0);
  const dailyTotal = data.daily.reduce((s, p) => s + p.count, 0);
  const peak = (pts: { count: number }[]) => Math.max(0, ...pts.map((p) => p.count));
  const coverage = data.digest.total > 0 ? data.digest.v4 / data.digest.total : 0;
  const lastBf = data.backfill.lastRun;

  return (
    <div className="ig-root">
      <section className="ig-kpis" aria-label={t("admin.ingest.title")}>
        <article className="ds-card ig-kpi">
          <h2 className="ds-eyebrow ig-kpi-label">{t("admin.ingest.lastIngest")}</h2>
          <p className="ig-kpi-value ig-kpi-value--time ds-num">
            {data.lastIngestAt ? (
              <time dateTime={data.lastIngestAt}>
                {utc(data.lastIngestAt)} <span className="ig-unit">{t("admin.ingest.utc")}</span>
              </time>
            ) : (
              t("admin.ingest.never")
            )}
          </p>
          {data.lastRun ? (
            <p className="ig-kpi-hint">{t("admin.ingest.lastRunVolume", { n: n(data.lastRun.created) })}</p>
          ) : null}
        </article>
        <article className="ds-card ig-kpi">
          <h2 className="ds-eyebrow ig-kpi-label">{t("admin.ingest.volume24h")}</h2>
          <p className="ig-kpi-value ds-num">{n(data.volume24h)}</p>
          <p className="ig-kpi-hint">{t("admin.ingest.totalAuto", { n: n(data.totalAuto) })}</p>
        </article>
        <article className="ds-card ig-kpi">
          <h2 className="ds-eyebrow ig-kpi-label">{t("admin.ingest.pending")}</h2>
          <p className="ig-kpi-value ds-num">{data.pending === null ? "—" : n(data.pending)}</p>
          <p className="ig-kpi-hint">{t("admin.ingest.pendingHint")}</p>
        </article>
        <article className="ds-card ig-kpi">
          <h2 className="ds-eyebrow ig-kpi-label">{t("admin.ingest.digestTitle")}</h2>
          <p className="ig-kpi-value ds-num">{pct.format(coverage)}</p>
          <p className="ig-kpi-hint">
            {t("admin.ingest.digestValue", { v4: n(data.digest.v4), total: n(data.digest.total) })}
          </p>
          <div
            className="ig-meter"
            role="meter"
            aria-label={t("admin.ingest.digestTitle")}
            aria-valuemin={0}
            aria-valuemax={data.digest.total}
            aria-valuenow={data.digest.v4}
            aria-valuetext={t("admin.ingest.digestValue", {
              v4: n(data.digest.v4),
              total: n(data.digest.total),
            })}
          >
            <span className="ig-meter-fill" style={{ width: `${(coverage * 100).toFixed(1)}%` }} />
          </div>
        </article>
      </section>

      <section className="ds-card ig-panel" aria-labelledby="ig-errors-title">
        <div className="ig-panel-head">
          <h2 id="ig-errors-title" className="ig-panel-title">
            {t("admin.ingest.errorsTitle")}
          </h2>
          {data.runsAvailable ? (
            <span className="ig-chip ds-num">{t("admin.ingest.runs24h", { n: n(totals.runs) })}</span>
          ) : null}
        </div>
        {data.runsAvailable ? (
          <dl className="ig-counters">
            {(
              [
                ["conflict", totals.conflict, "neutral"],
                ["http4xx", totals.http4xx, totals.http4xx > 0 ? "warn" : "neutral"],
                ["http5xx", totals.http5xx, totals.http5xx > 0 ? "bad" : "neutral"],
                ["transient", totals.transient, "neutral"],
              ] as const
            ).map(([key, value, tone]) => (
              <div key={key} className="ig-counter" data-tone={tone}>
                <dt>{t(`admin.ingest.${key}`)}</dt>
                <dd className="ds-num">{n(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="ig-empty">{t("admin.ingest.noRuns")}</p>
        )}
      </section>

      <section className="ig-charts">
        <div className="ds-card ig-panel">
          <Sparkline
            points={data.hourly}
            caption={t("admin.ingest.chartHourly")}
            summary={t("admin.ingest.chartSummary", { total: n(hourlyTotal), peak: n(peak(data.hourly)) })}
            slotLabel={t("admin.ingest.colSlot")}
            countLabel={t("admin.ingest.colCount")}
            formatSlot={(k) => `${k.slice(0, 10)} ${k.slice(11, 13)}:00`}
            formatCount={n}
          />
        </div>
        <div className="ds-card ig-panel">
          <Sparkline
            points={data.daily}
            caption={t("admin.ingest.chartDaily")}
            summary={t("admin.ingest.chartSummary", { total: n(dailyTotal), peak: n(peak(data.daily)) })}
            slotLabel={t("admin.ingest.colSlot")}
            countLabel={t("admin.ingest.colCount")}
            formatSlot={(k) => k}
            formatCount={n}
          />
        </div>
      </section>

      <section className="ds-card ig-panel ig-backfill" aria-labelledby="ig-backfill-title">
        <div className="ig-panel-head">
          <h2 id="ig-backfill-title" className="ig-panel-title">
            {t("admin.ingest.backfillTitle")}
          </h2>
        </div>
        <p className="ig-text">{t("admin.ingest.backfillIntro")}</p>
        <p className="ig-text ig-muted">
          {lastBf
            ? t("admin.ingest.backfillLast", {
                time: utc(lastBf.runId),
                refreshed: n(lastBf.created),
                failed: n(lastBf.http4xx + lastBf.http5xx + lastBf.transient + lastBf.parseFailed),
                remaining: n(lastBf.pending),
              })
            : t("admin.ingest.backfillNever")}
        </p>
        <div className="ig-actions">
          <button
            type="button"
            className="ig-button"
            onClick={runBackfill}
            disabled={bf.phase === "sending" || request !== null}
            aria-describedby="ig-backfill-status"
          >
            {bf.phase === "sending" ? t("admin.ingest.backfillSending") : t("admin.ingest.backfillButton")}
          </button>
          <p id="ig-backfill-status" className="ig-status" role="status" aria-live="polite">
            {request
              ? t("admin.ingest.backfillQueued", { time: utc(request.requestedAt) })
              : bf.phase === "error"
                ? t("admin.ingest.backfillError", { status: bf.status })
                : ""}
          </p>
        </div>
      </section>

      <p className="ig-generated ds-num">
        {t("admin.ingest.generatedAt", { time: utc(data.generatedAt) })}
      </p>
    </div>
  );
}

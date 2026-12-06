"use client";
/** Briques partagées de la fiche : tuile chiffrée, ligne de comparaison
 *  « moi / meilleur de la partie / médiane globale », note de source. */
import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Counter } from "@/components/motion";
import { LOWER_IS_BETTER, gradeOfPercentile, type BenchmarkMetric } from "@/lib/replay/rating";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { PercentileBar } from "./charts";
import type { MetricView } from "./rate";
import { fmtMetric } from "./format";

export function StatTile({
  label,
  value,
  decimals = 0,
  format,
  sub,
  text,
}: {
  label: string;
  value?: number | null;
  decimals?: number;
  format?: (n: number) => string;
  sub?: ReactNode;
  /** Valeur déjà formatée (pas de compteur animé). */
  text?: string;
}) {
  return (
    <div className="rv-tile">
      <dt className="rv-tile-label">{label}</dt>
      <dd className="rv-tile-value">
        {text !== undefined ? (
          <span className="ds-num">{text}</span>
        ) : value === null || value === undefined ? (
          <span className="ds-num">—</span>
        ) : (
          <Counter value={value} decimals={decimals} format={format} />
        )}
      </dd>
      {sub ? <dd className="rv-tile-sub">{sub}</dd> : null}
    </div>
  );
}

/** Percentile formaté « P87 » ou « — ». */
/** Badge de métrique : lettre de l'échelle unique (M14) + percentile. */
export function Pct({ value }: { value: number | null }) {
  if (value === null) return <span className="rv-pct ds-num">—</span>;
  const grade = gradeOfPercentile(value);
  return (
    <span className="rv-pct ds-num">
      <span className="ds-grade rv-pct-grade" data-grade={grade}>
        {grade}
      </span>{" "}
      {`P${Math.round(value)}`}
    </span>
  );
}

export function SourceNote({ children }: { children: ReactNode }) {
  return (
    <p className="rv-note">
      <Info size={14} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Ligne de comparateur pour une métrique. */
export function CompareRow({
  view,
  opponent,
  opponentName,
}: {
  view: MetricView;
  opponent?: MetricView | null;
  opponentName?: string | null;
}) {
  const t = useT();
  const { locale } = useI18n();
  const metric: BenchmarkMetric = view.metric;
  const lower = LOWER_IS_BETTER.has(metric);
  const label = t(`replay.ui.metric.${metric}` as CatalogKey);
  const marks: Array<{
    id: string;
    label: string;
    value: number;
    kind: "best" | "median" | "opponent" | "average";
  }> = [];
  if (view.matchBest !== null)
    marks.push({
      id: "best",
      label: t("replay.compare.matchBest"),
      value: view.matchBest,
      kind: "best",
    });
  if (view.globalMedian !== null)
    marks.push({
      id: "gmed",
      label: t("replay.compare.globalMedian"),
      value: view.globalMedian,
      kind: "median",
    });
  else if (view.matchMedian !== null)
    marks.push({
      id: "mmed",
      label: t("replay.ui.units.matchMedian"),
      value: view.matchMedian,
      kind: "average",
    });
  if (opponent && opponent.value !== null && opponentName)
    marks.push({ id: "opp", label: opponentName, value: opponent.value, kind: "opponent" });
  const fmt = (n: number) => fmtMetric(metric, n, locale);
  return (
    <li className="rv-cmp-row">
      <div className="rv-cmp-head">
        <span className="rv-cmp-label">
          {label}
          {lower ? (
            <span className="rv-faint">{` · ${t("replay.ui.compare.lowerBetter")}`}</span>
          ) : null}
        </span>
        <span className="rv-cmp-value ds-num">{fmt(view.value ?? NaN)}</span>
        <span className="rv-cmp-pos ds-num">
          {view.position !== null
            ? t("replay.ui.compare.position", { pos: view.position, of: view.of })
            : "—"}
        </span>
        <Pct value={view.percentile} />
      </div>
      {view.value !== null ? (
        <PercentileBar
          label={label}
          value={view.value}
          marks={marks}
          format={fmt}
          percentile={view.scope === "global" ? view.percentile : null}
          sampleSize={view.sampleSize}
          lowerIsBetter={lower}
        />
      ) : null}
      <ul className="rv-cmp-legend">
        {marks.map((m) => (
          <li key={m.id} data-kind={m.kind}>
            <span className="rv-cmp-swatch" data-kind={m.kind} aria-hidden="true" />
            {`${m.label} ${fmt(m.value)}`}
          </li>
        ))}
        {view.globalMedian === null ? (
          <li className="rv-faint">{t("replay.ui.compare.noGlobal")}</li>
        ) : null}
      </ul>
    </li>
  );
}

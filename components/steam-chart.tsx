"use client";
/** Graphique temporel des joueurs simultanés Steam (/steam, « Live »).
 *  Deux vues : « relevés » (échantillons collectés, plages 48 h / 7 j / 30 j /
 *  tout selon les données disponibles) et « historique mensuel » (moyenne par
 *  mois du seed). Refonte M5b : couleurs = jetons DS (var(--ds-*)), plus de
 *  dépendance à components/replay (supprimé par M3), libellés du catalogue
 *  typé, lecture clavier (flèches / Début / Fin), squelette avant mesure. */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import {
  availableRanges,
  axisTicks,
  estimateLabelWidth,
  monthOf,
  samplesInRange,
  type SteamMonth,
  type SteamRange,
  type SteamSample,
} from "@/lib/steam";

const RANGE_LABEL: Record<SteamRange, CatalogKey> = {
  "48h": "pages.live.chart.r48h",
  "7d": "pages.live.chart.r7d",
  "30d": "pages.live.chart.r30d",
  all: "pages.live.chart.rall",
};
type View = SteamRange | "monthly";

/** Largeur du conteneur (ResizeObserver) ; 0 tant que non mesurée. */
function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (w: number) => {
      if (w <= 0) return;
      setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    };
    apply(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => apply(entries[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const H = 260;
const PAD = { l: 48, r: 14, t: 14, b: 28 };

interface Point {
  x: number; // secondes Unix
  y: number;
  /** Mois en cours : moyenne sur quelques jours seulement (tracé pointillé). */
  partial?: boolean;
}

function niceMax(v: number) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil((v * 1.1) / p) * p;
}

export function SteamChart({
  samples,
  months,
  nowSec,
}: {
  samples: SteamSample[];
  months: SteamMonth[];
  nowSec: number;
}) {
  const { locale } = useI18n();
  const t = useT();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const ranges = useMemo(() => availableRanges(samples, nowSec), [samples, nowSec]);
  // Vue par défaut : l'historique mensuel complet (86 mois) — c'est ce que
  // le titre de la page promet ; les relevés live sont un zoom optionnel.
  const [view, setView] = useState<View>(
    months.length ? "monthly" : samples.length >= 2 ? (ranges[0] ?? "monthly") : "monthly",
  );
  const currentMonth = monthOf(nowSec);
  const intlLocale = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "fr-FR";
  const fmt = useMemo(
    () => new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 1 }),
    [intlLocale],
  );

  const points: Point[] = useMemo(() => {
    if (view === "monthly")
      return [...months]
        .sort((a, b) => (a.month < b.month ? -1 : 1))
        .map((m) => ({
          x: Date.parse(`${m.month}-15T00:00:00Z`) / 1000,
          y: m.avg,
          partial: m.month === currentMonth && m.source === "samples",
        }));
    return samplesInRange(samples, view, nowSec).map((s) => ({ x: s.ts, y: s.players }));
  }, [view, months, samples, nowSec, currentMonth]);
  const solid = points.filter((p) => !p.partial);
  const partialPt = points.find((p) => p.partial) ?? null;

  const w = Math.max(width, 280);
  const plotW = w - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xMin = points.length ? points[0]!.x : 0;
  const xMax = points.length > 1 ? points.at(-1)!.x : xMin + 1;
  const yMax = niceMax(Math.max(0, ...points.map((p) => p.y)));
  const sx = (x: number) => PAD.l + ((x - xMin) / (xMax - xMin || 1)) * plotW;
  const sy = (y: number) => PAD.t + plotH - (y / yMax) * plotH;
  const line = solid
    .map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`)
    .join("");
  const solidEnd = solid.at(-1)?.x ?? xMax;
  const area =
    solid.length > 1
      ? `${line}L${sx(solidEnd).toFixed(1)},${sy(0)}L${sx(xMin).toFixed(1)},${sy(0)}Z`
      : "";
  const lastSolid = solid.at(-1);
  const partialLine =
    partialPt && lastSolid
      ? `M${sx(lastSolid.x).toFixed(1)},${sy(lastSolid.y).toFixed(1)}L${sx(partialPt.x).toFixed(1)},${sy(partialPt.y).toFixed(1)}`
      : "";
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f));
  const span = xMax - xMin;
  const dateFmt = new Intl.DateTimeFormat(intlLocale, {
    timeZone: "UTC",
    ...(view === "monthly" || span > 60 * 86400
      ? { year: "numeric", month: "short" }
      : span > 2 * 86400
        ? { day: "2-digit", month: "short" }
        : { day: "2-digit", hour: "2-digit", minute: "2-digit" }),
  });
  // Mission 5 (02/12) : nombre de ticks selon la largeur réelle (86 mois en
  // mobile 390 px → les 5 dates fixes se chevauchaient).
  const labelW = Math.max(
    estimateLabelWidth(dateFmt.format(new Date(xMin * 1000))),
    estimateLabelWidth(dateFmt.format(new Date(xMax * 1000))),
  );
  const xTicks =
    points.length > 1
      ? axisTicks(xMin, xMax, plotW, labelW, {
          snap: view === "monthly" ? points.map((p) => p.x) : undefined,
        })
      : points.map((p) => p.x);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const hover = hoverIdx !== null ? (points[hoverIdx] ?? null) : null;
  const setHover = (p: Point | null) => setHoverIdx(p ? points.indexOf(p) : null);
  const onKey = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (!points.length) return;
    const last = points.length - 1;
    const cur = hoverIdx ?? last;
    const next =
      e.key === "ArrowLeft"
        ? Math.max(0, cur - 1)
        : e.key === "ArrowRight"
          ? Math.min(last, cur + 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setHoverIdx(next);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!points.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = xMin + ((e.clientX - box.left - PAD.l) / plotW) * (xMax - xMin);
    let best = points[0]!;
    for (const p of points) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
    setHover(best);
  };

  const views: View[] = [...(months.length ? (["monthly"] as const) : []), ...ranges];
  const title =
    view === "monthly"
      ? t("pages.live.chart.monthlyTitle")
      : t("pages.live.chart.liveTitle", { range: t(RANGE_LABEL[view]) });
  const subtitle =
    view === "monthly"
      ? t("pages.live.chart.monthlySub", { n: solid.length })
      : t("pages.live.chart.liveSub");

  return (
    <div className="pg-chart">
      <div className="pg-panel-head pg-chart-head">
        <div className="pg-panel-titles">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="pg-segmented" role="group" aria-label={t("pages.live.chart.ranges")}>
          {views.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setHoverIdx(null);
              }}
            >
              {v === "monthly" ? t("pages.live.chart.monthly") : t(RANGE_LABEL[v])}
            </button>
          ))}
        </div>
      </div>
      {view !== "monthly" && points.length < 2 ? (
        <p className="pg-chart-note">{t("pages.live.chart.tooFew")}</p>
      ) : null}
      <div ref={ref} className="pg-chart-frame" style={{ minHeight: H }}>
        {width === 0 ? (
          <span className="ds-skeleton pg-chart-skeleton" style={{ height: H }} aria-hidden="true" />
        ) : (
        <svg
          width={w}
          height={H}
          role="img"
          tabIndex={0}
          aria-label={t("pages.live.chart.aria")}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          <defs>
            <linearGradient id="pg-live-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--ds-amber-500)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--ds-amber-500)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={w - PAD.r} y1={sy(v)} y2={sy(v)} stroke="var(--ds-chart-grid)" />
              <text
                x={PAD.l - 8}
                y={sy(v) + 4}
                textAnchor="end"
                fontSize={11}
                fill="var(--ds-ink-muted)"
              >
                {fmt.format(v)}
              </text>
            </g>
          ))}
          {xTicks.map((x, i) => (
            <text
              key={i}
              x={sx(x)}
              y={H - 8}
              textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
              fontSize={11}
              fill="var(--ds-ink-muted)"
            >
              {dateFmt.format(new Date(x * 1000))}
            </text>
          ))}
          <line x1={PAD.l} x2={w - PAD.r} y1={sy(0)} y2={sy(0)} stroke="var(--ds-chart-axis)" />
          {area ? <path d={area} fill="url(#pg-live-fill)" /> : null}
          {line ? (
            <path
              d={line}
              fill="none"
              stroke="var(--ds-amber-400)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : null}
          {partialLine ? (
            <path
              d={partialLine}
              fill="none"
              stroke="var(--ds-amber-400)"
              strokeWidth={2}
              strokeDasharray="4 4"
              opacity={0.8}
            />
          ) : null}
          {partialPt ? (
            <circle
              cx={sx(partialPt.x)}
              cy={sy(partialPt.y)}
              r={4}
              fill="var(--ds-surface-2)"
              stroke="var(--ds-amber-400)"
              strokeWidth={2}
            />
          ) : null}
          {points.length === 1 ? (
            <circle cx={sx(points[0]!.x)} cy={sy(points[0]!.y)} r={4} fill="var(--ds-amber-400)" />
          ) : null}
          {hover ? (
            <g pointerEvents="none">
              <line
                x1={sx(hover.x)}
                x2={sx(hover.x)}
                y1={PAD.t}
                y2={sy(0)}
                stroke="var(--ds-line-strong)"
              />
              <circle
                cx={sx(hover.x)}
                cy={sy(hover.y)}
                r={4}
                fill="var(--ds-amber-400)"
                stroke="var(--ds-surface-2)"
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>
        )}
        {hover && width > 0 ? (
          <div
            className="pg-chart-tip ds-glass"
            role="status"
            style={{
              left: Math.min(Math.max(sx(hover.x), 70), w - 70),
              top: Math.max(sy(hover.y) - 12, 8),
            }}
          >
            <strong>{fmt.format(hover.y)}</strong>{" "}
            {view === "monthly" ? t("pages.live.chart.avgPlayers") : t("pages.live.chart.players")}
            <span>
              {dateFmt.format(new Date(hover.x * 1000))}
              {hover.partial ? ` · ${t("pages.live.chart.partial")}` : ""}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

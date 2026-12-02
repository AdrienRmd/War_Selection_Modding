"use client";
/** Graphique temporel des joueurs simultanés Steam (/steam).
 *  Deux vues : « relevés » (échantillons collectés, plages 48 h / 7 j / 30 j /
 *  tout selon les données disponibles) et « historique mensuel » (moyenne par
 *  mois du seed). Couleurs : palette partagée components/replay/chart-palette
 *  (miroir des tokens --ws-*) — aucune couleur en dur. */
import { useMemo, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useElementWidth } from "@/components/replay/replay-charts";
import { CHART_ROLES, WS, withAlpha } from "@/components/replay/chart-palette";
import {
  availableRanges,
  axisTicks,
  estimateLabelWidth,
  samplesInRange,
  type SteamMonth,
  type SteamRange,
  type SteamSample,
} from "@/lib/steam";

const RANGE_LABEL: Record<SteamRange, string> = {
  "48h": "48 小时",
  "7d": "7 天",
  "30d": "30 天",
  all: "全部",
};
type View = SteamRange | "monthly";
const H = 260;
const PAD = { l: 48, r: 14, t: 14, b: 28 };

interface Point {
  x: number; // secondes Unix
  y: number;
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
  const { t, locale } = useI18n();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const ranges = useMemo(() => availableRanges(samples, nowSec), [samples, nowSec]);
  const [view, setView] = useState<View>(
    samples.length >= 2 ? (ranges[0] ?? "monthly") : "monthly",
  );
  const intlLocale = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : "fr-FR";
  const fmt = useMemo(() => new Intl.NumberFormat(intlLocale), [intlLocale]);

  const points: Point[] = useMemo(() => {
    if (view === "monthly")
      return [...months]
        .sort((a, b) => (a.month < b.month ? -1 : 1))
        .map((m) => ({ x: Date.parse(`${m.month}-15T00:00:00Z`) / 1000, y: m.avg }));
    return samplesInRange(samples, view, nowSec).map((s) => ({ x: s.ts, y: s.players }));
  }, [view, months, samples, nowSec]);

  const w = Math.max(width, 280);
  const plotW = w - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xMin = points.length ? points[0]!.x : 0;
  const xMax = points.length > 1 ? points.at(-1)!.x : xMin + 1;
  const yMax = niceMax(Math.max(0, ...points.map((p) => p.y)));
  const sx = (x: number) => PAD.l + ((x - xMin) / (xMax - xMin || 1)) * plotW;
  const sy = (y: number) => PAD.t + plotH - (y / yMax) * plotH;
  const line = points
    .map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`)
    .join("");
  const area =
    points.length > 1
      ? `${line}L${sx(xMax).toFixed(1)},${sy(0)}L${sx(xMin).toFixed(1)},${sy(0)}Z`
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
  const [hover, setHover] = useState<Point | null>(null);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!points.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = xMin + ((e.clientX - box.left - PAD.l) / plotW) * (xMax - xMin);
    let best = points[0]!;
    for (const p of points) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
    setHover(best);
  };

  const views: View[] = [...ranges, ...(months.length ? (["monthly"] as const) : [])];

  return (
    <div className="steam-chart">
      <div className="steam-chart-head">
        <h2>{t("在线人数走势")}</h2>
        <div className="steam-ranges" role="tablist" aria-label={t("选择时间范围")}>
          {views.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              className={view === v ? "on" : ""}
              onClick={() => setView(v)}
            >
              {v === "monthly" ? t("每月平均在线（全部历史）") : t(RANGE_LABEL[v])}
            </button>
          ))}
        </div>
      </div>
      {view !== "monthly" && points.length < 2 ? (
        <p className="steam-chart-note">{t("采样不足，图表将随采集逐步完善。")}</p>
      ) : null}
      <div ref={ref} className="steam-chart-frame">
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={t("在线人数走势")}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id="steam-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={withAlpha(WS.amber500, 0.35)} />
              <stop offset="100%" stopColor={withAlpha(WS.amber500, 0)} />
            </linearGradient>
          </defs>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={w - PAD.r} y1={sy(v)} y2={sy(v)} stroke={CHART_ROLES.grid} />
              <text
                x={PAD.l - 8}
                y={sy(v) + 4}
                textAnchor="end"
                fontSize={11}
                fill={CHART_ROLES.textSoft}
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
              fill={CHART_ROLES.textSoft}
            >
              {dateFmt.format(new Date(x * 1000))}
            </text>
          ))}
          <line x1={PAD.l} x2={w - PAD.r} y1={sy(0)} y2={sy(0)} stroke={CHART_ROLES.axis} />
          {area ? <path d={area} fill="url(#steam-fill)" /> : null}
          {line ? (
            <path
              d={line}
              fill="none"
              stroke={WS.amber400}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : null}
          {points.length === 1 ? (
            <circle cx={sx(points[0]!.x)} cy={sy(points[0]!.y)} r={4} fill={WS.amber400} />
          ) : null}
          {hover ? (
            <g pointerEvents="none">
              <line
                x1={sx(hover.x)}
                x2={sx(hover.x)}
                y1={PAD.t}
                y2={sy(0)}
                stroke={CHART_ROLES.gridOver}
              />
              <circle
                cx={sx(hover.x)}
                cy={sy(hover.y)}
                r={4}
                fill={WS.amber400}
                stroke={CHART_ROLES.panel}
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>
        {hover ? (
          <div
            className="steam-chart-tip"
            style={{
              left: Math.min(Math.max(sx(hover.x), 70), w - 70),
              top: Math.max(sy(hover.y) - 12, 8),
            }}
          >
            <strong>{fmt.format(hover.y)}</strong> {t("在线玩家")}
            <span>{dateFmt.format(new Date(hover.x * 1000))}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

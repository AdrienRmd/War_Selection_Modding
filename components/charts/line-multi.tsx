"use client";
/** Lignes multiples (comparaison de joueurs dans le temps) — refonte M2. */
import { useId, useMemo, type PointerEvent } from "react";
import { useT } from "@/components/i18n-catalog";
import type { LineMultiProps } from "./types";
import {
  approxTextWidth,
  axisFormatter,
  cleanPoints,
  colorVar,
  crisp,
  formatClock,
  linePath,
  linearScale,
  nearestIndex,
  niceDomain,
  timeTicks,
  unionTimes,
  valueAt,
} from "./core";
import { XTimeAxis, YGrid, yAxisWidth } from "./axes";
import {
  ChartFrame,
  ChartTooltip,
  DataTable,
  Legend,
  rowsToText,
  useActiveIndex,
  useChartSize,
  useEntrance,
  useFormatter,
  useLocale,
  type TooltipRow,
} from "./frame";

const PAD_BOTTOM = 26;

export function LineMulti({
  label,
  description,
  height = 260,
  format,
  tableFallback = true,
  static: isStatic,
  className,
  series,
  durationS,
  formatTime = formatClock,
  highlightId,
  markers = [],
}: LineMultiProps) {
  const t = useT();
  const locale = useLocale();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width, dpr } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);

  const cleaned = useMemo(
    () => series.map((s) => ({ ...s, points: cleanPoints(s.points) })),
    [series],
  );
  const times = useMemo(() => unionTimes(cleaned), [cleaned]);
  const kb = useActiveIndex(times.length);

  const duration = durationS ?? (times.length ? times[times.length - 1] : 0);
  const maxV = Math.max(0, ...cleaned.flatMap((s) => s.points.map((p) => p.v)));
  const minV = Math.min(0, ...cleaned.flatMap((s) => s.points.map((p) => p.v)));
  const { domain, ticks } = niceDomain(maxV, height < 200 ? 3 : 4, minV);
  const extent = Math.max(Math.abs(domain[0]), domain[1]);
  const yFmt = useMemo(() => format ?? axisFormatter(locale, extent), [format, locale, extent]);
  const padLeft = yAxisWidth(ticks, yFmt);
  const padTop = markers.length ? 20 : 8;

  // Étiquettes directes en bout de ligne (≤ 4 séries, sans collision), sinon légende seule.
  const endLabels = cleaned.length > 1 && cleaned.length <= 4;
  const labelW = endLabels
    ? Math.min(110, Math.max(...cleaned.map((s) => approxTextWidth(s.name, 12))) + 14)
    : 0;
  const yPre = linearScale(domain, [height - PAD_BOTTOM, padTop]);
  const ends = cleaned
    .map((s) => {
      const last = s.points[s.points.length - 1];
      return last ? { id: s.id, name: s.name, y: yPre(last.v), t: last.t } : null;
    })
    .filter((e): e is NonNullable<typeof e> => e != null)
    .sort((a, b) => a.y - b.y);
  const collide = ends.some((e, i) => i > 0 && e.y - ends[i - 1].y < 14);
  const showEndLabels = endLabels && width > 480 && !collide;
  // L'espace des étiquettes n'est réservé que si elles s'affichent.
  const plotRight = Math.max(padLeft + 1, width - 12 - (showEndLabels ? labelW : 0));
  const x = linearScale([0, duration || 1], [padLeft, plotRight]);
  const y = yPre;
  const xTicks = timeTicks(duration, Math.max(2, Math.floor((plotRight - padLeft) / 72)));

  const active = kb.active;
  const rowsAt = (k: number): TooltipRow[] =>
    cleaned
      .map((s) => ({ s, v: valueAt(s.points, times[k]) }))
      .sort((a, b) => b.v - a.v)
      .map(({ s, v }) => ({
        key: s.id,
        color: colorVar(s.color),
        keyShape: "line" as const,
        name: s.name,
        value: fmt(v),
        dim: highlightId != null && s.id !== highlightId,
      }));

  const desc =
    description ??
    (times.length === 0
      ? t("charts.summary.empty")
      : t("charts.summary.timeSeries", {
          count: cleaned.length,
          duration: formatTime(duration),
          values: cleaned
            .map((s) => `${s.name} ${fmt(s.points[s.points.length - 1]?.v ?? 0)}`)
            .join(", "),
        }));

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    kb.setActive(nearestIndex(times, ((e.clientX - box.left) / box.width) * (duration || 1)));
  };

  // La série mise en avant est tracée en dernier (au-dessus).
  const drawOrder = highlightId
    ? [...cleaned].sort((a, b) => Number(a.id === highlightId) - Number(b.id === highlightId))
    : cleaned;

  return (
    <ChartFrame
      kind="line-multi"
      label={label}
      description={desc}
      className={className}
      height={height}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={
        active != null && times[active] != null
          ? rowsToText(formatTime(times[active]), rowsAt(active))
          : ""
      }
      legend={
        cleaned.length > 1 ? (
          <Legend
            items={cleaned.map((s) => ({
              id: s.id,
              name: s.name,
              color: colorVar(s.color),
              shape: "line",
              dim: highlightId != null && s.id !== highlightId,
            }))}
          />
        ) : null
      }
      overlay={
        active != null && times[active] != null ? (
          <ChartTooltip
            id={tipId}
            title={formatTime(times[active])}
            rows={rowsAt(active)}
            x={x(times[active])}
            y={padTop}
            width={width}
          />
        ) : null
      }
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[t("charts.time"), ...cleaned.map((s) => s.name)]}
            rows={times.map((tm) => [
              formatTime(tm),
              ...cleaned.map((s) => fmt(valueAt(s.points, tm))),
            ])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        <YGrid ticks={ticks} y={y} x0={padLeft} x1={plotRight} format={yFmt} dpr={dpr} />
        <XTimeAxis ticks={xTicks} x={x} y={height - PAD_BOTTOM} format={formatTime} />
        {markers.map((m) => {
          const mx = crisp(x(m.t), dpr);
          return (
            <g key={`${m.t}-${m.label}`}>
              <line
                className="ch-marker"
                x1={mx}
                x2={mx}
                y1={padTop - 4}
                y2={height - PAD_BOTTOM}
              />
              <text
                className="ch-tick"
                x={mx}
                y={padTop - 8}
                textAnchor={mx > plotRight - 40 ? "end" : "middle"}
              >
                {m.label}
              </text>
            </g>
          );
        })}
        {drawOrder.map((s, i) => {
          const dim = highlightId != null && s.id !== highlightId;
          const last = s.points[s.points.length - 1];
          return (
            <g key={s.id} style={{ ["--ch-i" as string]: i }}>
              <path
                className={`ch-line ch-draw${dim ? " is-dim" : ""}`}
                d={linePath(s.points.map((p) => [x(p.t), y(p.v)]))}
                stroke={colorVar(s.color)}
                strokeWidth={s.id === highlightId ? 2.5 : 2}
                pathLength={1}
              />
              {last ? (
                <circle
                  className="ch-dot ch-fade"
                  cx={x(last.t)}
                  cy={y(last.v)}
                  r={4}
                  fill={colorVar(s.color)}
                  opacity={dim ? 0.4 : 1}
                />
              ) : null}
            </g>
          );
        })}
        {showEndLabels
          ? ends.map((e) => (
              <text key={e.id} className="ch-label ch-fade" x={x(e.t) + 10} y={e.y} dy="0.32em">
                {e.name}
              </text>
            ))
          : null}
        {active != null && times[active] != null ? (
          <g>
            <line
              className="ch-crosshair"
              x1={x(times[active])}
              x2={x(times[active])}
              y1={padTop}
              y2={height - PAD_BOTTOM}
            />
            {cleaned.map((s) => (
              <circle
                key={s.id}
                className="ch-dot"
                cx={x(times[active])}
                cy={y(valueAt(s.points, times[active]))}
                r={4}
                fill={colorVar(s.color)}
              />
            ))}
          </g>
        ) : null}
        <rect
          className="ch-hit"
          x={padLeft}
          y={0}
          width={Math.max(0, plotRight - padLeft)}
          height={height - PAD_BOTTOM}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => kb.setActive(null)}
        />
      </svg>
    </ChartFrame>
  );
}

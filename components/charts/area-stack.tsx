"use client";
/** Aire empilée (ressources nourriture/bois/fer dans le temps) — refonte M2. */
import { useId, useMemo, type PointerEvent } from "react";
import { useT } from "@/components/i18n-catalog";
import type { AreaStackProps } from "./types";
import {
  areaPath,
  axisFormatter,
  colorVar,
  formatClock,
  linePath,
  linearScale,
  nearestIndex,
  niceDomain,
  stackSeries,
  timeTicks,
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

const PAD_TOP = 8;
const PAD_RIGHT = 12;
const PAD_BOTTOM = 26;

export function AreaStack({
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
  normalized = false,
}: AreaStackProps) {
  const t = useT();
  const locale = useLocale();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width, dpr } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);

  const stack = useMemo(() => {
    const st = stackSeries(series, normalized);
    if (!normalized) return st;
    // En parts : un instant au total nul n'a pas de répartition (pas de pic à 0).
    const keep = st.totals.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
    return {
      times: keep.map((i) => st.times[i]),
      totals: keep.map((i) => st.totals[i]),
      layers: st.layers.map((l) => ({
        ...l,
        bands: keep.map((i) => l.bands[i]),
        raw: keep.map((i) => l.raw[i]),
      })),
    };
  }, [series, normalized]);
  const { times, layers, totals } = stack;
  const kb = useActiveIndex(times.length);

  const duration = durationS ?? (times.length ? times[times.length - 1] : 0);
  const maxV = normalized ? 100 : Math.max(0, ...layers.flatMap((l) => l.bands.map((b) => b[1])));
  const { domain, ticks } = niceDomain(maxV, height < 200 ? 3 : 4);
  const yTop = domain[1];
  const yFmt = normalized ? (v: number) => `${v}%` : (format ?? axisFormatter(locale, yTop));
  const valFmt = normalized ? (v: number) => `${fmt(v)} %` : fmt;
  const padLeft = yAxisWidth(ticks, yFmt);
  const x = linearScale([0, duration || 1], [padLeft, Math.max(padLeft + 1, width - PAD_RIGHT)]);
  const y = linearScale(domain, [height - PAD_BOTTOM, PAD_TOP]);
  const xTicks = timeTicks(duration, Math.max(2, Math.floor((width - padLeft) / 72)));

  const shapes = layers.map((layer, i) => {
    const top = layer.bands.map((b, k): [number, number] => [x(times[k]), y(b[1])]);
    const bottom = layer.bands.map((b, k): [number, number] => [x(times[k]), y(b[0])]);
    return { id: layer.id, s: series[i], area: areaPath(top, bottom), line: linePath(top) };
  });

  const active = kb.active;
  const rowsAt = (k: number): TooltipRow[] => {
    const rows: TooltipRow[] = [...layers]
      .map((l, i) => ({ l, s: series[i] }))
      .reverse()
      .map(({ l, s }) => {
        const v = normalized ? l.bands[k][1] - l.bands[k][0] : l.raw[k];
        return {
          key: s.id,
          color: colorVar(s.color),
          keyShape: "box" as const,
          name: s.name,
          value: valFmt(v),
        };
      });
    if (!normalized && series.length > 1)
      rows.push({
        key: "__total",
        keyShape: "none",
        name: t("charts.total"),
        value: fmt(totals[k]),
      });
    return rows;
  };

  const desc =
    description ??
    (times.length === 0
      ? t("charts.summary.empty")
      : `${t("charts.summary.timeSeries", {
          count: series.length,
          duration: formatTime(duration),
          values: layers
            .map((l, i) => `${series[i].name} ${fmt(l.raw[l.raw.length - 1] ?? 0)}`)
            .join(", "),
        })}${normalized ? ` ${t("charts.summary.normalized")}` : ""}`);

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const tAt = ((e.clientX - box.left) / box.width) * (duration || 1);
    kb.setActive(nearestIndex(times, tAt));
  };

  const tooltip =
    active != null && times[active] != null ? (
      <ChartTooltip
        id={tipId}
        title={formatTime(times[active])}
        rows={rowsAt(active)}
        x={x(times[active])}
        y={PAD_TOP}
        width={width}
      />
    ) : null;

  return (
    <ChartFrame
      kind="area-stack"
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
        series.length > 1 ? (
          <Legend
            items={[...series]
              .reverse()
              .map((s) => ({ id: s.id, name: s.name, color: colorVar(s.color), shape: "box" }))}
          />
        ) : null
      }
      overlay={tooltip}
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[
              t("charts.time"),
              ...series.map((s) => s.name),
              ...(normalized || series.length < 2 ? [] : [t("charts.total")]),
            ]}
            rows={times.map((tm, k) => [
              formatTime(tm),
              ...layers.map((l) => valFmt(normalized ? l.bands[k][1] - l.bands[k][0] : l.raw[k])),
              ...(normalized || series.length < 2 ? [] : [fmt(totals[k])]),
            ])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        <YGrid ticks={ticks} y={y} x0={padLeft} x1={width - PAD_RIGHT} format={yFmt} dpr={dpr} />
        <XTimeAxis ticks={xTicks} x={x} y={height - PAD_BOTTOM} format={formatTime} />
        {shapes.map((sh, i) => (
          <g key={sh.id} style={{ ["--ch-i" as string]: i }}>
            <path
              className="ch-area ch-fade"
              d={sh.area}
              fill={colorVar(sh.s.color)}
              fillOpacity={0.28}
            />
            <path
              className="ch-line ch-draw"
              d={sh.line}
              stroke={colorVar(sh.s.color)}
              pathLength={1}
            />
          </g>
        ))}
        {active != null && times[active] != null ? (
          <g>
            <line
              className="ch-crosshair"
              x1={x(times[active])}
              x2={x(times[active])}
              y1={PAD_TOP}
              y2={height - PAD_BOTTOM}
            />
            {layers.map((l, i) => (
              <circle
                key={l.id}
                className="ch-dot"
                cx={x(times[active])}
                cy={y(l.bands[active][1])}
                r={4}
                fill={colorVar(series[i].color)}
              />
            ))}
          </g>
        ) : null}
        <rect
          className="ch-hit"
          x={padLeft}
          y={0}
          width={Math.max(0, width - PAD_RIGHT - padLeft)}
          height={height - PAD_BOTTOM}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => kb.setActive(null)}
        />
      </svg>
    </ChartFrame>
  );
}

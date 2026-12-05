"use client";
/** Sparkline (tuiles stat, tableaux) — refonte M2. Sans axes ; point final
 *  marqué ; tooltip au survol et au clavier (flèches). */
import { useId, type PointerEvent } from "react";
import { useT } from "@/components/i18n-catalog";
import type { SparklineProps } from "./types";
import { areaPath, colorVar, linePath, linearScale } from "./core";
import {
  ChartFrame,
  ChartTooltip,
  rowsToText,
  useActiveIndex,
  useChartSize,
  useEntrance,
  useFormatter,
} from "./frame";

const PAD = 4;

export function Sparkline({
  label,
  description,
  height = 32,
  format,
  static: isStatic,
  className,
  values,
  color = "viz-1",
  area = false,
  width: fixedWidth,
}: SparklineProps) {
  const t = useT();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width } = useChartSize(fixedWidth);
  const animate = useEntrance(width > 0, isStatic);
  const clean = values.filter((v) => Number.isFinite(v));
  const kb = useActiveIndex(clean.length);
  const active = kb.active;

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const lo = clean.length ? Math.min(min, area ? 0 : min) : 0;
  const hi = clean.length ? (max === lo ? lo + 1 : max) : 1;
  const x = linearScale([0, Math.max(1, clean.length - 1)], [PAD, Math.max(PAD + 1, width - PAD)]);
  const y = linearScale([lo, hi], [height - PAD, PAD]);
  const pts = clean.map((v, i): [number, number] => [x(i), y(v)]);
  const stroke = colorVar(color);

  const desc =
    description ??
    (clean.length === 0
      ? t("charts.summary.empty")
      : t("charts.summary.sparkline", {
          count: clean.length,
          first: fmt(clean[0]),
          last: fmt(clean[clean.length - 1]),
          min: fmt(min),
          max: fmt(max),
        }));

  const rowsAt = (i: number) => [
    {
      key: "v",
      keyShape: "line" as const,
      color: stroke,
      name: `${i + 1}/${clean.length}`,
      value: fmt(clean[i]),
    },
  ];

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / Math.max(1, box.width)) * (clean.length - 1));
    kb.setActive(Math.max(0, Math.min(clean.length - 1, i)));
  };

  return (
    <ChartFrame
      kind="sparkline"
      label={label}
      description={desc}
      className={className}
      height={height}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={active != null ? rowsToText(undefined, rowsAt(active)) : ""}
      style={fixedWidth ? { width: fixedWidth } : undefined}
      overlay={
        active != null && pts[active] ? (
          <ChartTooltip
            id={tipId}
            rows={rowsAt(active)}
            x={pts[active][0]}
            y={height + 2}
            width={width}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        {area && pts.length > 1 ? (
          <path
            className="ch-area ch-fade"
            d={areaPath(
              pts,
              pts.map(([px]) => [px, y(lo)] as [number, number]),
            )}
            fill={stroke}
            fillOpacity={0.12}
          />
        ) : null}
        {pts.length > 1 ? (
          <path
            className="ch-line ch-draw"
            d={linePath(pts)}
            stroke={stroke}
            strokeWidth={1.75}
            pathLength={1}
          />
        ) : null}
        {pts.length ? (
          <circle
            className="ch-dot ch-fade"
            cx={pts[pts.length - 1][0]}
            cy={pts[pts.length - 1][1]}
            r={3}
            fill={stroke}
          />
        ) : null}
        {active != null && pts[active] ? (
          <circle
            className="ch-dot"
            cx={pts[active][0]}
            cy={pts[active][1]}
            r={3.5}
            fill={stroke}
          />
        ) : null}
        <rect
          className="ch-hit"
          x={0}
          y={0}
          width={width}
          height={height}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => kb.setActive(null)}
        />
      </svg>
    </ChartFrame>
  );
}

"use client";
/** Radar (ADN de jeu, percentiles 0–100) — refonte M2.
 *  Une valeur null = axe non mesuré : le tracé est coupé, jamais comblé. */
import { useId } from "react";
import { useT } from "@/components/i18n-catalog";
import type { RadarProps } from "./types";
import { approxTextWidth, colorVar, linePath, radarPoint, radarSegments } from "./core";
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
} from "./frame";

export function Radar({
  label,
  description,
  height = 320,
  format,
  tableFallback = true,
  static: isStatic,
  className,
  axes,
  series,
  rings = [25, 50, 75, 100],
}: RadarProps) {
  const t = useT();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);
  const kb = useActiveIndex(axes.length);
  const active = kb.active;
  const n = axes.length;

  const labelW = Math.min(
    110,
    width * 0.2,
    Math.max(40, ...axes.map((a) => approxTextWidth(a.label, 12))),
  );
  const cx = width / 2;
  const cy = height / 2 + 4;
  const radius = Math.max(20, Math.min(width / 2 - labelW - 14, height / 2 - 30));
  const valueText = (v: number | null) => (v == null ? t("charts.notMeasured") : fmt(v));

  const ringPath = (r: number) => {
    const pts = axes.map((_, i) => radarPoint(i, n, r, radius, cx, cy));
    return `${linePath(pts)}Z`;
  };

  // Ordre de tracé : fantômes d'abord, séries pleines au-dessus.
  const ordered = [...series].sort((a, b) => Number(!!b.ghost) - Number(!!a.ghost));

  const rowsAt = (i: number) =>
    series.map((s) => ({
      key: s.id,
      color: colorVar(s.color),
      keyShape: "line" as const,
      name: s.name,
      value: valueText(s.values[i] ?? null),
      dim: !!s.ghost,
    }));

  const desc =
    description ??
    (n === 0
      ? t("charts.summary.empty")
      : t("charts.summary.radar", {
          axes: n,
          values: series
            .map(
              (s) =>
                `${s.name}: ${axes.map((a, i) => `${a.label} ${valueText(s.values[i] ?? null)}`).join(", ")}`,
            )
            .join(". "),
        }));

  const tipPos = active != null ? radarPoint(active, n, 100, radius, cx, cy) : null;

  return (
    <ChartFrame
      kind="radar"
      label={label}
      description={desc}
      className={className}
      height={height}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={active != null ? rowsToText(axes[active]?.label, rowsAt(active)) : ""}
      legend={
        series.length > 1 ? (
          <Legend
            items={series.map((s) => ({
              id: s.id,
              name: s.name,
              color: colorVar(s.color),
              shape: "line",
              dim: !!s.ghost,
            }))}
          />
        ) : null
      }
      overlay={
        active != null && tipPos ? (
          <ChartTooltip
            id={tipId}
            title={axes[active]?.label}
            rows={rowsAt(active)}
            x={tipPos[0]}
            y={Math.max(0, tipPos[1] - 10)}
            width={width}
          />
        ) : null
      }
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[t("charts.axis"), ...series.map((s) => s.name)]}
            rows={axes.map((a, i) => [
              a.label,
              ...series.map((s) => valueText(s.values[i] ?? null)),
            ])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        {rings.map((r) => (
          <path key={r} className="ch-gridline-ring" d={ringPath(r)} />
        ))}
        {axes.map((a, i) => {
          const [x2, y2] = radarPoint(i, n, 100, radius, cx, cy);
          const [lx, ly] = radarPoint(i, n, 100, radius + 14, cx, cy);
          const anchor = Math.abs(lx - cx) < 4 ? "middle" : lx > cx ? "start" : "end";
          const missing = series.some((s) => !s.ghost && s.values[i] == null);
          return (
            <g key={a.id}>
              <line className="ch-grid" x1={cx} y1={cy} x2={x2} y2={y2} />
              <text
                className={`ch-label${active === i ? " ch-label--strong" : ""}${missing ? " ch-faint" : ""}`}
                x={lx}
                y={ly}
                dy={ly < cy - radius * 0.9 ? "-0.1em" : ly > cy + radius * 0.5 ? "0.9em" : "0.32em"}
                textAnchor={anchor}
              >
                {a.label}
              </text>
            </g>
          );
        })}
        {rings.length ? (
          <g aria-hidden="true">
            {rings.map((r) => (
              <text
                key={r}
                className="ch-tick"
                x={cx + 4}
                y={cy - (r / 100) * radius}
                dy="-0.2em"
                fontSize={10}
              >
                {r}
              </text>
            ))}
          </g>
        ) : null}
        <g className="ch-pop">
          {ordered.map((s, si) => {
            const segs = radarSegments(
              s.values.slice(0, n).concat(Array(Math.max(0, n - s.values.length)).fill(null)),
            );
            const color = colorVar(s.color);
            const pts = s.values.map((v, i) =>
              v == null ? null : radarPoint(i, n, v, radius, cx, cy),
            );
            return (
              <g key={s.id} style={{ ["--ch-i" as string]: si }} opacity={s.ghost ? 0.7 : 1}>
                {segs.closed ? (
                  <>
                    {!s.ghost ? (
                      <path
                        className="ch-area ch-fade"
                        d={`${linePath(pts as Array<[number, number]>)}Z`}
                        fill={color}
                        fillOpacity={0.14}
                      />
                    ) : null}
                    <path
                      className="ch-line ch-draw"
                      d={`${linePath(pts as Array<[number, number]>)}Z`}
                      stroke={color}
                      strokeWidth={s.ghost ? 1.5 : 2}
                      pathLength={1}
                    />
                  </>
                ) : (
                  segs.runs.map((run, ri) => (
                    <path
                      key={ri}
                      className="ch-line ch-draw"
                      d={linePath(run.map((i) => pts[i] as [number, number]))}
                      stroke={color}
                      strokeWidth={s.ghost ? 1.5 : 2}
                      pathLength={1}
                    />
                  ))
                )}
                {!s.ghost
                  ? pts.map((p, i) =>
                      p ? (
                        <circle
                          key={i}
                          className="ch-dot ch-fade"
                          cx={p[0]}
                          cy={p[1]}
                          r={active === i ? 5 : 4}
                          fill={color}
                        />
                      ) : null,
                    )
                  : null}
              </g>
            );
          })}
        </g>
        {axes.map((a, i) => {
          const [hx, hy] = radarPoint(i, n, 100, radius + 10, cx, cy);
          return (
            <circle
              key={a.id}
              className="ch-hit"
              cx={hx}
              cy={hy}
              r={Math.max(18, radius * 0.22)}
              onPointerEnter={() => kb.setActive(i)}
              onPointerDown={() => kb.setActive(i)}
              onPointerLeave={() => kb.setActive(null)}
            />
          );
        })}
      </svg>
    </ChartFrame>
  );
}

/** Axes partagés (refonte M2) : grille Y en filets, graduations temps en X. */
import { crisp, type Scale } from "./core";

export function YGrid({
  ticks,
  y,
  x0,
  x1,
  format,
  dpr,
}: {
  ticks: number[];
  y: Scale;
  x0: number;
  x1: number;
  format: (v: number) => string;
  dpr: number;
}) {
  return (
    <g aria-hidden="true">
      {ticks.map((v) => {
        const yy = crisp(y(v), dpr);
        return (
          <g key={v}>
            <line className={v === 0 ? "ch-baseline" : "ch-grid"} x1={x0} x2={x1} y1={yy} y2={yy} />
            <text className="ch-tick" x={x0 - 8} y={yy} dy="0.32em" textAnchor="end">
              {format(v)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function XTimeAxis({
  ticks,
  x,
  y,
  format,
}: {
  ticks: number[];
  x: Scale;
  y: number;
  format: (s: number) => string;
}) {
  return (
    <g aria-hidden="true">
      {ticks.map((t, i) => (
        <text
          key={t}
          className="ch-tick"
          x={x(t)}
          y={y + 16}
          textAnchor={i === 0 && x(t) - x.range[0] < 14 ? "start" : "middle"}
        >
          {format(t)}
        </text>
      ))}
    </g>
  );
}

/** Marge gauche suffisante pour la plus longue graduation Y. */
export function yAxisWidth(ticks: number[], format: (v: number) => string): number {
  const longest = Math.max(...ticks.map((v) => format(v).length), 1);
  return Math.min(64, 12 + longest * 7);
}

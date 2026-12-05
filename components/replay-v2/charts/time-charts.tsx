"use client";
/** AreaStack et LineMulti — bouchons conformes à components/charts/types.ts. */
import { useId, useMemo, useState } from "react";
import { useT } from "@/components/i18n-catalog";
import type { AreaStackProps, LineMultiProps, TimeSeries } from "@/components/charts/types";
import {
  ChartFrame,
  ChartTable,
  Legend,
  clock,
  colorVar,
  niceTicks,
  timeTicks,
  useDraw,
  useNumberFormat,
  useWidth,
} from "./core";

const PAD = { top: 12, right: 14, bottom: 26, left: 52 };

/** Valeur d'une série à l'instant t (dernier point ≤ t). */
export function valueAt(series: TimeSeries, t: number): number {
  const pts = series.points;
  if (pts.length === 0 || t < pts[0].t) return 0;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return pts[lo].v;
}

/** Instants d'échantillonnage : union triée des t (bornée). */
function sampleTimes(series: TimeSeries[]): number[] {
  const set = new Set<number>();
  for (const s of series) for (const p of s.points) set.add(p.t);
  return [...set].sort((a, b) => a - b);
}

interface Geometry {
  w: number;
  h: number;
  x: (t: number) => number;
  y: (v: number) => number;
  yTicks: number[];
  xTicks: number[];
}

function geometry(width: number, height: number, duration: number, maxV: number): Geometry {
  const w = Math.max(10, width - PAD.left - PAD.right);
  const h = Math.max(10, height - PAD.top - PAD.bottom);
  const yTicks = niceTicks(maxV);
  const top = yTicks[yTicks.length - 1] || 1;
  return {
    w,
    h,
    x: (t) => PAD.left + (duration > 0 ? (t / duration) * w : 0),
    y: (v) => PAD.top + h - (v / top) * h,
    yTicks,
    xTicks: timeTicks(duration, width),
  };
}

function Axes({
  g,
  fmt,
  fmtTime,
}: {
  g: Geometry;
  fmt: (n: number) => string;
  fmtTime: (s: number) => string;
}) {
  return (
    <g className="rv-axes" aria-hidden="true">
      {g.yTicks.map((v) => (
        <g key={`y${v}`}>
          <line x1={PAD.left} x2={PAD.left + g.w} y1={g.y(v)} y2={g.y(v)} className="rv-grid" />
          <text x={PAD.left - 8} y={g.y(v)} dy="0.32em" textAnchor="end" className="rv-tick">
            {fmt(v)}
          </text>
        </g>
      ))}
      {g.xTicks.map((t) => (
        <text
          key={`x${t}`}
          x={g.x(t)}
          y={PAD.top + g.h + 18}
          textAnchor="middle"
          className="rv-tick"
        >
          {fmtTime(t)}
        </text>
      ))}
    </g>
  );
}

/** Curseur temporel partagé (souris + flèches). */
function useCursor(times: number[], g: Geometry) {
  const [idx, setIdx] = useState<number | null>(null);
  const onKey = (e: React.KeyboardEvent) => {
    if (times.length === 0) return;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight") setIdx((i) => Math.min(times.length - 1, (i ?? -1) + step));
    else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, (i ?? times.length) - step));
    else if (e.key === "Home") setIdx(0);
    else if (e.key === "End") setIdx(times.length - 1);
    else if (e.key === "Escape") setIdx(null);
    else return;
    e.preventDefault();
  };
  const onPointer = (px: number) => {
    if (times.length === 0) return;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < times.length; i++) {
      const d = Math.abs(g.x(times[i]) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setIdx(best);
  };
  return { idx, onKey, onPointer, clear: () => setIdx(null) };
}

function Tip({
  t,
  rows,
  fmt,
  fmtTime,
}: {
  t: number;
  rows: Array<{ name: string; color: string; v: number }>;
  fmt: (n: number) => string;
  fmtTime: (s: number) => string;
}) {
  return (
    <>
      <div className="rv-tip-time ds-num">{fmtTime(t)}</div>
      {rows.map((r) => (
        <div key={r.name} className="rv-tip-row">
          <span className="rv-legend-swatch" style={{ background: r.color }} aria-hidden="true" />
          <span>{r.name}</span>
          <b className="ds-num">{fmt(r.v)}</b>
        </div>
      ))}
    </>
  );
}

export function AreaStack(props: AreaStackProps) {
  const {
    label,
    description,
    height = 260,
    series,
    normalized,
    className,
    tableFallback = true,
  } = props;
  const t = useT();
  const numFmt = useNumberFormat();
  const fmt = props.format ?? numFmt;
  const fmtTime = props.formatTime ?? clock;
  const { ref, width } = useWidth<HTMLDivElement>();
  const draw = useDraw(props.static);
  const clipId = useId().replace(/:/g, "");
  const times = useMemo(() => sampleTimes(series), [series]);
  const duration = props.durationS ?? (times.at(-1) || 1);
  const stacks = useMemo(() => {
    const out = times.map((tt) => {
      let acc = 0;
      const vals = series.map((s) => {
        const v = valueAt(s, tt);
        const lo = acc;
        acc += v;
        return [lo, acc] as const;
      });
      if (normalized && acc > 0)
        return vals.map(([lo, hi]) => [(lo / acc) * 100, (hi / acc) * 100] as const);
      return vals;
    });
    return out;
  }, [times, series, normalized]);
  const maxV = normalized ? 100 : Math.max(1, ...stacks.map((s) => s.at(-1)?.[1] ?? 0));
  const g = geometry(width, height, duration, maxV);
  const cursor = useCursor(times, g);
  const paths = series.map((s, si) => {
    if (times.length === 0) return "";
    const top = times.map((tt, i) => `${g.x(tt).toFixed(1)},${g.y(stacks[i][si][1]).toFixed(1)}`);
    const bottom = times
      .map((tt, i) => `${g.x(tt).toFixed(1)},${g.y(stacks[i][si][0]).toFixed(1)}`)
      .reverse();
    return `M${top.join("L")}L${bottom.join("L")}Z`;
  });
  const total = stacks.at(-1)?.at(-1)?.[1] ?? 0;
  const desc =
    description ?? series.map((s) => `${s.name} ${fmt(s.points.at(-1)?.v ?? 0)}`).join(", ");
  const i = cursor.idx;
  return (
    <ChartFrame
      frameRef={ref}
      label={label}
      description={desc}
      className={className}
      height={height}
      onKey={cursor.onKey}
      onPointer={(x) => cursor.onPointer(x)}
      onLeave={cursor.clear}
      legend={
        <Legend
          items={series.map((s, k) => ({ id: s.id, name: s.name, color: colorVar(s.color, k) }))}
        />
      }
      tooltip={
        i !== null
          ? {
              x: Math.min(g.x(times[i]) + 12, width - 170),
              y: PAD.top,
              content: (
                <Tip
                  t={times[i]}
                  fmt={fmt}
                  fmtTime={fmtTime}
                  rows={[...series]
                    .map((s, k) => ({
                      name: s.name,
                      color: colorVar(s.color, k),
                      v: valueAt(s, times[i]),
                    }))
                    .reverse()}
                />
              ),
            }
          : null
      }
      table={
        tableFallback ? (
          <ChartTable
            caption={label}
            head={[t("replay.ui.chart.time"), ...series.map((s) => s.name)]}
            rows={times
              .filter(
                (_, k) =>
                  k % Math.max(1, Math.ceil(times.length / 24)) === 0 || k === times.length - 1,
              )
              .map((tt) => [fmtTime(tt), ...series.map((s) => fmt(valueAt(s, tt)))])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={`c${clipId}`}>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              className={draw ? "rv-wipe" : undefined}
            />
          </clipPath>
        </defs>
        <Axes g={g} fmt={normalized ? (n) => `${n}%` : fmt} fmtTime={fmtTime} />
        <g clipPath={`url(#c${clipId})`}>
          {paths.map((d, k) => (
            <path
              key={series[k].id}
              d={d}
              fill={colorVar(series[k].color, k)}
              fillOpacity={0.78}
              stroke={colorVar(series[k].color, k)}
              strokeWidth={1}
            />
          ))}
        </g>
        {i !== null ? (
          <line
            className="rv-cursor"
            x1={g.x(times[i])}
            x2={g.x(times[i])}
            y1={PAD.top}
            y2={PAD.top + g.h}
          />
        ) : null}
        <text className="ds-sr-only">{fmt(total)}</text>
      </svg>
    </ChartFrame>
  );
}

export function LineMulti(props: LineMultiProps) {
  const {
    label,
    description,
    height = 240,
    series,
    highlightId,
    markers,
    className,
    tableFallback = true,
  } = props;
  const t = useT();
  const numFmt = useNumberFormat();
  const fmt = props.format ?? numFmt;
  const fmtTime = props.formatTime ?? clock;
  const { ref, width } = useWidth<HTMLDivElement>();
  const draw = useDraw(props.static);
  const times = useMemo(() => sampleTimes(series), [series]);
  const duration = props.durationS ?? (times.at(-1) || 1);
  const maxV = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.v)));
  const g = geometry(width, height, duration, maxV);
  const cursor = useCursor(times, g);
  const desc =
    description ??
    series.map((s) => `${s.name} max ${fmt(Math.max(0, ...s.points.map((p) => p.v)))}`).join(", ");
  const i = cursor.idx;
  const ordered = [...series].sort(
    (a, b) => (a.id === highlightId ? 1 : 0) - (b.id === highlightId ? 1 : 0),
  );
  return (
    <ChartFrame
      frameRef={ref}
      label={label}
      description={desc}
      className={className}
      height={height}
      onKey={cursor.onKey}
      onPointer={(x) => cursor.onPointer(x)}
      onLeave={cursor.clear}
      legend={
        <Legend
          items={series.map((s, k) => ({
            id: s.id,
            name: s.name,
            color: colorVar(s.color, k),
            muted: !!highlightId && s.id !== highlightId,
          }))}
        />
      }
      tooltip={
        i !== null
          ? {
              x: Math.min(g.x(times[i]) + 12, width - 170),
              y: PAD.top,
              content: (
                <Tip
                  t={times[i]}
                  fmt={fmt}
                  fmtTime={fmtTime}
                  rows={series.map((s, k) => ({
                    name: s.name,
                    color: colorVar(s.color, k),
                    v: valueAt(s, times[i]),
                  }))}
                />
              ),
            }
          : null
      }
      table={
        tableFallback ? (
          <ChartTable
            caption={label}
            head={[t("replay.ui.chart.time"), ...series.map((s) => s.name)]}
            rows={times
              .filter(
                (_, k) =>
                  k % Math.max(1, Math.ceil(times.length / 24)) === 0 || k === times.length - 1,
              )
              .map((tt) => [fmtTime(tt), ...series.map((s) => fmt(valueAt(s, tt)))])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        <Axes g={g} fmt={fmt} fmtTime={fmtTime} />
        {(markers ?? []).map((m) => (
          <g key={`${m.t}-${m.label}`} className="rv-marker">
            <line x1={g.x(m.t)} x2={g.x(m.t)} y1={PAD.top} y2={PAD.top + g.h} />
            <text x={g.x(m.t) + 4} y={PAD.top + 10} className="rv-tick">
              {m.label}
            </text>
          </g>
        ))}
        {ordered.map((s) => {
          const k = series.indexOf(s);
          const d = s.points
            .map((p, j) => `${j ? "L" : "M"}${g.x(p.t).toFixed(1)},${g.y(p.v).toFixed(1)}`)
            .join("");
          const muted = !!highlightId && s.id !== highlightId;
          return (
            <path
              key={s.id}
              d={d}
              fill="none"
              stroke={colorVar(s.color, k)}
              strokeWidth={muted ? 1.5 : 2.25}
              strokeOpacity={muted ? 0.55 : 1}
              strokeDasharray={muted ? "4 3" : undefined}
              pathLength={draw && !muted ? 1 : undefined}
              className={draw && !muted ? "rv-draw" : undefined}
              strokeLinejoin="round"
            />
          );
        })}
        {i !== null ? (
          <line
            className="rv-cursor"
            x1={g.x(times[i])}
            x2={g.x(times[i])}
            y1={PAD.top}
            y2={PAD.top + g.h}
          />
        ) : null}
      </svg>
    </ChartFrame>
  );
}

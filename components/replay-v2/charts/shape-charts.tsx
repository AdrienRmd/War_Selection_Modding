"use client";
/** Radar, Bars, PercentileBar, Gantt — bouchons conformes à
 *  components/charts/types.ts (M0). */
import { useId, useState } from "react";
import { useT } from "@/components/i18n-catalog";
import type {
  BarsProps,
  GanttProps,
  PercentileBarProps,
  RadarProps,
} from "@/components/charts/types";
import {
  ChartFrame,
  ChartTable,
  Legend,
  clock,
  colorVar,
  useDraw,
  useNumberFormat,
  useWidth,
} from "./core";

/* ------------------------------------------------------------------ */
/* Radar                                                               */
/* ------------------------------------------------------------------ */

export function Radar(props: RadarProps) {
  const {
    label,
    description,
    axes,
    series,
    rings = [25, 50, 75, 100],
    className,
    tableFallback = true,
  } = props;
  const height = props.height ?? 300;
  const t = useT();
  const numFmt = useNumberFormat();
  const fmt = props.format ?? ((n: number) => numFmt(Math.round(n)));
  const { ref, width } = useWidth<HTMLDivElement>(height);
  const draw = useDraw(props.static);
  const [focus, setFocus] = useState<number | null>(null);
  const size = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  // Marge horizontale pour les libellés d'axes (gauche/droite) : sur mobile
  // c'est la largeur, pas la hauteur, qui borne le rayon.
  const r = Math.max(20, Math.min(size / 2 - 46, width / 2 - 92));
  const n = axes.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) =>
    [cx + (Math.cos(angle(i)) * (r * v)) / 100, cy + (Math.sin(angle(i)) * (r * v)) / 100] as const;
  const desc =
    description ??
    series
      .map(
        (s) =>
          `${s.name}: ${axes.map((a, i) => `${a.label} ${s.values[i] === null ? "—" : fmt(s.values[i] as number)}`).join(", ")}`,
      )
      .join(". ");
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") setFocus((f) => ((f ?? -1) + 1) % n);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") setFocus((f) => ((f ?? n) - 1 + n) % n);
    else if (e.key === "Escape") setFocus(null);
    else return;
    e.preventDefault();
  };
  return (
    <ChartFrame
      frameRef={ref}
      label={label}
      description={desc}
      className={`rv-chart--radar ${className ?? ""}`}
      height={height}
      onKey={onKey}
      onLeave={() => setFocus(null)}
      legend={
        <Legend
          items={series.map((s, k) => ({
            id: s.id,
            name: s.name,
            color: colorVar(s.color, k),
            dashed: s.ghost,
          }))}
        />
      }
      tooltip={
        focus !== null
          ? {
              x: Math.min(Math.max(8, pt(focus, 100)[0] - 80), width - 170),
              y: Math.min(
                Math.max(8, pt(focus, 100)[1] + (pt(focus, 100)[1] < cy ? 8 : -64)),
                height - 64,
              ),
              content: (
                <>
                  <div className="rv-tip-time">{axes[focus].label}</div>
                  {series.map((s, k) => (
                    <div key={s.id} className="rv-tip-row">
                      <span
                        className="rv-legend-swatch"
                        style={{ background: colorVar(s.color, k) }}
                        aria-hidden="true"
                      />
                      <span>{s.name}</span>
                      <b className="ds-num">
                        {s.values[focus] === null ? "—" : fmt(s.values[focus] as number)}
                      </b>
                    </div>
                  ))}
                </>
              ),
            }
          : null
      }
      table={
        tableFallback ? (
          <ChartTable
            caption={label}
            head={[t("replay.ui.chart.axis"), ...series.map((s) => s.name)]}
            rows={axes.map((a, i) => [
              a.label,
              ...series.map((s) => (s.values[i] === null ? "—" : fmt(s.values[i] as number))),
            ])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        {rings.map((ring) => (
          <polygon
            key={ring}
            className="rv-grid"
            fill="none"
            points={axes.map((_, i) => pt(i, ring).join(",")).join(" ")}
          />
        ))}
        {axes.map((a, i) => {
          const [x, y] = pt(i, 100);
          const [lx, ly] = pt(i, 118);
          const anchor = Math.abs(lx - cx) < 4 ? "middle" : lx > cx ? "start" : "end";
          return (
            <g key={a.id}>
              <line className="rv-grid" x1={cx} y1={cy} x2={x} y2={y} />
              <text
                x={lx}
                y={ly}
                dy="0.32em"
                textAnchor={anchor}
                className={`rv-radar-label${focus === i ? " is-focus" : ""}`}
              >
                {a.label}
              </text>
            </g>
          );
        })}
        <g
          className={draw ? "rv-radar-grow" : undefined}
          style={{ transformOrigin: `${cx}px ${cy}px` }}
        >
          {series.map((s, k) => {
            const pts = s.values.map((v, i) => pt(i, v ?? 0).join(",")).join(" ");
            const color = colorVar(s.color, k);
            return (
              <g key={s.id}>
                <polygon
                  points={pts}
                  fill={s.ghost ? "none" : color}
                  fillOpacity={s.ghost ? 0 : 0.18}
                  stroke={color}
                  strokeWidth={s.ghost ? 1.5 : 2}
                  strokeDasharray={s.ghost ? "5 4" : undefined}
                  strokeLinejoin="round"
                />
                {!s.ghost
                  ? s.values.map((v, i) =>
                      v === null ? null : (
                        <circle
                          key={i}
                          cx={pt(i, v)[0]}
                          cy={pt(i, v)[1]}
                          r={focus === i ? 5 : 3}
                          fill={color}
                        />
                      ),
                    )
                  : null}
              </g>
            );
          })}
        </g>
      </svg>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Bars                                                                */
/* ------------------------------------------------------------------ */

export function Bars(props: BarsProps) {
  const {
    label,
    description,
    data,
    max,
    directLabels = "top3",
    className,
    tableFallback = true,
  } = props;
  const t = useT();
  const numFmt = useNumberFormat();
  const fmt = props.format ?? numFmt;
  const draw = useDraw(props.static);
  const rows = max && data.length > max ? data.slice(0, max) : data;
  const top = Math.max(1, ...rows.map((d) => d.value));
  const ranked = [...rows]
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
    .map((d) => d.id);
  const desc = description ?? rows.map((d) => `${d.label} ${fmt(d.value)}`).join(", ");
  return (
    <figure className={`rv-chart rv-bars ${className ?? ""}`.trim()}>
      <ul
        role="img"
        aria-label={`${label}. ${desc}`}
        className={draw ? "rv-bars-list is-draw" : "rv-bars-list"}
      >
        {rows.map((d, i) => {
          const show = directLabels === "all" || (directLabels === "top3" && ranked.includes(d.id));
          return (
            <li key={d.id} style={{ "--rv-i": i } as React.CSSProperties} aria-hidden="true">
              <span className="rv-bar-label">
                {d.icon}
                <span>{d.label}</span>
              </span>
              <span className="rv-bar-track">
                <span
                  className="rv-bar-fill"
                  style={{
                    width: `${(d.value / top) * 100}%`,
                    background: colorVar(d.color ?? "viz-1"),
                  }}
                />
              </span>
              <span className="rv-bar-value ds-num">{show ? fmt(d.value) : ""}</span>
            </li>
          );
        })}
      </ul>
      {tableFallback ? (
        <ChartTable
          caption={label}
          head={[t("replay.ui.chart.series"), t("replay.ui.chart.value")]}
          rows={rows.map((d) => [d.label, fmt(d.value)])}
        />
      ) : null}
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* PercentileBar                                                       */
/* ------------------------------------------------------------------ */

const MARK_COLOR: Record<PercentileBarProps["marks"][number]["kind"], string> = {
  best: "var(--ds-amber-400)",
  median: "var(--ds-ink-muted)",
  opponent: "var(--ds-team-red)",
  average: "var(--ds-ink-faint)",
};

export function PercentileBar(props: PercentileBarProps) {
  const { label, value, marks, className, lowerIsBetter } = props;
  const numFmt = useNumberFormat();
  const fmt = props.format ?? numFmt;
  const draw = useDraw(props.static);
  const hi = props.domain?.[1] ?? Math.max(value, ...marks.map((m) => m.value), 1) * 1.04;
  const lo = props.domain?.[0] ?? 0;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100));
  const desc =
    props.description ??
    [`${fmt(value)}`, ...marks.map((m) => `${m.label} ${fmt(m.value)}`)].join(", ");
  return (
    <figure
      className={`rv-pbar ${className ?? ""}`.trim()}
      role="img"
      aria-label={`${label}. ${desc}`}
    >
      <div className="rv-pbar-track" aria-hidden="true" data-lower={lowerIsBetter ? "" : undefined}>
        <span
          className={`rv-pbar-fill${draw ? " is-draw" : ""}`}
          style={{ width: `${pos(value)}%` }}
        />
        {marks.map((m) => (
          <span
            key={m.id}
            className="rv-pbar-mark"
            data-kind={m.kind}
            style={{ left: `${pos(m.value)}%`, background: MARK_COLOR[m.kind] }}
            title={`${m.label} ${fmt(m.value)}`}
          />
        ))}
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Gantt                                                               */
/* ------------------------------------------------------------------ */

export function Gantt(props: GanttProps) {
  const {
    label,
    description,
    items,
    durationS,
    references,
    className,
    tableFallback = true,
  } = props;
  const t = useT();
  const fmtTime = props.formatTime ?? clock;
  const { ref, width } = useWidth<HTMLDivElement>();
  const draw = useDraw(props.static);
  const clipId = useId().replace(/:/g, "");
  const [focus, setFocus] = useState<number | null>(null);
  const groups = [...new Set(items.map((i) => i.group ?? ""))];
  const LEFT = width < 520 ? 92 : 132;
  const ROW = 26;
  const TOP = references && references.length ? 30 : 14;
  const height = props.height ?? TOP + groups.length * ROW + 30;
  const w = Math.max(10, width - LEFT - 16);
  const x = (s: number) => LEFT + (durationS > 0 ? (Math.min(s, durationS) / durationS) * w : 0);
  const rowOf = (g: string) => groups.indexOf(g);
  const desc = description ?? items.map((i) => `${i.label} ${fmtTime(i.start)}`).join(", ");
  const ticks: number[] = [];
  const step =
    [60, 120, 300, 600, 900, 1200, 1800].find(
      (s) => durationS / s <= Math.max(2, Math.floor(width / 110)),
    ) ?? 3600;
  for (let s = 0; s <= durationS; s += step) ticks.push(s);
  const onKey = (e: React.KeyboardEvent) => {
    if (items.length === 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown")
      setFocus((f) => Math.min(items.length - 1, (f ?? -1) + 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      setFocus((f) => Math.max(0, (f ?? items.length) - 1));
    else if (e.key === "Home") setFocus(0);
    else if (e.key === "End") setFocus(items.length - 1);
    else if (e.key === "Escape") setFocus(null);
    else return;
    e.preventDefault();
  };
  const fi = focus !== null ? items[focus] : null;
  return (
    <ChartFrame
      frameRef={ref}
      label={label}
      description={desc}
      className={className}
      height={height}
      onKey={onKey}
      onLeave={() => setFocus(null)}
      tooltip={
        fi
          ? {
              x: Math.min(x(fi.start) + 10, width - 190),
              y: TOP + rowOf(fi.group ?? "") * ROW + ROW,
              content: (
                <>
                  <div className="rv-tip-time ds-num">{fmtTime(fi.start)}</div>
                  <div className="rv-tip-row">
                    {fi.icon}
                    <span>{fi.label}</span>
                  </div>
                </>
              ),
            }
          : null
      }
      table={
        tableFallback ? (
          <ChartTable
            caption={label}
            head={[
              t("replay.ui.chart.series"),
              t("replay.ui.chart.start"),
              t("replay.ui.chart.end"),
            ]}
            rows={items.map((i) => [i.label, fmtTime(i.start), fmtTime(i.end)])}
          />
        ) : null
      }
    >
      <svg width={width} height={height} aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={`g${clipId}`}>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              className={draw ? "rv-wipe" : undefined}
            />
          </clipPath>
        </defs>
        {groups.map((g, r) => (
          <g key={g || "_"}>
            <line
              className="rv-grid"
              x1={LEFT}
              x2={LEFT + w}
              y1={TOP + r * ROW + ROW / 2}
              y2={TOP + r * ROW + ROW / 2}
            />
            <text
              x={LEFT - 10}
              y={TOP + r * ROW + ROW / 2}
              dy="0.32em"
              textAnchor="end"
              className="rv-tick rv-tick--strong"
            >
              {g}
            </text>
          </g>
        ))}
        {ticks.map((s) => (
          <text key={s} x={x(s)} y={height - 8} textAnchor="middle" className="rv-tick">
            {fmtTime(s)}
          </text>
        ))}
        {(references ?? []).map((ref) => (
          <g key={`${ref.kind}-${ref.t}`} className="rv-ref" data-kind={ref.kind}>
            <line x1={x(ref.t)} x2={x(ref.t)} y1={TOP - 6} y2={height - 22} />
            <text x={x(ref.t)} y={TOP - 12} textAnchor="middle" className="rv-tick">
              {ref.label}
            </text>
          </g>
        ))}
        <g clipPath={`url(#g${clipId})`}>
          {items.map((it, k) => {
            const cy = TOP + rowOf(it.group ?? "") * ROW + ROW / 2;
            const color = colorVar(it.color, rowOf(it.group ?? ""));
            const active = focus === k;
            return it.end > it.start ? (
              <rect
                key={it.id}
                x={x(it.start)}
                y={cy - 6}
                width={Math.max(3, x(it.end) - x(it.start))}
                height={12}
                rx={3}
                fill={color}
                stroke={active ? "var(--ds-ink-strong)" : "none"}
              />
            ) : (
              <g key={it.id}>
                <circle
                  cx={x(it.start)}
                  cy={cy}
                  r={active ? 7 : 5}
                  fill={color}
                  stroke="var(--ds-surface-1)"
                  strokeWidth={1.5}
                />
                {active ? (
                  <circle
                    cx={x(it.start)}
                    cy={cy}
                    r={10}
                    fill="none"
                    stroke="var(--ds-ink-strong)"
                    strokeWidth={1.5}
                  />
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
    </ChartFrame>
  );
}

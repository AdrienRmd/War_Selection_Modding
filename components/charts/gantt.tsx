"use client";
/** Gantt (recherches dans le temps, passages d'âge) — refonte M2.
 *  Couleur par groupe (âge/branche) en ordre FIXE d'apparition ; fin = début
 *  ⇒ jalon (losange). Repères verticaux : plus rapide de la partie, record. */
import { useId, useMemo } from "react";
import { useT } from "@/components/i18n-catalog";
import type { GanttItem, GanttProps, SeriesColor } from "./types";
import {
  approxTextWidth,
  colorVar,
  crisp,
  formatClock,
  labelRows,
  linearScale,
  timeTicks,
  truncate,
  vizSlot,
} from "./core";
import { XTimeAxis } from "./axes";
import {
  ChartFrame,
  ChartTooltip,
  DataTable,
  Legend,
  rowsToText,
  useActiveIndex,
  useChartSize,
  useEntrance,
  type TooltipRow,
} from "./frame";

const ROW_H = 24;
const GROUP_H = 22;
const BAR_H = 12;
const ICON = 18;
const AXIS_H = 24;

type Row = { type: "group"; group: string } | { type: "item"; item: GanttItem; index: number };

export function Gantt({
  label,
  description,
  height,
  tableFallback = true,
  static: isStatic,
  className,
  items,
  durationS,
  formatTime = formatClock,
  references = [],
}: GanttProps) {
  const t = useT();
  const tipId = useId();
  const { ref, width, dpr } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);
  const kb = useActiveIndex(items.length, { vertical: true });
  const active = kb.active;

  const { rows, groupColor, groups } = useMemo(() => {
    const groups: string[] = [];
    for (const it of items) if (it.group && !groups.includes(it.group)) groups.push(it.group);
    const groupColor = new Map<string, SeriesColor>(groups.map((g, i) => [g, vizSlot(i)]));
    const rows: Row[] = [];
    let current: string | undefined;
    items.forEach((item, index) => {
      if (item.group && item.group !== current) {
        rows.push({ type: "group", group: item.group });
        current = item.group;
      }
      rows.push({ type: "item", item, index });
    });
    return { rows, groupColor, groups };
  }, [items]);

  const hasIcons = items.some((i) => i.icon != null);
  const labelCol = Math.min(
    width * (width < 520 ? 0.34 : 0.38),
    Math.max(60, ...items.map((i) => approxTextWidth(i.label, 12))) +
      (hasIcons ? ICON + 6 : 0) +
      12,
  );
  const x = linearScale([0, durationS || 1], [labelCol, Math.max(labelCol + 1, width - 12)]);
  // Étiquettes des repères : 2 rangées si elles se chevauchent (largeur mono).
  const refRows = labelRows(
    references.map((rf) => ({
      x: x(rf.t),
      width: approxTextWidth(`${rf.label} · ${formatTime(rf.t)}`, 11, true) + 8,
    })),
  );
  const padTop = references.length ? (refRows.some((r) => r === 1) ? 32 : 20) : 4;
  const layout: Array<{ r: Row; y: number }> = [];
  for (const r of rows) {
    const prev = layout[layout.length - 1];
    layout.push({ r, y: prev ? prev.y + (prev.r.type === "group" ? GROUP_H : ROW_H) : padTop });
  }
  const lastRow = layout[layout.length - 1];
  const contentH = lastRow ? lastRow.y + (lastRow.r.type === "group" ? GROUP_H : ROW_H) : padTop;
  const h = height ?? contentH + AXIS_H;
  const xTicks = timeTicks(durationS, Math.max(2, Math.floor((width - labelCol) / 72)));
  const colorOf = (it: GanttItem) =>
    colorVar(it.color ?? (it.group ? groupColor.get(it.group) : undefined) ?? "viz-1");

  const timeRange = (it: GanttItem) =>
    it.end > it.start ? `${formatTime(it.start)} → ${formatTime(it.end)}` : formatTime(it.start);
  const rowsAt = (i: number) => {
    const it = items[i];
    const out: TooltipRow[] = [
      {
        key: "range",
        keyShape: "box" as const,
        color: colorOf(it),
        name: it.end > it.start ? t("charts.duration") : t("charts.milestone"),
        value:
          it.end > it.start
            ? `${timeRange(it)} (${formatTime(it.end - it.start)})`
            : formatTime(it.start),
      },
    ];
    if (it.group)
      out.push({ key: "group", keyShape: "none", name: t("charts.group"), value: it.group });
    return out;
  };

  const desc =
    description ??
    (items.length === 0
      ? t("charts.summary.empty")
      : `${t("charts.summary.gantt", { count: items.length, duration: formatTime(durationS) })} ${references.map((r) => `${r.label} ${formatTime(r.t)}`).join(", ")}`.trim());

  const activeLayout =
    active != null ? layout.find((l) => l.r.type === "item" && l.r.index === active) : undefined;
  const activeItem = active != null ? items[active] : undefined;

  return (
    <ChartFrame
      kind="gantt"
      label={label}
      description={desc}
      className={`${className ?? ""}${active != null ? " ch-has-active" : ""}`}
      height={h}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={activeItem ? rowsToText(activeItem.label, rowsAt(active!)) : ""}
      legendPosition="bottom"
      legend={
        groups.length > 1 || references.length ? (
          <Legend
            items={[
              ...groups.map((g) => ({
                id: `g-${g}`,
                name: g,
                color: colorVar(groupColor.get(g)),
                shape: "box" as const,
              })),
              ...references.map((r) => ({
                id: `r-${r.kind}-${r.t}`,
                name: r.label,
                color: r.kind === "global-record" ? "var(--ds-amber-400)" : "var(--ds-ink-muted)",
                shape: "line" as const,
              })),
            ]}
          />
        ) : null
      }
      overlay={
        activeItem && activeLayout ? (
          <ChartTooltip
            id={tipId}
            title={activeItem.label}
            rows={rowsAt(active!)}
            x={Math.min(x(activeItem.end), width * 0.6)}
            y={activeLayout.y + ROW_H}
            width={width}
          />
        ) : null
      }
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[t("charts.item"), t("charts.group"), t("charts.start"), t("charts.end")]}
            rows={items.map((it) => [
              it.label,
              it.group ?? "",
              formatTime(it.start),
              formatTime(it.end),
            ])}
          />
        ) : null
      }
    >
      <svg width={width} height={h} aria-hidden="true" focusable="false">
        {xTicks.map((tk) => (
          <line
            key={tk}
            className="ch-grid"
            x1={crisp(x(tk), dpr)}
            x2={crisp(x(tk), dpr)}
            y1={padTop}
            y2={contentH}
          />
        ))}
        <line
          className="ch-baseline"
          x1={labelCol}
          x2={width - 12}
          y1={crisp(contentH, dpr)}
          y2={crisp(contentH, dpr)}
        />
        <XTimeAxis ticks={xTicks} x={x} y={contentH - 2} format={formatTime} />
        {layout.map(({ r, y }) => {
          if (r.type === "group") {
            return (
              <text
                key={`g-${r.group}-${y}`}
                className="ch-tick ch-gantt-group"
                x={0}
                y={y + GROUP_H - 7}
              >
                {r.group}
              </text>
            );
          }
          const { item: it, index } = r;
          const cy = y + ROW_H / 2;
          const x0 = x(Math.max(0, it.start));
          const x1 = x(Math.min(durationS, Math.max(it.start, it.end)));
          const isActive = active === index;
          const textX = hasIcons ? ICON + 6 : 0;
          return (
            <g key={it.id} style={{ ["--ch-i" as string]: index }}>
              {it.icon ? (
                <foreignObject x={0} y={cy - ICON / 2} width={ICON} height={ICON}>
                  <div className="ch-icon">{it.icon}</div>
                </foreignObject>
              ) : null}
              <text
                className={`ch-label${isActive ? " ch-label--strong" : ""}`}
                x={textX}
                y={cy}
                dy="0.32em"
              >
                {truncate(it.label, labelCol - textX - 12, 12)}
              </text>
              {it.end > it.start ? (
                <rect
                  className={`ch-mark ch-grow-x${isActive ? " is-active" : ""}`}
                  x={x0}
                  y={cy - BAR_H / 2}
                  width={Math.max(2, x1 - x0)}
                  height={BAR_H}
                  rx={3}
                  fill={colorOf(it)}
                />
              ) : (
                <path
                  className={`ch-mark ch-pop ch-dot${isActive ? " is-active" : ""}`}
                  d={`M${x0},${cy - 7}L${x0 + 7},${cy}L${x0},${cy + 7}L${x0 - 7},${cy}Z`}
                  fill={colorOf(it)}
                />
              )}
              <rect
                className="ch-hit"
                x={0}
                y={y}
                width={width}
                height={ROW_H}
                onPointerEnter={() => kb.setActive(index)}
                onPointerDown={() => kb.setActive(index)}
                onPointerLeave={() => kb.setActive(null)}
              />
            </g>
          );
        })}
        {references.map((rf, i) => {
          const rx = crisp(x(rf.t), dpr);
          const ty = padTop - 8 - (refRows[i] === 1 ? 0 : padTop > 20 ? 12 : 0);
          return (
            <g key={`${rf.kind}-${rf.t}`} className="ch-fade" style={{ ["--ch-i" as string]: i }}>
              <line
                className={`ch-ref ch-ref--${rf.kind}`}
                x1={rx}
                x2={rx}
                y1={ty + 4}
                y2={contentH}
              />
              <text
                className="ch-tick"
                x={rx}
                y={ty}
                textAnchor={rx > width - 90 ? "end" : rx < labelCol + 40 ? "start" : "middle"}
              >
                {rf.label} · {formatTime(rf.t)}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}

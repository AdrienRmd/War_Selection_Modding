"use client";
/** Barres horizontales/verticales (top unités, ventilations) — refonte M2.
 *  Barres ≤ 24 px, extrémité de donnée arrondie 4 px, base carrée, espace
 *  de 2 px entre marques, étiquettes directes sélectives. */
import { useId, useMemo, type ReactNode } from "react";
import { useT } from "@/components/i18n-catalog";
import type { BarsProps } from "./types";
import {
  approxTextWidth,
  axisFormatter,
  barPath,
  colorVar,
  crisp,
  directLabelIds,
  foldBars,
  linearScale,
  niceDomain,
  truncate,
} from "./core";
import {
  ChartFrame,
  ChartTooltip,
  DataTable,
  rowsToText,
  useActiveIndex,
  useChartSize,
  useEntrance,
  useFormatter,
  useLocale,
} from "./frame";

const ROW_H = 32;
const BAR_MAX = 24;
const ICON = 20;

export function Bars({
  label,
  description,
  height,
  format,
  tableFallback = true,
  static: isStatic,
  className,
  data,
  orientation = "horizontal",
  directLabels = "top3",
  max,
}: BarsProps) {
  const t = useT();
  const locale = useLocale();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width, dpr } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);

  const items = useMemo(() => foldBars(data, max, t("charts.other")), [data, max, t]);
  const labelled = useMemo(() => directLabelIds(items, directLabels), [items, directLabels]);
  const kb = useActiveIndex(items.length, { vertical: orientation === "horizontal" });
  const active = kb.active;
  const hasIcons = items.some((d) => d.icon != null);
  const maxV = Math.max(0, ...items.map((d) => d.value));

  const horizontal = orientation === "horizontal";
  const h = height ?? (horizontal ? Math.max(ROW_H, items.length * ROW_H) + 4 : 240);

  const desc =
    description ??
    (items.length === 0
      ? t("charts.summary.empty")
      : t("charts.summary.bars", {
          count: items.length,
          top: `${items[0].label} ${fmt(items[0].value)}`,
        }));

  let body: ReactNode = null;
  let tip: { x: number; y: number } | null = null;

  if (horizontal) {
    const labelCol = Math.min(
      width * 0.42,
      Math.max(...items.map((d) => approxTextWidth(d.label, 12)), 40) +
        (hasIcons ? ICON + 8 : 0) +
        12,
    );
    const valueRoom =
      directLabels === "none"
        ? 8
        : Math.max(...items.map((d) => approxTextWidth(fmt(d.value), 11)), 20) + 12;
    const x = linearScale([0, maxV || 1], [labelCol, Math.max(labelCol + 1, width - valueRoom)]);
    const band = items.length ? h / items.length : ROW_H;
    const thick = Math.min(BAR_MAX, Math.max(6, band - 2 - 10));
    body = (
      <>
        <line
          className="ch-baseline"
          x1={crisp(labelCol, dpr)}
          x2={crisp(labelCol, dpr)}
          y1={0}
          y2={h}
        />
        {items.map((d, i) => {
          const cy = band * i + band / 2;
          const w = Math.max(0, x(d.value) - labelCol);
          const isActive = active === i;
          const textMax = labelCol - 12 - (hasIcons ? ICON + 8 : 0);
          return (
            <g key={d.id} style={{ ["--ch-i" as string]: i }}>
              {d.icon ? (
                <foreignObject x={0} y={cy - ICON / 2} width={ICON} height={ICON}>
                  <div className="ch-icon">{d.icon}</div>
                </foreignObject>
              ) : null}
              <text className="ch-label" x={hasIcons ? ICON + 8 : 0} y={cy} dy="0.32em">
                {truncate(d.label, textMax, 12)}
              </text>
              <path
                className={`ch-mark ch-grow-x${isActive ? " is-active" : ""}`}
                d={barPath(labelCol + 1, cy - thick / 2, Math.max(0, w - 1), thick, "horizontal")}
                fill={colorVar(d.color)}
              />
              {labelled.has(d.id) && d.value > 0 ? (
                <text className="ch-value ch-fade" x={labelCol + w + 6} y={cy} dy="0.32em">
                  {fmt(d.value)}
                </text>
              ) : null}
              <rect
                className="ch-hit"
                x={0}
                y={band * i}
                width={width}
                height={band}
                onPointerEnter={() => kb.setActive(i)}
                onPointerDown={() => kb.setActive(i)}
                onPointerLeave={() => kb.setActive(null)}
              />
            </g>
          );
        })}
      </>
    );
    if (active != null && items[active])
      tip = { x: Math.min(x(items[active].value), width * 0.55), y: band * active + band };
  } else {
    const { domain, ticks } = niceDomain(maxV, 4);
    const yFmt = format ?? axisFormatter(locale, domain[1]);
    const padLeft = Math.min(56, 12 + Math.max(...ticks.map((v) => yFmt(v).length)) * 7);
    const padBottom = hasIcons ? 46 : 26;
    const padTop = directLabels === "none" ? 6 : 18;
    const y = linearScale(domain, [h - padBottom, padTop]);
    const band = items.length ? (width - padLeft) / items.length : 1;
    const thick = Math.min(BAR_MAX, Math.max(4, band - 2 - 8));
    body = (
      <>
        {ticks.map((v) => (
          <g key={v}>
            <line
              className={v === 0 ? "ch-baseline" : "ch-grid"}
              x1={padLeft}
              x2={width}
              y1={crisp(y(v), dpr)}
              y2={crisp(y(v), dpr)}
            />
            <text className="ch-tick" x={padLeft - 8} y={y(v)} dy="0.32em" textAnchor="end">
              {yFmt(v)}
            </text>
          </g>
        ))}
        {items.map((d, i) => {
          const cx = padLeft + band * i + band / 2;
          const top = y(d.value);
          const isActive = active === i;
          return (
            <g key={d.id} style={{ ["--ch-i" as string]: i }}>
              <path
                className={`ch-mark ch-grow-y${isActive ? " is-active" : ""}`}
                d={barPath(cx - thick / 2, top, thick, Math.max(0, y(0) - top - 1), "vertical")}
                fill={colorVar(d.color)}
              />
              {labelled.has(d.id) && d.value > 0 ? (
                <text className="ch-value ch-fade" x={cx} y={top - 6} textAnchor="middle">
                  {fmt(d.value)}
                </text>
              ) : null}
              {d.icon ? (
                <foreignObject x={cx - ICON / 2} y={h - padBottom + 4} width={ICON} height={ICON}>
                  <div className="ch-icon">{d.icon}</div>
                </foreignObject>
              ) : null}
              <text className="ch-tick" x={cx} y={h - 8} textAnchor="middle">
                {truncate(d.label, band - 4, 11)}
              </text>
              <rect
                className="ch-hit"
                x={padLeft + band * i}
                y={0}
                width={band}
                height={h}
                onPointerEnter={() => kb.setActive(i)}
                onPointerDown={() => kb.setActive(i)}
                onPointerLeave={() => kb.setActive(null)}
              />
            </g>
          );
        })}
      </>
    );
    if (active != null && items[active])
      tip = { x: padLeft + band * active + band / 2, y: Math.max(0, y(items[active].value) - 8) };
  }

  const activeItem = active != null ? items[active] : undefined;
  const tipRows = activeItem
    ? [
        {
          key: activeItem.id,
          color: colorVar(activeItem.color),
          keyShape: "box" as const,
          name: activeItem.label,
          value: fmt(activeItem.value),
        },
      ]
    : [];

  return (
    <ChartFrame
      kind={`bars-${orientation}`}
      label={label}
      description={desc}
      className={`${className ?? ""}${active != null ? " ch-has-active" : ""}`}
      height={h}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={activeItem ? rowsToText(undefined, tipRows) : ""}
      overlay={
        activeItem && tip ? (
          <ChartTooltip id={tipId} rows={tipRows} x={tip.x} y={tip.y} width={width} />
        ) : null
      }
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[t("charts.item"), t("charts.value")]}
            rows={items.map((d) => [d.label, fmt(d.value)])}
          />
        ) : null
      }
    >
      <svg width={width} height={h} aria-hidden="true" focusable="false">
        {body}
      </svg>
    </ChartFrame>
  );
}

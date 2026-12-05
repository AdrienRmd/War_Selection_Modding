"use client";
/** Barre de percentile « moi / meilleur de la partie / médiane globale » —
 *  refonte M2. Les repères se distinguent par la FORME (pas la couleur). */
import { useId } from "react";
import { useT } from "@/components/i18n-catalog";
import type { PercentileBarProps } from "./types";
import { approxTextWidth, labelRows, linearScale } from "./core";
import {
  ChartFrame,
  ChartTooltip,
  DataTable,
  rowsToText,
  useActiveIndex,
  useChartSize,
  useEntrance,
  useFormatter,
} from "./frame";

type MarkKind = PercentileBarProps["marks"][number]["kind"];

const TRACK_Y = 14;
const TRACK_H = 8;

function MarkShape({
  kind,
  x,
  y,
  active,
}: {
  kind: MarkKind;
  x: number;
  y: number;
  active: boolean;
}) {
  const s = active ? 1.25 : 1;
  const common = { className: "ch-pb-mark", transform: `translate(${x} ${y}) scale(${s})` };
  switch (kind) {
    case "best":
      return <path {...common} d="M0,-7L6,0L0,7L-6,0Z" />;
    case "median":
      return <rect {...common} x={-1.5} y={-9} width={3} height={18} rx={1} />;
    case "opponent":
      return <circle {...common} r={5.5} />;
    default:
      return <rect {...common} x={-5} y={-5} width={10} height={10} rx={1.5} />;
  }
}

export function PercentileBar({
  label,
  description,
  height,
  format,
  tableFallback = true,
  static: isStatic,
  className,
  value,
  marks,
  domain,
  percentile = null,
  sampleSize,
  lowerIsBetter = false,
}: PercentileBarProps) {
  const t = useT();
  const fmt = useFormatter(format);
  const tipId = useId();
  const { ref, width } = useChartSize();
  const animate = useEntrance(width > 0, isStatic);
  const kb = useActiveIndex(marks.length + 1);
  const active = kb.active;

  const dom: [number, number] = domain ?? [0, Math.max(value, ...marks.map((m) => m.value), 1)];
  const x = linearScale(dom, [8, Math.max(9, width - 8)]);
  const clampX = (v: number) => Math.max(8, Math.min(width - 8, x(v)));

  // Ancrage partagé par la mise en page et le rendu (bords : start/end).
  const anchorOf = (mx: number) => (mx < 30 ? "start" : mx > width - 30 ? "end" : "middle");
  const labelItems = marks.map((m) => {
    const mx = clampX(m.value);
    const w = approxTextWidth(m.label, 11, true) + 6;
    const a = anchorOf(mx);
    return { x: a === "start" ? mx + w / 2 : a === "end" ? mx - w / 2 : mx, width: w };
  });
  const rows = labelRows(labelItems);
  const nRows = Math.max(0, ...rows) + 1;
  const h = height ?? TRACK_Y + TRACK_H / 2 + 14 + (16 + (nRows - 1) * 14);

  const pctLabel =
    percentile != null
      ? percentile >= 50
        ? t("charts.percentile.top", { pct: Math.max(1, Math.round(100 - percentile)) })
        : t("charts.percentile.pth", { pct: Math.round(percentile) })
      : null;
  const note =
    percentile != null && sampleSize != null
      ? t("common.basedOnGames", { n: sampleSize })
      : percentile == null
        ? sampleSize != null
          ? `${t("charts.percentile.matchOnly")} · ${t("common.basedOnGames", { n: sampleSize })}`
          : t("charts.percentile.matchOnly")
        : null;

  const entries = [
    { id: "__value", name: t("charts.percentile.you"), v: value, kind: null as MarkKind | null },
    ...marks.map((m) => ({ id: m.id, name: m.label, v: m.value, kind: m.kind as MarkKind | null })),
  ];
  const rowsAt = (i: number) => [
    {
      key: entries[i].id,
      keyShape: "none" as const,
      name: entries[i].name,
      value: fmt(entries[i].v),
    },
  ];

  const desc =
    description ??
    [
      t("charts.summary.percentile", {
        value: fmt(value),
        marks: marks.map((m) => `${m.label} ${fmt(m.value)}`).join(", "),
      }),
      pctLabel,
      lowerIsBetter ? t("charts.percentile.lowerIsBetter") : null,
      note,
    ]
      .filter(Boolean)
      .join(". ");

  const fillW = Math.max(0, clampX(value) - 8);
  const activeX = active != null ? clampX(entries[active].v) : 0;

  return (
    <ChartFrame
      kind="percentile"
      label={label}
      description={desc}
      className={className}
      height={h}
      sizeRef={ref}
      measured={width > 0}
      animate={animate}
      keyboard={kb}
      liveText={active != null ? rowsToText(undefined, rowsAt(active)) : ""}
      legend={
        <div className="ch-meta" aria-hidden="true">
          <span className="ch-meta-title">{label}</span>
          <span>
            <span className="ch-meta-value">{fmt(value)}</span>
            {pctLabel ? <span className="ch-pb-chip ds-mono">{pctLabel}</span> : null}
          </span>
        </div>
      }
      overlay={
        active != null ? (
          <ChartTooltip
            id={tipId}
            rows={rowsAt(active)}
            x={activeX}
            y={TRACK_Y + 12}
            width={width}
          />
        ) : null
      }
      footer={
        note || lowerIsBetter ? (
          <p className="ch-meta-note ch-pb-note" aria-hidden="true">
            {[lowerIsBetter ? t("charts.percentile.lowerIsBetter") : null, note]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null
      }
      table={
        tableFallback ? (
          <DataTable
            caption={label}
            head={[t("charts.item"), t("charts.value")]}
            rows={entries.map((e) => [e.name, fmt(e.v)])}
          />
        ) : null
      }
    >
      <svg width={width} height={h} aria-hidden="true" focusable="false">
        <rect
          className="ch-track"
          x={8}
          y={TRACK_Y - TRACK_H / 2}
          width={Math.max(0, width - 16)}
          height={TRACK_H}
          rx={TRACK_H / 2}
        />
        <rect
          className={`ch-pb-fill ch-grow-x${active === 0 ? " is-active" : ""}`}
          x={8}
          y={TRACK_Y - TRACK_H / 2}
          width={fillW}
          height={TRACK_H}
          rx={TRACK_H / 2}
        />
        <circle
          className="ch-dot ch-pb-me ch-fade"
          cx={clampX(value)}
          cy={TRACK_Y}
          r={active === 0 ? 6.5 : 5.5}
        />
        {marks.map((m, i) => {
          const mx = clampX(m.value);
          const row = rows[i];
          const ly = TRACK_Y + TRACK_H / 2 + 16 + row * 14;
          const anchor = anchorOf(mx);
          return (
            <g key={m.id} className="ch-fade" style={{ ["--ch-i" as string]: i + 1 }}>
              <MarkShape kind={m.kind} x={mx} y={TRACK_Y} active={active === i + 1} />
              {row > 0 ? (
                <line className="ch-grid" x1={mx} x2={mx} y1={TRACK_Y + 9} y2={ly - 10} />
              ) : null}
              <text className="ch-tick" x={mx} y={ly} textAnchor={anchor}>
                {m.label}
              </text>
            </g>
          );
        })}
        {entries.map((e, i) => (
          <rect
            key={e.id}
            className="ch-hit"
            x={clampX(e.v) - 12}
            y={0}
            width={24}
            height={TRACK_Y + 14}
            onPointerEnter={() => kb.setActive(i)}
            onPointerDown={() => kb.setActive(i)}
            onPointerLeave={() => kb.setActive(null)}
          />
        ))}
      </svg>
    </ChartFrame>
  );
}

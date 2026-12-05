"use client";
/** Socle des graphiques BOUCHONS de replay-v2 (mission M3).
 *
 *  Ces composants respectent à la lettre les props figées de
 *  components/charts/types.ts (M0). Quand M2 livre components/charts/*,
 *  l'intégrateur remplace l'unique point d'import
 *  components/replay-v2/charts/index.ts par `export * from "@/components/charts"`
 *  — aucune autre ligne de l'UI ne change.
 *
 *  Exigences DS tenues ici : SVG natif, ResizeObserver, couleurs par jetons
 *  (ordre fixe), texte en encres --ds-ink-*, animation de tracé coupée si
 *  !useMotionOK() ou `static`, role="img" + aria-label, tableau de repli
 *  visuellement masqué, curseur clavier (flèches) avec tooltip. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { useMotionOK } from "@/components/motion";
import type { SeriesColor } from "@/components/charts/types";

export const LOCALE_TAG = { en: "en-US", fr: "fr-FR", zh: "zh-CN" } as const;

/** Jeton DS d'une couleur de série. */
export function colorVar(c: SeriesColor | undefined, fallbackIndex = 0): string {
  if (!c) return `var(--ds-viz-${(fallbackIndex % 6) + 1})`;
  switch (c) {
    case "amber":
      return "var(--ds-amber-400)";
    case "muted":
      return "var(--ds-ink-faint)";
    default:
      return `var(--ds-${c})`;
  }
}

/** Horloge m:ss (ou h:mm:ss). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function useNumberFormat() {
  const { locale } = useI18n();
  return (n: number) =>
    new Intl.NumberFormat(LOCALE_TAG[locale], {
      maximumFractionDigits: Math.abs(n) < 10 ? 1 : 0,
    }).format(n);
}

/** Largeur du conteneur (ResizeObserver), avec valeur initiale SSR. */
export function useWidth<T extends HTMLElement>(initial = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(120, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** L'animation d'entrée est-elle permise pour ce graphique ? */
export function useDraw(isStatic?: boolean): boolean {
  const ok = useMotionOK();
  return ok && !isStatic;
}

/** Graduations « jolies » de 0 à max. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** Graduations temporelles (secondes) adaptées à la largeur. */
export function timeTicks(duration: number, width: number): number[] {
  const target = Math.max(2, Math.floor(width / 110));
  const steps = [60, 120, 300, 600, 900, 1200, 1800, 3600];
  const step = steps.find((s) => duration / s <= target) ?? 3600;
  const out: number[] = [];
  for (let t = 0; t <= duration; t += step) out.push(t);
  return out;
}

/** Tableau équivalent, visuellement masqué (lecteurs d'écran). */
export function ChartTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: Array<Array<string | number>>;
}) {
  // Enveloppe div : un <table> ignore width:1px de .ds-sr-only et
  // provoquerait un débordement horizontal sur mobile.
  return (
    <div className="ds-sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={j}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Cadre commun : figure + svg accessible + tooltip clavier/souris. */
export function ChartFrame({
  label,
  description,
  className,
  height,
  children,
  tooltip,
  onKey,
  onPointer,
  onLeave,
  table,
  focusable = true,
  legend,
  frameRef,
}: {
  label: string;
  description: string;
  className?: string;
  height: number;
  children: ReactNode;
  tooltip?: { x: number; y: number; content: ReactNode } | null;
  onKey?: (e: React.KeyboardEvent) => void;
  onPointer?: (x: number, y: number) => void;
  onLeave?: () => void;
  table?: ReactNode;
  focusable?: boolean;
  legend?: ReactNode;
  frameRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <figure className={`rv-chart ${className ?? ""}`.trim()}>
      {legend}
      <div
        ref={frameRef}
        className="rv-chart-box"
        style={{ height }}
        role="img"
        aria-label={`${label}. ${description}`}
        tabIndex={focusable ? 0 : undefined}
        onKeyDown={onKey}
        onBlur={onLeave}
        onPointerMove={
          onPointer
            ? (e) => {
                const r = e.currentTarget.getBoundingClientRect();
                onPointer(e.clientX - r.left, e.clientY - r.top);
              }
            : undefined
        }
        onPointerLeave={onLeave}
      >
        {children}
        {tooltip ? (
          <div
            className="rv-chart-tip ds-glass"
            aria-hidden="true"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            {tooltip.content}
          </div>
        ) : null}
      </div>
      {table}
    </figure>
  );
}

/** Légende (≥ 2 séries : toujours présente). */
export function Legend({
  items,
}: {
  items: Array<{ id: string; name: string; color: string; dashed?: boolean; muted?: boolean }>;
}) {
  if (items.length < 2) return null;
  return (
    <ul className="rv-legend">
      {items.map((it) => (
        <li key={it.id} data-muted={it.muted ? "" : undefined}>
          <span
            className="rv-legend-swatch"
            data-dashed={it.dashed ? "" : undefined}
            style={{ background: it.dashed ? "transparent" : it.color, borderColor: it.color }}
            aria-hidden="true"
          />
          {it.name}
        </li>
      ))}
    </ul>
  );
}

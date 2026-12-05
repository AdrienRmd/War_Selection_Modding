"use client";
/** Cadre commun du kit graphique (refonte M2) : mesure ResizeObserver,
 *  DPR plafonné, animation d'entrée unique, navigation clavier, tooltip,
 *  légende, résumé accessible et tableau de repli. */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { useMotionOK } from "@/components/motion";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { defaultFormatter } from "./core";
import "./charts.css";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Largeur du conteneur (ResizeObserver) + DPR plafonné à 2.
 *  0 tant que non mesuré (rendu serveur, premier passage). */
export function useChartSize(fixedWidth?: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fixedWidth ?? 0);
  const [dpr, setDpr] = useState(1);
  useIsoLayoutEffect(() => {
    setDpr(Math.min(window.devicePixelRatio || 1, 2));
    if (fixedWidth) {
      setWidth(fixedWidth);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const measure = (w: number) =>
      setWidth((prev) => (Math.abs(prev - w) >= 1 ? Math.floor(w) : prev));
    measure(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure(w));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [fixedWidth]);
  return { ref, width, dpr };
}

/** Animation d'entrée : une seule fois, au premier rendu mesuré, si le
 *  mouvement est permis et que le graphique n'est pas `static`. Le CSS
 *  (@media reduced-motion, html[data-motion=off]) coupe aussi tout. */
export function useEntrance(ready: boolean, disabled?: boolean): boolean {
  const motionOK = useMotionOK();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setDone(true), 1200);
    return () => window.clearTimeout(id);
  }, [ready]);
  return ready && motionOK && !disabled && !done;
}

/** Formateur effectif : celui de l'appelant, sinon Intl de la locale. */
export function useFormatter(format?: (v: number) => string) {
  const { locale } = useI18n();
  return useMemo(() => format ?? defaultFormatter(locale), [format, locale]);
}

export function useLocale() {
  return useI18n().locale;
}

/** Navigation clavier entre `count` positions : flèches, Début/Fin, Échap.
 *  Le pointeur partage le même index actif (un seul tooltip). */
export function useActiveIndex(count: number, opts: { vertical?: boolean } = {}) {
  const [active, setActive] = useState<number | null>(null);
  const clamp = useCallback((i: number) => Math.max(0, Math.min(count - 1, i)), [count]);
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (count === 0) return;
      const next = opts.vertical ? ["ArrowDown", "ArrowRight"] : ["ArrowRight", "ArrowDown"];
      const prev = opts.vertical ? ["ArrowUp", "ArrowLeft"] : ["ArrowLeft", "ArrowUp"];
      let handled = true;
      if (next.includes(e.key)) setActive((a) => (a == null ? 0 : clamp(a + 1)));
      else if (prev.includes(e.key)) setActive((a) => (a == null ? count - 1 : clamp(a - 1)));
      else if (e.key === "Home") setActive(0);
      else if (e.key === "End") setActive(count - 1);
      else if (e.key === "Escape") {
        if (active == null) handled = false;
        setActive(null);
      } else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    [count, clamp, opts.vertical, active],
  );
  const onFocus = useCallback(() => setActive((a) => (a == null && count > 0 ? 0 : a)), [count]);
  const onBlur = useCallback(() => setActive(null), []);
  // Index borné au nombre courant de positions (données qui rétrécissent).
  const safe = active != null && active < count ? active : null;
  return { active: safe, setActive, onKeyDown, onFocus, onBlur };
}

export interface TooltipRow {
  key: string;
  color?: string;
  /** « line » pour les séries en ligne, « box » pour aires/barres. */
  keyShape?: "line" | "box" | "none";
  name: string;
  value: string;
  dim?: boolean;
}

/** Tooltip en verre (DS) : valeur en tête, nom en second, clé en trait. */
export function ChartTooltip({
  title,
  rows,
  x,
  y,
  width,
  id,
}: {
  title?: string;
  rows: TooltipRow[];
  x: number;
  y: number;
  width: number;
  id: string;
}) {
  // Bascule à gauche du point au-delà de 60 % de la largeur (jamais hors cadre).
  const flip = x > width * 0.6;
  const style: CSSProperties = {
    top: Math.max(0, y),
    ...(flip ? { right: Math.max(0, width - x + 12) } : { left: Math.max(0, x + 12) }),
  };
  return (
    <div
      className="ch-tooltip ds-glass"
      style={style}
      id={id}
      role="presentation"
      aria-hidden="true"
    >
      {title ? <div className="ch-tooltip-title ds-mono">{title}</div> : null}
      <ul className="ch-tooltip-rows">
        {rows.map((r) => (
          <li key={r.key} className={r.dim ? "is-dim" : undefined}>
            {r.keyShape !== "none" ? (
              <span
                className={`ch-key ch-key--${r.keyShape ?? "line"}`}
                style={{ background: r.color }}
                aria-hidden="true"
              />
            ) : null}
            <span className="ch-tooltip-value ds-num">{r.value}</span>
            <span className="ch-tooltip-name">{r.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Legend({
  items,
}: {
  items: Array<{
    id: string;
    name: string;
    color: string;
    shape: "line" | "box" | "dot";
    dim?: boolean;
  }>;
}) {
  const t = useT();
  return (
    <ul className="ch-legend" aria-label={t("charts.legend")}>
      {items.map((it) => (
        <li key={it.id} className={it.dim ? "is-dim" : undefined}>
          <span
            className={`ch-key ch-key--${it.shape}`}
            style={{ background: it.color }}
            aria-hidden="true"
          />
          {it.name}
        </li>
      ))}
    </ul>
  );
}

/** Tableau de repli (visuellement masqué) : équivalent textuel complet. */
export function DataTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: Array<Array<string>>;
}) {
  return (
    // Le masquage porte sur un conteneur : un <table> ignore width:1px et
    // élargirait la page (défilement horizontal en mobile).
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

/** Enveloppe commune : figure, résumé SR, zone interactive focusable
 *  (un seul arrêt de tabulation), région live, légende, tableau. */
export function ChartFrame({
  label,
  description,
  className,
  kind,
  height,
  sizeRef,
  measured,
  animate,
  interactive = true,
  keyboard,
  liveText,
  legend,
  legendPosition = "top",
  footer,
  table,
  children,
  overlay,
  style,
}: {
  label: string;
  description: string;
  className?: string;
  kind: string;
  height: number;
  sizeRef: Ref<HTMLDivElement>;
  measured: boolean;
  animate: boolean;
  interactive?: boolean;
  keyboard?: { onKeyDown: (e: KeyboardEvent) => void; onFocus: () => void; onBlur: () => void };
  liveText: string;
  legend?: ReactNode;
  legendPosition?: "top" | "bottom";
  footer?: ReactNode;
  table?: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
  style?: CSSProperties;
}) {
  const t = useT();
  const descId = useId();
  const hintId = useId();
  const classes = ["ch", `ch--${kind}`, animate ? "ch--anim" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <figure className={classes} style={style} data-chart={kind}>
      <p id={descId} className="ds-sr-only">
        {description}
      </p>
      {legendPosition === "top" ? legend : null}
      <div
        ref={sizeRef}
        className="ch-plot"
        style={{ height }}
        {...(interactive && keyboard
          ? {
              tabIndex: 0,
              role: "group",
              "aria-label": label,
              "aria-describedby": `${descId} ${hintId}`,
              onKeyDown: keyboard.onKeyDown,
              onFocus: keyboard.onFocus,
              onBlur: keyboard.onBlur,
            }
          : { role: "img", "aria-label": label, "aria-describedby": descId })}
      >
        {measured ? children : <div className="ch-placeholder" aria-hidden="true" />}
        {overlay}
        {interactive && keyboard ? (
          <span id={hintId} className="ds-sr-only">
            {t("charts.keyboardHint")}
          </span>
        ) : null}
      </div>
      {legendPosition === "bottom" ? legend : null}
      {footer}
      <div className="ds-sr-only" aria-live="polite" aria-atomic="true">
        {liveText}
      </div>
      {table}
    </figure>
  );
}

/** Texte lisible d'une ligne de tooltip (région live, lecteurs d'écran). */
export function rowsToText(title: string | undefined, rows: TooltipRow[]): string {
  return [title, ...rows.map((r) => `${r.name} ${r.value}`)].filter(Boolean).join(", ");
}

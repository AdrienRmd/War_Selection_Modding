"use client";
/** Inclinaison 3D CSS + projecteur radial qui suit le curseur (signatures
 *  NDI). Écrit des variables CSS (--ds-rx/--ds-ry en deg, --ds-mx/--ds-my en
 *  %) consommées par .ds-tilt / .ds-spotlight (app/ds/ds.css), via rAF.
 *  Désactivé si reduced-motion ou pointeur grossier (tactile) : le
 *  projecteur reste statique, aucune inclinaison. */
import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import { hasFinePointer, isMotionOK } from "./use-motion-ok";

export function usePointerVars<T extends HTMLElement>(maxTilt: number) {
  const ref = useRef<T>(null);
  useEffect(() => {
    window.__dsMotion = true;
    const el = ref.current;
    if (!el || !hasFinePointer()) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!last) return;
      const rect = el.getBoundingClientRect();
      const x = (last.clientX - rect.left) / rect.width;
      const y = (last.clientY - rect.top) / rect.height;
      el.style.setProperty("--ds-mx", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--ds-my", `${(y * 100).toFixed(1)}%`);
      if (maxTilt > 0 && isMotionOK()) {
        el.style.setProperty("--ds-rx", `${((0.5 - y) * 2 * maxTilt).toFixed(2)}deg`);
        el.style.setProperty("--ds-ry", `${((x - 0.5) * 2 * maxTilt).toFixed(2)}deg`);
      }
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      el.dataset.pointer = "";
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      delete el.dataset.pointer;
      el.style.setProperty("--ds-rx", "0deg");
      el.style.setProperty("--ds-ry", "0deg");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [maxTilt]);
  return ref;
}

export function Tilt({
  as: Tag = "div",
  max = 6,
  spotlight = true,
  className = "",
  style,
  children,
}: {
  as?: ElementType;
  /** Inclinaison maximale en degrés (0 = projecteur seul). */
  max?: number;
  spotlight?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = usePointerVars<HTMLElement>(max);
  const classes = ["ds-tilt", spotlight ? "ds-spotlight" : "", className].filter(Boolean).join(" ");
  return (
    <Tag ref={ref} className={classes} style={style}>
      {children}
    </Tag>
  );
}

/** Projecteur radial seul (cartes de données : pas d'inclinaison). */
export function Spotlight(props: Omit<Parameters<typeof Tilt>[0], "max" | "spotlight">) {
  return <Tilt {...props} max={0} spotlight />;
}

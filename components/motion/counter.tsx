"use client";
/** Compteur animé (signature NDI). SSR et reduced-motion : valeur finale
 *  directe. Animation 0 → valeur à l'entrée dans le champ, easing
 *  cubic-bezier(.2,.8,.2,1) approché. Le nom accessible porte TOUJOURS la
 *  valeur finale (les chiffres animés sont aria-hidden). Chiffres tabulaires
 *  (.ds-num) : pas de saut de largeur pendant l'animation. */
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { fixedNumberFormat } from "@/lib/intl-cache";
import { isMotionOK } from "./use-motion-ok";

/** Approximation de cubic-bezier(.2,.8,.2,1) (sortie rapide, fin douce). */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3.2);

export function Counter({
  value,
  durationMs = 1200,
  decimals = 0,
  format,
  className = "",
}: {
  value: number;
  durationMs?: number;
  decimals?: number;
  /** Formateur personnalisé (défaut : Intl.NumberFormat de la locale). */
  format?: (n: number) => string;
  className?: string;
}) {
  const { locale } = useI18n();
  // Instance Intl partagée par (locale, décimales) : jamais reconstruite
  // par rendu ni par frame d'animation (revue M8 P1).
  const nf = fixedNumberFormat(locale, decimals);
  const fmt = format ?? ((n: number) => nf.format(n));
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    window.__dsMotion = true;
    const el = ref.current;
    if (!el || !isMotionOK() || typeof IntersectionObserver === "undefined" || value === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / durationMs);
          setShown(value * easeOut(t));
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        setShown(0);
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [value, durationMs]);
  const factor = 10 ** decimals;
  return (
    <span ref={ref} className={`ds-num ${className}`.trim()}>
      <span className="ds-sr-only">{fmt(value)}</span>
      <span aria-hidden="true">{fmt(Math.round(shown * factor) / factor)}</span>
    </span>
  );
}

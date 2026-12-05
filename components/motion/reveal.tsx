"use client";
/** Révélation au défilement, décalée (signature NDI).
 *  CSS : app/ds/ds.css (.ds-reveal). Masquage initial UNIQUEMENT sous
 *  html.ds-js (posé par le script inline du layout) : sans JS, tout est
 *  visible. Garde-fou : si aucune primitive ne s'hydrate en 3 s, le layout
 *  retire ds-js (contenu jamais bloqué invisible). Reduced-motion : visible
 *  d'emblée, sans transition. */
import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import { isMotionOK } from "./use-motion-ok";

declare global {
  interface Window {
    __dsMotion?: boolean;
  }
}

export function Reveal({
  as: Tag = "div",
  index = 0,
  className = "",
  style,
  children,
  once = true,
  priority = false,
}: {
  as?: ElementType;
  /** Rang dans la séquence (décalage = index × --ds-stagger). */
  index?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  once?: boolean;
  /** Contenu au-dessus de la ligne de flottaison (hero, élément LCP) :
   *  révélé dès le SSR, sans attendre l'hydratation ni l'IntersectionObserver
   *  (sinon le LCP est retardé jusqu'au JS). Ajout M7. */
  priority?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    window.__dsMotion = true;
    const el = ref.current;
    if (!el || priority) return;
    if (!isMotionOK() || typeof IntersectionObserver === "undefined") {
      el.dataset.revealed = "";
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.dataset.revealed = "";
            if (once) io.disconnect();
          } else if (!once) {
            delete el.dataset.revealed;
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [once, priority]);
  return (
    <Tag
      ref={ref}
      className={`ds-reveal ${className}`.trim()}
      data-revealed={priority ? "" : undefined}
      style={{ ...style, "--ds-i": index } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

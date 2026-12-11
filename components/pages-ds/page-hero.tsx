/** En-tête de page M5b (Archives, Mods, Créateurs, Live, légal, contact) —
 *  design system M0 : eyebrow mono ambre, titre Geist 600, chapô en encre
 *  muted, actions optionnelles. Révélation décalée (Reveal → reduced-motion
 *  géré par components/motion). Styles : app/pages-ds.css (.pg-hero).
 *  `animated` (opt-in) : décor cartographique CSS derrière le texte
 *  (.pg-hero--animated, statique sous prefers-reduced-motion). */
import type { ReactNode } from "react";
import { Reveal } from "@/components/motion";

export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  aside,
  titleId,
  animated = false,
  variant,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** Bloc à droite du titre (desktop), sous le chapô (mobile). */
  aside?: ReactNode;
  titleId?: string;
  /** Décor animé d'arrière-plan (CSS pur, opt-in — /maps et /createurs). */
  animated?: boolean;
  /** Variante de décor (consult Claude 11/12) : classe pg-hero--<variant>,
   *  même famille animée, réglages distincts (position du halo…). */
  variant?: string;
}) {
  const className = [
    "pg-hero",
    aside && "pg-hero--aside",
    animated && "pg-hero--animated",
    variant && `pg-hero--${variant}`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <header className={className}>
      {animated ? (
        <div className="pg-hero-bg" aria-hidden="true">
          <span className="pg-hero-bg-grid" />
          <span className="pg-hero-bg-contours" />
          <span className="pg-hero-bg-glow" />
        </div>
      ) : null}
      <div className="pg-hero-main">
        <Reveal priority index={0}>
          <p className="ds-eyebrow pg-hero-eyebrow">{eyebrow}</p>
        </Reveal>
        <Reveal priority index={1}>
          <h1 className="pg-hero-title" id={titleId}>
            {title}
          </h1>
        </Reveal>
        {lead ? (
          <Reveal priority index={2}>
            <p className="pg-hero-lead">{lead}</p>
          </Reveal>
        ) : null}
        {actions ? (
          <Reveal priority index={3} className="pg-hero-actions">
            {actions}
          </Reveal>
        ) : null}
      </div>
      {aside ? (
        <Reveal priority index={2} className="pg-hero-aside">
          {aside}
        </Reveal>
      ) : null}
    </header>
  );
}

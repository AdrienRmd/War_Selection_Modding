/** En-tête de page M5b (Archives, Mods, Créateurs, Live, légal, contact) —
 *  design system M0 : eyebrow mono ambre, titre Geist 600, chapô en encre
 *  muted, actions optionnelles. Révélation décalée (Reveal → reduced-motion
 *  géré par components/motion). Styles : app/pages-ds.css (.pg-hero). */
import type { ReactNode } from "react";
import { Reveal } from "@/components/motion";

export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  aside,
  titleId,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** Bloc à droite du titre (desktop), sous le chapô (mobile). */
  aside?: ReactNode;
  titleId?: string;
}) {
  return (
    <header className={aside ? "pg-hero pg-hero--aside" : "pg-hero"}>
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

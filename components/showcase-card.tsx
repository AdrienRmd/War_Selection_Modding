/* Carte « vitrine » (famille .pg-showcase-*, mission m-cartes 11/12/2026) —
 * partagée par la vitrine « À la une » (page serveur /maps) et la liste de la
 * collection (CollectedMaps, client). Module SANS "use client" et sans hook :
 * importable des deux côtés (leçon RSC 85ae695 — aucune fonction d'un module
 * client n'est appelée par une page serveur).
 *
 * Structure (HTML valide, jamais de bouton dans un lien) :
 *   <article.pg-showcase-card>
 *     <a.pg-showcase-link>  (div) couverture + eyebrow + titre + résumé + CTA
 *     <div.pg-showcase-foot> actions hors du lien (vote, code, admin)
 * Nom accessible du lien = titre + CTA (aria-labelledby) : concis, et le
 * texte visible reste contenu dans le nom (WCAG 2.5.3). */
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import Link from "@/components/site-link";

export interface ShowcaseCardProps {
  /** Base d'identifiants unique dans la page (ids titre/CTA). */
  idBase: string;
  href: string;
  /** Couverture : contenu de la zone image (img ou repli). */
  art: ReactNode;
  /** Repli sans image (style atténué, centré). */
  artEmpty?: boolean;
  /** Image affichée entière (minimaps) plutôt que recadrée. */
  artContain?: boolean;
  /** Pastilles posées sur la couverture (état de test, type d'aperçu). */
  badges?: ReactNode;
  eyebrow: ReactNode;
  title: ReactNode;
  /** Niveau de titre : h3 dans une liste titrée, strong dans la vitrine. */
  titleAs?: "strong" | "h3";
  summary?: ReactNode;
  /** Ligne discrète sous le résumé (auteur, joueurs…). */
  meta?: ReactNode;
  cta: ReactNode;
  /** Actions hors du lien (vote, code de partage, lien admin). */
  footer?: ReactNode;
  className?: string;
}

export function ShowcaseCard({
  idBase,
  href,
  art,
  artEmpty = false,
  artContain = false,
  badges,
  eyebrow,
  title,
  titleAs = "strong",
  summary,
  meta,
  cta,
  footer,
  className,
}: ShowcaseCardProps) {
  const titleId = `${idBase}-title`;
  const ctaId = `${idBase}-cta`;
  const TitleTag = titleAs;
  const artClass = [
    "pg-showcase-art",
    artEmpty ? "pg-showcase-art--empty" : "",
    artContain ? "pg-showcase-art--contain" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article className={["pg-showcase-card", className ?? ""].filter(Boolean).join(" ")}>
      <Link className="pg-showcase-link" href={href} aria-labelledby={`${titleId} ${ctaId}`}>
        <div className={artClass}>
          {art}
          {badges}
        </div>
        <div className="pg-showcase-body">
          <small className="ds-eyebrow">{eyebrow}</small>
          <TitleTag className="pg-showcase-title" id={titleId}>
            {title}
          </TitleTag>
          {summary ? <span className="pg-showcase-summary">{summary}</span> : null}
          {meta ? <span className="pg-showcase-meta">{meta}</span> : null}
          <em className="pg-showcase-cta" id={ctaId}>
            {cta}
            <ArrowRight size={15} aria-hidden="true" />
          </em>
        </div>
      </Link>
      {footer ? <div className="pg-showcase-foot">{footer}</div> : null}
    </article>
  );
}

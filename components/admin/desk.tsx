"use client";
/** Briques de mise en page du poste de modération /admin (refonte
 *  présentation, 09/12/2026) : en-tête illustré, en-tête de section par
 *  flux, miniature cadrée (ratio fixe + object-fit, repli insigne) et état
 *  vide. Présentation uniquement : aucune donnée, aucun appel réseau. */
import type { ReactNode } from "react";
import Link from "@/components/site-link";
import { ArrowUpRight } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { DeskHeroArt, FlowInsignia, type FlowKind } from "./desk-art";

export type { FlowKind } from "./desk-art";

export function DeskHeader({ variant = "desk" }: { variant?: "desk" | "ingest" }) {
  const t = useT();
  const ingest = variant === "ingest";
  return (
    <header className="adm-hero ds-card" data-variant={variant}>
      <div className="adm-hero-copy">
        <p className="ds-eyebrow adm-hero-eyebrow">
          <span className="adm-live-dot" aria-hidden="true" />
          {ingest ? t("admin.ingest.eyebrow") : t("admin.desk.eyebrow")}
        </p>
        <h1 className="adm-hero-title">{ingest ? t("admin.ingest.title") : t("admin.desk.title")}</h1>
        <p className="adm-hero-intro">{ingest ? t("admin.ingest.intro") : t("admin.desk.intro")}</p>
        <div className="adm-hero-links">
          {ingest ? (
            <Link className="adm-hero-link" href="/admin">
              {t("admin.desk.backToDesk")} <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link className="adm-hero-link" href="/admin/ingest">
                {t("admin.desk.ingestLink")} <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <span className="adm-hero-legend">
                <span className="adm-pending-dot" aria-hidden="true" />
                {t("admin.desk.pendingLegend")}
              </span>
            </>
          )}
        </div>
      </div>
      <DeskHeroArt />
    </header>
  );
}

type SectionId = "maps" | "captures" | "curation" | "mods" | "replays" | "creators" | "feedback" | "announcements";

export function DeskSection({
  id,
  kind,
  children,
}: {
  id: SectionId;
  kind: FlowKind;
  children: ReactNode;
}) {
  const t = useT();
  const titleId = `adm-section-${id}`;
  return (
    <section className="adm-section" data-kind={kind} aria-labelledby={titleId}>
      <header className="adm-section-head">
        <FlowInsignia kind={kind} size={44} className="adm-section-badge" />
        <div>
          <h2 id={titleId} className="adm-section-title">
            {t(`admin.desk.sections.${id}.title` as CatalogKey)}
          </h2>
          <p className="adm-section-hint">{t(`admin.desk.sections.${id}.hint` as CatalogKey)}</p>
        </div>
      </header>
      <div className="adm-section-body">{children}</div>
    </section>
  );
}

/** Miniature cadrée (ratio fixe, object-fit) ; sans image → plaque avec
 *  l'insigne du flux et un libellé court (code, mode…). */
export function DeskThumb({
  kind,
  src,
  alt = "",
  label,
  shape = "wide",
  href,
}: {
  kind: FlowKind;
  src?: string | null;
  alt?: string;
  label?: ReactNode;
  shape?: "wide" | "square";
  href?: string;
}) {
  const t = useT();
  const body = src ? (
    <img src={src} alt={alt} loading="lazy" decoding="async" />
  ) : (
    <span className="adm-thumb-empty">
      <FlowInsignia kind={kind} size={shape === "square" ? 34 : 40} />
      <span className="adm-thumb-label">
        {label ?? (kind === "creator" ? t("admin.desk.thumb.noPhoto") : t("admin.desk.thumb.noCover"))}
      </span>
    </span>
  );
  const cls = `adm-thumb adm-tone-${kind}`;
  return href && src ? (
    <a className={cls} data-shape={shape} href={href} target="_blank" rel="noreferrer" title={t("admin.desk.thumb.open")}>
      {body}
    </a>
  ) : (
    <div className={cls} data-shape={shape}>
      {body}
    </div>
  );
}

export function DeskEmpty({ kind, title, text }: { kind: FlowKind; title: ReactNode; text?: ReactNode }) {
  return (
    <div className="adm-empty" data-kind={kind}>
      <FlowInsignia kind={kind} size={88} />
      <div>
        <p className="adm-empty-title">{title}</p>
        {text ? <p className="adm-empty-text">{text}</p> : null}
      </div>
    </div>
  );
}

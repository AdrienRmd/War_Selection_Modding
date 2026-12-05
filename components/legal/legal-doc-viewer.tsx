"use client";
/** Documents légaux (/legal, /privacy, /terms) — refonte M5b : design
 *  system M0, sommaire « Sur cette page » + navigation entre documents
 *  (colonne collante en desktop, en tête en mobile). Textes : lib/legal
 *  (fr/en/zh, inchangés). Styles : app/pages-ds.css (.pg-legal*). */
import Link from "@/components/site-link";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { legalDocs, type LegalDocKey } from "@/lib/legal";

const docOrder: LegalDocKey[] = ["legal", "privacy", "terms"];

export function LegalDocViewer({ docKey }: { docKey: LegalDocKey }) {
  const { locale } = useI18n();
  const t = useT();
  const doc = legalDocs[docKey][locale];
  const sectionId = (index: number) => `${docKey}-s${index + 1}`;
  return (
    <div className="pg-legal">
      <article className="pg-legal-body">
        <header className="pg-hero">
          <div className="pg-hero-main">
            <Reveal index={0}>
              <p className="ds-eyebrow pg-hero-eyebrow">{t("pages.legal.eyebrow")}</p>
            </Reveal>
            <Reveal index={1}>
              <h1 className="pg-hero-title">{doc.title}</h1>
            </Reveal>
            <Reveal index={2}>
              <p className="pg-legal-updated">
                <time dateTime={doc.updated}>{t("pages.legal.updated", { date: doc.updated })}</time>
              </p>
              {doc.intro ? <p className="pg-hero-lead">{doc.intro}</p> : null}
            </Reveal>
          </div>
        </header>
        {doc.sections.map((section, i) => (
          <section
            key={section.heading}
            id={sectionId(i)}
            className="pg-legal-section"
            aria-labelledby={`${sectionId(i)}-h`}
          >
            <h2 id={`${sectionId(i)}-h`}>{section.heading}</h2>
            {section.paragraphs.map((paragraph, index) => (
              // Index-suffixed key: legal texts may contain verbatim repeated
              // paragraphs, which would collide under key={paragraph} alone.
              <p key={`${paragraph}-${index}`}>{paragraph}</p>
            ))}
          </section>
        ))}
      </article>
      <aside className="pg-legal-aside">
        <nav className="pg-legal-nav" aria-label={t("pages.legal.related")}>
          <p className="ds-eyebrow pg-legal-nav-title">{t("pages.legal.related")}</p>
          {docOrder.map((key) => (
            <Link key={key} href={`/${key}`} aria-current={key === docKey ? "page" : undefined}>
              {legalDocs[key][locale].title}
            </Link>
          ))}
        </nav>
        {doc.sections.length > 1 ? (
          <nav className="pg-legal-nav pg-legal-toc" aria-label={t("pages.legal.contents")}>
            <p className="ds-eyebrow pg-legal-nav-title">{t("pages.legal.contents")}</p>
            {doc.sections.map((section, i) => (
              <a key={section.heading} href={`#${sectionId(i)}`}>
                {section.heading}
              </a>
            ))}
          </nav>
        ) : null}
      </aside>
    </div>
  );
}

import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal, Tilt } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import SiteLink from "@/components/site-link";
import type { Metadata } from "next";
import { GitBranch, Mail, Scale } from "lucide-react";
import { pageMetadata } from "@/lib/page-metadata";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("contact");
}

/** Page /contact — « Nous contacter » (décision 08/11 : le lien footer
 *  ouvre une page développeurs au lieu d'un mailto brut). Cohérence
 *  /legal : l'e-mail publié (114936306+AdrienRmd@users.noreply.github.com) est celui des
 *  mentions légales ; GitHub AdrienRmd déjà référencé (mod-workbench),
 *  AustinLiu5567 déjà référencé (footer). Avatars initiales, pas de photo.
 *  Refonte M5b : shell du site (absent auparavant), design system M0. */
const DEVELOPERS = [
  {
    initial: "RA",
    name: "Adrien Remond",
    github: { label: "github.com/AdrienRmd", href: "https://github.com/AdrienRmd" },
    email: "114936306+AdrienRmd@users.noreply.github.com",
  },
  {
    initial: "A",
    name: "Austin",
    github: { label: "github.com/AustinLiu5567", href: "https://github.com/AustinLiu5567" },
  },
] as const;

export default function ContactPage() {
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.contact.eyebrow" />}
          title={<Tk k="pages.contact.title" />}
          lead={<Tk k="pages.contact.lead" />}
        />
        <section aria-labelledby="pg-contact-devs">
          <h2 id="pg-contact-devs" className="pg-section-title">
            <Tk k="pages.contact.developers" />
          </h2>
          <ul className="pg-grid pg-grid--wide">
            {DEVELOPERS.map((dev, i) => (
              <Reveal as="li" index={i} key={dev.name}>
                <Tilt max={4} className="pg-card pg-dev-card">
                  <span className="pg-avatar" aria-hidden="true">
                    {dev.initial}
                  </span>
                  <div className="pg-dev-body">
                    <p className="pg-dev-name">{dev.name}</p>
                    <p className="pg-meta">
                      <Tk k="pages.contact.developer" />
                    </p>
                    <p className="pg-dev-links">
                      <a className="pg-link" href={dev.github.href} target="_blank" rel="noopener noreferrer">
                        <GitBranch size={15} aria-hidden="true" />
                        {dev.github.label}
                      </a>
                      {"email" in dev ? (
                        <a className="pg-link" href={`mailto:${dev.email}`}>
                          <Mail size={15} aria-hidden="true" />
                          {dev.email}
                        </a>
                      ) : null}
                    </p>
                  </div>
                </Tilt>
              </Reveal>
            ))}
          </ul>
        </section>
        <Reveal index={2}>
          <p className="pg-notice">
            <Scale size={18} aria-hidden="true" />
            <span>
              <Tk k="pages.contact.legal" />{" "}
              <SiteLink className="pg-link" href="/legal">
                <Tk k="pages.contact.legalLink" />
              </SiteLink>
            </span>
          </p>
        </Reveal>
      </main>
      <AtlasFooter />
    </>
  );
}

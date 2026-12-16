import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal, Tilt } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import SiteLink from "@/components/site-link";
import type { Metadata } from "next";
import { MessageSquare, Scale } from "lucide-react";
import { pageMetadata } from "@/lib/page-metadata";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("contact");
}

/** Page /contact — « Nous contacter ». Demande RGPD du 16/12/2026 : aucune
 *  donnée nominative (nom, e-mail, pseudo, lien GitHub) — l'éditeur est
 *  « l'équipe WS ATLAS » et le seul canal de contact est le formulaire du
 *  site (/feedback : messages privés, suivi par référence, réponse admin).
 *  Refonte M5b : shell du site, design system M0. */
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
            <Tk k="pages.contact.team" />
          </h2>
          <ul className="pg-grid pg-grid--wide">
            <Reveal as="li" index={0}>
              <Tilt max={4} className="pg-card pg-dev-card">
                <span className="pg-avatar" aria-hidden="true">
                  WS
                </span>
                <div className="pg-dev-body">
                  <p className="pg-dev-name">
                    <Tk k="pages.contact.teamName" />
                  </p>
                  <p className="pg-meta">
                    <Tk k="pages.contact.teamRole" />
                  </p>
                  <p className="pg-dev-links">
                    <SiteLink className="pg-link" href="/feedback">
                      <MessageSquare size={15} aria-hidden="true" />
                      <Tk k="pages.contact.feedbackLink" />
                    </SiteLink>
                  </p>
                </div>
              </Tilt>
            </Reveal>
          </ul>
        </section>
        <Reveal index={1}>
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

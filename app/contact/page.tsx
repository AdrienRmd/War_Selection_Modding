import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal, Tilt } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import SiteLink from "@/components/site-link";
import type { Metadata } from "next";
import { Heart, MessageSquare, Scale } from "lucide-react";
import { pageMetadata } from "@/lib/page-metadata";
import type { CatalogKey } from "@/lib/i18n/catalog";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("contact");
}

/** Page /contact — « Nous contacter ». Demande RGPD du 16/12/2026 : aucune
 *  donnée nominative réelle (nom, e-mail, lien GitHub) ; seul canal de
 *  contact = formulaire du site (/feedback : messages privés, suivi par
 *  référence, réponse admin). Refonte M5b : shell du site, design system M0.
 *  16/12/2026 (demande d'Adrien) : l'éditeur est présenté sous son pseudo
 *  JSuisMort avec sa PP Discord, suivi des contributeurs (pseudos publics).
 *  La PP est un asset figé public/team/jsuismort.webp (128 px) tiré de
 *  l'avatar du compte, lui-même importé de Discord (R2 avatars/<userId>/avatar) :
 *  aucune URL CDN Discord expirable, aucune requête au rendu. Si la PP change,
 *  réexporter le fichier (cf. rapport dev-frontend ui-v4 du 16/12/2026).
 *  17/12/2026 (m12-ui) : note d'Austin retirée (clé pages.contact.austinNote
 *  supprimée des 3 locales) ; MaxFr présenté avec sa PP Discord, même patron :
 *  asset figé public/team/maxyfr.webp (128 px, -strip, qualité 85) exporté du
 *  PNG 256 px de l'avatar Discord — aucune URL CDN, aucune requête au rendu.
 *  Si sa PP change, réexporter le fichier (même commande convert).
 *  17/12/2026 (m18-merci) : « grand merci » d'Adrien (sa voix, texte exact
 *  validé) en bloc dédié sous la liste des contributeurs, signé de son pseudo
 *  éditeur (clé pages.contact.thanksNote, 3 locales). */
/** Pseudo de l'éditeur (nom propre, identique dans toutes les locales). */
const EDITOR_NAME = "JSuisMort";

/** Contributeurs (pseudos publics). `avatar` : asset figé public/team/*.webp
 *  (128 px) ; sinon avatar initiales au style de la charte. */
const CONTRIBUTORS: ReadonlyArray<{
  name: string;
  initials: string;
  avatar?: string;
  role: CatalogKey;
  note?: CatalogKey;
}> = [
  {
    name: "Austin",
    initials: "A",
    role: "pages.contact.austinRole",
  },
  {
    name: "MaxFr",
    initials: "MF",
    avatar: "/team/maxyfr.webp",
    role: "pages.contact.maxfrRole",
    note: "pages.contact.maxfrNote",
  },
];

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
                {/* Nom affiché juste à côté : image décorative (alt vide). */}
                <img
                  className="pg-avatar"
                  src="/team/jsuismort.webp"
                  alt=""
                  width={64}
                  height={64}
                  decoding="async"
                />
                <div className="pg-dev-body">
                  <p className="pg-dev-name">{EDITOR_NAME}</p>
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
        <section className="pg-contact-contributors" aria-labelledby="pg-contact-contributors">
          <h2 id="pg-contact-contributors" className="pg-section-title">
            <Tk k="pages.contact.contributors" />
          </h2>
          <ul className="pg-grid pg-grid--wide">
            {CONTRIBUTORS.map((c, i) => (
              <Reveal as="li" index={i + 1} key={c.name}>
                <Tilt max={4} className="pg-card pg-dev-card">
                  {c.avatar ? (
                    /* Nom affiché juste à côté : image décorative (alt vide). */
                    <img
                      className="pg-avatar"
                      src={c.avatar}
                      alt=""
                      width={64}
                      height={64}
                      decoding="async"
                    />
                  ) : (
                    <span className="pg-avatar" aria-hidden="true">
                      {c.initials}
                    </span>
                  )}
                  <div className="pg-dev-body">
                    <p className="pg-dev-name">{c.name}</p>
                    <p className="pg-meta">
                      <Tk k={c.role} />
                    </p>
                    {c.note ? (
                      <p className="pg-dev-note">
                        <Tk k={c.note} />
                      </p>
                    ) : null}
                  </div>
                </Tilt>
              </Reveal>
            ))}
          </ul>
          <Reveal index={CONTRIBUTORS.length + 1}>
            <figure className="pg-card pg-contact-thanks">
              <Heart size={18} aria-hidden="true" />
              <blockquote className="pg-dev-note">
                <p>
                  <Tk k="pages.contact.thanksNote" />
                </p>
              </blockquote>
              <figcaption className="pg-meta">— {EDITOR_NAME}</figcaption>
            </figure>
          </Reveal>
        </section>
        <Reveal index={CONTRIBUTORS.length + 2}>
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

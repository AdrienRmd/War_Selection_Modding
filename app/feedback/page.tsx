import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { FeedbackForm } from "@/components/feedback-form";
import { FeedbackTrack } from "@/components/feedback-track";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("feedback");
}

/** Page /feedback (migration 0027) — entrée « pied de page » du feedback
 *  visiteur : même formulaire que le widget flottant (toutes pages), plus
 *  le suivi par référence. Aucun compte requis (nom libre). */
export default function FeedbackPage() {
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="feedback.page.eyebrow" />}
          title={<Tk k="feedback.page.title" />}
          lead={<Tk k="feedback.page.lead" />}
        />
        <section aria-labelledby="pg-feedback-form">
          <h2 id="pg-feedback-form" className="pg-section-title ds-sr-only">
            <Tk k="feedback.page.title" />
          </h2>
          <Reveal index={0} className="feedback-page-form">
            <FeedbackForm />
          </Reveal>
        </section>
        <section aria-labelledby="pg-feedback-track">
          <h2 id="pg-feedback-track" className="pg-section-title">
            <Tk k="feedback.page.trackTitle" />
          </h2>
          <Reveal index={1}>
            <FeedbackTrack />
          </Reveal>
        </section>
      </main>
      <AtlasFooter />
    </>
  );
}

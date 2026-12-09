import Link from "@/components/site-link";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import type { CSSProperties } from "react";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { ArrowRight } from "lucide-react";
import { CollectedMaps } from "@/components/collected-maps";
import { InstallGuide } from "@/components/install-guide";
import { CommunityMaps } from "@/components/community-maps";
import { collectedMaps } from "@/lib/collection-server";
import { identity } from "@/lib/atlas-server";
import type { CollectedMap } from "@/lib/collection";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("maps");
}
export default async function Maps() {
  const viewer = await identity();
  let items: CollectedMap[] | null = null;
  try {
    items = await collectedMaps();
  } catch {
    items = null;
  }
  const content =
    items === null ? (
      <p className="notice error">
        <Tk k="pages.archives.unavailable" />
      </p>
    ) : (
      <CollectedMaps items={items} admin={viewer.admin} />
    );
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.archives.eyebrow" />}
          title={<Tk k="pages.archives.title" />}
          lead={<Tk k="pages.archives.lead" />}
        />
        <InstallGuide page="maps" />
        <Reveal index={1}>
          <section
            className="pg-featured"
            aria-labelledby="pg-featured-title"
            style={{ "--pg-featured-art": 'url("/stalingrad-map.webp")' } as CSSProperties}
          >
            <div className="pg-featured-text">
              <p className="ds-eyebrow">
                <Tk k="pages.archives.featuredEyebrow" />
              </p>
              <h2 id="pg-featured-title">
                <Tk k="pages.archives.featuredTitle" />
              </h2>
              <p>
                <Tk k="pages.archives.featuredText" />
              </p>
            </div>
            <Link className="pg-btn pg-btn--primary" href="/maps/stalingrad">
              <Tk k="pages.archives.featuredCta" />
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
        </Reveal>
        {content}
        <CommunityMaps signedIn={!!viewer.user} />
      </main>
      <AtlasFooter />
    </>
  );
}

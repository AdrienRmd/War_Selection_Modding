import Link from "@/components/site-link";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { ArrowRight, Map as MapIcon, Puzzle } from "lucide-react";
import { CollectedMaps } from "@/components/collected-maps";
import { InstallGuide } from "@/components/install-guide";
import { CommunityMaps } from "@/components/community-maps";
import { collectedMaps } from "@/lib/collection-server";
import { parseCollectionSort } from "@/lib/collection";
import { featuredShowcase } from "@/lib/featured-items";
import { voteSummary, withVotes } from "@/lib/votes";
import { identity } from "@/lib/atlas-server";
import { translate } from "@/lib/i18n";
import { pickContent } from "@/lib/bilingual";
import type { Locale } from "@/lib/i18n";
import type { CollectedMap } from "@/lib/collection";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("maps");
}
export default async function Maps({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Tri partageable (?sort=likes…) : validé côté serveur, servi dans le HTML
  // (SSR cohérent — le premier rendu EST le tri demandé, aucun décalage).
  const sp = (await searchParams) ?? {};
  const initialSort = parseCollectionSort(Array.isArray(sp.sort) ? sp.sort[0] : sp.sort);
  const viewer = await identity();
  let items: Array<CollectedMap & { votes?: number; voted?: boolean }> | null = null;
  try {
    const seeds = await collectedMaps();
    // Mission likes (12/12/2026) : compteurs + état du lecteur en UN agrégat
    // (2 requêtes, tolérant aux pannes) — servis dans le HTML (SSR, aucun
    // décalage au chargement du compteur).
    items = withVotes(
      seeds,
      await voteSummary("map", viewer.user?.userId ?? null, seeds.map((m) => m.id)),
    );
  } catch {
    items = null;
  }
  const content =
    items === null ? (
      <p className="notice error">
        <Tk k="pages.archives.unavailable" />
      </p>
    ) : (
      <CollectedMaps
        items={items}
        admin={viewer.admin}
        signedIn={!!viewer.user}
        initialSort={initialSort}
      />
    );
  // Vitrine « À la une » (0026, mission 12/12/2026) : remplace l'ancien bloc
  // éditorial Stalingrad — items mis en avant par l'admin (cartes ET mods),
  // ordre des rangs, repli propre (section absente si aucun item). La vitrine
  // ne dépend plus de lib/featured-server (page /maps/stalingrad archivée).
  const showcase = await featuredShowcase();
  const loc = (await requestLocale()) as Locale;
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
        {showcase.length ? (
          <Reveal index={1}>
            <section className="pg-showcase" aria-labelledby="pg-showcase-title">
              <div className="pg-showcase-head">
                <p className="ds-eyebrow">
                  <Tk k="pages.archives.showcaseEyebrow" />
                </p>
                <h2 id="pg-showcase-title">
                  <Tk k="pages.archives.showcaseTitle" />
                </h2>
              </div>
              <ul className="pg-showcase-grid">
                {showcase.map((item) => {
                  const title =
                    pickContent(item.title, item.titleEn ?? undefined, loc) ??
                    translate(item.title, loc);
                  const summary =
                    pickContent(item.summary, item.summaryEn ?? undefined, loc) ??
                    translate(item.summary, loc);
                  return (
                    <li key={`${item.kind}-${item.id}`}>
                      <Link
                        className="pg-showcase-card"
                        href={item.kind === "map" ? `/maps/${item.id}` : `/mods/${item.id}`}
                      >
                        {item.kind === "map" && item.hasCover ? (
                          <span className="pg-showcase-art">
                            {/* Couverture décorative : le titre vit dans le
                                corps de la carte (anti-CLS : ratio fixe). */}
                            <img
                              src={`/api/atlas/files/${item.id}?type=cover`}
                              alt=""
                              loading="lazy"
                              width={640}
                              height={360}
                            />
                          </span>
                        ) : (
                          <span className="pg-showcase-art pg-showcase-art--empty" aria-hidden="true">
                            {item.kind === "map" ? <MapIcon size={30} /> : <Puzzle size={30} />}
                          </span>
                        )}
                        <span className="pg-showcase-body">
                          <small className="ds-eyebrow">
                            <Tk
                              k={
                                item.kind === "map"
                                  ? "pages.archives.showcaseMapKind"
                                  : "pages.archives.showcaseModKind"
                              }
                            />
                          </small>
                          <strong>{title}</strong>
                          {summary ? <span>{summary}</span> : null}
                          <em className="pg-showcase-cta">
                            <Tk k="pages.archives.showcaseCta" />
                            <ArrowRight size={15} aria-hidden="true" />
                          </em>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </Reveal>
        ) : null}
        {content}
        <CommunityMaps signedIn={!!viewer.user} />
      </main>
      <AtlasFooter />
    </>
  );
}

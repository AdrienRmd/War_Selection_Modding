import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerTk } from "@/components/pages-ds/hero-shimmer-t";
import { BadgeCheck, Map as MapIcon, Puzzle } from "lucide-react";
import { CollectedMaps } from "@/components/collected-maps";
import { ShowcaseCard } from "@/components/showcase-card";
import { VoteButton } from "@/components/vote-button";
import { InstallGuide } from "@/components/install-guide";
import { CommunityMaps, type CommunityMapsPage } from "@/components/community-maps";
import { parseCommunityFilters } from "@/lib/community-maps-view";
import { collectedMaps } from "@/lib/collection-server";
import { COLLECTED_MAPS_PUBLIC } from "@/lib/catalog-exposure";
import { parseCollectionSort } from "@/lib/collection";
import { featuredShowcase } from "@/lib/featured-items";
import { voteSummary, withVotes, type VoteSummary } from "@/lib/votes";
import { approvedMaps, identity } from "@/lib/atlas-server";
import { translate } from "@/lib/i18n";
import { pickContent } from "@/lib/bilingual";
import type { Locale } from "@/lib/i18n";
import type { CollectedMap } from "@/lib/collection";
import "../pages-ds.css";
import "../maps.css";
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
  // Soumissions des joueurs juste après la vitrine « À la une » (m26, 17/12) :
  // première page lue ici et servie dans le HTML (crawlable, aucun saut au
  // chargement) ; filtres de l'URL (?q/cat/test/players/order) appliqués dès
  // le premier rendu. Panne → null : le composant retombe sur le fetch client.
  const communityFilters = parseCommunityFilters(sp);
  // Lectures indépendantes lancées EN PARALLÈLE (revue R1, 12/12/2026) :
  // soumissions, archive (+ likes) et vitrine. Chaque branche garde son repli
  // propre (soumissions/archive → null) ; la vitrine propage son erreur comme
  // avant. Ordre d'affichage inchangé (fixé par le JSX plus bas).
  const loadCommunity = async (): Promise<CommunityMapsPage | null> => {
    try {
      return (await approvedMaps(0, viewer.user?.userId ?? null)) as CommunityMapsPage;
    } catch {
      return null;
    }
  };
  const loadCollected = async (): Promise<Array<
    CollectedMap & { votes?: number; voted?: boolean }
  > | null> => {
    try {
      const seeds = await collectedMaps();
      // Mission likes (12/12/2026) : compteurs + état du lecteur en UN agrégat
      // (2 requêtes, tolérant aux pannes) — servis dans le HTML (SSR, aucun
      // décalage au chargement du compteur).
      return withVotes(
        seeds,
        await voteSummary("map", viewer.user?.userId ?? null, seeds.map((m) => m.id)),
      );
    } catch {
      return null;
    }
  };
  const [community, items, showcase] = await Promise.all([
    loadCommunity(),
    // Archive crawlée retirée du site (16/12/2026, lib/catalog-exposure.ts) :
    // ni lecture, ni section — seules les cartes communautaires restent.
    COLLECTED_MAPS_PUBLIC ? loadCollected() : Promise.resolve(null),
    // Vitrine « À la une » (0026, mission 12/12/2026) : remplace l'ancien bloc
    // éditorial Stalingrad — items mis en avant par l'admin (cartes ET mods),
    // ordre des rangs, repli propre (section absente si aucun item). La vitrine
    // ne dépend plus de lib/featured-server (page /maps/stalingrad archivée).
    featuredShowcase(),
  ]);
  const content = !COLLECTED_MAPS_PUBLIC ? null : items === null ? (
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
  // Likes de la vitrine (mission m-cartes 11/12/2026) : compteurs + état du
  // lecteur servis dans le HTML (SSR), un agrégat PAR TYPE (cartes / mods,
  // au plus 2 requêtes chacun). voteSummary est déjà tolérant aux pannes ;
  // le try/catch garde la vitrine rendue quoi qu'il arrive (repli 0 / non
  // voté).
  const emptySummary = (): VoteSummary => ({ counts: new Map(), voted: new Set() });
  let showcaseVotes = { map: emptySummary(), mod: emptySummary() };
  if (showcase.length) {
    try {
      const viewerId = viewer.user?.userId ?? null;
      const idsOf = (kind: "map" | "mod") =>
        showcase.filter((s) => s.kind === kind).map((s) => s.id);
      const [map, mod] = await Promise.all([
        voteSummary("map", viewerId, idsOf("map")),
        voteSummary("mod", viewerId, idsOf("mod")),
      ]);
      showcaseVotes = { map, mod };
    } catch {
      /* repli : compteurs à 0, non voté — la vitrine reste servie */
    }
  }
  const loc = (await requestLocale()) as Locale;
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page pg-maps">
        {/* m16b-visuals (17/12/2026) : titre à balayage ajouté — famille
            complète (décor + titre), alignée sur /createurs. */}
        <PageHero
          animated
          eyebrow={<Tk k="pages.archives.eyebrow" />}
          title={<HeroShimmerTk k="pages.archives.title" />}
          lead={<Tk k="pages.archives.lead" />}
        />
        {/* Ordre (m26-mapsordre, 17/12/2026 — demande Adrien) : vitrine
            « À la une » (sélection de l'équipe) d'abord, puis les
            soumissions des joueurs, le guide d'installation et l'archive. */}
        {showcase.length ? (
          <Reveal index={1}>
            <section className="pg-showcase" aria-labelledby="pg-showcase-title">
              {/* Dictées 20:16-20:17 (11/12) : emblème « phare » en tête de
                  vitrine + décor animé discret derrière le texte mis en
                  avant — même vocabulaire « relevé cartographique » que le
                  hero animé (grille/ha, halo ambre), statique sans motion. */}
              <div className="pg-showcase-head">
                <span className="pg-showcase-bg" aria-hidden="true">
                  <span className="pg-showcase-bg-grid" />
                  <span className="pg-showcase-bg-glow" />
                </span>
                <img
                  className="pg-showcase-emblem"
                  src="/atlas-emblem-96.png"
                  alt=""
                  width={44}
                  height={44}
                  loading="lazy"
                />
                <div className="pg-showcase-head-text">
                  <p className="ds-eyebrow">
                    <Tk k="pages.archives.showcaseEyebrow" />
                  </p>
                  <h2 id="pg-showcase-title">
                    <Tk k="pages.archives.showcaseTitle" />
                  </h2>
                </div>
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
                      <ShowcaseCard
                        idBase={`showcase-${item.kind}-${item.id}`}
                        href={item.kind === "map" ? `/maps/${item.id}` : `/mods/${item.id}`}
                        artEmpty={!(item.kind === "map" && item.hasCover)}
                        art={
                          item.kind === "map" && item.hasCover ? (
                            /* Couverture décorative : le titre vit dans le
                               corps de la carte (anti-CLS : ratio fixe). */
                            <img
                              src={`/api/atlas/files/${item.id}?type=cover`}
                              alt=""
                              loading="lazy"
                              width={640}
                              height={360}
                            />
                          ) : item.kind === "map" ? (
                            <MapIcon size={30} aria-hidden="true" />
                          ) : (
                            <Puzzle size={30} aria-hidden="true" />
                          )
                        }
                        eyebrow={
                          <Tk
                            k={
                              item.kind === "map"
                                ? "pages.archives.showcaseMapKind"
                                : "pages.archives.showcaseModKind"
                            }
                          />
                        }
                        title={title}
                        summary={summary || null}
                        meta={
                          /* Créateur : même rendu que la liste
                             (.map-card-author + verified-chip,
                             components/community-maps.tsx). */
                          item.author ? (
                            <span className="map-card-author">
                              {item.author}
                              {item.authorVerified ? (
                                <em
                                  className="verified-chip"
                                  title={translate("创作者已验证：署名与账号一致。", loc)}
                                >
                                  <BadgeCheck size={13} /> {translate("创作者已验证", loc)}
                                </em>
                              ) : null}
                            </span>
                          ) : null
                        }
                        cta={<Tk k="pages.archives.showcaseCta" />}
                        footer={
                          /* Like HORS du lien (jamais de bouton imbriqué) ;
                             anonyme → lien /signin, propre contenu → 403
                             géré par le bouton. */
                          <VoteButton
                            type={item.kind}
                            id={item.id}
                            count={showcaseVotes[item.kind].counts.get(item.id) ?? 0}
                            voted={showcaseVotes[item.kind].voted.has(item.id)}
                            signedIn={!!viewer.user}
                            name={title}
                            returnTo="/maps"
                          />
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          </Reveal>
        ) : null}
        <CommunityMaps
          signedIn={!!viewer.user}
          initial={community}
          initialFilters={communityFilters}
        />
        <InstallGuide page="maps" />
        {content}
      </main>
      <AtlasFooter />
    </>
  );
}

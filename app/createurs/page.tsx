import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal, Tilt } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { LocalizedImage } from "@/components/localized-media";
import Link from "@/components/site-link";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { identity } from "@/lib/atlas-server";
import {
  listPublishedCreators,
  orderCreatorCards,
  CREATOR_PLATFORMS,
  type CreatorCard,
} from "@/lib/creators-server";
import { VoteButton } from "@/components/vote-button";
import { ArrowUpRight, LogIn, Star, Users } from "lucide-react";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("creators");
}

function initials(name: string) {
  const clean = name.trim();
  return clean ? clean.slice(0, 2).toUpperCase() : "?";
}

/** Badge réseau d'une carte créateur (libellé localisé de la plateforme). */
function CreatorLinks({ links, label }: { links: CreatorCard["links"]; label: string }) {
  if (!links.length) return null;
  return (
    <ul className="pg-chips" aria-label={label}>
      {links.map((link) => (
        <li key={link.platform}>
          <a
            className="pg-chip"
            href={link.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {CREATOR_PLATFORMS[link.platform]?.label ?? link.platform}
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Carte d'annuaire : identité (lien profil), bio, réseaux, compteurs et
 *  vote. Le bouton de vote est HORS du lien profil (pas d'interactif
 *  imbriqué). */
function CreatorCardView({
  c,
  i,
  viewerId,
  socialsLabel,
}: {
  c: CreatorCard;
  i: number;
  viewerId: string | null;
  socialsLabel: string;
}) {
  return (
    <Reveal as="li" index={i % 6}>
      <Tilt max={4} className={"pg-card pg-creator-card" + (c.featuredRank !== null ? " is-featured" : "")}>
        <Link className="pg-creator-head" href={`/createurs/${c.id}`}>
          {c.has_photo ? (
            <LocalizedImage
              className="pg-avatar ds-skeleton"
              src={`/api/creators/${c.id}`}
              alt={c.name}
              loading="lazy"
              width={64}
              height={64}
            />
          ) : (
            <span className="pg-avatar" aria-hidden="true">
              {initials(c.name)}
            </span>
          )}
          <span className="pg-creator-name">
            <strong>{c.name}</strong>
            {c.role ? <small>{c.role}</small> : null}
          </span>
        </Link>
        {c.bio ? <p className="pg-creator-bio">{c.bio}</p> : null}
        <CreatorLinks links={c.links} label={socialsLabel} />
        <div className="pg-creator-foot">
          <p className="pg-meta">
            <Tk k="pages.creators.counts" vars={{ maps: c.mapsCount, mods: c.modsCount }} />
          </p>
          <VoteButton
            type="creator"
            id={c.id}
            count={c.votes}
            voted={c.voted}
            signedIn={!!viewerId}
            own={c.mine}
            name={c.name}
            returnTo="/createurs"
          />
        </div>
      </Tilt>
    </Reveal>
  );
}

/** Page /createurs — annuaire public des créateurs de contenu publiés
 *  (carte : photo, nom, réseaux, compteurs mods/cartes, vote). Ordre :
 *  bloc « À la une » (featured_rank croissant, choisi par les admins), puis
 *  le reste par votes décroissants (égalité → ordre historique). La
 *  bannière d'accueil reste servie par components/creators-banner.tsx
 *  (inchangée, pilotée par position). */
export default async function CreatorsPage() {
  const locale = await requestLocale();
  const { user } = await identity();
  const viewerId = user?.userId ?? null;
  let creators: CreatorCard[] = [];
  try {
    creators = await listPublishedCreators(viewerId);
  } catch {
    creators = [];
  }
  const { featured, others } = orderCreatorCards(creators);
  const t = makeT(locale);
  const socialsLabel = t("pages.creators.socials");
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.creators.eyebrow" />}
          title={<Tk k="pages.creators.title" />}
          lead={<Tk k="pages.creators.lead" />}
          actions={
            !user ? (
              <Link className="pg-btn pg-btn--primary" href="/signin?return_to=%2Fcreateurs">
                <LogIn size={16} aria-hidden="true" />
                <Tk k="pages.creators.signInToApply" />
              </Link>
            ) : (
              <Link className="pg-btn pg-btn--primary" href="/createurs/candidature">
                <Users size={16} aria-hidden="true" />
                <Tk k="pages.creators.apply" />
              </Link>
            )
          }
        />
        {creators.length ? (
          <>
            <p className="pg-vote-hint">
              <Tk k="pages.creators.voteHint" />
            </p>
            {featured.length ? (
              <section aria-labelledby="creators-featured">
                <div className="pg-featured-head">
                  <h2 id="creators-featured">
                    <Star size={18} aria-hidden="true" />
                    <Tk k="pages.creators.featured" />
                  </h2>
                  <p>
                    <Tk k="pages.creators.featuredLead" />
                  </p>
                </div>
                <ul className="pg-grid">
                  {featured.map((c, i) => (
                    <CreatorCardView key={c.id} c={c} i={i} viewerId={viewerId} socialsLabel={socialsLabel} />
                  ))}
                </ul>
              </section>
            ) : null}
            {others.length ? (
              <section aria-labelledby={featured.length ? "creators-community" : undefined}>
                {featured.length ? (
                  <div className="pg-featured-head">
                    <h2 id="creators-community">
                      <Tk k="pages.creators.community" />
                    </h2>
                    <p>
                      <Tk k="pages.creators.communityLead" />
                    </p>
                  </div>
                ) : null}
                <ul className="pg-grid">
                  {others.map((c, i) => (
                    <CreatorCardView key={c.id} c={c} i={i} viewerId={viewerId} socialsLabel={socialsLabel} />
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : (
          <Reveal>
            <div className="pg-empty">
              <Users size={28} aria-hidden="true" />
              <p className="pg-empty-title">
                <Tk k="pages.creators.empty" />
              </p>
              <p>
                <Tk k="pages.creators.emptyHint" />
              </p>
            </div>
          </Reveal>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}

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
import { listPublishedCreators, CREATOR_PLATFORMS, type CreatorCard } from "@/lib/creators-server";
import { ArrowUpRight, LogIn, Users } from "lucide-react";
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

/** Page /createurs — annuaire public des créateurs de contenu publiés
 *  (carte : photo, nom, réseaux, compteurs mods/cartes). La bannière
 *  d'accueil reste servie par components/creators-banner.tsx (inchangée). */
export default async function CreatorsPage() {
  const locale = await requestLocale();
  let creators: CreatorCard[] = [];
  try {
    creators = await listPublishedCreators();
  } catch {
    creators = [];
  }
  const { user } = await identity();
  const t = makeT(locale);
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
          <ul className="pg-grid">
            {creators.map((c, i) => (
              <Reveal as="li" index={i % 6} key={c.id}>
                <Tilt max={4} className="pg-card pg-creator-card">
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
                  <CreatorLinks links={c.links} label={t("pages.creators.socials")} />
                  <p className="pg-meta">
                    <Tk k="pages.creators.counts" vars={{ maps: c.mapsCount, mods: c.modsCount }} />
                  </p>
                </Tilt>
              </Reveal>
            ))}
          </ul>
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

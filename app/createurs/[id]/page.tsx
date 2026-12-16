import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import Link from "@/components/site-link";
import { LocalizedImage } from "@/components/localized-media";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { identity } from "@/lib/atlas-server";
import { creatorProfile, CREATOR_PLATFORMS } from "@/lib/creators-server";
import { voteSummary } from "@/lib/votes";
import { VoteButton } from "@/components/vote-button";
import { CreatorMapsGallery } from "@/components/creator-maps-gallery";
import { ShowcaseCard } from "@/components/showcase-card";
import { ModPlaceholderArt } from "@/components/mod-placeholder-art";
import {
  creatorModKind,
  creatorModSummary,
  creatorModTitle,
  formatModDate,
} from "@/lib/creator-mods";
import { parseCreatorMapSort, type CreatorMapItem } from "@/lib/creator-maps";
import { Map as MapIcon, Puzzle, ArrowUpRight, ArrowRight, Clock, Heart, Upload } from "lucide-react";
import "../../pages-ds.css";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata("creatorProfile", `/createurs/${encodeURIComponent(id)}`);
}

function initials(name: string) {
  const clean = name.trim();
  return clean ? clean.slice(0, 2).toUpperCase() : "?";
}

/** Page /createurs/<id> — profil public : photo, présentation, réseaux
 *  (https whitelist, noopener noreferrer nofollow), section Mods et
 *  section Cartes (rapprochement automatique par compte propriétaire +
 *  associations manuelles validées en modération). Une candidature non
 *  publiée n'est visible que de son auteur et des admins (bandeau d'état). */
export default async function CreatorProfilePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const locale = await requestLocale();
  const { user, admin } = await identity();
  const profile = await creatorProfile(id, { id: user?.userId ?? null, admin }).catch(() => null);
  if (!profile) notFound();
  const mapRefs = [
    ...profile.autoMaps.map((m) => ({ ...m, manual: false })),
    ...profile.manualMaps.map((m) => ({ ...m, manual: true })),
  ];
  const mods = [
    ...profile.autoMods.map((m) => ({ ...m, manual: false })),
    ...profile.manualMods.map((m) => ({ ...m, manual: true })),
  ];
  const t = makeT(locale);
  // 0022 — votes des fiches de la collection : UN agrégat par type (2 requêtes
  // chacun, tolérant aux pannes), jamais une requête par fiche. Les items
  // automatiques appartiennent au créateur (« own » si le lecteur est le
  // créateur) ; les manuels sont des contenus d'autrui associés en modération.
  const viewerId = user?.userId ?? null;
  const [mapVotes, modVotes] = await Promise.all([
    voteSummary("map", viewerId, mapRefs.map((m) => m.id)),
    voteSummary("mod", viewerId, mods.map((m) => m.id)),
  ]);
  // Grille vitrine (mission createurs-ui) : compteurs servis dans le HTML
  // (SSR), tri initial ?sort=… validé côté serveur (même motif que
  // parseCollectionSort sur /maps).
  const maps: CreatorMapItem[] = mapRefs.map((m) => ({
    ...m,
    votes: mapVotes.counts.get(m.id) ?? 0,
    voted: mapVotes.voted.has(m.id),
  }));
  const sp = (await searchParams) ?? {};
  const initialSort = parseCreatorMapSort(Array.isArray(sp.sort) ? sp.sort[0] : sp.sort);
  const stats =
    profile.mapsCount + profile.modsCount > 0
      ? { likes: maps.reduce((sum, m) => sum + m.votes, 0) }
      : null;
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        {profile.status !== "published" ? (
          <p role="status" className="pg-notice">
            {t("pages.creators.pendingNotice")}
          </p>
        ) : null}
        <header className="pg-profile">
          <Reveal index={0}>
            {profile.has_photo ? (
              <LocalizedImage
                className="pg-avatar pg-avatar--lg ds-skeleton"
                src={`/api/creators/${profile.id}`}
                alt={profile.name}
                width={112}
                height={112}
              />
            ) : (
              <span className="pg-avatar pg-avatar--lg" aria-hidden="true">
                {initials(profile.name)}
              </span>
            )}
          </Reveal>
          <Reveal index={1} className="pg-profile-id">
            <p className="ds-eyebrow pg-hero-eyebrow">
              <Tk k="pages.creators.profile" />
            </p>
            <h1 className="pg-hero-title">{profile.name}</h1>
            {profile.role ? <p className="pg-meta">{profile.role}</p> : null}
            {profile.bio ? <p className="pg-profile-bio">{profile.bio}</p> : null}
            {profile.links.length ? (
              <ul className="pg-chips" aria-label={t("pages.creators.socials")}>
                {profile.links.map((link) => (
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
            ) : null}
          </Reveal>
        </header>

        {stats ? (
          <Reveal index={2}>
            <ul className="pg-cstats" aria-label={t("pages.creators.statsLabel")}>
              <li>
                <MapIcon size={18} aria-hidden="true" />
                <strong>{profile.mapsCount}</strong>
                <span>{t("pages.creators.mapsTitle")}</span>
              </li>
              <li>
                <Puzzle size={18} aria-hidden="true" />
                <strong>{profile.modsCount}</strong>
                <span>{t("pages.creators.modsTitle")}</span>
              </li>
              <li>
                <Heart size={18} aria-hidden="true" />
                <strong>{stats.likes}</strong>
                <span>{t("pages.creators.statLikes")}</span>
              </li>
            </ul>
          </Reveal>
        ) : null}

        <Reveal index={3}>
          <section className="pg-panel" aria-labelledby="creator-maps-title">
            <div className="pg-panel-head">
              <div className="pg-panel-titles">
                <h2 id="creator-maps-title" className="pg-section-title">
                  <MapIcon size={18} aria-hidden="true" />
                  {t("pages.creators.mapsTitle")}
                  <span className="pg-count-pill">{profile.mapsCount}</span>
                </h2>
                {maps.length ? <p>{t("pages.creators.mapsLead")}</p> : null}
              </div>
            </div>
            {maps.length ? (
              <CreatorMapsGallery
                items={maps}
                creatorId={profile.id}
                signedIn={!!user}
                mine={profile.mine}
                initialSort={initialSort}
              />
            ) : (
              <div className="pg-empty pg-empty--inline">
                <MapIcon size={28} aria-hidden="true" />
                <p className="pg-empty-title">{t("pages.creators.mapsEmptyTitle")}</p>
                <p>{t("pages.creators.mapsEmptyHint", { name: profile.name })}</p>
                {profile.mine ? (
                  <Link className="pg-btn pg-btn--primary" href="/submit">
                    <Upload size={16} aria-hidden="true" />
                    {t("pages.creators.mapsEmptyOwn")}
                  </Link>
                ) : null}
              </div>
            )}
          </section>
        </Reveal>

        <Reveal index={4}>
          <section className="pg-panel" aria-labelledby="creator-mods-title">
            <h2 id="creator-mods-title" className="pg-section-title">
              <Puzzle size={18} aria-hidden="true" />
              {t("pages.creators.modsTitle")}
              <span className="pg-count-pill">{profile.modsCount}</span>
            </h2>
            {mods.length ? (
              /* Vague UI-v3 16/12 : carte vitrine (gabarit ShowcaseCard des
                 cartes) — visuel par défaut (aucun champ image sur les mods),
                 type, résumé, version du jeu et date si renseignés. Le vote
                 reste HORS du lien. */
              <ul className="pg-showcase-grid pg-cmods-grid">
                {mods.map((m) => {
                  const key = `${m.id}-${m.manual ? "m" : "a"}`;
                  const title = creatorModTitle(m, locale);
                  const summary = creatorModSummary(m, locale);
                  const date = formatModDate(m.updatedAt, locale);
                  return (
                    <li key={`mod-${key}`}>
                      <ShowcaseCard
                        idBase={`cmod-${key}`}
                        href={`/mods/${m.id}`}
                        art={<ModPlaceholderArt />}
                        badges={
                          m.manual ? (
                            <span className="pg-showcase-tag" title={t("pages.creators.creditedHint")}>
                              {t("pages.creators.modCredited")}
                            </span>
                          ) : null
                        }
                        eyebrow={creatorModKind(m, locale) || t("pages.creators.modKindFallback")}
                        titleAs="h3"
                        title={title}
                        summary={summary || undefined}
                        meta={
                          m.gameVersion || date ? (
                            <>
                              {m.gameVersion ? (
                                <span>{t("pages.creators.modGameVersion", { v: m.gameVersion })}</span>
                              ) : null}
                              {date ? (
                                <time dateTime={m.updatedAt}>
                                  {t("pages.creators.modUpdated", { date })}
                                </time>
                              ) : null}
                            </>
                          ) : undefined
                        }
                        cta={t("pages.creators.modCta")}
                        footer={
                          <VoteButton
                            type="mod"
                            id={m.id}
                            count={modVotes.counts.get(m.id) ?? 0}
                            voted={modVotes.voted.has(m.id)}
                            signedIn={!!user}
                            own={profile.mine && !m.manual}
                            name={title}
                            returnTo={`/createurs/${profile.id}`}
                          />
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="pg-empty pg-empty--inline">
                <Puzzle size={28} aria-hidden="true" />
                <p className="pg-empty-title">{t("pages.creators.modsEmptyTitle")}</p>
                <p>{t("pages.creators.modsEmptyHint", { name: profile.name })}</p>
                <div className="pg-empty-actions">
                  {profile.mine ? (
                    <Link className="pg-btn pg-btn--primary" href="/submit/mod">
                      <Upload size={16} aria-hidden="true" />
                      {t("pages.creators.modsEmptyOwn")}
                    </Link>
                  ) : null}
                  <Link className="pg-btn" href="/mods">
                    <ArrowRight size={16} aria-hidden="true" />
                    {t("pages.creators.modsBrowse")}
                  </Link>
                </div>
              </div>
            )}
          </section>
        </Reveal>

        {profile.mine ? (
          <p className="pg-own">
            <Clock size={14} aria-hidden="true" /> {t("pages.creators.ownNotice")}
          </p>
        ) : null}
      </main>
      <AtlasFooter />
    </>
  );
}

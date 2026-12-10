import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import Link from "@/components/site-link";
import { LocalizedImage } from "@/components/localized-media";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { translate } from "@/lib/i18n";
import { makeT } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n";
import { identity } from "@/lib/atlas-server";
import { creatorProfile, CREATOR_PLATFORMS } from "@/lib/creators-server";
import { voteSummary } from "@/lib/votes";
import { VoteButton } from "@/components/vote-button";
import { Map as MapIcon, Puzzle, ArrowUpRight, Clock } from "lucide-react";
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
export default async function CreatorProfilePage({ params }: { params: Params }) {
  const { id } = await params;
  const locale = await requestLocale();
  const { user, admin } = await identity();
  const profile = await creatorProfile(id, { id: user?.userId ?? null, admin }).catch(() => null);
  if (!profile) notFound();
  const loc = locale as Locale;
  const maps = [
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
    voteSummary("map", viewerId, maps.map((m) => m.id)),
    voteSummary("mod", viewerId, mods.map((m) => m.id)),
  ]);
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        {profile.status !== "published" ? (
          <p role="status" className="pg-notice">
            <T text="此档案尚未公开（等待审核或已撤回），仅作者与管理员可见。" />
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

        <Reveal index={2}>
          <section className="pg-panel" aria-labelledby="creator-maps-title">
            <h2 id="creator-maps-title" className="pg-section-title">
              <MapIcon size={18} aria-hidden="true" />
              {translate(`${profile.mapsCount} 张地图`, loc)}
            </h2>
            {maps.length ? (
              <ul className="pg-items">
                {maps.map((m) => (
                  <li key={`map-${m.id}-${m.manual ? "m" : "a"}`}>
                    <Link className="pg-item" href={`/maps/${m.id}`}>
                      <strong>{m.title}</strong>
                      <span>
                        {m.players} <T text="人" /> · {m.category}
                      </span>
                    </Link>
                    <VoteButton
                      type="map"
                      id={m.id}
                      count={mapVotes.counts.get(m.id) ?? 0}
                      voted={mapVotes.voted.has(m.id)}
                      signedIn={!!user}
                      own={profile.mine && !m.manual}
                      name={m.title}
                      returnTo={`/createurs/${profile.id}`}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pg-muted">
                <T text="暂无公开地图。" />
              </p>
            )}
          </section>
        </Reveal>

        <Reveal index={3}>
          <section className="pg-panel" aria-labelledby="creator-mods-title">
            <h2 id="creator-mods-title" className="pg-section-title">
              <Puzzle size={18} aria-hidden="true" />
              {translate(`${profile.modsCount} 个 Mod`, loc)}
            </h2>
            {mods.length ? (
              <ul className="pg-items">
                {mods.map((m) => (
                  <li key={`mod-${m.id}-${m.manual ? "m" : "a"}`}>
                    <Link className="pg-item" href={`/mods/${m.id}`}>
                      <strong>{m.title}</strong>
                    </Link>
                    <VoteButton
                      type="mod"
                      id={m.id}
                      count={modVotes.counts.get(m.id) ?? 0}
                      voted={modVotes.voted.has(m.id)}
                      signedIn={!!user}
                      own={profile.mine && !m.manual}
                      name={m.title}
                      returnTo={`/createurs/${profile.id}`}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pg-muted">
                <T text="暂无公开 Mod。" />
              </p>
            )}
          </section>
        </Reveal>

        {profile.mine ? (
          <p className="pg-own">
            <Clock size={14} aria-hidden="true" /> <T text="这是你的创作者档案。" />
          </p>
        ) : null}
      </main>
      <AtlasFooter />
    </>
  );
}

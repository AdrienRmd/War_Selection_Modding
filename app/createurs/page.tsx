import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal, Tilt } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerTitle } from "@/components/pages-ds/hero-title";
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
import { CREATOR_LIST_SORTS, parseCreatorListSort, sortCreatorList } from "@/lib/creator-maps";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  LogIn,
  Map as MapIcon,
  Puzzle,
  Star,
  Users,
} from "lucide-react";
import "../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("creators");
}

/** Micro-compteurs du hero (consult Claude 11/12) : segments non nuls
 *  uniquement, singulier/plur­iel — « 1 créateur · 1 carte », jamais
 *  « 1 créateurs · 0 mods ». */
function heroCountsLine(
  t: ReturnType<typeof makeT>,
  creators: number,
  mods: number,
  maps: number,
): string {
  const parts: string[] = [];
  if (creators > 0)
    parts.push(
      creators === 1
        ? t("pages.creators.countOneCreator")
        : t("pages.creators.countCreators", { n: String(creators) }),
    );
  if (mods > 0)
    parts.push(
      mods === 1 ? t("pages.creators.countOneMod") : t("pages.creators.countMods", { n: String(mods) }),
    );
  if (maps > 0)
    parts.push(
      maps === 1 ? t("pages.creators.countOneMap") : t("pages.creators.countMaps", { n: String(maps) }),
    );
  return parts.join(" · ");
}

/** Accord du compteur : en français 0 et 1 sont au singulier (« 0 carte ·
 *  0 mod » — créateur publié sans contenu encore, 12/12/2026). */
function singular(n: number, locale: string) {
  return n === 1 || (n === 0 && locale === "fr");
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
  t,
  locale,
  returnTo,
}: {
  c: CreatorCard;
  i: number;
  viewerId: string | null;
  t: ReturnType<typeof makeT>;
  locale: string;
  returnTo: string;
}) {
  const socialsLabel = t("pages.creators.socials");
  const statsLabel = t("pages.creators.statsLabel");
  return (
    <Reveal as="li" index={i % 6}>
      <Tilt max={4} className={"pg-card pg-creator-card" + (c.featuredRank !== null ? " is-featured" : "")}>
        {/* Badge explicite (12/12/2026) : « À la une » = choix de l'équipe,
            distinct du 1er rang du classement par votes (confusion maxyfr). */}
        {c.featuredRank !== null ? (
          <span className="featured-badge" title={t("pages.creators.featuredLead")}>
            <Star size={12} aria-hidden="true" /> {t("votes.featuredBadge")}
          </span>
        ) : null}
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
        <ul className="pg-creator-stats" aria-label={statsLabel}>
          <li>
            <MapIcon size={15} aria-hidden="true" />
            {t(singular(c.mapsCount, locale) ? "pages.creators.mapsOne" : "pages.creators.mapsMany", { n: c.mapsCount })}
          </li>
          <li>
            <Puzzle size={15} aria-hidden="true" />
            {t(singular(c.modsCount, locale) ? "pages.creators.modsOne" : "pages.creators.modsMany", { n: c.modsCount })}
          </li>
          <li className="pg-creator-status">
            <BadgeCheck size={15} aria-hidden="true" />
            {t("pages.creators.published")}
          </li>
        </ul>
        <div className="pg-creator-foot">
          <Link className="pg-creator-more" href={`/createurs/${c.id}`} aria-label={`${t("pages.creators.viewProfile")} · ${c.name}`}>
            {t("pages.creators.viewProfile")}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <VoteButton
            type="creator"
            id={c.id}
            count={c.votes}
            voted={c.voted}
            signedIn={!!viewerId}
            own={c.mine}
            name={c.name}
            returnTo={returnTo}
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
export default async function CreatorsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Tri partageable (?sort=votes|maps|name), validé côté serveur et rendu
  // directement dans le HTML (même motif que parseCollectionSort sur /maps).
  const sp = (await searchParams) ?? {};
  const sort = parseCreatorListSort(Array.isArray(sp.sort) ? sp.sort[0] : sp.sort);
  const locale = await requestLocale();
  const { user } = await identity();
  const viewerId = user?.userId ?? null;
  let creators: CreatorCard[] = [];
  try {
    creators = await listPublishedCreators(viewerId);
  } catch {
    creators = [];
  }
  // Annuaire = TOUS les créateurs publiés (décision produit 12/12/2026,
  // anomalie « jsuismort publié mais absent ») : un créateur validé par la
  // modération apparaît même sans contenu (« 0 carte · 0 mod »), placé
  // naturellement en fin du classement par votes. Le filtre « ≥ 1 carte ou
  // mod » de l'audit du 11/12 est retiré : la publication fait foi.
  const ordered = orderCreatorCards(creators);
  const featured = ordered.featured;
  const others = sortCreatorList(ordered.others, sort, locale);
  const t = makeT(locale);
  const returnTo = sort === "votes" ? "/createurs" : `/createurs?sort=${sort}`;
  const communityLead =
    sort === "maps"
      ? t("pages.creators.communityLeadMaps")
      : sort === "name"
        ? t("pages.creators.communityLeadName")
        : t("pages.creators.communityLead");
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        {/* Mission E (11/12/2026) — hero animé (dictée : titre + fond
            animés, « page importante, doit être parfaite ») : même décor
            « relevé cartographique » que /maps (grille + courbes + halo
            ambre) + titre à balayage ambré (texte peint dès la 1ʳᵉ frame,
            LCP préservé, coupé sous prefers-reduced-motion). */}
        <PageHero
          animated
          variant="creators"
          eyebrow={<Tk k="pages.creators.eyebrow" />}
          title={<HeroShimmerTitle text={t("pages.creators.title")} />}
          lead={<Tk k="pages.creators.lead" />}
          aside={
            <p className="pg-hero-counts">
              {heroCountsLine(
                t,
                creators.length,
                creators.reduce((sum, c) => sum + c.modsCount, 0),
                creators.reduce((sum, c) => sum + c.mapsCount, 0),
              )}
            </p>
          }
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
                    <CreatorCardView key={c.id} c={c} i={i} viewerId={viewerId} t={t} locale={locale} returnTo={returnTo} />
                  ))}
                </ul>
              </section>
            ) : null}
            {others.length ? (
              <section aria-labelledby="creators-community">
                <div className="pg-featured-head pg-creators-head">
                  <div>
                    <h2 id="creators-community">
                      <Tk k="pages.creators.community" />
                    </h2>
                    <p>{communityLead}</p>
                  </div>
                  {others.length > 1 ? (
                    <nav className="pg-sortbar" aria-label={t("pages.creators.sortLabel")}>
                      {CREATOR_LIST_SORTS.map((s) => (
                        <Link
                          key={s}
                          className="pg-sortbar-item"
                          href={s === "votes" ? "/createurs#creators-community" : `/createurs?sort=${s}#creators-community`}
                          aria-current={s === sort ? "true" : undefined}
                        >
                          {t(`pages.creators.sort.${s}`)}
                        </Link>
                      ))}
                    </nav>
                  ) : null}
                </div>
                <ul className="pg-grid">
                  {others.map((c, i) => (
                    <CreatorCardView key={c.id} c={c} i={i} viewerId={viewerId} t={t} locale={locale} returnTo={returnTo} />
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

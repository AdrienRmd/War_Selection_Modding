"use client";
/** Bloc « À propos des données » de l'accueil (mission SEO 12/12/2026,
 *  refonte de présentation 16/12/2026).
 *  Cible unique de la requête « war selection stat(s) » : texte factuel
 *  crawlable (rendu serveur, suit le changement de langue via useT),
 *  chiffres RÉELS de la D1 (lib/home-seo-server.ts), date de mise à jour
 *  visible, FAQ courte. Les textes de la FAQ sortent de homeFaqEntries —
 *  la même fonction nourrit le JSON-LD FAQPage (app/page.tsx).
 *  Hiérarchie : en-tête (eyebrow, titre, intro) → bandeau de chiffres clés
 *  (<dl>) → deux colonnes séparées : pages clés (grille) | FAQ (accordéon
 *  <details> natif, réponses dans le DOM, donc crawlables).
 *  facts = null (D1 en panne) → avis explicatif à la place du bandeau.
 *  Pied de section (m16a 17/12/2026) : carte « Dernière mise à jour du
 *  site » + chronomètre en direct (./site-update-clock.tsx). */
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import {
  homeFaqEntries,
  seoDate,
  seoNumber,
  type HomeSeoFacts,
  type SeoLocale,
} from "@/lib/home-seo";
import { SiteUpdateClock } from "./site-update-clock";

/** Ancre de la FAQ (cible du 7ᵉ lien de la grille). */
const FAQ_ID = "home-faq";

const LINKS = [
  { href: "/replay", key: "home.about.links.replay" },
  { href: "/players", key: "home.about.links.leaderboard" },
  { href: "/stats", key: "home.about.links.averages" },
  { href: "/units", key: "home.about.links.units" },
  { href: "/maps", key: "home.about.links.maps" },
  { href: "/methodologie", key: "home.about.links.methodology" },
  { href: `#${FAQ_ID}`, key: "home.about.links.faq" },
] as const;

export function HomeAbout({ facts }: { facts: HomeSeoFacts | null }) {
  const t = useT();
  const { locale } = useI18n();
  const loc = locale as SeoLocale;
  const faq = homeFaqEntries(t, facts, loc);
  const hasFigures = !!facts && facts.replays > 0;
  const since = facts ? seoDate(facts.firstGameAt, loc) : "";
  const updated = facts ? seoDate(facts.updatedAt, loc) : "";
  return (
    <section className="home-section home-about" aria-labelledby="home-about-title">
      <header className="home-about-head">
        <p className="ds-eyebrow">{t("home.about.eyebrow")}</p>
        <h2 id="home-about-title" className="home-h2">
          {t("home.about.title")}
        </h2>
        <p className="home-about-intro">{t("home.about.intro")}</p>
      </header>

      {hasFigures ? (
        <dl className="home-about-facts ds-card" aria-label={t("home.about.facts.label")}>
          <div className="home-about-fact">
            <dt>{t("home.about.facts.replays")}</dt>
            <dd className="ds-num">{seoNumber(facts.replays, loc)}</dd>
          </div>
          <div className="home-about-fact">
            <dt>{t("home.about.facts.playerGames")}</dt>
            <dd className="ds-num">{seoNumber(facts.playerGames, loc)}</dd>
          </div>
          <div className="home-about-fact">
            <dt>{t("home.about.facts.players")}</dt>
            <dd className="ds-num">{seoNumber(facts.players, loc)}</dd>
          </div>
          {since && facts.firstGameAt ? (
            <div className="home-about-fact home-about-fact--date">
              <dt>{t("home.about.facts.since")}</dt>
              <dd>
                <time dateTime={facts.firstGameAt}>{since}</time>
              </dd>
            </div>
          ) : null}
          {updated && facts.updatedAt ? (
            <div className="home-about-fact home-about-fact--date">
              <dt>{t("home.about.facts.updated")}</dt>
              <dd>
                <time dateTime={facts.updatedAt}>{updated}</time>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="home-notice" role="status">
          {t("home.about.unavailable")}
        </p>
      )}

      <div className="home-about-cols">
        <nav className="home-about-pages" aria-labelledby="home-about-links-title">
          <h3 id="home-about-links-title" className="home-about-h3">
            {t("home.about.linksLabel")}
          </h3>
          <ul className="home-about-links" role="list">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a className="home-about-link" href={l.href}>
                  <span>{t(l.key)}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="home-about-faq">
          <h3 id={FAQ_ID} className="home-about-h3">
            {t("home.about.faqTitle")}
          </h3>
          <div className="home-faq-list">
            {faq.map((e) => (
              <details key={e.q} className="home-faq-item">
                <summary>
                  <span>{e.q}</span>
                  <ChevronDown className="home-faq-chev" size={18} aria-hidden="true" />
                </summary>
                <p>{e.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>

      <SiteUpdateClock />
    </section>
  );
}

"use client";
/** Bloc « À propos des données » de l'accueil (mission SEO 12/12/2026).
 *  Cible unique de la requête « war selection stat(s) » : texte factuel
 *  crawlable (rendu serveur, suit le changement de langue via useT),
 *  chiffres RÉELS de la D1 (lib/home-seo-server.ts), date de mise à jour
 *  visible, FAQ courte. Les textes de la FAQ sortent de homeFaqEntries —
 *  la même fonction nourrit le JSON-LD FAQPage (app/page.tsx).
 *  facts = null (D1 en panne) → texte explicatif sans chiffres. */
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import {
  coverageText,
  homeFaqEntries,
  seoDate,
  type HomeSeoFacts,
  type SeoLocale,
} from "@/lib/home-seo";

const LINKS = [
  { href: "/replay", key: "home.about.links.replay" },
  { href: "/players", key: "home.about.links.leaderboard" },
  { href: "/stats", key: "home.about.links.averages" },
  { href: "/units", key: "home.about.links.units" },
  { href: "/maps", key: "home.about.links.maps" },
  { href: "/methodologie", key: "home.about.links.methodology" },
] as const;

export function HomeAbout({ facts }: { facts: HomeSeoFacts | null }) {
  const t = useT();
  const { locale } = useI18n();
  const loc = locale as SeoLocale;
  const coverage = coverageText(t, facts, loc);
  const updated = facts ? seoDate(facts.updatedAt, loc) : "";
  const faq = homeFaqEntries(t, facts, loc);
  return (
    <section className="home-section home-about" aria-labelledby="home-about-title">
      <div className="home-head">
        <div>
          <p className="ds-eyebrow">{t("home.about.eyebrow")}</p>
          <h2 id="home-about-title" className="home-h2">
            {t("home.about.title")}
          </h2>
        </div>
      </div>
      <div className="home-about-grid">
        <div className="home-about-text">
          <p>{t("home.about.intro")}</p>
          {coverage && <p>{coverage}</p>}
          {facts?.updatedAt && updated ? (
            <p className="home-about-updated">
              {t("home.about.updated")}{" "}
              <time dateTime={facts.updatedAt} className="ds-num">
                {updated}
              </time>
            </p>
          ) : (
            <p className="home-notice" role="status">
              {t("home.about.unavailable")}
            </p>
          )}
          <nav aria-label={t("home.about.linksLabel")}>
            <ul className="home-about-links">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <a href={l.href}>{t(l.key)}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="home-about-faq">
          <h3 className="home-about-h3">{t("home.about.faqTitle")}</h3>
          <dl>
            {faq.map((e) => (
              <div key={e.q} className="home-faq-item">
                <dt>{e.q}</dt>
                <dd>{e.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

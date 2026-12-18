/** Accueil WS ATLAS (refonte M4, 05/12/2026).
 *  Hero 3D « atlas » (components/hero3d, three.js en chunk différé) puis :
 *  compteurs vivants → derniers replays → annonces (0029) ou, à défaut,
 *  entrée REPLAY → classement + mods → Labo de bataille (BÊTA) → à propos
 *  des données (FAQ + JSON-LD).
 *  Données : lib/home-live.ts (D1, lecture seule). Le hero n'attend que les
 *  12 derniers replays (requête indexée) ; compteurs et classement sont
 *  streamés derrière des squelettes à la forme exacte (Suspense).
 *  Styles : app/home.css (préfixe home-/h3d-, jetons --ds-* uniquement). */
import type { Metadata } from "next";
import { Suspense } from "react";
import { AtlasFooter, AtlasHeader } from "@/components/atlas-shell";
import { HomeHero } from "@/components/home/home-hero";
import { SurveyField } from "@/components/motion/survey-field";
import {
  HomeAnnouncements,
  HomeLeadersSection,
  HomeLeadersSkeleton,
  HomeModsSection,
  HomeRecentSection,
  HomeReplayEntry,
  HomeStatsSection,
  HomeStatsSkeleton,
} from "@/components/home/home-sections";
import { HomeAbout } from "@/components/home/home-about";
import { HomeLabEntry } from "@/components/home/home-lab";
import { cachedHomeStats, homeLeaders, homeRecentMatches, requestNow } from "@/lib/home-live";
import { datasetJsonLd, faqJsonLd, homeFaqEntries, jsonLdScript } from "@/lib/home-seo";
import { homeSeoFacts } from "@/lib/home-seo-server";
import { homeAnnouncements } from "@/lib/announcements-server";
import { makeT, type CatalogLocale } from "@/lib/i18n/catalog";
import { ogLocaleOf, pageMetadata, requestLocale, SITE_ORIGIN } from "@/lib/page-metadata";
import { SUPPORTED_LOCALES } from "@/lib/locale-negotiate";
import "./home.css";

export const dynamic = "force-dynamic";

/** SEO : titre/description = clés catalogue home.meta.* déclarées dans le
 *  registre lib/page-titles (même source que la resynchro client du
 *  LocaleProvider : aucun changement de <title> à l'hydratation), avec
 *  canonical, og:url et og:locale de pageMetadata. EN par défaut. */
export async function generateMetadata(): Promise<Metadata> {
  const base = await pageMetadata("home");
  const title = String(base.title ?? "");
  return {
    ...base,
    title: { absolute: title },
    openGraph: { ...base.openGraph, siteName: "WS ATLAS", type: "website" },
    twitter: { card: "summary_large_image", title, description: base.description ?? undefined },
  };
}

async function StatsBlock() {
  return <HomeStatsSection stats={await cachedHomeStats()} />;
}

async function LeadersBlock() {
  return <HomeLeadersSection leaders={await homeLeaders()} />;
}

/** Bloc SEO « À propos des données » + JSON-LD Dataset/FAQPage (mission
 *  SEO 12/12/2026). Streamé : la passe D1 (mémoïsée 30 min) ne retarde
 *  jamais le hero. Le JSON-LD reprend EXACTEMENT les textes visibles
 *  (homeFaqEntries) dans la locale servie ; Dataset seulement si la D1 a
 *  répondu (aucun chiffre inventé). */
async function AboutBlock({ locale }: { locale: CatalogLocale }) {
  const facts = await homeSeoFacts();
  const t = makeT(locale);
  const inLanguage = locale === "zh" ? "zh-CN" : locale;
  const ld: Record<string, unknown>[] = [faqJsonLd(homeFaqEntries(t, facts, locale), inLanguage)];
  if (facts)
    ld.unshift(
      datasetJsonLd(facts, {
        origin: SITE_ORIGIN,
        inLanguage,
        name: t("home.about.datasetName"),
        description: t("home.about.datasetDescription"),
      }),
    );
  return (
    <>
      <HomeAbout facts={facts} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />
    </>
  );
}

export default async function Home() {
  const [locale, matches, announcements] = await Promise.all([
    requestLocale(),
    homeRecentMatches(12),
    homeAnnouncements(),
  ]);
  const now = requestNow();
  const arcs = (matches ?? []).map((m) => ({ code: m.code, region: m.region, teamSize: m.teamSize }));
  const last = matches?.[0] ? { code: matches[0].code, createdAt: matches[0].createdAt } : null;
  const t = makeT(locale);
  const inLanguage = locale === "zh" ? "zh-CN" : locale;
  return (
    <>
      <AtlasHeader />
      <main className="home">
        <HomeHero matches={arcs} now={now} last={last} />
        <div className="home-shell">
          <Suspense fallback={<HomeStatsSkeleton />}>
            <StatsBlock />
          </Suspense>
          <HomeRecentSection matches={matches} now={now} />
          {/* Annonces publiées (0029) à la place du bloc REPLAY ; aucune
              annonce (ou table absente / D1 en panne) → repli exact. */}
          {announcements.length > 0 ? <HomeAnnouncements items={announcements} /> : <HomeReplayEntry />}
          {/* m16b-visuals (17/12/2026) : bande « Classement + Mods » sous le
              décor « relevé cartographique » (famille unique des grandes
              sections, réf. /createurs) — un seul calque pour les deux têtes
              de section, à la place de l'ancien fond ambient des mods. */}
          <div className="home-split home-split--survey">
            <SurveyField className="home-split-survey" />
            <Suspense fallback={<HomeLeadersSkeleton />}>
              <LeadersBlock />
            </Suspense>
            <HomeModsSection />
          </div>
          {/* 16/12/2026 : Labo de bataille (BÊTA) sorti de la barre de menu,
              posé juste au-dessus de « À propos des données » (écart resserré). */}
          <div className="home-tail">
            <HomeLabEntry />
            <Suspense fallback={null}>
              <AboutBlock locale={locale} />
            </Suspense>
          </div>
        </div>
      </main>
      <AtlasFooter />
      {/* og:locale:alternate — une seule URL sert les quatre langues (cookie /
          Accept-Language). vinext n'émet pas openGraph.alternateLocale : balises
          posées ici, hissées dans <head> par React 19. */}
      {SUPPORTED_LOCALES.filter((l) => l !== locale)
        .map((l) => (
          <meta key={l} property="og:locale:alternate" content={ogLocaleOf(l)} />
        ))}
      {/* SEO 08/11 — données structurées schema.org : WebSite + WebApplication
          (langue = locale servie, EN par défaut depuis M4).
          SEO 10/12 : url = canonical exact (slash final) ; WebSite.name =
          og:site_name « WS ATLAS » (nom de site cohérent pour Google),
          « War Selection Stats » en alternateName. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            {
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "WS ATLAS",
              alternateName: "War Selection Stats",
              url: `${SITE_ORIGIN}/`,
              inLanguage,
            },
            {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "WS ATLAS — War Selection Stats",
              url: `${SITE_ORIGIN}/`,
              applicationCategory: "GameApplication",
              operatingSystem: "Web",
              description: t("home.meta.description"),
              inLanguage,
            },
          ]).replace(/</g, "\\u003c"),
        }}
      />
    </>
  );
}

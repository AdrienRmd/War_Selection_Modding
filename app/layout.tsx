import type { Metadata } from "next";
import { LocaleProvider } from "@/components/i18n";
import { UpdateBanner } from "@/components/update-banner";
import { FeedbackWidget } from "@/components/feedback-widget";
import { pageMetadata, requestLocale, SITE_ORIGIN } from "@/lib/page-metadata";
import "./globals.css";
import "./atlas.css";
import "./command.css";
import "./community.css";
import "./collection.css";
import "./units.css";
import "./researches.css";
import "./replay.css";
import "./modding.css";
import "./workbench.css";
import "./simple.css";
import "./pro.css"; // couche Pro (refonte 02/12)
// Refonte M0 (05/12) : design system — TOUJOURS en dernier (jetons puis règles).
import "./ds/tokens.css";
import "./ds/ds.css";
import "./ds/votes.css"; // votes communautaires (0022)
import "./feedback.css"; // feedback visiteurs : widget + formulaire + suivi (0027)

// Title/description localisés (cookie > Accept-Language > fr, voir
// lib/page-metadata) pour l'accueil et toutes les pages sans metadata propre.
// SEO 08/11 : la racine passe par pageMetadata("home") → title ciblé
// « War Selection — … » + canonical/og:url/og:locale.
export async function generateMetadata(): Promise<Metadata> {
  // SEO 11/12 : ni canonical ni og:url au niveau layout — sinon toute page
  // sans metadata propre (404, redirections /signup…) héritait de ceux de
  // l'accueil et se déclarait « canonique = / ». L'accueil pose les siens
  // dans app/page.tsx (pageMetadata("home")).
  const meta = await pageMetadata("home");
  const homeOpenGraph: NonNullable<Metadata["openGraph"]> = { ...meta.openGraph };
  delete homeOpenGraph.url;
  return {
    ...meta,
    alternates: undefined,
    // SEO 10/12 : base absolue de TOUTES les URL relatives de metadata
    // (og/twitter images, canonical…) — héritée par chaque page (fusion
    // clé à clé). Sans elle, vinext retombe sur http://localhost:3000.
    metadataBase: new URL(SITE_ORIGIN),
    icons: {
      icon: [
        { url: "/atlas-emblem-192.png", type: "image/png", sizes: "192x192" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      shortcut: "/favicon.svg",
      apple: "/atlas-emblem-192.png",
    },
    openGraph: {
      // SEO 08/11 : pageMetadata fournit title/description/url/locale/images
      // localisés — le layout ne garde que les champs de site.
      ...homeOpenGraph,
      siteName: "WS ATLAS",
      type: "website",
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Priorité D2 : cookie atlas_locale > en-tête Accept-Language > fr.
  const locale = await requestLocale();
  return (
    <html lang={locale === "zh" ? "zh-CN" : locale} suppressHydrationWarning>
      <head>
        {/* Refonte M0 : polices préchargées (latin, sous-ensemble principal). */}
        <link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/geist-mono-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        {/* Révélations (.ds-reveal) : masquage initial seulement avec JS.
            Garde-fou : si aucune primitive de mouvement ne s'hydrate en 3 s
            (bundle KO), ds-js est retiré — le contenu n'est jamais bloqué. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.documentElement.classList.add('ds-js');setTimeout(function(){if(!window.__dsMotion)document.documentElement.classList.remove('ds-js')},3000);",
          }}
        />
      </head>
      <body className="antialiased">
        <LocaleProvider initial={locale}>
          {children}
          {/* HOTFIX 31/10 : bandeau « nouvelle version disponible » — monté
              dans le layout racine donc présent sur toutes les pages. */}
          <UpdateBanner />
          {/* 0027 — suggestion/question visiteur, toutes pages, tout appareil. */}
          <FeedbackWidget />
        </LocaleProvider>
      </body>
    </html>
  );
}

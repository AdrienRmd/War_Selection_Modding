import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, resolveDisplayLocale } from "./locale-negotiate";
import { localizePageMeta, pageRoutes } from "./page-titles";

export const SITE_ORIGIN = "https://stats.warselection.fr";
import type { Locale } from "./i18n";

/** og:locale d'une locale d'affichage (Open Graph : langue_PAYS). */
export function ogLocaleOf(locale: Locale): string {
  return locale === "zh" ? "zh_CN" : locale === "fr" ? "fr_FR" : locale === "ru" ? "ru_RU" : "en_US";
}

/**
 * Locale d'affichage de la requête (serveur) — priorité SB2 :
 * cookie atlas_locale > préférence du compte connecté (nouvel appareil) >
 * Accept-Language > **en** (repli final, refonte M4 du 05/12/2026 ; c'était
 * fr auparavant — cf. DEFAULT_LOCALE dans lib/locale-negotiate). Le mécanisme zh-source des clés internes n'est pas
 * concerné : seule la locale d'affichage est négociée. La session n'est
 * consultée QUE si le cookie est absent : sur l'appareil courant le cookie
 * prime et aucune requête D1 supplémentaire n'est faite.
 */
export async function requestLocale(): Promise<Locale> {
  const jar = await cookies();
  const stored = jar.get("atlas_locale")?.value;
  if (isLocale(stored)) return stored;
  if (jar.get("atlas_session")?.value) {
    const { getSessionUser } = await import("./auth-server");
    const user = await getSessionUser();
    if (user?.locale) return resolveDisplayLocale({ accountLocale: user.locale });
  }
  return resolveDisplayLocale({ acceptLanguage: (await headers()).get("accept-language") });
}

/** Metadata Next localisée pour une page du registre lib/page-titles.
 *  SEO (mission 08/11, quick wins de l'audit 01/11) : chaque page publique
 *  porte son canonical absolu, og:url et og:locale — la locale étant
 *  négociée par cookie sur une MÊME URL (pas de variantes hreflang
 *  possibles, cf. audit §1.3), le canonical pointe l'URL canonique unique.
 *  `canonicalPath` surcharge le chemin pour les pages dynamiques
 *  (ex. /createurs/<id>), sinon la clé du registre désigne la page. */
export async function pageMetadata(
  key: keyof typeof pageRoutes,
  canonicalPath?: string,
): Promise<Metadata> {
  const locale = await requestLocale();
  const meta = localizePageMeta(pageRoutes[key].meta, locale);
  // Sans chemin canonique connu (pages privées / non indexées), AUCUN
  // canonical n'est émis : l'ancien repli sur la racine faisait déclarer
  // l'accueil comme canonique de /maps, /mods, /legal… (audit sitemap 02/12).
  const path = canonicalPath ?? pageRoutes[key].canonical;
  const canonical = path === undefined ? undefined : SITE_ORIGIN + path;
  // Image OG partagée (générée par scripts/optimize-public-images.mjs) : les
  // pages enfants qui définissent leur propre metadata héritent quand même
  // du openGraph du layout racine, on l'explicite ici pour toutes les routes.
  return {
    ...meta,
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      title: meta.title,
      description: meta.description,
      ...(canonical ? { url: canonical } : {}),
      locale: ogLocaleOf(locale),
      // SEO 11/12 : l'openGraph d'une page REMPLACE celui du layout (fusion
      // clé à clé, pas profonde) — sans ces deux champs ici, og:site_name et
      // og:type disparaissaient de toutes les pages hors accueil.
      siteName: "WS ATLAS",
      type: "website",
      // URL ABSOLUE (SEO 10/12) : un chemin relatif sans metadataBase était
      // résolu par vinext sur http://localhost:3000 (défaut Next) — og:image
      // et twitter:image pointaient localhost en prod.
      images: [
        {
          url: `${SITE_ORIGIN}/og-cover.jpg`,
          width: 1200,
          height: 630,
          alt: "WS ATLAS — War Selection stats",
        },
      ],
    },
  };
}

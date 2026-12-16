import type { Metadata } from "next";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { FavoritesView } from "@/components/player-fav/favorites-view";
import { identity } from "@/lib/atlas-server";
import { chatGPTSignInPath } from "@/app/chatgpt-auth";
import { requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import "../../player-fav.css";

export const dynamic = "force-dynamic";

/** Page privée (favoris du lecteur) : jamais indexée, aucun canonical. */
export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await requestLocale());
  return { title: t("playerFav.page.metaTitle"), robots: { index: false, follow: false } };
}

/** /players/favorites — joueurs favoris (0033). Connecté : favoris du
 *  compte (/api/favorites) ; anonyme : repli localStorage de l'appareil.
 *  La liste est chargée côté client (le rendu serveur ne lit QUE l'état de
 *  session, jamais les favoris d'autrui). */
export default async function FavoritesPage() {
  const { user } = await identity();
  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page">
        <FavoritesView signedIn={!!user} signInHref={chatGPTSignInPath("/players/favorites")} />
      </main>
      <AtlasFooter />
    </>
  );
}

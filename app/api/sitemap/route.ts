// /sitemap.xml (rewrite next.config.ts) — index, ordre stable : partie
// statique, contenu (créateurs/cartes/mods), replays paginés, profils joueurs
// paginés (lib/player-sitemap.ts, lib/content-sitemap.ts). D1 en lecture seule.
import { contentSitemapEntries, replaySitemapEntries } from "@/lib/content-sitemap";
import {
  playerSitemapEntries,
  renderSitemapIndex,
  staticSitemapLastmod,
  xmlResponse,
} from "@/lib/player-sitemap";

export const dynamic = "force-dynamic";

/** Partie indisponible (D1 en erreur) : omise, l'index reste valide. */
const orEmpty = <T>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

export async function GET() {
  const [content, replays, players] = await Promise.all([
    orEmpty(contentSitemapEntries()),
    orEmpty(replaySitemapEntries()),
    orEmpty(playerSitemapEntries()),
  ]);
  return xmlResponse(
    renderSitemapIndex({ staticLastmod: staticSitemapLastmod, content, replays, players }),
  );
}

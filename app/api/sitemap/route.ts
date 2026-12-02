// /sitemap.xml (rewrite next.config.ts) — index : partie statique + profils
// joueurs paginés (cf. lib/player-sitemap.ts). D1 en lecture seule.
import {
  playerSitemapEntries,
  renderSitemapIndex,
  staticSitemapLastmod,
  xmlResponse,
} from "@/lib/player-sitemap";

export const dynamic = "force-dynamic";

export async function GET() {
  let entries: Awaited<ReturnType<typeof playerSitemapEntries>> = [];
  try {
    entries = await playerSitemapEntries();
  } catch {
    // D1 indisponible : l'index reste valide avec la seule partie statique.
  }
  return xmlResponse(renderSitemapIndex(entries, staticSitemapLastmod));
}

// /sitemap-players-<n>.xml (rewrite next.config.ts) — profils joueurs, page n
// (1-indexée, ≤ PLAYER_SITEMAP_PAGE_SIZE URL). n hors bornes ou non canonique
// (0, 01, abc…) → 404. D1 en lecture seule (cf. lib/player-sitemap.ts).
import {
  pageCount,
  pageSlice,
  parsePageParam,
  playerSitemapEntries,
  renderPlayersUrlset,
  xmlResponse,
} from "@/lib/player-sitemap";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n: raw } = await params;
  let entries;
  try {
    entries = await playerSitemapEntries();
  } catch {
    return new Response("sitemap temporairement indisponible\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" },
    });
  }
  const n = parsePageParam(raw, pageCount(entries.length));
  if (n === null) {
    return new Response("not found\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return xmlResponse(renderPlayersUrlset(pageSlice(entries, n)));
}

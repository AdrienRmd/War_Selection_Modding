// /sitemap-replays-<n>.xml (rewrite next.config.ts) — replays publiés, page n
// (1-indexée, ≤ REPLAY_SITEMAP_PAGE_SIZE URL), loc /replay/<code>. n hors
// bornes ou non canonique → 404. D1 en lecture seule (lib/content-sitemap.ts).
import {
  REPLAY_SITEMAP_PAGE_SIZE,
  renderReplaysUrlset,
  replaySitemapEntries,
} from "@/lib/content-sitemap";
import { pageCount, pageSlice, parsePageParam, xmlResponse } from "@/lib/player-sitemap";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n: raw } = await params;
  let entries;
  try {
    entries = await replaySitemapEntries();
  } catch {
    return new Response("sitemap temporairement indisponible\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" },
    });
  }
  const n = parsePageParam(raw, pageCount(entries.length, REPLAY_SITEMAP_PAGE_SIZE));
  if (n === null) {
    return new Response("not found\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return xmlResponse(renderReplaysUrlset(pageSlice(entries, n, REPLAY_SITEMAP_PAGE_SIZE)));
}

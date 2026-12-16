// /sitemap-content.xml (rewrite next.config.ts) — fiches créateurs publiées,
// cartes et mods communautaires approuvés et publics. Aucun contenu → 404
// (fichier absent de l'index). D1 en lecture seule (lib/content-sitemap.ts).
import { contentSitemapEntries, renderContentUrlset } from "@/lib/content-sitemap";
import { xmlResponse } from "@/lib/player-sitemap";

export const dynamic = "force-dynamic";

export async function GET() {
  let entries;
  try {
    entries = await contentSitemapEntries();
  } catch {
    return new Response("sitemap temporairement indisponible\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" },
    });
  }
  if (!entries.length) {
    return new Response("not found\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return xmlResponse(renderContentUrlset(entries));
}

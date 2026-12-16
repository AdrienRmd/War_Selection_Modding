import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sitemap (02/12/2026, étendu 16/12) : /sitemap.xml est un index servi par
  // route (partie statique public/sitemap-static.xml + contenu, replays et
  // profils joueurs paginés depuis D1).
  // Les rewrites « afterFiles » passent après public/ : aucun fichier
  // public/sitemap.xml ne doit exister (il masquerait l'index).
  async rewrites() {
    return [
      { source: "/sitemap.xml", destination: "/api/sitemap" },
      { source: "/sitemap-players-:n(\\d+).xml", destination: "/api/sitemap/players/:n" },
      { source: "/sitemap-replays-:n(\\d+).xml", destination: "/api/sitemap/replays/:n" },
      { source: "/sitemap-content.xml", destination: "/api/sitemap/content" },
      // URL propre d'un replay (SEO 16/12/2026) : /replay/<code> sert la page
      // /replay inchangée (?code=). Code canonique uniquement ; la forme query
      // reste servie mais bloquée par robots.txt et canonisée vers celle-ci.
      { source: "/replay/:code([A-Za-z0-9]{11})", destination: "/replay?code=:code" },
    ];
  },
};

export default nextConfig;

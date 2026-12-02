import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sitemap (02/12/2026) : /sitemap.xml est un index servi par route (partie
  // statique public/sitemap-static.xml + profils joueurs paginés depuis D1).
  // Les rewrites « afterFiles » passent après public/ : aucun fichier
  // public/sitemap.xml ne doit exister (il masquerait l'index).
  async rewrites() {
    return [
      { source: "/sitemap.xml", destination: "/api/sitemap" },
      { source: "/sitemap-players-:n(\\d+).xml", destination: "/api/sitemap/players/:n" },
    ];
  },
};

export default nextConfig;

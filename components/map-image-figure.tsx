"use client";
import { useT } from "@/components/i18n-catalog";

/** m15b (17/12/2026) — image de la carte EN GRAND sur la fiche publique
 *  /maps/<slug>, sous « Gameplay et instructions » : responsive, chargement
 *  différé, alt descriptif localisé, clic → image en taille réelle (nouvel
 *  onglet). Source = couverture servie par /api/atlas/files/<id>?type=cover. */
export function MapImageFigure({ mapId, title }: { mapId: string; title: string }) {
  const tk = useT();
  const src = `/api/atlas/files/${encodeURIComponent(mapId)}?type=cover`;
  return (
    <figure className="map-image-figure" data-testid="map-image">
      <a
        href={src}
        target="_blank"
        rel="noopener"
        aria-label={tk("pages.archives.mapImageOpen")}
        title={tk("pages.archives.mapImageOpen")}
      >
        <img
          src={src}
          alt={tk("pages.archives.mapImageAlt", { title })}
          loading="lazy"
          decoding="async"
        />
      </a>
    </figure>
  );
}

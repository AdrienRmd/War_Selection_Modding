/* Visuel PAR DÉFAUT d'un mod sans image (vague UI-v3 16/12/2026).
 * Les mods n'ont aujourd'hui AUCUN champ image (lib/creator-mods.ts) : ce
 * visuel occupe systématiquement la zone de couverture de la carte vitrine.
 * Purement décoratif (aria-hidden) : le titre et le type sont dans le corps.
 * Motif : trame « plan » + pièce de puzzle dans un médaillon, jetons --ds-*
 * uniquement (app/pages-ds.css, .pg-modart). Aucune animation. Module sans
 * "use client" ni hook : rendu serveur. */
import { Puzzle } from "lucide-react";

export function ModPlaceholderArt() {
  return (
    <span className="pg-modart" aria-hidden="true">
      <span className="pg-modart-grid" />
      <span className="pg-modart-piece pg-modart-piece--a">
        <Puzzle size={44} strokeWidth={1.25} />
      </span>
      <span className="pg-modart-piece pg-modart-piece--b">
        <Puzzle size={22} strokeWidth={1.5} />
      </span>
      <span className="pg-modart-medal">
        <Puzzle size={30} strokeWidth={1.75} />
      </span>
    </span>
  );
}

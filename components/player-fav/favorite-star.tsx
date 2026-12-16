"use client";
/** Étoile « favori » d'une fiche joueur (0033). Connecté : favori du
 *  compte ; anonyme : repli localStorage (cf. favorites-store). Cible
 *  44×44, aria-pressed, libellé explicite avec le nom du joueur. */
import { Star } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { isPending, toggleFavorite, useFavorites } from "./favorites-store";

export function FavoriteStar({ name, signedIn }: { name: string; signedIn: boolean }) {
  const t = useT();
  const { ready, items, error } = useFavorites(signedIn);
  const on = items.some((i) => i.name === name);
  return (
    <span className="pf pf-star-wrap">
      <button
        type="button"
        className="pf-star"
        aria-pressed={on}
        aria-label={t(on ? "playerFav.star.remove" : "playerFav.star.add", { name })}
        title={t(on ? "playerFav.star.remove" : "playerFav.star.add", { name })}
        disabled={!ready || isPending(name)}
        data-on={on ? "" : undefined}
        onClick={() => void toggleFavorite(name)}
      >
        <Star size={20} aria-hidden="true" fill={on ? "currentColor" : "none"} />
        <span className="pf-star-label">{t(on ? "playerFav.star.on" : "playerFav.star.off")}</span>
      </button>
      {error ? (
        <span className="pf-error" role="status">
          {t(`playerFav.errors.${error}`)}
        </span>
      ) : null}
    </span>
  );
}

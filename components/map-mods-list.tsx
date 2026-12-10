"use client";
import { T, useI18n } from "@/components/i18n";
import { localizeModLine, parseModList } from "@/lib/map-mods";

/** Rendu « Mods requis et ordre de chargement » : liste numérotée, l'ordre =
 *  ordre de chargement. Ancien texte libre : relu ligne par ligne (chaque
 *  ligne = un item, dégradation documentée). Vide → message `empty`. */
export function MapModsList({ text, empty }: { text: string | null | undefined; empty: string }) {
  const { locale } = useI18n();
  const items = parseModList(text);
  if (!items.length)
    return (
      <p className="map-mods-none">
        <T text={empty} />
      </p>
    );
  return (
    <ol className="map-mods-list" data-testid="map-mods-list">
      {items.map((item, i) => (
        <li key={i}>{localizeModLine(item, locale)}</li>
      ))}
    </ol>
  );
}

"use client";
/** Texte de catalogue rendu côté client depuis une page serveur
 *  (useT est un hook : la page RSC ne peut pas l'appeler elle-même). */
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";

export function CatalogText({ k }: { k: CatalogKey }) {
  const t = useT();
  return <>{t(k)}</>;
}

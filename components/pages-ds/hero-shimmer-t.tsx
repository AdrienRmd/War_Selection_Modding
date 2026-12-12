"use client";
/** Titre « balayage de relevé » (HeroShimmerTitle, /createurs) pour les pages
 *  dont les libellés passent par le dictionnaire historique (clé zh → fr/en,
 *  comme <T>) : la traduction suit la langue active côté client, sans
 *  rechargement. Utilisé par /submit et /submit/mod (12/12/2026). */
import { useI18n } from "@/components/i18n";
import { HeroShimmerTitle } from "@/components/pages-ds/hero-title";

export function HeroShimmerT({ text }: { text: string }) {
  const { t } = useI18n();
  return <HeroShimmerTitle text={t(text)} />;
}

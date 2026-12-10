"use client";
/** Hook client du catalogue i18n typé (refonte M0) : locale du
 *  LocaleProvider existant (cookie > Accept-Language), clés typées.
 *  Côté serveur : makeT(await requestLocale()) depuis lib/i18n/catalog. */
import { useMemo } from "react";
import { useI18n } from "@/components/i18n";
import { makeT, localizeCatalogVars } from "@/lib/i18n/catalog";

export function useT() {
  const { locale } = useI18n();
  return useMemo(() => makeT(locale), [locale]);
}

/** Libellé de catalogue rendu côté client (suit le changement de langue
 *  sans rechargement) — utilisable depuis un composant serveur.
 *  `localizeVars` : les variables chaîne passent d'abord par le dictionnaire
 *  historique (lib/french.ts / lib/english.ts, clés chinoises) — pour les
 *  valeurs canoniques stockées en chinois (ex. catégorie de carte
 *  « 自定义玩法 »), sinon interpolées telles quelles dans la phrase traduite. */
export function Tk({
  k,
  vars,
  localizeVars = false,
}: {
  k: import("@/lib/i18n/catalog").CatalogKey;
  vars?: import("@/lib/i18n/catalog").CatalogVars;
  localizeVars?: boolean;
}) {
  const { locale } = useI18n();
  const t = useT();
  return <>{t(k, localizeVars && vars ? localizeCatalogVars(vars, locale) : vars)}</>;
}

"use client";
/** Hook client du catalogue i18n typé (refonte M0) : locale du
 *  LocaleProvider existant (cookie > Accept-Language), clés typées.
 *  Côté serveur : makeT(await requestLocale()) depuis lib/i18n/catalog. */
import { useMemo } from "react";
import { useI18n } from "@/components/i18n";
import { makeT } from "@/lib/i18n/catalog";

export function useT() {
  const { locale } = useI18n();
  return useMemo(() => makeT(locale), [locale]);
}

/** Libellé de catalogue rendu côté client (suit le changement de langue
 *  sans rechargement) — utilisable depuis un composant serveur. */
export function Tk({ k, vars }: { k: import("@/lib/i18n/catalog").CatalogKey; vars?: import("@/lib/i18n/catalog").CatalogVars }) {
  const t = useT();
  return <>{t(k, vars)}</>;
}

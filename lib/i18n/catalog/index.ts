/** Catalogue i18n typé (refonte M0, 05/12/2026) — pour le NOUVEAU code
 *  uniquement. L'ancien moteur (lib/i18n.ts, clés = chaînes chinoises) reste
 *  en place et n'est pas touché. Repli : locale demandée → en (référence)
 *  → la clé elle-même (jamais de chaîne vide). Module pur (client/serveur). */
import { en } from "./en";
import { fr } from "./fr";
import { ru } from "./ru";
import { zh } from "./zh";
import type { CatalogKey, CatalogLocale, CatalogShape, CatalogVars } from "./types";
import { translate } from "@/lib/i18n";

export type { CatalogKey, CatalogLocale, CatalogShape, CatalogVars } from "./types";

export const catalogs: Record<CatalogLocale, CatalogShape> = { en, fr, zh, ru };

/** Langue de repli finale du catalogue. */
export const FALLBACK_LOCALE: CatalogLocale = "en";

function lookup(catalog: CatalogShape, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !Object.hasOwn(node, part)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

export function interpolate(text: string, vars?: CatalogVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

/** Traduit une clé typée dans une locale (repli en → clé). */
export function translateKey(locale: CatalogLocale, key: CatalogKey, vars?: CatalogVars): string {
  const text = lookup(catalogs[locale] ?? catalogs[FALLBACK_LOCALE], key) ?? lookup(catalogs[FALLBACK_LOCALE], key) ?? key;
  return interpolate(text, vars);
}

/** Fabrique un t() lié à une locale : `const t = makeT("fr"); t("nav.replay")`. */
export const makeT =
  (locale: CatalogLocale) =>
  (key: CatalogKey, vars?: CatalogVars): string =>
    translateKey(locale, key, vars);

/** Variables chaîne traduites par le dictionnaire historique (clés
 *  chinoises canoniques → fr/en/ru) ; nombres et chaînes inconnues inchangés. */
export function localizeCatalogVars(vars: CatalogVars, locale: CatalogLocale): CatalogVars {
  if (locale === "zh") return vars;
  const out: CatalogVars = {};
  for (const [name, value] of Object.entries(vars))
    out[name] = typeof value === "string" ? translate(value, locale) : value;
  return out;
}

/** Types du catalogue i18n typé (refonte M0). */
import type { en } from "./en";

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Forme imposée à fr.ts / zh.ts / ru.ts : mêmes clés que en.ts, valeurs string. */
export type CatalogShape = Widen<typeof en>;

type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Clé pointée valide (« nav.replay », « replay.axes.economy »…). */
export type CatalogKey = Paths<CatalogShape>;

export type CatalogLocale = "en" | "fr" | "zh" | "ru";
export type CatalogVars = Record<string, string | number>;

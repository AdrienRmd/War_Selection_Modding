"use client";
/** Lien discret « Comment c'est calculé ? » vers /methodologie (mission
 *  lane-methodologie, 11/12/2026). Posé à côté des notes, lettres, axes,
 *  exploits, du classement et du profil pour que chacun puisse vérifier
 *  d'où vient un chiffre. Styles : app/ds/ds.css (.ds-method-link). */
import { CircleHelp } from "lucide-react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";

/** Ancres de app/methodologie/page.tsx (une par section). */
export const METHOD_ANCHORS = [
  "summary",
  "rating",
  "grades",
  "dna",
  "percentiles",
  "metric-grades",
  "exploits",
  "army",
  "ladder",
  "xp",
  "counters",
  "limits",
] as const;
export type MethodAnchor = (typeof METHOD_ANCHORS)[number];

export const methodHref = (anchor?: MethodAnchor): string =>
  anchor ? `/methodologie#${anchor}` : "/methodologie";

export function MethodLink({
  anchor,
  labelKey = "methodology.link.how",
  className,
}: {
  anchor?: MethodAnchor;
  labelKey?: CatalogKey;
  className?: string;
}) {
  const t = useT();
  return (
    <Link className={className ? `ds-method-link ${className}` : "ds-method-link"} href={methodHref(anchor)}>
      <CircleHelp size={13} aria-hidden="true" />
      <span>{t(labelKey)}</span>
    </Link>
  );
}

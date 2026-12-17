"use client";
/** Titre « balayage de relevé » (HeroShimmerTitle, /createurs) pour les pages
 *  dont les libellés passent par le dictionnaire historique (clé zh → fr/en,
 *  comme <T>) : la traduction suit la langue active côté client, sans
 *  rechargement. Utilisé par /submit et /submit/mod (12/12/2026).
 *  16/12/2026 : second passage du filet quand le titre, sorti de la vue au
 *  défilement, y revient (une fois ; rien sous prefers-reduced-motion).
 *  m16b-visuals (17/12/2026) : variante HeroShimmerTk (clé du catalogue
 *  typé, comme <Tk>) — même comportement, pour les heros de la famille
 *  unique (/createurs, /maps, /mods, /players, /stats, /replay). */
import { useEffect, useId } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { HeroShimmerTitle } from "@/components/pages-ds/hero-title";
import type { CatalogKey } from "@/lib/i18n/catalog";

/** Borne la course du filet à la fin réelle du texte et rejoue le balayage
 *  une fois quand le titre revient dans la vue. */
function useShimmerScan(id: string) {
  useEffect(() => {
    const text = document.getElementById(id);
    const el = text?.parentElement;
    if (!text || !el || typeof IntersectionObserver === "undefined") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // course du filet bornée à la fin réelle du texte (titre sur 2 lignes :
    // la boîte est plus large que les lignes) — repli CSS : 104 %
    const fit = () => {
      const left = el.getBoundingClientRect().left;
      const right = Math.max(...Array.from(text.getClientRects(), (r) => r.right));
      if (Number.isFinite(right))
        el.style.setProperty("--pg-scan-end", Math.round(right - left + 10) + "px");
    };
    fit();
    window.addEventListener("resize", fit);
    let left = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          left = true;
          return;
        }
        if (!left) return;
        el.classList.add("pg-shimmer-replay");
        io.disconnect();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [id]);
}

export function HeroShimmerT({ text }: { text: string }) {
  const { t } = useI18n();
  const id = useId();
  useShimmerScan(id);
  return <HeroShimmerTitle text={t(text)} id={id} />;
}

/** Même titre, libellé tiré du catalogue typé (clé CatalogKey). */
export function HeroShimmerTk({ k }: { k: CatalogKey }) {
  const t = useT();
  const id = useId();
  useShimmerScan(id);
  return <HeroShimmerTitle text={t(k)} id={id} />;
}

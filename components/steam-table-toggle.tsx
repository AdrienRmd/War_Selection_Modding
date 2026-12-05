"use client";
/** Tableau mensuel /steam : n'affiche d'abord que les 24 derniers mois
 *  (lignes `.older` masquées en CSS — app/pages-ds.css tant que data-expanded="false"), avec un
 *  bouton « Afficher les N mois précédents » — les 86+ lignes restent dans
 *  le HTML (SEO, impression), seule la longueur visuelle change. */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useT } from "@/components/i18n-catalog";

export function SteamTableToggle({
  hiddenCount,
  children,
}: {
  hiddenCount: number;
  children: React.ReactNode;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="pg-table-wrap" data-expanded={expanded || hiddenCount === 0}>
      {children}
      {hiddenCount > 0 ? (
        <button
          type="button"
          className="pg-btn pg-btn--ghost pg-table-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          <ChevronDown size={16} aria-hidden="true" />
          {expanded
            ? t("pages.live.hideOlder")
            : t("pages.live.showOlder", { n: hiddenCount })}
        </button>
      ) : null}
    </div>
  );
}

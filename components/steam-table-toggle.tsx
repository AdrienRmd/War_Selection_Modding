"use client";
/** Tableau mensuel /steam : n'affiche d'abord que les 24 derniers mois
 *  (lignes `.older` masquées en CSS tant que data-expanded="false"), avec un
 *  bouton « Afficher les N mois précédents » — les 86+ lignes restent dans
 *  le HTML (SEO, impression), seule la longueur visuelle change. */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/components/i18n";

export function SteamTableToggle({
  hiddenCount,
  children,
}: {
  hiddenCount: number;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="steam-table-wrap" data-expanded={expanded || hiddenCount === 0}>
      {children}
      {hiddenCount > 0 ? (
        <button
          type="button"
          className="steam-table-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          <ChevronDown size={16} aria-hidden="true" />
          {expanded
            ? t("收起较早的月份")
            : t("显示之前的 ${n} 个月").replace("${n}", String(hiddenCount))}
        </button>
      ) : null}
    </div>
  );
}

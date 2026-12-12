"use client";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { nextBatchSize, PROGRESSIVE_STEP } from "@/lib/progressive-limit";

/**
 * Pied de liste paginée (/units, /researches) : compteur discret « N sur
 * total » + bouton « en afficher 20 de plus ». Le bouton disparaît quand
 * tout est affiché ; rien n'est rendu si la liste tient dans un seul lot.
 */
export function ProgressiveMore({
  shown,
  total,
  limit,
  onMore,
  label,
}: {
  shown: number;
  total: number;
  limit: number;
  onMore: () => void;
  /** Libellé du bouton pour un lot de `count` éléments (clé template i18n). */
  label: (count: number) => string;
}) {
  const { t } = useI18n();
  const batch = nextBatchSize(limit, total);
  if (total <= PROGRESSIVE_STEP) return null;
  return (
    <div className="units-more">
      <p className="units-more-count" aria-live="polite">
        {t(`已显示 ${shown} 项，共 ${total} 项`)}
      </p>
      {batch > 0 ? (
        <button type="button" className="units-more-button" onClick={onMore}>
          <ChevronDown size={16} aria-hidden="true" />
          {label(batch)}
        </button>
      ) : null}
    </div>
  );
}

"use client";
/** Recherches horodatées, dans l'ordre chronologique (référence : v1
 *  player-stats-tabs, onglet Research — icône + nom localisé + horloge).
 *  Les passages d'âge sont mis en avant (liseré ambre). */
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { researchDisplayName, researchIconUrl } from "@/lib/replay/wsva-view";
import type { ResearchStep } from "./model";
import { fmtClock } from "./format";

export function ResearchTimeline({ steps }: { steps: ResearchStep[] }) {
  const t = useT();
  const { locale } = useI18n();
  if (steps.length === 0) return null;
  return (
    <div className="rv-rtl">
      <p className="rv-faint rv-rtl-count">
        {t("replay.ui.compare.timelineCount", { n: steps.length })}
      </p>
      <ol className="rv-rtl-list">
        {steps.map((s, i) => {
          const icon = researchIconUrl(s.id);
          const age = s.type === "researchTypeAgeTransition";
          return (
            <li key={`${s.id}-${s.t}-${i}`} className="rv-rtl-item" data-age={age ? "" : undefined}>
              <span className="rv-rtl-time ds-num">{fmtClock(s.t)}</span>
              {icon ? (
                <img src={icon} alt="" width={22} height={22} loading="lazy" decoding="async" />
              ) : (
                <span className="rv-rtl-dot" aria-hidden="true" />
              )}
              <span className="rv-rtl-name">{researchDisplayName(s.id, locale) || `#${s.id}`}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

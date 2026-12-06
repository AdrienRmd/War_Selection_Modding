"use client";
/** Journal des recherches d'un joueur (mission m13) — timeline horodatée
 *  « Chaussures en fourrure 02:24 · Âge du bronze 06:40 · … », filtrable
 *  par type officiel, avec l'écart au plus rapide de la partie pour la même
 *  recherche. Données : `PlayerSheet.researches.steps` (types officiels
 *  researchType*, noms localisés via lib/researches → wsva-view). */
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { researchDisplayName, researchIconUrl } from "@/lib/replay/wsva-view";
import type { MatchSheet, PlayerSheet } from "./model";
import { clock2 } from "./decisive-events";

export const STEP_TYPES = [
  "researchTypeAgeTransition",
  "researchTypeEco",
  "researchTypePop",
  "researchTypeTerritory",
  "researchTypeCombat",
  "researchTypeUnit",
  "researchTypeWonderTransition",
  "researchTypeBuff",
  "researchTypeOther",
] as const;

const normType = (type: string) =>
  (STEP_TYPES as readonly string[]).includes(type) ? type : "researchTypeOther";

/** Plus rapide de la partie par id de recherche (secondes). */
export function fastestByResearch(sheet: MatchSheet): Map<number, number> {
  const best = new Map<number, number>();
  for (const p of sheet.players)
    for (const s of p.researches.steps) {
      const cur = best.get(s.id);
      if (cur === undefined || s.t < cur) best.set(s.id, s.t);
    }
  return best;
}

export function ResearchSteps({ sheet, player }: { sheet: MatchSheet; player: PlayerSheet }) {
  const t = useT();
  const { locale } = useI18n();
  const [filter, setFilter] = useState<string | null>(null);
  const steps = player.researches.steps;
  if (steps.length === 0) return null;
  const best = fastestByResearch(sheet);
  const present = STEP_TYPES.filter((ty) => steps.some((s) => normType(s.type) === ty));
  const shown = filter ? steps.filter((s) => normType(s.type) === filter) : steps;
  const typeLabel = (ty: string) => t(`replay.ui.research.types.${ty}` as CatalogKey);

  return (
    <div className="rv-panel rv-steps">
      <h3 className="rv-h3">
        {t("replay.ui.steps.title")}{" "}
        <span className="rv-faint">{t("replay.ui.steps.count", { n: shown.length })}</span>
      </h3>
      <p className="rv-impact-lead">{t("replay.ui.steps.lead", { name: player.name })}</p>
      {present.length > 1 ? (
        <div className="rv-steps-filter" role="group" aria-label={t("replay.ui.steps.title")}>
          <button
            type="button"
            className="rv-chip"
            aria-pressed={filter === null}
            onClick={() => setFilter(null)}
          >
            {t("replay.ui.steps.all")}
          </button>
          {present.map((ty) => (
            <button
              key={ty}
              type="button"
              className="rv-chip"
              data-type={ty}
              aria-pressed={filter === ty}
              onClick={() => setFilter(filter === ty ? null : ty)}
            >
              <span className="rv-step-dot" data-type={ty} aria-hidden="true" />
              {typeLabel(ty)}
            </button>
          ))}
        </div>
      ) : null}
      <ol className="rv-steps-list">
        {shown.map((s, i) => {
          const ty = normType(s.type);
          const b = best.get(s.id);
          const delta = b !== undefined ? s.t - b : null;
          const icon = researchIconUrl(s.id);
          return (
            <li
              key={`${s.id}-${s.t}-${i}`}
              className="rv-step"
              data-type={ty}
              data-best={delta === 0 ? "" : undefined}
            >
              {icon ? (
                <img src={icon} alt="" width={22} height={22} loading="lazy" />
              ) : (
                <span className="rv-step-dot" data-type={ty} aria-hidden="true" />
              )}
              <span className="rv-step-name">{researchDisplayName(s.id, locale) || `#${s.id}`}</span>
              <span className="rv-step-time ds-num">{clock2(s.t)}</span>
              <span className="rv-step-delta ds-num">
                <span className="ds-sr-only">{typeLabel(ty)} · </span>
                {delta === 0
                  ? t("replay.ui.steps.best")
                  : delta !== null
                    ? t("replay.ui.steps.vsBest", { d: clock2(delta) })
                    : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

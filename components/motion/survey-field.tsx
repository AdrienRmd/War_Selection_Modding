/** Décor « relevé cartographique » (m16b-visuals, 17/12/2026) — famille
 *  visuelle UNIQUE des grandes sections, extraite du hero /createurs
 *  (référence esthétique) : quadrillage qui dérive, courbes de niveau qui
 *  tournent lentement, halo ambre qui respire. CSS pur (app/ds/ds.css,
 *  .ds-survey), transform/opacity uniquement (compositeur, zéro CLS),
 *  jetons DS seuls, figé sous prefers-reduced-motion et
 *  html[data-motion="off"]. Le masque par défaut garde la zone de lecture
 *  (gauche) quasi vierge ; un contexte peut le surcharger via sa classe.
 *  Le parent doit être positionné (relative + isolation). Composant PUR. */
export function SurveyField({ className }: { className?: string }) {
  return (
    <div className={["ds-survey", className].filter(Boolean).join(" ")} aria-hidden="true">
      <span className="ds-survey-grid" />
      <span className="ds-survey-contours" />
      <span className="ds-survey-glow" />
    </div>
  );
}

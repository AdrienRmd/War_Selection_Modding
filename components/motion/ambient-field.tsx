/** Fond animé « champ d'opérations » (ui-v2, 16/12/2026) — décor CSS pur,
 *  partagé par le hero /replay, la section « Archive de modding » de
 *  l'accueil et le hero /stats. Halos existants (--ds-amber-soft,
 *  --ds-team-blue-soft, --ds-team-red-soft) en dérive lente + anneaux
 *  --ds-line qui respirent ; la variante « radar » ajoute un balayage
 *  discret. Uniquement transform/opacity (composité, zéro CLS), figé sous
 *  prefers-reduced-motion et html[data-motion="off"]. Styles : app/ds/ds.css
 *  (.ds-ambient). Le parent doit être positionné (relative/isolation). */
export function AmbientField({
  variant = "quiet",
  className,
}: {
  /** quiet : derrière du texte (opacité réduite, sans balayage).
   *  radar : emplacement décoratif sans texte (anneaux + balayage). */
  variant?: "quiet" | "radar";
  className?: string;
}) {
  return (
    <div
      className={["ds-ambient", `ds-ambient--${variant}`, className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <span className="ds-ambient-rings" />
      <span className="ds-ambient-halo ds-ambient-halo--amber" />
      <span className="ds-ambient-halo ds-ambient-halo--blue" />
      <span className="ds-ambient-halo ds-ambient-halo--red" />
      {variant === "radar" ? <span className="ds-ambient-sweep" /> : null}
    </div>
  );
}

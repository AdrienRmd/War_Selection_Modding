/** Badge « 6vs6 » / « 3vs3vs3vs3 » (format des équipes, 0034 ; multi-équipes m21) affiché à côté du nombre de
 *  joueurs (fiche /maps/<slug>, liste communautaire, tableau de bord).
 *  Présentationnel pur (pas de "use client") : utilisable depuis une page
 *  serveur comme depuis un composant client. `format` doit déjà être assaini
 *  (publicMap → displayTeamFormat) ; null/vide ⇒ rien n'est rendu. */
export function TeamFormatBadge({
  format,
  title,
}: {
  format: string | null | undefined;
  title?: string;
}) {
  if (!format) return null;
  return (
    <span className="team-format-chip" data-team-format={format} title={title ? `${title} — ${format}` : format}>
      {format}
    </span>
  );
}

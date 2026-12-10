import type { ReactNode } from "react";
import { T } from "@/components/i18n";

/** En-tête de section de la page /account (refonte 10/12/2026) : pastille
 *  d'icône, titre h2 (cible d'aria-labelledby) et description courte.
 *  Présentation seule — aucun état. */
export function AccountSectionHead({
  id,
  icon,
  title,
  text,
  aside,
}: {
  id?: string;
  icon: ReactNode;
  title: string;
  text?: string;
  /** Élément aligné à droite du titre (ex. total). */
  aside?: ReactNode;
}) {
  return (
    <header className="account-head">
      <span className="account-head-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="account-head-text">
        <h2 id={id}>
          <T text={title} />
        </h2>
        {text && (
          <p>
            <T text={text} />
          </p>
        )}
      </div>
      {aside && <div className="account-head-aside">{aside}</div>}
    </header>
  );
}

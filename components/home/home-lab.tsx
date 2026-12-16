"use client";
/** Entrée « Laboratoire de bataille · BÊTA » de l'accueil (16/12/2026).
 *  Sortie de la barre de navigation (trop chargée) et posée juste au-dessus
 *  du bloc « À propos des données ». La page du labo est un HTML statique
 *  autonome (public/lab/battle-table.html, servi sous /lab/battle-table —
 *  « .html » redirige en 307) : lien natif <a>, hors routeur.
 *  16/12 (ui-v2) : agrandie au gabarit d'une carte de section (et non plus
 *  d'une tuile) — grande icône, titre en --ds-text-2xl, description
 *  --ds-text-lg, CTA au format bouton primaire de l'accueil (.home-btn). */
import { ArrowUpRight, FlaskConical } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { Spotlight } from "@/components/motion";

export const BATTLE_LAB_HREF = "/lab/battle-table";

export function HomeLabEntry() {
  const t = useT();
  return (
    <section className="home-section home-lab" aria-label={t("home.lab.title")}>
      <Spotlight className="home-mod home-lab-card ds-card">
        <span className="home-mod-ico" aria-hidden="true">
          <FlaskConical size={30} />
        </span>
        <div className="home-lab-text">
          <h2 className="home-mod-title home-lab-title">
            <a href={BATTLE_LAB_HREF} className="home-mod-link">
              {t("home.lab.title")}
            </a>
            <span className="atlas-beta">{t("home.lab.beta")}</span>
          </h2>
          <p className="home-mod-body home-lab-body">{t("home.lab.body")}</p>
        </div>
        <span className="home-btn home-btn--primary home-lab-cta" aria-hidden="true">
          <span className="home-lab-cta-label">{t("home.lab.cta")}</span>
          <ArrowUpRight className="home-lab-cta-arrow" size={20} />
        </span>
      </Spotlight>
    </section>
  );
}

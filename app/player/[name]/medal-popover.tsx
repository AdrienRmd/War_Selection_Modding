"use client";
/** Médaille cliquable du profil joueur (carte « Médailles les plus
 *  obtenues », 09/12/2026) : bouton natif → Popover Radix du DS
 *  (components/ui/popover). Clavier : Entrée/Espace ouvrent (bouton natif),
 *  le focus passe dans le contenu, Échap ferme et rend le focus au bouton
 *  (DismissableLayer/FocusScope Radix). Descriptions « comment l'obtenir »
 *  rédigées depuis la logique réelle de lib/replay/medals.ts (le code fait
 *  foi) — clés players.profile.pref.medalHow.<clé>. */
import type { CatalogKey, CatalogVars } from "@/lib/i18n/catalog";
import type { PrefMedal } from "@/lib/player-preferences";
import type { PreferencesBasis } from "@/lib/preferences-basis";
import { useT } from "@/components/i18n-catalog";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

type Translate = (key: CatalogKey, vars?: CatalogVars) => string;

const nameKey = (m: PrefMedal) => `players.profile.pref.medalNames.${m.key}` as CatalogKey;

/** Contenu du popover — pur (testable au rendu serveur). */
export function MedalDetails({
  medal,
  basis,
  t,
}: {
  medal: PrefMedal;
  basis: PreferencesBasis;
  t: Translate;
}) {
  return (
    <>
      <PopoverHeader className="pl-medal-pop-head">
        <img src={medal.icon} alt="" width={48} height={48} decoding="async" />
        <div>
          <PopoverTitle className="pl-medal-pop-title">{t(nameKey(medal))}</PopoverTitle>
          <p className="pl-medal-pop-tier" data-tier={medal.tier}>
            {t("players.profile.pref.medalDialog.tierLabel")}
            {" · "}
            {t(`players.profile.pref.medalDialog.tiers.${medal.tier}` as CatalogKey)}
          </p>
        </div>
      </PopoverHeader>
      <h4 className="pl-medal-pop-label">{t("players.profile.pref.medalDialog.howTo")}</h4>
      <PopoverDescription className="pl-medal-pop-how">
        {t(`players.profile.pref.medalHow.${medal.key}` as CatalogKey)}
      </PopoverDescription>
      <p className="pl-medal-pop-total">
        <span>{t("players.profile.pref.medalDialog.totalLabel")}</span>
        <strong className="ds-num">
          {t(
            basis === "year"
              ? "players.profile.pref.medalDialog.totalYear"
              : "players.profile.pref.medalDialog.totalAll",
            { n: medal.count },
          )}
        </strong>
      </p>
    </>
  );
}

/** Ligne de médaille + popover (Radix, non modal). */
export function MedalButton({ medal, basis }: { medal: PrefMedal; basis: PreferencesBasis }) {
  const t = useT();
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className="pl-pref-medal-btn"
        data-tier={medal.tier}
      >
        <img src={medal.icon} alt="" width={32} height={32} loading="lazy" decoding="async" />
        <span className="pl-pref-medal-name">{t(nameKey(medal))}</span>
        <span className="pl-pref-medal-count ds-num">
          {t("players.profile.pref.times", { n: medal.count })}
        </span>
      </PopoverTrigger>
      <PopoverContent className="pl-medal-pop" align="start" collisionPadding={12}>
        <MedalDetails medal={medal} basis={basis} t={t} />
      </PopoverContent>
    </Popover>
  );
}

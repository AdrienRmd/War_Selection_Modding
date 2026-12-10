"use client";
/** Vue « Comment fonctionne l'XP » : textes du catalogue typé (suivent le
 *  changement de langue sans rechargement), échelle générée depuis
 *  app/players/_ranking/tiers.ts (aucun seuil recopié à la main). */
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { InsigniaGlyph } from "../_ranking/insignia";
import { useFormatters } from "../_ranking/form";
import {
  RANK_GROUPS,
  RANK_TIERS,
  XP_THRESHOLDS,
  careerStandingOf,
  groupLevels,
} from "../_ranking/tiers";

export function XpExplainView({ version }: { version: number }) {
  const t = useT();
  const f = useFormatters();
  return (
    <article className="pl-profile pl-xp-page">
      <a className="pl-back" href="/players">
        <span aria-hidden="true">←</span> {t("xp.page.back")}
      </a>
      <header className="pl-hero">
        <p className="ds-eyebrow">{t("xp.page.eyebrow")}</p>
        <h1 className="pl-title">{t("xp.page.title")}</h1>
        <p className="pl-lead">{t("xp.page.lead")}</p>
      </header>

      <section className="pl-section ds-card pl-xp-block" aria-labelledby="xp-formula">
        <h2 id="xp-formula">{t("xp.page.formulaTitle", { v: version })}</h2>
        <ul>
          <li>{t("xp.page.formulaBase")}</li>
          <li>{t("xp.page.formulaPerf")}</li>
          <li>{t("xp.page.formulaFallback")}</li>
          <li>{t("xp.page.formulaLoss")}</li>
          <li>{t("xp.page.formulaFactors")}</li>
        </ul>
        <p className="ds-mono pl-xp-formula">{t("xp.page.formulaRound")}</p>
        <h3>{t("xp.page.boundsTitle")}</h3>
        <ul>
          <li>{t("xp.page.boundsMax")}</li>
          <li>{t("xp.page.boundsMin")}</li>
          <li>{t("xp.page.boundsLoss")}</li>
        </ul>
      </section>

      <section className="pl-section" aria-labelledby="xp-ladder">
        <div className="pl-section-head">
          <h2 id="xp-ladder">{t("xp.page.ladderTitle")}</h2>
          <p>{t("xp.page.ladderLead")}</p>
        </div>
        {RANK_GROUPS.map((group) => {
          const [first, last] = groupLevels(group);
          return (
            <div key={group} className="pl-xp-group ds-card">
              <h3>
                {t(`rank.groups.${group}` as CatalogKey)}
                {group === "generals" ? (
                  <span className="pl-xp-group-note"> · {t("rank.generalsNote")}</span>
                ) : null}
              </h3>
              <table className="pl-table pl-xp-table">
                <thead>
                  <tr>
                    <th scope="col">{t("xp.page.colLevel")}</th>
                    <th scope="col">{t("xp.page.colRank")}</th>
                    <th scope="col" className="pl-c-num">
                      {t("xp.page.colThreshold")}
                    </th>
                    <th scope="col" className="pl-c-num">
                      {t("xp.page.colGames")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RANK_TIERS.slice(first - 1, last).map((tier, i) => {
                    const level = first + i;
                    const xp = XP_THRESHOLDS[level - 1];
                    const career = careerStandingOf(xp);
                    return (
                      <tr key={tier}>
                        <td className="ds-num">{level}</td>
                        <th scope="row">
                          <span className="pl-player">
                            <span
                              className="pl-insignia"
                              data-tier={tier}
                              data-metal={career.metal}
                              aria-hidden="true"
                            >
                              <InsigniaGlyph tier={tier} size={28} />
                            </span>
                            <span>
                              {t(`rank.tiers.${tier}` as CatalogKey)}
                              {tier === "marshal" ? (
                                <span className="pl-xp-marshal">{t("rank.marshalNote")}</span>
                              ) : null}
                            </span>
                          </span>
                        </th>
                        <td className="pl-c-num ds-num">{f.int(xp)}</td>
                        <td className="pl-c-num ds-num">{f.int(Math.ceil(xp / 100))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>

      <section className="pl-section ds-card pl-xp-block" aria-labelledby="xp-shared">
        <h2 id="xp-shared">{t("xp.page.sharedTitle")}</h2>
        <p>{t("xp.page.sharedBody")}</p>
        <h2>{t("xp.page.observedTitle")}</h2>
        <p>{t("xp.page.observedBody")}</p>
        <h2>{t("xp.page.versionTitle")}</h2>
        <p>{t("xp.page.versionBody")}</p>
      </section>
    </article>
  );
}

"use client";
/** Podium MVP (mission M12) : « Champion de la guerre » mis en avant
 *  (note + lettre, part d'impact, titres remportés) puis un champion par
 *  catégorie avec sa part d'équipe en jauge. `focus` = joueur de la fiche
 *  ouverte (mise en avant « ego » de ses titres). */
import { useMemo } from "react";
import { Coins, Crown, Hammer, Swords, Shield, TrendingUp } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { MatchSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { buildPodium, type PodiumCategory } from "./podium";
import { fmtInt, fmtScore, sheetHref } from "./format";

const ICONS: Record<PodiumCategory, typeof Swords> = {
  kills: Swords,
  army: Shield,
  economy: Coins,
  impact: TrendingUp,
  buildings: Hammer,
};

function PlayerLink({
  code,
  name,
  onOpen,
  className,
}: {
  code: string;
  name: string;
  onOpen?: (name: string) => void;
  className?: string;
}) {
  return (
    <a
      href={sheetHref(code, name)}
      className={className}
      onClick={(e) => {
        if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onOpen(name);
      }}
    >
      {name}
    </a>
  );
}

export function MvpPodium({
  sheet,
  ratedAll,
  focus = null,
  onOpen,
}: {
  sheet: MatchSheet;
  ratedAll: Map<string, RatedPlayer>;
  focus?: string | null;
  onOpen?: (name: string) => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const podium = useMemo(() => buildPodium(sheet, ratedAll), [sheet, ratedAll]);
  const { champion, entries } = podium;
  if (!champion && entries.length === 0) return null;
  const myTitles = focus ? entries.filter((e) => e.name === focus).length : 0;

  return (
    <section className="rv-podium" aria-labelledby="rv-podium-title">
      <header className="rv-podium-head">
        <h2 id="rv-podium-title" className="rv-h3">
          {t("replay.ui.podium.title")}
        </h2>
        {focus && myTitles > 0 && champion?.name !== focus ? (
          <span className="rv-podium-mine">
            {t("replay.ui.podium.yourTitles", { n: myTitles })}
          </span>
        ) : null}
      </header>
      <div className="rv-podium-grid">
        {champion ? (
          <Reveal className="rv-champion-wrap">
            <div
              className={`rv-champion ds-card${focus === champion.name ? " is-me" : ""}`}
              data-side={champion.side ?? undefined}
            >
              <p className="rv-champion-eyebrow">
                <Crown size={15} aria-hidden="true" />
                {t("replay.ui.podium.champion")}
              </p>
              <PlayerLink
                code={sheet.code}
                name={champion.name}
                onOpen={onOpen}
                className="rv-champion-name"
              />
              <div className="rv-champion-body">
                {champion.grade ? (
                  <span
                    className="ds-grade rv-champion-grade"
                    data-grade={champion.grade}
                    aria-hidden="true"
                  >
                    {champion.grade}
                  </span>
                ) : null}
                <dl className="rv-champion-facts">
                  <div>
                    <dt>{t("replay.rating")}</dt>
                    <dd className="ds-num">
                      {fmtScore(champion.score, locale)}
                      <span className="rv-faint">{` ${t("replay.ui.sheet.outOf")}`}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("replay.ui.sheet.share")}</dt>
                    <dd className="ds-num">{`${champion.share} %`}</dd>
                  </div>
                  {champion.titles > 0 ? (
                    <div>
                      <dt>{t("replay.ui.podium.titles")}</dt>
                      <dd className="ds-num">{`${champion.titles} / ${entries.length}`}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
              <p className="ds-sr-only">
                {`${t("replay.ui.podium.champion")} : ${champion.name}, ${t("replay.rating")} ${fmtScore(champion.score, locale)} ${t("replay.ui.sheet.outOf")}${champion.grade ? `, ${champion.grade}` : ""}`}
              </p>
            </div>
          </Reveal>
        ) : null}
        <ol className="rv-podium-list">
          {entries.map((e, i) => {
            const Icon = ICONS[e.category];
            const isChamp = champion?.name === e.name;
            const pct = e.teamShare;
            return (
              <Reveal as="li" index={i + 1} key={e.category} className="rv-podium-li">
                <div
                  className={`rv-podium-item${focus === e.name ? " is-me" : ""}`}
                  data-side={e.side ?? undefined}
                  data-cat={e.category}
                >
                  <span className="rv-podium-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className="rv-podium-cat">
                    {t(`replay.ui.podium.cat.${e.category}` as CatalogKey)}
                  </span>
                  <span className="rv-podium-who">
                    <PlayerLink
                      code={sheet.code}
                      name={e.name}
                      onOpen={onOpen}
                      className="rv-podium-name"
                    />
                    {isChamp ? (
                      <Crown
                        size={12}
                        className="rv-podium-crown"
                        aria-label={t("replay.ui.podium.champion")}
                      />
                    ) : null}
                  </span>
                  <span className="rv-podium-value rv-faint ds-num">
                    {t(`replay.ui.podium.unit.${e.category}` as CatalogKey, {
                      n: fmtInt(e.value, locale),
                    })}
                  </span>
                  <span className="rv-podium-share">
                    <span className="rv-podium-bar" aria-hidden="true">
                      <span
                        style={
                          {
                            "--pct": pct !== null ? Math.min(1, pct / 100) : 0,
                          } as React.CSSProperties
                        }
                      />
                    </span>
                    <span className="ds-num rv-podium-pct">
                      {pct !== null ? `${pct} %` : "—"}
                      <span className="ds-sr-only">{` ${t("replay.ui.podium.ofTeam")}`}</span>
                    </span>
                  </span>
                </div>
              </Reveal>
            );
          })}
        </ol>
      </div>
      <p className="rv-faint rv-podium-note">{t("replay.ui.podium.note")}</p>
    </section>
  );
}

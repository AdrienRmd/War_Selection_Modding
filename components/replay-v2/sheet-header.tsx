"use client";
/** En-tête de la fiche de combat : identité, note + lettre, radar 5 axes,
 *  3 exploits phares, liseré « Player of the Match ». */
import { Crown, Shield, Skull, Trophy } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Counter, Reveal, Tilt } from "@/components/motion";
import { RATING_AXES, type RatingAxis } from "@/lib/replay/rating";
import { researchDisplayName, researchIconUrl } from "@/lib/replay/wsva-view";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { MethodLink } from "@/components/method-link";
import { Radar } from "./charts";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { fmtClock, fmtMetric, fmtScore } from "./format";

export function teamLabelKey(side: 0 | 1 | null): CatalogKey | null {
  return side === 0 ? "replay.ui.match.teamBlue" : side === 1 ? "replay.ui.match.teamRed" : null;
}

/** Axes moyens d'un ensemble de joueurs (null si aucun connu). */
export function averageAxes(rated: RatedPlayer[]): Record<RatingAxis, number | null> {
  const out = {} as Record<RatingAxis, number | null>;
  for (const a of RATING_AXES) {
    const xs = rated.map((r) => r.rating.axes[a]).filter((v): v is number => v !== null);
    out[a] = xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
  }
  return out;
}

export function GradeBlock({ rated, size = "lg" }: { rated: RatedPlayer; size?: "lg" | "sm" }) {
  const t = useT();
  const { locale } = useI18n();
  const { score, grade } = rated.rating;
  if (score === null || grade === null) {
    return (
      <div className={`rv-grade rv-grade--${size}`}>
        <span className="rv-grade-none">{t("replay.ui.sheet.noRating")}</span>
      </div>
    );
  }
  return (
    <div className={`rv-grade rv-grade--${size}`}>
      <span className="ds-grade rv-grade-letter" data-grade={grade} aria-hidden="true">
        {grade}
      </span>
      <span className="rv-grade-score">
        <Counter
          value={score}
          decimals={1}
          format={(n) => fmtScore(n, locale)}
          className="rv-grade-num"
        />
        <span className="rv-grade-out">{t("replay.ui.sheet.outOf")}</span>
      </span>
      <span className="ds-sr-only">{`${t("replay.rating")} ${fmtScore(score, locale)} ${t("replay.ui.sheet.outOf")}, ${grade}`}</span>
    </div>
  );
}

export function SheetHeader({
  sheet,
  player,
  rated,
  all,
  benchN = 0,
}: {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
  all: RatedPlayer[];
  benchN?: number;
}) {
  const t = useT();
  const { locale } = useI18n();
  const potm = rated.rating.playerOfTheMatch;
  const teamKey = teamLabelKey(player.side);
  const ageIcon = player.lastAgeResearch !== null ? researchIconUrl(player.lastAgeResearch) : "";
  const ageName =
    player.lastAgeResearch !== null ? researchDisplayName(player.lastAgeResearch, locale) : "";
  const avg = averageAxes(all);
  const axes = RATING_AXES.map((a) => ({ id: a, label: t(`replay.axes.${a}` as CatalogKey) }));
  const scopeText =
    rated.rating.scope === "global"
      ? t("replay.ui.sheet.scopeGlobal", {
          n: rated.rating.sampleSize,
          mode: t(`replay.ui.modes.${sheet.mode}` as CatalogKey),
        })
      : t("replay.ui.sheet.scopeMatch", { n: sheet.players.length });
  return (
    <section
      className={`rv-sheet-head ds-card${potm ? " is-potm" : ""}`}
      data-side={player.side ?? undefined}
      aria-labelledby="rv-sheet-name"
    >
      {potm ? (
        <p className="rv-potm">
          <Crown size={14} aria-hidden="true" />
          {t("replay.playerOfTheMatch")}
        </p>
      ) : null}
      <div className="rv-sheet-grid">
        <div className="rv-id">
          <p className="ds-eyebrow rv-eyebrow">{t("replay.ui.sheet.eyebrow")}</p>
          <h1 id="rv-sheet-name" className="rv-id-name">
            {player.name}
          </h1>
          <ul className="rv-id-tags">
            {teamKey ? (
              <li className="rv-chip rv-chip--team" data-side={player.side}>
                <Shield size={13} aria-hidden="true" />
                {t(teamKey)}
              </li>
            ) : null}
            <li className="rv-chip rv-chip--result" data-win={player.win ? "" : undefined}>
              {player.win ? (
                <Trophy size={13} aria-hidden="true" />
              ) : (
                <Skull size={13} aria-hidden="true" />
              )}
              {player.win ? t("replay.ui.match.victory") : t("replay.ui.match.defeat")}
            </li>
            {player.squad !== null ? (
              <li className="rv-chip">{t("replay.ui.sheet.squad", { n: player.squad })}</li>
            ) : null}
            {player.mmr !== null ? (
              <li className="rv-chip ds-mono">{t("replay.ui.sheet.mmr", { n: player.mmr })}</li>
            ) : null}
          </ul>
          <dl className="rv-id-facts">
            {ageName ? (
              <div>
                <dt>{t("replay.ui.sheet.age")}</dt>
                <dd className="rv-age">
                  {ageIcon ? (
                    <img src={ageIcon} alt="" width={20} height={20} loading="lazy" />
                  ) : null}
                  {ageName}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>{t("replay.ui.sheet.share")}</dt>
              <dd className="ds-num">{`${player.share} %`}</dd>
            </div>
            <div>
              <dt>{t("replay.ui.sheet.status")}</dt>
              <dd>
                {player.diedAtS !== null
                  ? t("replay.ui.sheet.eliminated", { t: fmtClock(player.diedAtS) })
                  : t("replay.ui.sheet.survived")}
              </dd>
            </div>
          </dl>
          <Tilt max={4} className="rv-grade-card">
            <GradeBlock rated={rated} />
          </Tilt>
          <MethodLink anchor="rating" labelKey="methodology.link.rating" className="rv-method" />
        </div>

        <div className="rv-dna">
          <h2 className="rv-h3">
            {t("replay.ui.sheet.dna")}
            <span className="rv-faint">{t("replay.ui.sheet.dnaHint")}</span>
          </h2>
          <Radar
            label={t("replay.ui.sheet.dna")}
            height={300}
            axes={axes}
            format={(n) => String(Math.round(n))}
            series={[
              {
                id: "me",
                name: player.name,
                color: player.side === 1 ? "team-red" : "team-blue",
                values: RATING_AXES.map((a) => rated.rating.axes[a]),
              },
              {
                id: "avg",
                name: t("replay.compare.matchAverage"),
                color: "muted",
                values: RATING_AXES.map((a) => avg[a]),
                ghost: true,
              },
            ]}
          />
          <MethodLink anchor="dna" labelKey="methodology.link.dna" className="rv-method" />
        </div>

        <div className="rv-exploits">
          <h2 className="rv-h3">{t("replay.ui.sheet.exploits")}</h2>
          {rated.exploits.length === 0 ? (
            <p className="rv-muted">{t("replay.ui.sheet.noExploits")}</p>
          ) : (
            <ol className="rv-exploit-list">
              {rated.exploits.map((ex, i) => (
                <Reveal as="li" index={i} key={ex.metric} className="rv-exploit">
                  <span className="rv-exploit-value ds-num">
                    {fmtMetric(ex.metric, ex.value, locale)}
                  </span>
                  <span className="rv-exploit-metric">
                    {t(`replay.ui.metric.${ex.metric}` as CatalogKey)}
                  </span>
                  <span className="rv-exploit-rank">
                    {t(ex.key as CatalogKey, {
                      pct: ex.rank.topPercent ?? "",
                      mode: t(`replay.ui.modes.${sheet.mode}` as CatalogKey),
                      pos: ex.rank.position ?? "",
                      of: ex.rank.of ?? "",
                    })}
                  </span>
                </Reveal>
              ))}
            </ol>
          )}
          <p className="rv-scope">
            <span>{scopeText}</span>
            {rated.rating.scope === "match" ? (
              <span className="rv-faint">{t("replay.ui.sheet.coldStart", { n: benchN })}</span>
            ) : null}
            <MethodLink anchor="exploits" labelKey="methodology.link.exploits" />
          </p>
        </div>
      </div>
    </section>
  );
}

"use client";
/** Comparateur : pour chaque métrique, barre « moi / meilleur de la partie /
 *  médiane globale » (médiane de la partie à froid), + sélecteur
 *  d'adversaire (2 radars superposés). */
import { useId, useState } from "react";
import { useT } from "@/components/i18n-catalog";
import { RATING_AXES, type BenchmarkMetric } from "@/lib/replay/rating";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { Radar } from "./charts";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { CompareRow } from "./bits";
import { averageAxes } from "./sheet-header";

const ROWS: BenchmarkMetric[] = [
  "res_total",
  "res_per_min",
  "units_created",
  "kills",
  "kd",
  "army_max",
  "buildings",
  "researches",
  "bronze_ms",
];

export function Comparator({
  sheet,
  player,
  rated,
  ratedAll,
}: {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
  ratedAll: Map<string, RatedPlayer>;
}) {
  const t = useT();
  const id = useId();
  const others = sheet.players.filter((p) => p.name !== player.name);
  // Adversaire par défaut : aucun (moyenne de la partie en fantôme).
  const [opp, setOpp] = useState<string>("");
  const oppRated = opp ? (ratedAll.get(opp) ?? null) : null;
  const oppSheet = opp ? (sheet.players.find((p) => p.name === opp) ?? null) : null;
  const avg = averageAxes([...ratedAll.values()]);
  const axes = RATING_AXES.map((a) => ({ id: a, label: t(`replay.axes.${a}` as CatalogKey) }));
  const meColor = player.side === 1 ? "team-red" : "team-blue";
  const oppColor = meColor === "team-blue" ? "team-red" : "team-blue";
  const blue = others.filter((p) => p.side === 0);
  const red = others.filter((p) => p.side === 1);
  const rest = others.filter((p) => p.side === null);
  const option = (p: PlayerSheet) => (
    <option key={p.name} value={p.name}>
      {p.name}
    </option>
  );
  return (
    <section className="rv-compare ds-card" aria-labelledby={`${id}-title`}>
      <header className="rv-section-head">
        <div>
          <h2 id={`${id}-title`} className="rv-h2">
            {t("replay.ui.compare.title")}
          </h2>
          <p className="rv-muted">{t("replay.ui.compare.lead")}</p>
        </div>
        <div className="rv-field">
          <label htmlFor={`${id}-opp`} className="ds-eyebrow">
            {t("replay.ui.compare.opponent")}
          </label>
          <select
            id={`${id}-opp`}
            className="rv-select"
            value={opp}
            onChange={(e) => setOpp(e.target.value)}
          >
            <option value="">{t("replay.ui.compare.noOpponent")}</option>
            {blue.length ? (
              <optgroup label={t("replay.ui.match.teamBlue")}>{blue.map(option)}</optgroup>
            ) : null}
            {red.length ? (
              <optgroup label={t("replay.ui.match.teamRed")}>{red.map(option)}</optgroup>
            ) : null}
            {rest.map(option)}
          </select>
        </div>
      </header>
      <div className="rv-compare-grid">
        <div className="rv-compare-radar">
          <h3 className="rv-h3">{t("replay.ui.compare.radarTitle")}</h3>
          <Radar
            label={t("replay.ui.compare.radarTitle")}
            height={320}
            axes={axes}
            format={(n) => String(Math.round(n))}
            series={[
              {
                id: "me",
                name: player.name,
                color: meColor,
                values: RATING_AXES.map((a) => rated.rating.axes[a]),
              },
              oppRated && oppSheet
                ? {
                    id: "opp",
                    name: oppSheet.name,
                    color: oppColor,
                    values: RATING_AXES.map((a) => oppRated.rating.axes[a]),
                  }
                : {
                    id: "avg",
                    name: t("replay.compare.matchAverage"),
                    color: "muted",
                    values: RATING_AXES.map((a) => avg[a]),
                    ghost: true,
                  },
            ]}
          />
        </div>
        <ul className="rv-cmp" aria-live="polite">
          {ROWS.map((m) => (
            <CompareRow
              key={m}
              view={rated.metrics[m]}
              opponent={oppRated?.metrics[m] ?? null}
              opponentName={oppSheet?.name ?? null}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

"use client";
/** Vitrine du kit graphique (refonte M2) — /dev/charts, noindex. */
import { useMemo, useState } from "react";
import {
  AreaStack,
  Bars,
  Gantt,
  LineMulti,
  PercentileBar,
  Radar,
  Sparkline,
} from "@/components/charts";
import { useMotionOK } from "@/components/motion";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import {
  AGE_MARKERS,
  BUILDING_COUNTS,
  DURATION_S,
  RADAR,
  RESEARCH,
  SPARKS,
  UNIT_COUNTS,
  armySeries,
  resourceSeries,
} from "./demo-data";

function UnitGlyph({ letter }: { letter: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect
        x="0.5"
        y="0.5"
        width="19"
        height="19"
        rx="4"
        fill="var(--ds-surface-3)"
        stroke="var(--ds-line-strong)"
      />
      <text
        x="10"
        y="14"
        textAnchor="middle"
        fontSize="10"
        fill="var(--ds-ink)"
        fontFamily="var(--ds-font-mono)"
      >
        {letter}
      </text>
    </svg>
  );
}

export function ChartsDemo() {
  const t = useT();
  const motionOK = useMotionOK();
  const [run, setRun] = useState(0);

  const resources = useMemo(
    () =>
      resourceSeries({
        food: t("charts.dev.food"),
        wood: t("charts.dev.wood"),
        iron: t("charts.dev.iron"),
      }),
    [t],
  );
  const armies = useMemo(() => armySeries(), []);
  const units = useMemo(
    () =>
      UNIT_COUNTS.map((u, i) => {
        const name = t(`charts.dev.units.${u.id}` as CatalogKey);
        return {
          id: u.id,
          label: name,
          value: u.value,
          color: "viz-1" as const,
          icon: i < 6 ? <UnitGlyph letter={name.slice(0, 1)} /> : undefined,
        };
      }),
    [t],
  );
  const buildings = useMemo(
    () =>
      BUILDING_COUNTS.map((b) => ({
        id: b.id,
        label: t(`charts.dev.buildings.${b.id}` as CatalogKey),
        value: b.value,
        color: "viz-3" as const,
      })),
    [t],
  );
  const axes = RADAR.axes.map((id) => ({ id, label: t(`replay.axes.${id}` as CatalogKey) }));
  const research = useMemo(
    () =>
      RESEARCH.map(([id, age, start, end]) => ({
        id,
        label: t(`charts.dev.research.${id}` as CatalogKey),
        start,
        end,
        group: t("charts.dev.ageGroup", { n: age }),
      })),
    [t],
  );

  const tiles: Array<{
    k: CatalogKey;
    values: number[];
    color: "viz-1" | "viz-2" | "viz-3" | "viz-6";
    fmt?: (v: number) => string;
  }> = [
    { k: "charts.dev.statRate", values: SPARKS.rate, color: "viz-1" },
    { k: "charts.dev.statKills", values: SPARKS.kills, color: "viz-2" },
    { k: "charts.dev.statKd", values: SPARKS.kd, color: "viz-3", fmt: (v) => v.toFixed(2) },
    { k: "charts.dev.statArmy", values: SPARKS.army, color: "viz-6" },
  ];

  return (
    <div className="chd">
      <header className="chd-head">
        <p className="ds-eyebrow">{t("charts.dev.eyebrow")}</p>
        <h1 className="chd-title">{t("charts.dev.title")}</h1>
        <p className="chd-intro">{t("charts.dev.intro")}</p>
        <div className="chd-actions">
          <button
            type="button"
            className="chd-btn"
            onClick={() => setRun((r) => r + 1)}
            disabled={!motionOK}
          >
            {t("charts.dev.replay")}
          </button>
          {!motionOK ? <span className="chd-note">{t("charts.dev.reducedNote")}</span> : null}
        </div>
      </header>

      <div className="chd-grid" key={run}>
        <section className="ds-card chd-card chd-wide" aria-labelledby="chd-area">
          <h2 id="chd-area" className="chd-h2">
            {t("charts.dev.areaStack")}
          </h2>
          <AreaStack
            label={t("charts.dev.areaStack")}
            series={resources}
            durationS={DURATION_S}
            height={280}
          />
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-line">
          <h2 id="chd-line" className="chd-h2">
            {t("charts.dev.lineMulti")}
          </h2>
          <LineMulti
            label={t("charts.dev.lineMulti")}
            series={armies}
            durationS={DURATION_S}
            highlightId="p1"
            markers={AGE_MARKERS.map((m) => ({
              t: m.t,
              label: t("charts.dev.ageMarker", { n: m.n }),
            }))}
          />
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-norm">
          <h2 id="chd-norm" className="chd-h2">
            {t("charts.dev.areaStackNorm")}
          </h2>
          <AreaStack
            label={t("charts.dev.areaStackNorm")}
            series={resources}
            durationS={DURATION_S}
            normalized
          />
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-bars">
          <h2 id="chd-bars" className="chd-h2">
            {t("charts.dev.bars")}
          </h2>
          <Bars label={t("charts.dev.bars")} data={units} max={8} />
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-radar">
          <h2 id="chd-radar" className="chd-h2">
            {t("charts.dev.radar")}
          </h2>
          <Radar
            label={t("charts.dev.radar")}
            axes={axes}
            series={[
              {
                id: "avg",
                name: t("replay.compare.matchAverage"),
                color: "muted",
                values: RADAR.matchAverage,
                ghost: true,
              },
              {
                id: "opp",
                name: t("charts.dev.opponent"),
                color: "team-red",
                values: RADAR.opponent,
              },
              { id: "me", name: t("replay.compare.me"), color: "team-blue", values: RADAR.me },
            ]}
          />
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-pct">
          <h2 id="chd-pct" className="chd-h2">
            {t("charts.dev.percentile")}
          </h2>
          <div className="chd-stack">
            <PercentileBar
              label={t("charts.dev.metricResources")}
              value={18420}
              percentile={96}
              sampleSize={412}
              marks={[
                {
                  id: "median",
                  label: t("replay.compare.globalMedian"),
                  value: 11200,
                  kind: "median",
                },
                {
                  id: "avg",
                  label: t("replay.compare.matchAverage"),
                  value: 13900,
                  kind: "average",
                },
                { id: "best", label: t("replay.compare.matchBest"), value: 19650, kind: "best" },
              ]}
            />
            <PercentileBar
              label={t("charts.dev.metricKills")}
              value={88}
              percentile={null}
              sampleSize={18}
              marks={[
                { id: "opp", label: t("charts.dev.opponent"), value: 71, kind: "opponent" },
                { id: "best", label: t("replay.compare.matchBest"), value: 104, kind: "best" },
              ]}
            />
            <PercentileBar
              label={t("charts.dev.metricAge")}
              value={820}
              domain={[0, 1200]}
              percentile={34}
              sampleSize={412}
              lowerIsBetter
              format={(v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}`}
              marks={[
                { id: "best", label: t("replay.compare.matchBest"), value: 742, kind: "best" },
                {
                  id: "median",
                  label: t("replay.compare.globalMedian"),
                  value: 905,
                  kind: "median",
                },
              ]}
            />
          </div>
        </section>

        <section className="ds-card chd-card" aria-labelledby="chd-vbars">
          <h2 id="chd-vbars" className="chd-h2">
            {t("charts.dev.barsVertical")}
          </h2>
          <Bars
            label={t("charts.dev.barsVertical")}
            data={buildings}
            orientation="vertical"
            directLabels="all"
            height={220}
          />
        </section>

        <section className="ds-card chd-card chd-wide" aria-labelledby="chd-gantt">
          <h2 id="chd-gantt" className="chd-h2">
            {t("charts.dev.gantt")}
          </h2>
          <Gantt
            label={t("charts.dev.gantt")}
            items={research}
            durationS={DURATION_S}
            references={[
              { t: 742, label: t("charts.dev.fastestInMatch"), kind: "match-best" },
              { t: 655, label: t("charts.dev.globalRecord"), kind: "global-record" },
            ]}
          />
        </section>

        <section className="chd-wide" aria-labelledby="chd-spark">
          <h2 id="chd-spark" className="chd-h2">
            {t("charts.dev.sparkline")}
          </h2>
          <div className="chd-tiles">
            {tiles.map((tile) => (
              <div key={tile.k} className="ds-card chd-tile">
                <p className="chd-tile-label">{t(tile.k)}</p>
                <p className="chd-tile-value ds-num">
                  {tile.fmt
                    ? tile.fmt(tile.values[tile.values.length - 1])
                    : tile.values[tile.values.length - 1]}
                </p>
                <Sparkline
                  label={t(tile.k)}
                  values={tile.values}
                  color={tile.color}
                  area
                  height={36}
                  format={tile.fmt}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

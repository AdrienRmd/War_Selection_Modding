"use client";
/** Les 5 onglets de la fiche de combat : Ressources, Unités produites,
 *  Unités tuées, Bâtiments, Recherches. Rien d'inventé : chaque bloc
 *  n'affiche que ce que le replay expose (sinon une note de source). */
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import {
  researchDisplayName,
  researchIconUrl,
  unitAgeBucket,
  unitAgeBucketIcon,
  unitDisplayName,
  unitIconUrl,
} from "@/lib/replay/wsva-view";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { AreaStack, Bars, Gantt, LineMulti } from "./charts";
import type { MatchSheet, PlayerSheet, SheetPoint, UnitCount } from "./model";
import type { RatedPlayer } from "./rate";
import { CompareRow, Pct, SourceNote, StatTile } from "./bits";
import { fmtClock, fmtCompact, fmtDec, fmtInt } from "./format";
import { ResearchSteps } from "./research-steps";

export type TabId = "resources" | "unitsProduced" | "unitsKilled" | "buildings" | "researches";
export const TAB_IDS: TabId[] = [
  "resources",
  "unitsProduced",
  "unitsKilled",
  "buildings",
  "researches",
];

interface TabProps {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
}

/** Série médiane de la partie aux instants de `ref` (dernier point ≤ t). */
export function medianSeries(all: SheetPoint[][], ref: SheetPoint[]): SheetPoint[] {
  const at = (s: SheetPoint[], t: number) => {
    let v = 0;
    for (const p of s) {
      if (p.t > t) break;
      v = p.v;
    }
    return v;
  };
  const series = all.filter((s) => s.length > 0);
  return ref.map((p) => {
    const xs = series.map((s) => at(s, p.t)).sort((a, b) => a - b);
    const m = Math.floor(xs.length / 2);
    const v = xs.length === 0 ? 0 : xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
    return { t: p.t, v };
  });
}

function UnitIcon({ gameId, size = 28 }: { gameId: string; size?: number }) {
  return (
    <img
      className="rv-unit-icon"
      src={unitIconUrl(gameId)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={(e) => {
        e.currentTarget.style.visibility = "hidden";
      }}
    />
  );
}

function UnitChips({ units, max = 8 }: { units: UnitCount[]; max?: number }) {
  const { locale } = useI18n();
  const shown = units.slice(0, max);
  const rest = units.slice(max).reduce((s, u) => s + u.count, 0);
  return (
    <ul className="rv-unit-chips">
      {shown.map((u) => (
        <li key={u.gameId} className="rv-unit-chip" title={unitDisplayName(u.gameId, locale)}>
          <UnitIcon gameId={u.gameId} />
          <span className="rv-unit-name">{unitDisplayName(u.gameId, locale)}</span>
          <b className="ds-num">{fmtInt(u.count, locale)}</b>
        </li>
      ))}
      {rest > 0 ? (
        <li className="rv-unit-chip rv-unit-chip--rest">
          <b className="ds-num">{`+${fmtInt(rest, locale)}`}</b>
        </li>
      ) : null}
    </ul>
  );
}

/* ------------------------------------------------------------------ */

export function ResourcesTab({ sheet, player, rated }: TabProps) {
  const t = useT();
  const { locale } = useI18n();
  const r = player.resources;
  if (!r.totals) return <SourceNote>{t("common.unavailable")}</SourceNote>;
  const fmt = (n: number) => fmtCompact(n, locale);
  return (
    <div className="rv-tab-body">
      <dl className="rv-tiles">
        <StatTile
          label={t("replay.ui.res.total")}
          value={r.totals.total}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.res_total.percentile} />}
        />
        <StatTile
          label={t("replay.ui.res.perMin")}
          value={r.perMin}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.res_per_min.percentile} />}
        />
        <StatTile
          label={t("replay.ui.res.efficiency")}
          text={r.efficiencyPct === null ? "—" : `${fmtDec(r.efficiencyPct, locale, 0)} %`}
          sub={<span className="rv-faint">{t("replay.ui.res.efficiencyHint")}</span>}
        />
      </dl>
      <div className="rv-panel">
        <h3 className="rv-h3">{t("replay.ui.res.stackTitle")}</h3>
        <AreaStack
          label={t("replay.ui.res.stackTitle")}
          height={280}
          durationS={sheet.durationS}
          format={fmt}
          formatTime={fmtClock}
          series={[
            { id: "food", name: t("replay.ui.res.food"), color: "res-food", points: r.food },
            { id: "wood", name: t("replay.ui.res.wood"), color: "res-wood", points: r.wood },
            { id: "iron", name: t("replay.ui.res.iron"), color: "res-iron", points: r.iron },
          ]}
        />
      </div>
      <div className="rv-split">
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.res.split")}</h3>
          <Bars
            label={t("replay.ui.res.split")}
            directLabels="all"
            format={(n) => fmtInt(n, locale)}
            data={[
              {
                id: "food",
                label: t("replay.ui.res.food"),
                value: r.totals.food,
                color: "res-food",
              },
              {
                id: "wood",
                label: t("replay.ui.res.wood"),
                value: r.totals.wood,
                color: "res-wood",
              },
              {
                id: "iron",
                label: t("replay.ui.res.iron"),
                value: r.totals.iron,
                color: "res-iron",
              },
            ]}
          />
        </div>
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.res.vsMatch")}</h3>
          <ul className="rv-cmp">
            <CompareRow view={rated.metrics.res_total} />
            <CompareRow view={rated.metrics.res_per_min} />
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function UnitsTab({ sheet, player, rated }: TabProps) {
  const t = useT();
  const { locale } = useI18n();
  const u = player.units;
  const median = medianSeries(
    sheet.players.map((p) => p.units.armySeries),
    u.armySeries,
  );
  // Repères de passage d'âge : chiffres romains (II = 1er passage), le nom
  // complet est dans l'onglet Recherches.
  const ROMAN = ["II", "III", "IV", "V", "VI", "VII", "VIII"];
  const markers = player.researches.ages.map((a, i) => ({
    t: a.t,
    label: ROMAN[i] ?? String(i + 2),
  }));
  // Noms d'unités homonymes (variantes d'âge) : suffixe d'âge pour lever l'ambiguïté.
  const nameCount = new Map<string, number>();
  for (const x of u.top.slice(0, 8)) {
    const n = unitDisplayName(x.gameId, locale);
    nameCount.set(n, (nameCount.get(n) ?? 0) + 1);
  }
  const topLabel = (gameId: string) => {
    const n = unitDisplayName(gameId, locale);
    const bucket = unitAgeBucket(gameId);
    return (nameCount.get(n) ?? 0) > 1 && bucket
      ? `${n} · ${t(`replay.ui.units.ages.${bucket}` as CatalogKey)}`
      : n;
  };
  return (
    <div className="rv-tab-body">
      <dl className="rv-tiles">
        <StatTile
          label={t("replay.ui.units.total")}
          value={u.total}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.units_created.percentile} />}
        />
        <StatTile
          label={t("replay.ui.metric.army_max")}
          value={u.armyMaxPoints}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.army_max.percentile} />}
        />
        <StatTile
          label={t("replay.ui.units.top")}
          text={u.top[0] ? unitDisplayName(u.top[0].gameId, locale) : "—"}
          sub={
            u.top[0] ? (
              <span className="ds-num rv-faint">{`× ${fmtInt(u.top[0].count, locale)}`}</span>
            ) : undefined
          }
        />
      </dl>
      {u.total === 0 ? (
        <SourceNote>{t("replay.ui.units.none")}</SourceNote>
      ) : (
        <>
          <div className="rv-panel">
            <h3 className="rv-h3">{t("replay.ui.units.byAge")}</h3>
            <ol className="rv-age-grid">
              {u.byAge.map((a) => (
                <li key={a.bucket} className="rv-age-col">
                  <header className="rv-age-head">
                    <img
                      src={unitAgeBucketIcon(a.bucket)}
                      alt=""
                      width={24}
                      height={24}
                      loading="lazy"
                    />
                    <span>{t(`replay.ui.units.ages.${a.bucket}` as CatalogKey)}</span>
                    <b className="ds-num">{fmtInt(a.total, locale)}</b>
                  </header>
                  <UnitChips units={a.units} max={6} />
                </li>
              ))}
            </ol>
          </div>
          <div className="rv-split">
            <div className="rv-panel">
              <h3 className="rv-h3">{t("replay.ui.units.topTitle")}</h3>
              <Bars
                label={t("replay.ui.units.topTitle")}
                directLabels="all"
                max={8}
                format={(n) => fmtInt(n, locale)}
                data={u.top.slice(0, 8).map((x) => ({
                  id: x.gameId,
                  label: topLabel(x.gameId),
                  value: x.count,
                  color: player.side === 1 ? "team-red" : "team-blue",
                  icon: <UnitIcon gameId={x.gameId} size={22} />,
                }))}
              />
            </div>
            <div className="rv-panel">
              <h3 className="rv-h3">{t("replay.ui.units.armyTitle")}</h3>
              <LineMulti
                label={t("replay.ui.units.armyTitle")}
                height={240}
                durationS={sheet.durationS}
                formatTime={fmtClock}
                format={(n) => fmtCompact(n, locale)}
                highlightId="me"
                markers={markers}
                series={[
                  {
                    id: "median",
                    name: t("replay.ui.units.matchMedian"),
                    color: "muted",
                    points: median,
                  },
                  {
                    id: "me",
                    name: player.name,
                    color: player.side === 1 ? "team-red" : "team-blue",
                    points: u.armySeries,
                  },
                ]}
              />
              <SourceNote>{t("replay.ui.units.armyNote")}</SourceNote>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function KillsTab({ sheet, player, rated }: TabProps) {
  const t = useT();
  const { locale } = useI18n();
  const k = player.kills;
  const median = medianSeries(
    sheet.players.map((p) => p.kills.pointsSeries),
    k.pointsSeries,
  );
  return (
    <div className="rv-tab-body">
      <dl className="rv-tiles">
        <StatTile
          label={t("replay.ui.kills.total")}
          value={k.total}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.kills.percentile} />}
        />
        <StatTile
          label={t("replay.ui.kills.lost")}
          value={k.lost}
          format={(n) => fmtInt(n, locale)}
        />
        <StatTile
          label={t("replay.ui.kills.kd")}
          value={k.kd}
          decimals={2}
          format={(n) => fmtDec(n, locale, 2)}
          sub={<Pct value={rated.metrics.kd.percentile} />}
        />
      </dl>
      {k.pointsSeries.length > 1 ? (
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.kills.seriesTitle")}</h3>
          <LineMulti
            label={t("replay.ui.kills.seriesTitle")}
            height={240}
            durationS={sheet.durationS}
            formatTime={fmtClock}
            format={(n) => fmtCompact(n, locale)}
            highlightId="me"
            series={[
              {
                id: "median",
                name: t("replay.ui.units.matchMedian"),
                color: "muted",
                points: median,
              },
              {
                id: "me",
                name: player.name,
                color: player.side === 1 ? "team-red" : "team-blue",
                points: k.pointsSeries,
              },
            ]}
          />
        </div>
      ) : null}
      <div className="rv-split">
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.kills.byType")}</h3>
          {k.hasBreakdown ? (
            <Bars
              label={t("replay.ui.kills.byType")}
              directLabels="all"
              format={(n) => fmtInt(n, locale)}
              data={k.byGroup.map((g, i) => ({
                id: g.group,
                label: t(`replay.ui.kills.groups.${g.group}` as CatalogKey),
                value: g.total,
                color: (["viz-1", "viz-2", "viz-3", "viz-4", "viz-5", "viz-6"] as const)[
                  Math.min(i, 5)
                ],
              }))}
            />
          ) : (
            <SourceNote>{t("replay.ui.kills.noBreakdown")}</SourceNote>
          )}
        </div>
        {k.byVictim.length > 0 ? (
          <div className="rv-panel">
            <h3 className="rv-h3">{t("replay.ui.kills.byVictim")}</h3>
            <Bars
              label={t("replay.ui.kills.byVictim")}
              directLabels="all"
              max={8}
              format={(n) => fmtInt(n, locale)}
              data={k.byVictim.slice(0, 8).map((v) => ({
                id: v.name,
                label: v.name,
                value: v.total,
                color: player.side === 1 ? "team-blue" : "team-red",
              }))}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function BuildingsTab({ sheet, player, rated }: TabProps) {
  const t = useT();
  const { locale } = useI18n();
  const b = player.buildings;
  const median = medianSeries(
    sheet.players.map((p) => p.buildings.territorySeries),
    b.territorySeries,
  );
  return (
    <div className="rv-tab-body">
      <dl className="rv-tiles">
        <StatTile
          label={t("replay.ui.buildings.total")}
          value={b.total}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.buildings.percentile} />}
        />
        {b.bySubgroup.slice(0, 2).map((g) => (
          <StatTile
            key={g.group}
            label={t(`replay.ui.buildings.sub.${g.group}` as CatalogKey)}
            value={g.total}
            format={(n) => fmtInt(n, locale)}
          />
        ))}
      </dl>
      {b.total === 0 ? (
        <SourceNote>{t("replay.ui.buildings.none")}</SourceNote>
      ) : (
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.buildings.bySubgroup")}</h3>
          <ol className="rv-age-grid">
            {b.bySubgroup.map((g) => (
              <li key={g.group} className="rv-age-col">
                <header className="rv-age-head">
                  <span>{t(`replay.ui.buildings.sub.${g.group}` as CatalogKey)}</span>
                  <b className="ds-num">{fmtInt(g.total, locale)}</b>
                </header>
                <UnitChips units={g.units} max={6} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {b.territorySeries.length > 1 ? (
        <div className="rv-panel">
          <h3 className="rv-h3">{t("replay.ui.buildings.territoryTitle")}</h3>
          <LineMulti
            label={t("replay.ui.buildings.territoryTitle")}
            height={220}
            durationS={sheet.durationS}
            formatTime={fmtClock}
            format={(n) => fmtCompact(n, locale)}
            highlightId="me"
            series={[
              {
                id: "median",
                name: t("replay.ui.units.matchMedian"),
                color: "muted",
                points: median,
              },
              {
                id: "me",
                name: player.name,
                color: player.side === 1 ? "team-red" : "team-blue",
                points: b.territorySeries,
              },
            ]}
          />
          <SourceNote>{t("replay.ui.buildings.territoryNote")}</SourceNote>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */

const TYPE_ORDER = [
  "researchTypeAgeTransition",
  "researchTypeEco",
  "researchTypePop",
  "researchTypeTerritory",
  "researchTypeCombat",
  "researchTypeUnit",
  "researchTypeWonderTransition",
  "researchTypeBuff",
  "researchTypeOther",
];
const TYPE_COLOR = {
  researchTypeAgeTransition: "amber",
  researchTypeEco: "viz-4",
  researchTypePop: "viz-3",
  researchTypeTerritory: "viz-6",
  researchTypeCombat: "viz-2",
  researchTypeUnit: "viz-1",
  researchTypeWonderTransition: "viz-5",
  researchTypeBuff: "muted",
  researchTypeOther: "muted",
} as const;

export function ResearchTab({ sheet, player, rated }: TabProps) {
  const t = useT();
  const { locale } = useI18n();
  const steps = player.researches.steps;
  /** Plus rapide de la partie pour chaque recherche d'âge. */
  const fastest = new Map<number, { t: number; name: string }>();
  for (const p of sheet.players) {
    for (const a of p.researches.ages) {
      const cur = fastest.get(a.id);
      if (!cur || a.t < cur.t) fastest.set(a.id, { t: a.t, name: p.name });
    }
  }
  const bronze = rated.metrics.bronze_ms;
  const typeLabel = (type: string) =>
    t(
      `replay.ui.research.types.${TYPE_ORDER.includes(type) ? type : "researchTypeOther"}` as CatalogKey,
    );
  const items = [...steps]
    .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.t - b.t)
    .map((s, i) => ({
      id: `${s.id}-${i}`,
      label: researchDisplayName(s.id, locale) || `#${s.id}`,
      start: s.t,
      end: s.t,
      group: typeLabel(s.type),
      color:
        TYPE_COLOR[
          (TYPE_ORDER.includes(s.type) ? s.type : "researchTypeOther") as keyof typeof TYPE_COLOR
        ],
      icon: researchIconUrl(s.id) ? (
        <img src={researchIconUrl(s.id)} alt="" width={18} height={18} />
      ) : undefined,
    }))
    .sort((a, b) => a.start - b.start);
  const refs: Array<{ t: number; label: string; kind: "match-best" | "global-record" }> = [];
  if (bronze.matchBest !== null)
    refs.push({
      t: bronze.matchBest / 1000,
      label: t("replay.ui.research.fastest"),
      kind: "match-best",
    });
  if (bronze.globalTop10 !== null)
    refs.push({
      t: bronze.globalTop10 / 1000,
      label: t("replay.ui.research.globalTop10"),
      kind: "global-record",
    });
  return (
    <div className="rv-tab-body">
      <dl className="rv-tiles">
        <StatTile
          label={t("replay.ui.research.total")}
          value={steps.length}
          format={(n) => fmtInt(n, locale)}
          sub={<Pct value={rated.metrics.researches.percentile} />}
        />
        <StatTile
          label={t("replay.ui.metric.bronze_ms")}
          text={bronze.value !== null ? fmtClock(bronze.value / 1000) : "—"}
          sub={<Pct value={bronze.percentile} />}
        />
        <StatTile label={t("replay.ui.research.ages")} value={player.researches.ages.length} />
      </dl>
      {steps.length === 0 ? (
        <SourceNote>{t("replay.ui.research.none")}</SourceNote>
      ) : (
        <>
          <div className="rv-panel">
            <h3 className="rv-h3">{t("replay.ui.research.ages")}</h3>
            <ol className="rv-ages">
              {player.researches.ages.map((a) => {
                const f = fastest.get(a.id);
                const delta = f ? a.t - f.t : null;
                return (
                  <li
                    key={`${a.id}-${a.t}`}
                    className="rv-age-step"
                    data-fastest={delta === 0 ? "" : undefined}
                  >
                    {researchIconUrl(a.id) ? (
                      <img
                        src={researchIconUrl(a.id)}
                        alt=""
                        width={28}
                        height={28}
                        loading="lazy"
                      />
                    ) : null}
                    <span className="rv-age-name">{researchDisplayName(a.id, locale)}</span>
                    <span className="rv-age-time ds-num">{fmtClock(a.t)}</span>
                    <span className="rv-age-delta">
                      {delta === 0
                        ? t("replay.ui.research.isFastest")
                        : delta !== null
                          ? t("replay.ui.research.delta", { d: fmtClock(delta) })
                          : ""}
                    </span>
                    {f && delta !== 0 ? (
                      <span className="rv-faint rv-age-best">{`${t("replay.ui.research.fastest")} · ${f.name} · ${fmtClock(f.t)}`}</span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
          <ResearchSteps sheet={sheet} player={player} />
          <div className="rv-panel">
            <h3 className="rv-h3">{t("replay.ui.research.gantt")}</h3>
            <Gantt
              label={t("replay.ui.research.gantt")}
              items={items}
              durationS={sheet.durationS}
              formatTime={fmtClock}
              references={refs}
            />
          </div>
        </>
      )}
    </div>
  );
}

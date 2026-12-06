"use client";
/** Comparateur en SECTIONS (mission m11, 06/12/2026) : Ressources, Unités
 *  produites, Unités tuées, Bâtiments, Recherche. Chaque section = tuiles
 *  aérées (valeur + note S+→E + rang n/N + repères meilleur/médiane, mini
 *  barre de percentile) puis détails et mini-graphes (kit charts/).
 *  Rien d'inventé : un détail absent du replay n'est pas affiché. */
import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import {
  LOWER_IS_BETTER,
  METRIC_GRADES,
  type BenchmarkMetric,
  type MetricGrade,
  type MetricGradeResult,
} from "@/lib/replay/rating";
import { unitAgeBucketIcon, unitDisplayName, unitIconUrl } from "@/lib/replay/wsva-view";
import { AreaStack, Bars, LineMulti, PercentileBar } from "./charts";
import type { MatchSheet, PlayerSheet, SheetPoint, UnitCount } from "./model";
import type { MetricView, RatedPlayer } from "./rate";
import { SourceNote } from "./bits";
import { ResearchTimeline } from "./research-timeline";
import { killMatrix } from "./kill-matrix";
import { medianSeries } from "./tabs";
import { fmtClock, fmtCompact, fmtDec, fmtInt, fmtMetric } from "./format";

/* ------------------------------------------------------------------ */
/* Note S+ → E                                                         */
/* ------------------------------------------------------------------ */

/** Classe CSS stable d'une lettre (« S+ » n'est pas un sélecteur sûr). */
export const GRADE_TIER: Record<MetricGrade, string> = {
  "S+": "splus",
  S: "s",
  A: "a",
  B: "b",
  C: "c",
  D: "d",
  E: "e",
};

export function MetricGradeBadge({
  grade,
  sampleSize,
}: {
  grade: MetricGradeResult | null;
  sampleSize: number;
}) {
  const t = useT();
  if (!grade) return null;
  const title =
    grade.scope === "global"
      ? t("replay.ui.compare.grade.titleGlobal", { grade: grade.grade, n: sampleSize })
      : t("replay.ui.compare.grade.titleMatch", { grade: grade.grade });
  return (
    <span className="rv-mgrade" data-tier={GRADE_TIER[grade.grade]} title={title}>
      <b>{grade.grade}</b>
      <span className="rv-mgrade-scope">
        {grade.scope === "global"
          ? t("replay.ui.compare.grade.scopeGlobal")
          : t("replay.ui.compare.grade.scopeMatch")}
      </span>
      <span className="ds-sr-only">{title}</span>
    </span>
  );
}

const LEGEND_KEYS: Record<MetricGrade, CatalogKey> = {
  "S+": "replay.ui.compare.grade.sPlus",
  S: "replay.ui.compare.grade.s",
  A: "replay.ui.compare.grade.a",
  B: "replay.ui.compare.grade.b",
  C: "replay.ui.compare.grade.c",
  D: "replay.ui.compare.grade.d",
  E: "replay.ui.compare.grade.e",
};

export function GradeLegend() {
  const t = useT();
  return (
    <details className="rv-glegend">
      <summary>{t("replay.ui.compare.grade.legendTitle")}</summary>
      <ul>
        {METRIC_GRADES.map((g) => (
          <li key={g}>
            <span className="rv-mgrade" data-tier={GRADE_TIER[g]} aria-hidden="true">
              <b>{g}</b>
            </span>
            <span>{t(LEGEND_KEYS[g]).replace(/^\S+ — /, "")}</span>
          </li>
        ))}
      </ul>
      <p className="rv-faint">{t("replay.ui.compare.grade.note")}</p>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Tuiles                                                              */
/* ------------------------------------------------------------------ */

interface CompareCtx {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
  opp: PlayerSheet | null;
  oppRated: RatedPlayer | null;
}

/** Tuile d'une métrique benchmarkée : valeur, note, rang, repères. */
export function MetricTile({
  view,
  opponent,
  opponentName,
  label,
}: {
  view: MetricView;
  opponent?: MetricView | null;
  opponentName?: string | null;
  label?: string;
}) {
  const t = useT();
  const { locale } = useI18n();
  const metric: BenchmarkMetric = view.metric;
  const lower = LOWER_IS_BETTER.has(metric);
  const name = label ?? t(`replay.ui.metric.${metric}` as CatalogKey);
  const fmt = (n: number) => fmtMetric(metric, n, locale);
  const marks: Array<{
    id: string;
    label: string;
    value: number;
    kind: "best" | "median" | "opponent" | "average";
  }> = [];
  if (view.matchBest !== null)
    marks.push({
      id: "best",
      label: t("replay.compare.matchBest"),
      value: view.matchBest,
      kind: "best",
    });
  const median = view.globalMedian ?? view.matchMedian;
  if (median !== null)
    marks.push({
      id: "med",
      label:
        view.globalMedian !== null
          ? t("replay.compare.globalMedian")
          : t("replay.ui.units.matchMedian"),
      value: median,
      kind: view.globalMedian !== null ? "median" : "average",
    });
  if (opponent && opponent.value !== null && opponentName)
    marks.push({ id: "opp", label: opponentName, value: opponent.value, kind: "opponent" });
  return (
    <div className="rv-mtile" data-metric={metric}>
      <div className="rv-mtile-head">
        <span className="rv-mtile-label">{name}</span>
        <MetricGradeBadge grade={view.grade} sampleSize={view.sampleSize} />
      </div>
      <div className="rv-mtile-value ds-num">{fmt(view.value ?? NaN)}</div>
      <div className="rv-mtile-rank">
        <span className="ds-num">
          {view.position !== null
            ? t("replay.ui.compare.position", { pos: view.position, of: view.of })
            : "—"}
        </span>
        {lower ? <span className="rv-faint">{t("replay.ui.compare.lowerBetter")}</span> : null}
      </div>
      {view.value !== null ? (
        <PercentileBar
          className="rv-mtile-bar"
          label={name}
          value={view.value}
          marks={marks}
          format={fmt}
          percentile={null}
          lowerIsBetter={lower}
          tableFallback={false}
        />
      ) : null}
      <ul className="rv-mtile-refs">
        {view.matchBest !== null ? (
          <li data-kind="best">
            {t("replay.ui.compare.best", { v: fmt(view.matchBest) })}
            {view.matchBestName && view.matchBestName !== "" ? (
              <span className="rv-faint">{` · ${view.matchBestName}`}</span>
            ) : null}
          </li>
        ) : null}
        {median !== null ? (
          <li data-kind="median">
            {view.globalMedian !== null
              ? t("replay.ui.compare.globalMedian", { v: fmt(median) })
              : t("replay.ui.compare.median", { v: fmt(median) })}
          </li>
        ) : null}
        {opponent && opponent.value !== null && opponentName ? (
          <li data-kind="opponent">
            {t("replay.ui.compare.vs", { name: opponentName, v: fmt(opponent.value) })}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Tuile simple (métrique non benchmarkée : pas de note ni de rang global). */
function PlainTile({ label, value, sub }: { label: string; value: string; sub?: ReactNode }) {
  return (
    <div className="rv-mtile rv-mtile--plain">
      <div className="rv-mtile-head">
        <span className="rv-mtile-label">{label}</span>
      </div>
      <div className="rv-mtile-value ds-num">{value}</div>
      {sub ? <div className="rv-mtile-rank">{sub}</div> : null}
    </div>
  );
}

function Section({
  id,
  title,
  tiles,
  children,
}: {
  id: string;
  title: string;
  tiles: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="rv-csec" aria-labelledby={id}>
      <h3 id={id} className="rv-csec-title">
        {title}
      </h3>
      <div className="rv-mtiles">{tiles}</div>
      {children ? <div className="rv-csec-body">{children}</div> : null}
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rv-cpanel">
      <h4 className="rv-cpanel-title">{title}</h4>
      {children}
    </div>
  );
}

function UnitIcon({ gameId, size = 24 }: { gameId: string; size?: number }) {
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

/** Liste COMPLÈTE d'unités (icône + nom + quantité) — logique v1. */
function UnitList({ units }: { units: UnitCount[] }) {
  const { locale } = useI18n();
  return (
    <ul className="rv-unit-chips">
      {units.map((u) => (
        <li key={u.gameId} className="rv-unit-chip" title={unitDisplayName(u.gameId, locale)}>
          <UnitIcon gameId={u.gameId} />
          <span className="rv-unit-name">{unitDisplayName(u.gameId, locale)}</span>
          <b className="ds-num">{fmtInt(u.count, locale)}</b>
        </li>
      ))}
    </ul>
  );
}

const meColor = (p: PlayerSheet) => (p.side === 1 ? "team-red" : "team-blue");
const otherColor = (p: PlayerSheet) => (p.side === 1 ? "team-blue" : "team-red");

/** Série « moi » + adversaire choisi, sinon médiane de la partie. */
function duel(
  ctx: CompareCtx,
  pick: (p: PlayerSheet) => SheetPoint[],
  medianLabel: string,
): Array<{
  id: string;
  name: string;
  color: "team-red" | "team-blue" | "muted";
  points: SheetPoint[];
}> {
  const mine = pick(ctx.player);
  const ref = ctx.opp
    ? {
        id: "opp",
        name: ctx.opp.name,
        color: (ctx.opp.side === ctx.player.side ? "muted" : otherColor(ctx.player)) as
          "team-red" | "team-blue" | "muted",
        points: pick(ctx.opp),
      }
    : {
        id: "median",
        name: medianLabel,
        color: "muted" as const,
        points: medianSeries(ctx.sheet.players.map(pick), mine),
      };
  return [ref, { id: "me", name: ctx.player.name, color: meColor(ctx.player), points: mine }];
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

function ResourcesSection(ctx: CompareCtx & { id: string }) {
  const t = useT();
  const { locale } = useI18n();
  const { player, rated, oppRated, opp } = ctx;
  const r = player.resources;
  const oppName = opp?.name ?? null;
  return (
    <Section
      id={ctx.id}
      title={t("replay.ui.compare.sections.resources")}
      tiles={
        <>
          <MetricTile
            view={rated.metrics.res_total}
            opponent={oppRated?.metrics.res_total}
            opponentName={oppName}
          />
          <MetricTile
            view={rated.metrics.res_per_min}
            opponent={oppRated?.metrics.res_per_min}
            opponentName={oppName}
          />
          <PlainTile
            label={t("replay.ui.res.efficiency")}
            value={r.efficiencyPct === null ? "—" : `${fmtDec(r.efficiencyPct, locale, 0)} %`}
            sub={<span className="rv-faint">{t("replay.ui.res.efficiencyHint")}</span>}
          />
        </>
      }
    >
      {r.totals ? (
        <>
          <Panel title={t("replay.ui.compare.resByType")}>
            <Bars
              label={t("replay.ui.compare.resByType")}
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
          </Panel>
          <Panel title={t("replay.ui.compare.resCurve")}>
            <AreaStack
              label={t("replay.ui.compare.resCurve")}
              height={200}
              durationS={ctx.sheet.durationS}
              format={(n) => fmtCompact(n, locale)}
              formatTime={fmtClock}
              series={[
                { id: "food", name: t("replay.ui.res.food"), color: "res-food", points: r.food },
                { id: "wood", name: t("replay.ui.res.wood"), color: "res-wood", points: r.wood },
                { id: "iron", name: t("replay.ui.res.iron"), color: "res-iron", points: r.iron },
              ]}
            />
          </Panel>
        </>
      ) : (
        <SourceNote>{t("common.unavailable")}</SourceNote>
      )}
    </Section>
  );
}

function UnitsSection(ctx: CompareCtx & { id: string }) {
  const t = useT();
  const { locale } = useI18n();
  const { player, rated, oppRated, opp } = ctx;
  const u = player.units;
  const oppName = opp?.name ?? null;
  return (
    <Section
      id={ctx.id}
      title={t("replay.ui.compare.sections.units")}
      tiles={
        <>
          <MetricTile
            view={rated.metrics.units_created}
            opponent={oppRated?.metrics.units_created}
            opponentName={oppName}
          />
          <MetricTile
            view={rated.metrics.army_max}
            opponent={oppRated?.metrics.army_max}
            opponentName={oppName}
          />
          <PlainTile
            label={t("replay.ui.units.top")}
            value={u.top[0] ? unitDisplayName(u.top[0].gameId, locale) : "—"}
            sub={
              u.top[0] ? (
                <span className="ds-num rv-faint">{`× ${fmtInt(u.top[0].count, locale)}`}</span>
              ) : undefined
            }
          />
        </>
      }
    >
      {u.total === 0 ? (
        <SourceNote>{t("replay.ui.units.none")}</SourceNote>
      ) : (
        <>
          {u.byGroup.length > 0 ? (
            <Panel title={t("replay.ui.compare.unitsByGroup")}>
              <Bars
                label={t("replay.ui.compare.unitsByGroup")}
                directLabels="all"
                format={(n) => fmtInt(n, locale)}
                data={u.byGroup
                  .filter((g) => g.group !== "buildings")
                  .map((g, i) => ({
                    id: g.group,
                    label: t(`replay.ui.kills.groups.${g.group}` as CatalogKey),
                    value: g.total,
                    color: (["viz-1", "viz-2", "viz-3", "viz-4", "viz-5", "viz-6"] as const)[
                      Math.min(i, 5)
                    ],
                  }))}
              />
            </Panel>
          ) : null}
          {u.armySeries.length > 1 ? (
            <Panel title={t("replay.ui.compare.armyCurve")}>
              <LineMulti
                label={t("replay.ui.compare.armyCurve")}
                height={200}
                durationS={ctx.sheet.durationS}
                formatTime={fmtClock}
                format={(n) => fmtCompact(n, locale)}
                highlightId="me"
                series={duel(ctx, (p) => p.units.armySeries, t("replay.ui.units.matchMedian"))}
              />
            </Panel>
          ) : null}
          <div className="rv-cpanel rv-cpanel--wide">
            <h4 className="rv-cpanel-title">{t("replay.ui.compare.unitsByAge")}</h4>
            <ol className="rv-age-grid">
              {u.byAge.map((a) => (
                <li key={a.bucket} className="rv-age-col">
                  <header className="rv-age-head">
                    <img
                      src={unitAgeBucketIcon(a.bucket)}
                      alt=""
                      width={22}
                      height={22}
                      loading="lazy"
                    />
                    <span>{t(`replay.ui.units.ages.${a.bucket}` as CatalogKey)}</span>
                    <b className="ds-num">{fmtInt(a.total, locale)}</b>
                  </header>
                  <UnitList units={a.units} />
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </Section>
  );
}

function KillsSection(ctx: CompareCtx & { id: string }) {
  const t = useT();
  const { locale } = useI18n();
  const { sheet, player, rated, oppRated, opp } = ctx;
  const k = player.kills;
  const oppName = opp?.name ?? null;
  const rows = killMatrix(sheet, player);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.killed, r.killedBy)));
  return (
    <Section
      id={ctx.id}
      title={t("replay.ui.compare.sections.kills")}
      tiles={
        <>
          <MetricTile
            view={rated.metrics.kills}
            opponent={oppRated?.metrics.kills}
            opponentName={oppName}
          />
          <MetricTile
            view={rated.metrics.kd}
            opponent={oppRated?.metrics.kd}
            opponentName={oppName}
          />
          <PlainTile label={t("replay.ui.kills.lost")} value={fmtInt(k.lost, locale)} />
        </>
      }
    >
      <div className="rv-cpanel rv-cpanel--wide">
        <h4 className="rv-cpanel-title">{t("replay.ui.compare.killsMatrix")}</h4>
        {rows.length === 0 ? (
          <SourceNote>{t("replay.ui.compare.noMatrix")}</SourceNote>
        ) : (
          <>
            <p className="rv-faint rv-kmx-hint">{t("replay.ui.compare.killsMatrixHint")}</p>
            <ul className="rv-kmx">
              {rows.map((r) => (
                <li
                  key={r.player.name}
                  className="rv-kmx-row"
                  data-selected={opp && opp.name === r.player.name ? "" : undefined}
                >
                  <span
                    className="rv-kmx-name"
                    data-side={
                      r.player.side === null ? "none" : r.player.side === 1 ? "red" : "blue"
                    }
                  >
                    {r.player.name}
                  </span>
                  <span className="rv-kmx-cell" data-dir="out">
                    <span className="rv-kmx-bar" style={{ width: `${(100 * r.killed) / max}%` }} />
                    <span className="ds-num">
                      {t("replay.ui.compare.killedThem", { n: fmtInt(r.killed, locale) })}
                    </span>
                  </span>
                  <span className="rv-kmx-cell" data-dir="in">
                    <span
                      className="rv-kmx-bar"
                      style={{ width: `${(100 * r.killedBy) / max}%` }}
                    />
                    <span className="ds-num">
                      {t("replay.ui.compare.killedBy", { n: fmtInt(r.killedBy, locale) })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {k.hasBreakdown ? (
        <Panel title={t("replay.ui.kills.byType")}>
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
        </Panel>
      ) : null}
      {k.pointsSeries.length > 1 ? (
        <Panel title={t("replay.ui.compare.killsCurve")}>
          <LineMulti
            label={t("replay.ui.compare.killsCurve")}
            height={200}
            durationS={sheet.durationS}
            formatTime={fmtClock}
            format={(n) => fmtCompact(n, locale)}
            highlightId="me"
            series={duel(ctx, (p) => p.kills.pointsSeries, t("replay.ui.units.matchMedian"))}
          />
        </Panel>
      ) : null}
    </Section>
  );
}

function BuildingsSection(ctx: CompareCtx & { id: string }) {
  const t = useT();
  const { locale } = useI18n();
  const { player, rated, oppRated, opp } = ctx;
  const b = player.buildings;
  const destroyed = player.kills.byGroup.find((g) => g.group === "buildings")?.total ?? null;
  return (
    <Section
      id={ctx.id}
      title={t("replay.ui.compare.sections.buildings")}
      tiles={
        <>
          <MetricTile
            view={rated.metrics.buildings}
            opponent={oppRated?.metrics.buildings}
            opponentName={opp?.name ?? null}
          />
          <PlainTile
            label={t("replay.ui.compare.destroyed")}
            value={
              destroyed !== null ? fmtInt(destroyed, locale) : player.kills.hasBreakdown ? "0" : "—"
            }
          />
        </>
      }
    >
      {b.bySubgroup.length > 0 ? (
        <div className="rv-cpanel rv-cpanel--wide">
          <h4 className="rv-cpanel-title">{t("replay.ui.compare.buildingsBySub")}</h4>
          <ol className="rv-age-grid">
            {b.bySubgroup.map((g) => (
              <li key={g.group} className="rv-age-col">
                <header className="rv-age-head">
                  <span>{t(`replay.ui.buildings.sub.${g.group}` as CatalogKey)}</span>
                  <b className="ds-num">{fmtInt(g.total, locale)}</b>
                </header>
                <UnitList units={g.units} />
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <SourceNote>{t("replay.ui.buildings.none")}</SourceNote>
      )}
      {b.territorySeries.length > 1 ? (
        <Panel title={t("replay.ui.compare.territoryCurve")}>
          <LineMulti
            label={t("replay.ui.compare.territoryCurve")}
            height={200}
            durationS={ctx.sheet.durationS}
            formatTime={fmtClock}
            format={(n) => fmtCompact(n, locale)}
            highlightId="me"
            series={duel(ctx, (p) => p.buildings.territorySeries, t("replay.ui.units.matchMedian"))}
          />
        </Panel>
      ) : null}
    </Section>
  );
}

function ResearchSection(ctx: CompareCtx & { id: string }) {
  const t = useT();
  const { player, rated, oppRated, opp } = ctx;
  const oppName = opp?.name ?? null;
  return (
    <Section
      id={ctx.id}
      title={t("replay.ui.compare.sections.research")}
      tiles={
        <>
          <MetricTile
            view={rated.metrics.researches}
            opponent={oppRated?.metrics.researches}
            opponentName={oppName}
          />
          <MetricTile
            view={rated.metrics.bronze_ms}
            opponent={oppRated?.metrics.bronze_ms}
            opponentName={oppName}
          />
          <PlainTile
            label={t("replay.ui.research.ages")}
            value={String(player.researches.ages.length)}
          />
        </>
      }
    >
      {player.researches.steps.length === 0 ? (
        <SourceNote>{t("replay.ui.research.none")}</SourceNote>
      ) : (
        <div className="rv-cpanel rv-cpanel--wide">
          <h4 className="rv-cpanel-title">{t("replay.ui.compare.timeline")}</h4>
          <ResearchTimeline steps={player.researches.steps} />
        </div>
      )}
    </Section>
  );
}

export function ComparatorSections({ idPrefix, ...ctx }: CompareCtx & { idPrefix: string }) {
  return (
    <div className="rv-csecs" aria-live="polite">
      <ResourcesSection {...ctx} id={`${idPrefix}-res`} />
      <UnitsSection {...ctx} id={`${idPrefix}-units`} />
      <KillsSection {...ctx} id={`${idPrefix}-kills`} />
      <BuildingsSection {...ctx} id={`${idPrefix}-bld`} />
      <ResearchSection {...ctx} id={`${idPrefix}-rs`} />
    </div>
  );
}

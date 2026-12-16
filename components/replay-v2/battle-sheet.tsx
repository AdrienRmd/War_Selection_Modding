"use client";
/** Page « ego » : fiche de combat d'un joueur (/replay/X?p=pseudo). */
import { useRef, useState } from "react";
import { ArrowLeft, Check, Download, Link2, ScrollText } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { RATING_AXES, gradeToken } from "@/lib/replay/rating";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { SheetHeader, averageAxes, teamLabelKey } from "./sheet-header";
import { XpAward } from "./xp-award";
import {
  BuildingsTab,
  KillsTab,
  ResearchTab,
  ResourcesTab,
  TAB_IDS,
  UnitsTab,
  type TabId,
} from "./tabs";
import { Comparator } from "./comparator";
import { MatchMeta } from "./match-meta";
import { MvpPodium } from "./mvp-podium";
import { TeamContributions } from "./team-contributions";
import { DecisiveEvents } from "./decisive-events";
import { buildCardSvg, cardFilename, downloadSvgAsPng, readPalette } from "./export-card";
import { fmtMetric, fmtScore, sheetHref } from "./format";
import { readVs, withVs } from "./compare-selection";
import { replayHref } from "@/lib/replay-url";

function SheetTabs({
  sheet,
  player,
  rated,
}: {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
}) {
  const t = useT();
  const [tab, setTab] = useState<TabId>("resources");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % TAB_IDS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TAB_IDS.length) % TAB_IDS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TAB_IDS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TAB_IDS[next]);
    refs.current[TAB_IDS[next]]?.focus();
  };
  const props = { sheet, player, rated };
  return (
    <section className="rv-tabs">
      <div role="tablist" aria-label={t("replay.ui.sheet.tabsLabel")} className="rv-tablist">
        {TAB_IDS.map((id, i) => (
          <button
            key={id}
            ref={(el) => {
              refs.current[id] = el;
            }}
            role="tab"
            type="button"
            id={`rv-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`rv-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className="rv-tab"
            onClick={() => setTab(id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t(`replay.tabs.${id}` as CatalogKey)}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`rv-panel-${tab}`}
        aria-labelledby={`rv-tab-${tab}`}
        tabIndex={0}
        className="rv-tabpanel"
        key={tab}
      >
        {tab === "resources" ? <ResourcesTab {...props} /> : null}
        {tab === "unitsProduced" ? <UnitsTab {...props} /> : null}
        {tab === "unitsKilled" ? <KillsTab {...props} /> : null}
        {tab === "buildings" ? <BuildingsTab {...props} /> : null}
        {tab === "researches" ? <ResearchTab {...props} /> : null}
      </div>
    </section>
  );
}

export function BattleSheet({
  sheet,
  player,
  ratedAll,
  benchN = 0,
  onBack,
  onOpen,
}: {
  sheet: MatchSheet;
  player: PlayerSheet;
  ratedAll: Map<string, RatedPlayer>;
  /** Taille max de l'échantillon global disponible (mention à froid). */
  benchN?: number;
  onBack: () => void;
  /** Ouvre la fiche d'un autre joueur (podium M12) — navigation client. */
  onOpen?: (name: string) => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const rated = ratedAll.get(player.name)!;
  const [copy, setCopy] = useState<"idle" | "ok" | "fail">("idle");
  const [png, setPng] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  const href = sheetHref(sheet.code, player.name);

  const share = async () => {
    try {
      // m15 : le lien partagé embarque la sélection « Se mesurer à » (?vs=).
      const shared = withVs(href, readVs(window.location.search));
      await navigator.clipboard.writeText(new URL(shared, window.location.origin).toString());
      setCopy("ok");
    } catch {
      setCopy("fail");
    }
    setTimeout(() => setCopy("idle"), 2200);
  };

  const exportPng = async () => {
    setPng("busy");
    try {
      const teamKey = teamLabelKey(player.side);
      const avg = averageAxes([...ratedAll.values()]);
      const svg = buildCardSvg(
        {
          name: player.name,
          team: teamKey ? t(teamKey) : t(`replay.ui.match.teamN`, { n: (player.teamId ?? 0) + 1 }),
          result: player.win ? t("replay.ui.match.victory") : t("replay.ui.match.defeat"),
          grade: rated.rating.grade,
          score: rated.rating.score !== null ? fmtScore(rated.rating.score, locale) : null,
          scoreLabel:
            rated.rating.score !== null
              ? `${t("replay.rating")} ${t("replay.ui.sheet.outOf")}`
              : t("replay.ui.sheet.noRating"),
          potm: rated.rating.playerOfTheMatch ? t("replay.playerOfTheMatch") : null,
          axes: RATING_AXES.map((a) => ({
            label: t(`replay.axes.${a}` as CatalogKey),
            value: rated.rating.axes[a],
            ghost: avg[a],
          })),
          exploits: rated.exploits.map((ex) => ({
            value: fmtMetric(ex.metric, ex.value, locale),
            metric: t(`replay.ui.metric.${ex.metric}` as CatalogKey),
            rank: t(ex.key as CatalogKey, {
              pct: ex.rank.topPercent ?? "",
              mode: t(`replay.ui.modes.${sheet.mode}` as CatalogKey),
              pos: ex.rank.position ?? "",
              of: ex.rank.of ?? "",
            }),
          })),
          footer: t("replay.ui.card.site"),
          code: sheet.code,
          eyebrow: t("replay.ui.sheet.eyebrow"),
        },
        readPalette(
          player.side === 1 ? "--ds-team-red" : "--ds-team-blue",
          `--ds-grade-${rated.rating.grade ? gradeToken(rated.rating.grade) : "c"}`,
        ),
      );
      await downloadSvgAsPng(svg, cardFilename(sheet.code, player.name));
      setPng("ok");
    } catch {
      setPng("fail");
    }
    setTimeout(() => setPng("idle"), 2400);
  };

  return (
    <article className="rv-sheet" aria-label={t("replay.ui.sheet.region", { name: player.name })}>
      <nav className="rv-toolbar" aria-label={t("replay.ui.sheet.eyebrow")}>
        <a
          href={sheetHref(sheet.code)}
          className="rv-btn rv-btn--ghost"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onBack();
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t("replay.ui.match.back")}
        </a>
        <span className="rv-toolbar-spacer" />
        <button type="button" className="rv-btn rv-btn--ghost" onClick={share}>
          {copy === "ok" ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Link2 size={16} aria-hidden="true" />
          )}
          {copy === "ok"
            ? t("replay.ui.match.copied")
            : copy === "fail"
              ? t("replay.ui.match.copyFailed")
              : t("replay.ui.match.share")}
        </button>
        <button
          type="button"
          className="rv-btn rv-btn--primary"
          onClick={exportPng}
          disabled={png === "busy"}
          aria-busy={png === "busy" || undefined}
        >
          <Download size={16} aria-hidden="true" />
          {png === "busy"
            ? t("replay.ui.card.exporting")
            : png === "ok"
              ? t("replay.ui.card.exported")
              : png === "fail"
                ? t("replay.ui.card.failed")
                : t("replay.ui.card.export")}
        </button>
        <a
          href={replayHref(sheet.code, null, { view: "classic" })}
          className="rv-btn rv-btn--ghost"
        >
          <ScrollText size={16} aria-hidden="true" />
          {t("replay.ui.match.classic")}
        </a>
        <span className="ds-sr-only" role="status" aria-live="polite">
          {copy === "ok"
            ? t("replay.ui.match.copied")
            : png === "ok"
              ? t("replay.ui.card.exported")
              : ""}
        </span>
      </nav>
      <SheetHeader
        sheet={sheet}
        player={player}
        rated={rated}
        all={[...ratedAll.values()]}
        benchN={benchN}
      />
      <XpAward xp={player.xp} name={player.name} />
      <MatchMeta sheet={sheet} />
      <MvpPodium sheet={sheet} ratedAll={ratedAll} focus={player.name} onOpen={onOpen} />
      <SheetTabs sheet={sheet} player={player} rated={rated} />
      <TeamContributions sheet={sheet} player={player} />
      <DecisiveEvents sheet={sheet} player={player} />
      {/* key : changer de joueur repart d'une sélection vierge (lue dans l'URL). */}
      <Comparator
        key={player.name}
        sheet={sheet}
        player={player}
        rated={rated}
        ratedAll={ratedAll}
      />
    </article>
  );
}

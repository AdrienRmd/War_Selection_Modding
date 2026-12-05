"use client";
/** Vue de match (/replay?code=X) : en-tête de partie + roster des deux
 *  équipes avec la note de chacun ; chaque ligne ouvre la fiche de combat. */
import { ArrowRight, Crown, ScrollText } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { fmtClock, fmtScore, sheetHref } from "./format";
import { modeKeyLabel } from "./landing";

function Row({
  sheet,
  p,
  r,
  index,
  onOpen,
}: {
  sheet: MatchSheet;
  p: PlayerSheet;
  r: RatedPlayer | undefined;
  index: number;
  onOpen: (name: string) => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  return (
    <Reveal as="li" index={index} className="rv-roster-item">
      <a
        className={`rv-roster-row${r?.rating.playerOfTheMatch ? " is-potm" : ""}`}
        href={sheetHref(sheet.code, p.name)}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onOpen(p.name);
        }}
        aria-label={t("replay.ui.match.openSheet", { name: p.name })}
      >
        <span
          className="ds-grade rv-roster-grade"
          data-grade={r?.rating.grade ?? undefined}
          aria-hidden="true"
        >
          {r?.rating.grade ?? "–"}
        </span>
        <span className="rv-roster-name">
          {p.name}
          {r?.rating.playerOfTheMatch ? (
            <span className="rv-roster-potm">
              <Crown size={12} aria-hidden="true" />
              {t("replay.ui.sheet.potmShort")}
            </span>
          ) : null}
        </span>
        <span className="rv-roster-score ds-num">
          {r?.rating.score !== null && r ? fmtScore(r.rating.score as number, locale) : "—"}
        </span>
        <span className="rv-roster-share ds-num rv-faint">{`${p.share} %`}</span>
        <ArrowRight size={16} className="rv-roster-arrow" aria-hidden="true" />
      </a>
    </Reveal>
  );
}

export function MatchRoster({
  sheet,
  ratedAll,
  onOpen,
  notice,
}: {
  sheet: MatchSheet;
  ratedAll: Map<string, RatedPlayer>;
  onOpen: (name: string) => void;
  notice?: string | null;
}) {
  const t = useT();
  const { locale } = useI18n();
  const sides: Array<{ side: 0 | 1 | null; key: CatalogKey }> = [
    { side: 0, key: "replay.ui.match.teamBlue" },
    { side: 1, key: "replay.ui.match.teamRed" },
  ];
  const hasNull = sheet.players.some((p) => p.side === null);
  if (hasNull) sides.push({ side: null, key: "replay.ui.match.players" });
  const byScore = (a: PlayerSheet, b: PlayerSheet) =>
    (ratedAll.get(b.name)?.rating.score ?? -1) - (ratedAll.get(a.name)?.rating.score ?? -1);
  const played = sheet.startedAt
    ? new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(sheet.startedAt * 1000)
    : null;
  return (
    <section className="rv-match" aria-labelledby="rv-match-title">
      <header className="rv-match-head ds-card">
        <div>
          <p className="ds-eyebrow rv-eyebrow">{t("replay.ui.match.eyebrow")}</p>
          <h1 id="rv-match-title" className="rv-h1 ds-mono">
            {sheet.code}
          </h1>
          <p className="rv-muted">{t("replay.ui.match.choosePlayer")}</p>
        </div>
        <dl className="rv-match-facts">
          <div>
            <dt>{t("replay.ui.match.mode")}</dt>
            <dd>{`${t(modeKeyLabel(sheet.modeKey))} · ${sheet.teamSize}v${sheet.teamSize}`}</dd>
          </div>
          <div>
            <dt>{t("replay.ui.match.duration")}</dt>
            <dd className="ds-num">{fmtClock(sheet.durationS)}</dd>
          </div>
          {played ? (
            <div>
              <dt>{t("replay.ui.match.played")}</dt>
              <dd className="ds-num">{played}</dd>
            </div>
          ) : null}
        </dl>
        <a
          href={`/replay?code=${encodeURIComponent(sheet.code)}&view=classic`}
          className="rv-btn rv-btn--ghost"
        >
          <ScrollText size={16} aria-hidden="true" />
          {t("replay.ui.match.classic")}
        </a>
      </header>
      {notice ? (
        <p className="rv-notice" role="status">
          {notice}
        </p>
      ) : null}
      <div className="rv-roster">
        {sides.map(({ side, key }) => {
          const players = sheet.players.filter((p) => p.side === side).sort(byScore);
          if (players.length === 0) return null;
          const win = side !== null && sheet.winnerSide === side;
          return (
            <section
              key={String(side)}
              className="rv-roster-team ds-card"
              data-side={side ?? undefined}
              aria-label={t(key)}
            >
              <header className="rv-roster-head">
                <h2 className="rv-h3">{t(key)}</h2>
                {side !== null && sheet.winnerSide !== null ? (
                  <span className="rv-chip rv-chip--result" data-win={win ? "" : undefined}>
                    {win ? t("replay.ui.match.victory") : t("replay.ui.match.defeat")}
                  </span>
                ) : null}
              </header>
              <ol className="rv-roster-list">
                {players.map((p, i) => (
                  <Row
                    key={p.name}
                    sheet={sheet}
                    p={p}
                    r={ratedAll.get(p.name)}
                    index={i}
                    onOpen={onOpen}
                  />
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </section>
  );
}

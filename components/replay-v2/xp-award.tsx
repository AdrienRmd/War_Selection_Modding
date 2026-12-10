"use client";
/** Annonce des XP de carrière gagnées dans la partie (10/12/2026) : puce
 *  « +87 XP » du roster et carte de détail des mérites sur la fiche du
 *  joueur (participation, victoire, position x/T, combat, MVP, facteurs).
 *  Le breakdown vient de lib/replay/xp.ts — même calcul que l'ingestion. */
import { Award } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogLocale } from "@/lib/i18n/catalog";
import type { XpBreakdown } from "@/lib/replay/xp";
import { fmtDec, fmtInt } from "./format";

/** Rang moyen lisible (« 3 », « 7,5 »). */
const fmtRank = (r: number, locale: CatalogLocale) =>
  Number.isInteger(r) ? fmtInt(r, locale) : fmtDec(r, locale, 1);
const fmtPts = (v: number, locale: CatalogLocale) =>
  Number.isInteger(v) ? fmtInt(v, locale) : fmtDec(v, locale, 1);
const fmtFactor = (v: number, locale: CatalogLocale) =>
  fmtDec(Math.round(v * 100) / 100, locale, 2);

export function XpChip({ xp }: { xp: XpBreakdown | null | undefined }) {
  const t = useT();
  if (!xp) return null;
  return <span className="rv-xp-chip ds-num">{t("xp.gained", { xp: xp.xp })}</span>;
}

/** Lignes du détail (réutilisable : fiche replay, tooltip, tests). */
export function XpBreakdownList({ xp }: { xp: XpBreakdown }) {
  const t = useT();
  const { locale } = useI18n();
  const rows: Array<{ key: string; label: string; value: string; muted?: boolean }> = [
    { key: "base", label: t("xp.parts.base"), value: `+${fmtPts(xp.base, locale)}` },
  ];
  if (xp.win > 0) rows.push({ key: "win", label: t("xp.parts.win"), value: `+${fmtPts(xp.win, locale)}` });
  rows.push({
    key: "position",
    label: t("xp.parts.position", { rank: fmtRank(xp.rankInTeam, locale), size: xp.teamSize }),
    value: `+${fmtPts(xp.position, locale)}`,
  });
  rows.push({
    key: "combat",
    label: xp.combatData ? t("xp.parts.combat") : t("xp.parts.combatFallback"),
    value: `+${fmtPts(xp.combat, locale)}`,
  });
  if (xp.mvp > 0) rows.push({ key: "mvp", label: t("xp.parts.mvp"), value: `+${fmtPts(xp.mvp, locale)}` });
  if (!xp.won) rows.push({ key: "loss", label: t("xp.parts.loss"), value: `×${fmtDec(xp.resultFactor, locale, 1)}`, muted: true });
  if (xp.durationFactor === 0)
    rows.push({ key: "short", label: t("xp.parts.short"), value: "×0", muted: true });
  else if (xp.durationFactor < 1)
    rows.push({
      key: "duration",
      label: t("xp.parts.duration", { f: fmtFactor(xp.durationFactor, locale) }),
      value: `×${fmtFactor(xp.durationFactor, locale)}`,
      muted: true,
    });
  if (xp.modeFactor !== 1)
    rows.push({
      key: "custom",
      label: t("xp.parts.custom"),
      value: `×${fmtFactor(xp.modeFactor, locale)}`,
      muted: true,
    });
  return (
    <dl className="rv-xp-list">
      {rows.map((r) => (
        <div key={r.key} className="rv-xp-row" data-muted={r.muted ? "" : undefined}>
          <dt>{r.label}</dt>
          <dd className="ds-num">{r.value}</dd>
        </div>
      ))}
      <div className="rv-xp-row rv-xp-row--total">
        <dt>{t("xp.parts.total")}</dt>
        <dd className="ds-num">{t("xp.gained", { xp: xp.xp })}</dd>
      </div>
    </dl>
  );
}

/** Carte « XP gagnées dans cette partie » de la fiche joueur. */
export function XpAward({ xp, name }: { xp: XpBreakdown | null | undefined; name: string }) {
  const t = useT();
  return (
    <section className="rv-xp ds-card" aria-labelledby="rv-xp-title">
      <header className="rv-xp-head">
        <Award size={18} aria-hidden="true" className="rv-xp-icon" />
        <h2 id="rv-xp-title" className="rv-h3">
          {t("xp.title")}
        </h2>
        {xp ? (
          <span className="rv-xp-total ds-num" aria-label={`${name} ${t("xp.gained", { xp: xp.xp })}`}>
            {t("xp.gained", { xp: xp.xp })}
          </span>
        ) : null}
      </header>
      {xp ? (
        <>
          <XpBreakdownList xp={xp} />
          <p className="rv-xp-note rv-muted">
            {t("xp.observed")}{" "}
            <a href="/players/xp" className="rv-xp-link">
              {t("xp.how")}
            </a>
          </p>
        </>
      ) : (
        <p className="rv-muted">{t("xp.pending")}</p>
      )}
    </section>
  );
}

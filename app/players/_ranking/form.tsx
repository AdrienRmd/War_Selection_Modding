"use client";
/** Note de forme (moyenne + mini-courbe + tendance) et utilitaires de
 *  formatage partagés classement / profil (refonte M5a). */
import { use } from "react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { RatingForm } from "./ratings";
import type { RatingGrade } from "@/lib/replay/rating";

export const LOCALE_TAG = { en: "en-US", fr: "fr-FR", zh: "zh-CN" } as const;

export function useFormatters() {
  const { locale } = useI18n();
  const tag = LOCALE_TAG[locale];
  const int = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 });
  const one = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pct = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  // UTC fixe : rendu serveur et client identiques (pas d'écart d'hydratation).
  const day = new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const dayShort = new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const month = new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" });
  const safe = (f: Intl.DateTimeFormat, iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : f.format(d);
  };
  return {
    int: (n: number) => int.format(n),
    one: (n: number) => one.format(n),
    pct: (ratio: number) => pct.format(ratio),
    day: (iso: string) => safe(day, iso),
    dayShort: (iso: string) => safe(dayShort, iso),
    /** « 2026-11 » → « novembre 2026 ». */
    season: (season: string) =>
      /^\d{4}-\d{2}$/.test(season) ? safe(month, `${season}-01T00:00:00Z`) : season,
    duration: (ms: number) => {
      const s = Math.round(ms / 1000);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    },
  };
}

/** Mini-courbe 0–10 (décorative : l'information est dans le texte). */
export function Sparkline({
  values,
  width = 64,
  height = 22,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  if (values.length < 2)
    return (
      <span className="pl-spark pl-spark--empty" style={{ width, height }} aria-hidden="true" />
    );
  const pad = 2;
  const step = (width - pad * 2) / (values.length - 1);
  const y = (v: number) => pad + (1 - Math.max(0, Math.min(10, v)) / 10) * (height - pad * 2);
  const pts = values.map((v, i) => `${(pad + i * step).toFixed(1)},${y(v).toFixed(1)}`);
  const last = values[values.length - 1];
  return (
    <svg
      className="pl-spark"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      <line x1={pad} x2={width - pad} y1={y(5)} y2={y(5)} className="pl-spark-mid" />
      <polyline points={pts.join(" ")} className="pl-spark-line" />
      <circle cx={pad + (values.length - 1) * step} cy={y(last)} r="2.4" className="pl-spark-dot" />
    </svg>
  );
}

export function GradeChip({ grade, score }: { grade: RatingGrade; score: string }) {
  return (
    <span className="pl-grade-chip">
      <span className="ds-grade" data-grade={grade}>
        {grade}
      </span>
      <span className="ds-num pl-grade-score">{score}</span>
    </span>
  );
}

function TrendMark({ form }: { form: RatingForm }) {
  const t = useT();
  const f = useFormatters();
  if (!form.trend || form.delta === null) return null;
  const label =
    form.trend === "up"
      ? t("players.trend.up", { delta: f.one(form.delta) })
      : form.trend === "down"
        ? t("players.trend.down", { delta: f.one(form.delta) })
        : t("players.trend.flat");
  const glyph = form.trend === "up" ? "▲" : form.trend === "down" ? "▼" : "▬";
  return (
    <span className="pl-trend" data-trend={form.trend} title={label}>
      <span aria-hidden="true">{glyph}</span>
      <span className="ds-sr-only">{label}</span>
    </span>
  );
}

/** Contenu de la cellule « note moyenne » une fois la forme connue. */
export function FormCell({ form }: { form: RatingForm | undefined }) {
  const t = useT();
  const f = useFormatters();
  if (!form || form.average === null || form.grade === null)
    return <span className="pl-form pl-form--none">{t("players.rating.none")}</span>;
  return (
    <span className="pl-form">
      <span className="ds-sr-only">
        {t("players.rating.aria", { score: f.one(form.average), n: form.rated })}
      </span>
      <span aria-hidden="true" className="pl-form-main">
        <GradeChip grade={form.grade} score={f.one(form.average)} />
        {form.estimated ? (
          <abbr className="pl-est" title={t("players.rating.estimated")}>
            {t("players.profile.recent.estimated")}
          </abbr>
        ) : null}
      </span>
      <Sparkline values={form.spark} />
      <TrendMark form={form} />
    </span>
  );
}

/** Lecture du flux (Suspense) : la promesse est résolue côté serveur et
 *  diffusée en streaming ; le repli est le squelette de la cellule. */
export function StreamedFormCell({
  forms,
  name,
}: {
  forms: Promise<Record<string, RatingForm>>;
  name: string;
}) {
  const all = use(forms);
  return <FormCell form={all[name]} />;
}

export function FormSkeleton() {
  const t = useT();
  return (
    <span className="pl-form" aria-busy="true">
      <span className="ds-sr-only">{t("players.rating.loading")}</span>
      <span className="ds-skeleton" style={{ width: 52, height: 18 }} aria-hidden="true" />
      <span className="ds-skeleton" style={{ width: 64, height: 18 }} aria-hidden="true" />
    </span>
  );
}

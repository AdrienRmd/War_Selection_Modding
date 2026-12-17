"use client";
/** Landing /replay (M3) : recherche par code, derniers replays récoltés
 *  (rafraîchis en continu), mode d'emploi de la fiche. Hero : décor
 *  SurveyField « relevé cartographique » + titre à balayage (m16b, 17/12 —
 *  famille unique des grandes sections ; l'ancien emplacement hero 3D /
 *  radar AmbientField est retiré). */
import { useId, useState, type FormEvent } from "react";
import { ArrowRight, Radio, Search } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { MethodLink } from "@/components/method-link";
import { Reveal, Spotlight } from "@/components/motion";
import { SurveyField } from "@/components/motion/survey-field";
import { HeroShimmerTk } from "@/components/pages-ds/hero-shimmer-t";
import { useLiveReplays, type LiveReplay } from "./data";
import { sheetHref } from "./format";
import type { CatalogKey } from "@/lib/i18n/catalog";

/** Cartes « derniers replays » : 8 (2 rangées de 4 en desktop, 16/12). */
const LIVE_REPLAYS_COUNT = 8;

export function modeKeyLabel(modeKey: string): CatalogKey {
  const known = [
    "replayMatchTypeTeamMatch",
    "replayMatchTypeFFA",
    "replayMatchTypeArmageddon",
    "replayMatchTypeSurvival",
    "replayMatchTypeCustom",
    "replayMatchTypeRank1",
    "replayMatchTypeRank2",
  ];
  return (
    known.includes(modeKey) ? `replay.ui.modes.${modeKey}` : "replay.ui.modes.other"
  ) as CatalogKey;
}

export function CodeForm({
  initial = "",
  busy = false,
  error,
  onSubmit,
  compact = false,
}: {
  initial?: string;
  busy?: boolean;
  error?: string | null;
  onSubmit: (code: string) => void;
  compact?: boolean;
}) {
  const t = useT();
  const id = useId();
  const [value, setValue] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  };
  return (
    <form
      className={`rv-code${compact ? " rv-code--compact" : ""}`}
      onSubmit={submit}
      role="search"
    >
      <label htmlFor={`${id}-code`} className={compact ? "ds-sr-only" : "rv-code-label ds-eyebrow"}>
        {t("replay.ui.landing.codeLabel")}
      </label>
      <div className="rv-code-row">
        <Search className="rv-code-icon" aria-hidden="true" size={18} />
        <input
          id={`${id}-code`}
          className="rv-code-input ds-mono"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("replay.ui.landing.codePlaceholder")}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode="text"
          maxLength={24}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
        />
        <button
          type="submit"
          className="rv-btn rv-btn--primary"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? t("replay.ui.landing.analyzing") : t("replay.ui.landing.analyze")}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
      <p
        id={`${id}-hint`}
        className={error ? "rv-code-error" : "rv-code-hint"}
        role={error ? "alert" : undefined}
      >
        {error ?? t("replay.ui.landing.hint")}
      </p>
    </form>
  );
}

function LiveCard({
  item,
  index,
  onOpen,
}: {
  item: LiveReplay;
  index: number;
  onOpen: (code: string) => void;
}) {
  const t = useT();
  return (
    <Reveal as="li" index={index} className="rv-live-item">
      <Spotlight className="rv-live-card ds-card">
        <a
          href={sheetHref(item.code)}
          className="rv-live-link"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onOpen(item.code);
          }}
          aria-label={t("replay.ui.landing.open", { code: item.code })}
        >
          <span className="rv-live-top">
            <span className="rv-chip ds-mono">
              {t("replay.ui.landing.teamSize", { n: item.teamSize })}
            </span>
            <span className="rv-live-mode">{t(modeKeyLabel(item.modeKey))}</span>
            <span className="rv-live-src" data-src={item.source ?? "user"}>
              {item.source === "auto"
                ? t("replay.ui.landing.sourceAuto")
                : t("replay.ui.landing.sourceUser")}
            </span>
          </span>
          <span className="rv-live-code ds-mono">{item.code}</span>
          {item.mvpName ? (
            <span className="rv-live-mvp">
              {t("replay.ui.landing.mvp", { name: item.mvpName })}
            </span>
          ) : null}
          <ArrowRight className="rv-live-arrow" size={16} aria-hidden="true" />
        </a>
      </Spotlight>
    </Reveal>
  );
}

export function ReplayLanding({
  onOpen,
  busy,
  error,
}: {
  onOpen: (code: string) => void;
  busy?: boolean;
  error?: string | null;
}) {
  const t = useT();
  const { locale } = useI18n();
  const live = useLiveReplays(LIVE_REPLAYS_COUNT);
  const time = live.updatedAt
    ? new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
        hour: "2-digit",
        minute: "2-digit",
      }).format(live.updatedAt)
    : null;
  return (
    <div className="rv-landing">
      {/* m16b-visuals (17/12/2026) : la carte « radar » de droite
          (AmbientField) est retirée ; décor « relevé cartographique »
          derrière tout le hero + titre à balayage — même famille que
          /createurs (référence). La colonne droite reste libre pour le décor. */}
      <section className="rv-hero" aria-labelledby="rv-hero-title">
        <SurveyField className="rv-hero-survey" />
        <div className="rv-hero-copy">
          <p className="ds-eyebrow rv-eyebrow">{t("replay.ui.landing.eyebrow")}</p>
          <h1 id="rv-hero-title" className="rv-hero-title">
            <HeroShimmerTk k="replay.ui.landing.title" />
          </h1>
          <p className="rv-hero-lead">{t("replay.ui.landing.lead")}</p>
          <CodeForm onSubmit={onOpen} busy={busy} error={error} />
        </div>
      </section>

      <section className="rv-live" aria-labelledby="rv-live-title">
        <header className="rv-section-head">
          <div>
            <h2 id="rv-live-title" className="rv-h2">
              <span className="rv-live-dot" aria-hidden="true" />
              {t("replay.ui.landing.liveTitle")}
            </h2>
            <p className="rv-muted">{t("replay.ui.landing.liveLead")}</p>
          </div>
          <p className="rv-live-status" aria-live="polite">
            <Radio size={14} aria-hidden="true" />
            <span>{t("replay.ui.landing.liveBadge")}</span>
            {time ? (
              <span className="ds-num rv-faint">{t("replay.ui.landing.refreshed", { time })}</span>
            ) : null}
          </p>
        </header>
        {live.items === null && !live.failed ? (
          <ul className="rv-live-grid" aria-busy="true">
            {Array.from({ length: LIVE_REPLAYS_COUNT }, (_, i) => (
              <li key={i} className="ds-skeleton rv-live-skeleton" aria-hidden="true" />
            ))}
          </ul>
        ) : live.items && live.items.length > 0 ? (
          <ul className="rv-live-grid">
            {live.items.map((item, i) => (
              <LiveCard key={item.code} item={item} index={i} onOpen={onOpen} />
            ))}
          </ul>
        ) : (
          <p className="rv-empty">{t("replay.ui.landing.liveEmpty")}</p>
        )}
      </section>

      <section className="rv-how" aria-labelledby="rv-how-title">
        <h2 id="rv-how-title" className="rv-h2">
          {t("replay.ui.landing.howTitle")}
        </h2>
        <ol className="rv-how-grid">
          {(["1", "2", "3", "4"] as const).map((n, i) => (
            <Reveal as="li" index={i} key={n} className="rv-how-card ds-card">
              <span className="rv-how-n ds-mono" aria-hidden="true">
                0{n}
              </span>
              <h3 className="rv-h3">{t(`replay.ui.landing.how${n}Title` as CatalogKey)}</h3>
              <p className="rv-muted">{t(`replay.ui.landing.how${n}` as CatalogKey)}</p>
              {/* Fiche 04 : renvoi vers la page de calcul (/methodologie). */}
              {n === "4" ? (
                <MethodLink labelKey="replay.ui.landing.how4Link" className="rv-how-link" />
              ) : null}
            </Reveal>
          ))}
        </ol>
      </section>
    </div>
  );
}

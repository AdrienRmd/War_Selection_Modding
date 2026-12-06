"use client";
/** Insigne de rang SVG (refonte M5a) — remplace les badges côté joueurs.
 *  Écusson + device par palier (point, chevrons, chevrons+arc, barrettes,
 *  étoile, deux étoiles, lauriers — 11 paliers M14), couleur bronze → argent → or via jetons DS (data-tier).
 *  Rendu vectoriel pur, aucune image. A11y : nom accessible complet
 *  (role="img" + aria-label) ; en mode `interactive`, l'insigne est
 *  focalisable et affiche un tooltip (survol / focus, Échap le ferme —
 *  WCAG 1.4.13), relié par aria-describedby. */
import { useId, useState, type KeyboardEvent } from "react";
import { useT } from "@/components/i18n-catalog";
import { MARSHAL_MIN_N, RANK_TIERS, type RankStanding, type RankTier } from "./tiers";

/** Texte « sommet » : vrai sommet (Maréchal) ou plafond de population. */
function maxLine(t: ReturnType<typeof useT>, standing: RankStanding): string {
  return standing.tier === "marshal" ? t("rank.max") : t("rank.capped", { n: MARSHAL_MIN_N });
}
import type { CatalogKey } from "@/lib/i18n/catalog";

const SHIELD = "M24 3 L43 10 V27 C43 39.5 35 48 24 53 C13 48 5 39.5 5 27 V10 Z";

function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(" L")} Z`;
}

const chevron = (y: number) => `M14.5 ${y} L24 ${y + 6} L33.5 ${y}`;

function Device({ tier }: { tier: RankTier }) {
  switch (tier) {
    case "recruit":
      return <circle cx="24" cy="28" r="4" className="pl-ins-stroke" />;
    case "private":
      return <path d={chevron(25)} className="pl-ins-stroke" />;
    case "corporal":
      return (
        <>
          <path d={chevron(21)} className="pl-ins-stroke" />
          <path d={chevron(29)} className="pl-ins-stroke" />
        </>
      );
    case "sergeant":
      return (
        <>
          <path d={chevron(17)} className="pl-ins-stroke" />
          <path d={chevron(25)} className="pl-ins-stroke" />
          <path d={chevron(33)} className="pl-ins-stroke" />
        </>
      );
    case "staffSergeant":
      return (
        <>
          <path d={chevron(15)} className="pl-ins-stroke" />
          <path d={chevron(22)} className="pl-ins-stroke" />
          <path d={chevron(29)} className="pl-ins-stroke" />
          <path d="M14.5 37 Q24 43.5 33.5 37" className="pl-ins-stroke" />
        </>
      );
    case "lieutenant":
      return <rect x="14.5" y="25" width="19" height="6" rx="1.5" className="pl-ins-fill" />;
    case "captain":
      return (
        <>
          <rect x="14.5" y="20" width="19" height="6" rx="1.5" className="pl-ins-fill" />
          <rect x="14.5" y="30" width="19" height="6" rx="1.5" className="pl-ins-fill" />
        </>
      );
    case "major":
      return (
        <>
          <rect x="14.5" y="16" width="19" height="5.5" rx="1.5" className="pl-ins-fill" />
          <rect x="14.5" y="25" width="19" height="5.5" rx="1.5" className="pl-ins-fill" />
          <rect x="14.5" y="34" width="19" height="5.5" rx="1.5" className="pl-ins-fill" />
        </>
      );
    case "colonel":
      return (
        <>
          <path d={starPath(24, 22, 8)} className="pl-ins-fill" />
          <rect x="14.5" y="33" width="19" height="5" rx="1.5" className="pl-ins-fill" />
        </>
      );
    case "general":
      return (
        <>
          <path d={starPath(17, 26, 6.5)} className="pl-ins-fill" />
          <path d={starPath(31, 26, 6.5)} className="pl-ins-fill" />
          <rect x="14.5" y="35" width="19" height="4.5" rx="1.5" className="pl-ins-fill" />
        </>
      );
    case "marshal":
      return (
        <>
          <path d={starPath(24, 25, 10)} className="pl-ins-fill" />
          <path d="M12 21 C10.5 30 14 38 21 42" className="pl-ins-stroke pl-ins-thin" />
          <path d="M36 21 C37.5 30 34 38 27 42" className="pl-ins-stroke pl-ins-thin" />
          <path
            d="M11.5 27 l-3 -1.5 M12.5 33 l-3 0 M15 38 l-2.5 1.5"
            className="pl-ins-stroke pl-ins-thin"
          />
          <path
            d="M36.5 27 l3 -1.5 M35.5 33 l3 0 M33 38 l2.5 1.5"
            className="pl-ins-stroke pl-ins-thin"
          />
        </>
      );
  }
}

/** SVG seul (décoratif : le nom accessible est porté par le parent). */
export function InsigniaGlyph({ tier, size = 40 }: { tier: RankTier; size?: number }) {
  return (
    <svg
      className="pl-ins-svg"
      width={size}
      height={(size * 56) / 48}
      viewBox="0 0 48 56"
      aria-hidden="true"
      focusable="false"
    >
      <path d={SHIELD} className="pl-ins-shield" />
      <path d="M24 7.5 L39 13 V27 C39 37 32.5 44 24 48.5" className="pl-ins-sheen" />
      <Device tier={tier} />
    </svg>
  );
}

export type ModeKey = "big" | "solo";

/** Lignes de description d'un standing (tooltip, profil). */
export function useStandingLines(standing: RankStanding, mode: ModeKey, season: string) {
  const t = useT();
  const tierName =
    standing.percentile === null
      ? t("rank.unranked")
      : t(`rank.tiers.${standing.tier}` as CatalogKey);
  const lines: string[] = [t("rank.level", { level: standing.level, max: RANK_TIERS.length })];
  if (standing.topPercent !== null && standing.percentile !== null)
    lines.push(
      t("rank.top", {
        pct: standing.topPercent,
        mode: t(`players.modeNoun.${mode}` as CatalogKey),
        season,
      }),
    );
  if (standing.next && standing.pointsToNext !== null)
    lines.push(
      t("rank.next", {
        pts: standing.pointsToNext,
        tier: t(`rank.tiers.${standing.next}` as CatalogKey),
      }),
    );
  else if (!standing.next && standing.percentile !== null) lines.push(maxLine(t, standing));
  return { tierName, lines, aria: t("rank.aria", { tier: tierName, level: standing.level, max: RANK_TIERS.length }) };
}

export function RankInsignia({
  standing,
  mode,
  season,
  size = 40,
  interactive = false,
  className = "",
}: {
  standing: RankStanding;
  mode: ModeKey;
  season: string;
  size?: number;
  /** Focalisable + tooltip (profil, podium). Dans un tableau dense : false. */
  interactive?: boolean;
  className?: string;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const { tierName, lines, aria } = useStandingLines(standing, mode, season);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") setDismissed(true);
  };
  if (!interactive) {
    return (
      <span
        className={`pl-insignia ${className}`}
        data-tier={standing.tier}
        role="img"
        aria-label={aria}
      >
        <InsigniaGlyph tier={standing.tier} size={size} />
      </span>
    );
  }
  return (
    <span
      className={`pl-insignia pl-insignia--interactive ${className}`}
      data-tier={standing.tier}
      data-dismissed={dismissed ? "" : undefined}
      role="img"
      aria-label={aria}
      aria-describedby={`${id}-tip`}
      tabIndex={0}
      onKeyDown={onKey}
      onBlur={() => setDismissed(false)}
      onPointerEnter={() => setDismissed(false)}
    >
      <InsigniaGlyph tier={standing.tier} size={size} />
      <span className="pl-tooltip ds-glass" role="tooltip" id={`${id}-tip`}>
        <strong>{tierName}</strong>
        {lines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </span>
  );
}

/** Barre de progression vers le palier suivant. */
export function RankProgress({
  standing,
  compact = false,
}: {
  standing: RankStanding;
  compact?: boolean;
}) {
  const t = useT();
  if (standing.percentile === null) return null;
  const pct = Math.round(standing.progress * 100);
  const nextName = standing.next ? t(`rank.tiers.${standing.next}` as CatalogKey) : null;
  const label = nextName ? t("rank.progress", { tier: nextName }) : maxLine(t, standing);
  const valueText =
    nextName && standing.pointsToNext !== null
      ? `${pct}% · ${t("rank.next", { pts: standing.pointsToNext, tier: nextName })}`
      : `${pct}%`;
  return (
    <div
      className={`pl-progress${compact ? " pl-progress--compact" : ""}`}
      data-tier={standing.tier}
    >
      <div
        className="pl-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={valueText}
      >
        <span className="pl-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {!compact ? (
        <p className="pl-progress-caption">
          {nextName && standing.pointsToNext !== null ? (
            <>
              <span className="ds-num">
                {t("rank.next", { pts: standing.pointsToNext, tier: nextName })}
              </span>
            </>
          ) : nextName ? (
            <span>{label}</span>
          ) : (
            <span>{label}</span>
          )}
        </p>
      ) : null}
    </div>
  );
}

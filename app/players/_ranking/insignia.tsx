"use client";
/** Insigne de GRADE de carrière SVG (M5a → XP v1 du 10/12/2026).
 *  Écusson + device par grade, grammaire M14 conservée (chevrons, barrettes,
 *  étoiles, lauriers) étendue aux 22 grades de l'armée française :
 *    militaires du rang : point, 1–3 chevrons, 3 chevrons + arc ;
 *    sous-officiers     : 2–3 galons obliques, barrette liserée (adjudant),
 *                         barrette pleine liserée (adjudant-chef), + arc (major) ;
 *    officiers          : barrette fendue (aspirant), 1–5 barrettes
 *                         (lieutenant-colonel : barrettes alternées) ;
 *    généraux           : 2★ → 5★ en arc ; Maréchal : 7★ + bâtons croisés.
 *  Métal par groupe (data-metal : bronze → argent → or → légende) via jetons
 *  DS. Rendu vectoriel pur. A11y : nom accessible complet (role="img" +
 *  aria-label) ; en mode `interactive`, focalisable avec tooltip (survol /
 *  focus, Échap le ferme — WCAG 1.4.13). Pseudo partagé : écusson vide en
 *  pointillés, AUCUN grade. Animations : uniquement sous
 *  prefers-reduced-motion: no-preference (ranking.css). */
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { RANK_TIERS, type CareerStanding, type RankTier } from "./tiers";
import { useFormatters } from "./form";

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
/** Galon oblique de sous-officier (montant vers la droite). */
const oblique = (y: number) => `M15 ${y + 5} L33 ${y}`;
const ARC = "M14.5 37 Q24 43.5 33.5 37";

function Chevrons({ ys }: { ys: number[] }) {
  return (
    <>
      {ys.map((y) => (
        <path key={y} d={chevron(y)} className="pl-ins-stroke" />
      ))}
    </>
  );
}

/** n barrettes horizontales centrées ; `hollow` : indices en contour seul. */
function Bars({ n, hollow = [] }: { n: number; hollow?: number[] }) {
  const h = n >= 4 ? 3.6 : n === 3 ? 5.5 : 6;
  const gap = n >= 4 ? 2.4 : n === 3 ? 3.5 : 4;
  const total = n * h + (n - 1) * gap;
  const top = 28 - total / 2;
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <rect
          key={i}
          x="14.5"
          y={(top + i * (h + gap)).toFixed(2)}
          width="19"
          height={h}
          rx="1.2"
          className={hollow.includes(i) ? "pl-ins-stroke pl-ins-thin" : "pl-ins-fill"}
        />
      ))}
    </>
  );
}

/** n étoiles en arc (généraux). */
function Stars({ n, r = 5.2 }: { n: number; r?: number }) {
  const span = n <= 2 ? 14 : n === 3 ? 22 : 26;
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const cx = 24 - span / 2 + t * span;
        const cy = 26 - Math.sin(Math.PI * t) * (n >= 4 ? 5 : 3);
        return <path key={i} d={starPath(cx, cy, r)} className="pl-ins-fill" />;
      })}
    </>
  );
}

function Device({ tier }: { tier: RankTier }): ReactNode {
  switch (tier) {
    case "private2":
      return <circle cx="24" cy="28" r="4" className="pl-ins-stroke" />;
    case "private1":
      return <Chevrons ys={[25]} />;
    case "corporal":
      return <Chevrons ys={[21, 29]} />;
    case "corporalChief":
      return <Chevrons ys={[17, 25, 33]} />;
    case "corporalChief1":
      return (
        <>
          <Chevrons ys={[15, 22, 29]} />
          <path d={ARC} className="pl-ins-stroke" />
        </>
      );
    case "sergeant":
      return (
        <>
          <path d={oblique(20)} className="pl-ins-stroke" />
          <path d={oblique(29)} className="pl-ins-stroke" />
        </>
      );
    case "staffSergeant":
      return (
        <>
          <path d={oblique(16)} className="pl-ins-stroke" />
          <path d={oblique(24.5)} className="pl-ins-stroke" />
          <path d={oblique(33)} className="pl-ins-stroke" />
        </>
      );
    case "warrantOfficer":
      return (
        <>
          <rect x="14.5" y="24" width="19" height="8" rx="1.5" className="pl-ins-stroke pl-ins-thin" />
          <path d="M16.5 28 H31.5" className="pl-ins-stroke pl-ins-thin" />
        </>
      );
    case "chiefWarrantOfficer":
      return (
        <>
          <rect x="14.5" y="24" width="19" height="8" rx="1.5" className="pl-ins-fill" />
          <path d="M16.5 28 H31.5" className="pl-ins-cut" />
        </>
      );
    case "major":
      return (
        <>
          <rect x="14.5" y="20" width="19" height="8" rx="1.5" className="pl-ins-fill" />
          <path d="M16.5 24 H31.5" className="pl-ins-cut" />
          <path d="M14.5 33 Q24 39.5 33.5 33" className="pl-ins-stroke" />
        </>
      );
    case "aspirant":
      return (
        <>
          <rect x="14.5" y="25" width="8" height="6" rx="1.2" className="pl-ins-fill" />
          <rect x="25.5" y="25" width="8" height="6" rx="1.2" className="pl-ins-fill" />
        </>
      );
    case "secondLieutenant":
      return <Bars n={1} />;
    case "lieutenant":
      return <Bars n={2} />;
    case "captain":
      return <Bars n={3} />;
    case "commandant":
      return <Bars n={4} />;
    case "ltColonel":
      return <Bars n={5} hollow={[1, 3]} />;
    case "colonel":
      return <Bars n={5} />;
    case "brigadierGeneral":
      return <Stars n={2} r={6} />;
    case "divisionGeneral":
      return <Stars n={3} r={5.6} />;
    case "corpsGeneral":
      return <Stars n={4} r={4.8} />;
    case "armyGeneral":
      return <Stars n={5} r={4.4} />;
    case "marshal":
      return (
        <>
          {Array.from({ length: 7 }, (_, i) => {
            const a = Math.PI * (1.1 + (0.8 * i) / 6);
            return (
              <path
                key={i}
                d={starPath(24 + 13 * Math.cos(a), 30 + 13 * Math.sin(a), 2.9)}
                className="pl-ins-fill"
              />
            );
          })}
          <path d="M15 42 L33 26" className="pl-ins-stroke pl-ins-baton" />
          <path d="M33 42 L15 26" className="pl-ins-stroke pl-ins-baton" />
          <circle cx="24" cy="34" r="2.2" className="pl-ins-fill" />
        </>
      );
  }
}

/** SVG seul (décoratif : le nom accessible est porté par le parent).
 *  tier null = aucun grade (pseudo partagé / XP non calculée). */
export function InsigniaGlyph({ tier, size = 40 }: { tier: RankTier | null; size?: number }) {
  return (
    <svg
      className="pl-ins-svg"
      width={size}
      height={(size * 56) / 48}
      viewBox="0 0 48 56"
      aria-hidden="true"
      focusable="false"
    >
      <path d={SHIELD} className={tier ? "pl-ins-shield" : "pl-ins-shield pl-ins-shield--none"} />
      <path d="M24 7.5 L39 13 V27 C39 37 32.5 44 24 48.5" className="pl-ins-sheen" />
      {tier ? <Device tier={tier} /> : <path d="M19 28 H29" className="pl-ins-stroke pl-ins-thin" />}
    </svg>
  );
}

const tierKey = (tier: RankTier) => `rank.tiers.${tier}` as CatalogKey;

/** Lignes de description d'un grade (tooltip, profil). */
export function useCareerLines(career: CareerStanding | null) {
  const t = useT();
  const f = useFormatters();
  if (!career) {
    const name = t("rank.unranked");
    return { tierName: name, lines: [] as string[], aria: name };
  }
  if (career.shared) {
    const name = t("rank.sharedShort");
    return {
      tierName: name,
      lines: [t("rank.shared"), t("rank.xpTotal", { xp: f.int(career.xp) })],
      aria: t("rank.shared"),
    };
  }
  const tierName = t(tierKey(career.tier));
  const lines: string[] = [
    `${t(`rank.groups.${career.group}` as CatalogKey)} · ${t("rank.level", {
      level: career.level,
      max: RANK_TIERS.length,
    })}`,
    t("rank.xpTotal", { xp: f.int(career.xp) }),
  ];
  if (career.next && career.xpToNext !== null)
    lines.push(t("rank.next", { xp: f.int(career.xpToNext), tier: t(tierKey(career.next)) }));
  else lines.push(t("rank.max"));
  if (career.tier === "marshal") lines.push(t("rank.marshalNote"));
  return {
    tierName,
    lines,
    aria: t("rank.aria", { tier: tierName, level: career.level, max: RANK_TIERS.length }),
  };
}

export function RankInsignia({
  career,
  size = 40,
  interactive = false,
  className = "",
}: {
  career: CareerStanding | null;
  size?: number;
  /** Focalisable + tooltip (profil, podium). Dans un tableau dense : false. */
  interactive?: boolean;
  className?: string;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const { tierName, lines, aria } = useCareerLines(career);
  const tier = career && !career.shared ? career.tier : null;
  const data = {
    "data-tier": tier ?? (career?.shared ? "shared" : "none"),
    "data-metal": career && !career.shared ? career.metal : undefined,
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") setDismissed(true);
  };
  if (!interactive) {
    return (
      <span className={`pl-insignia ${className}`} {...data} role="img" aria-label={aria}>
        <InsigniaGlyph tier={tier} size={size} />
      </span>
    );
  }
  return (
    <span
      className={`pl-insignia pl-insignia--interactive ${className}`}
      {...data}
      data-dismissed={dismissed ? "" : undefined}
      role="img"
      aria-label={aria}
      aria-describedby={`${id}-tip`}
      tabIndex={0}
      onKeyDown={onKey}
      onBlur={() => setDismissed(false)}
      onPointerEnter={() => setDismissed(false)}
    >
      <InsigniaGlyph tier={tier} size={size} />
      <span className="pl-tooltip ds-glass" role="tooltip" id={`${id}-tip`}>
        <strong>{tierName}</strong>
        {lines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </span>
  );
}

/** Barre de progression XP vers le grade suivant. */
export function RankProgress({
  career,
  compact = false,
}: {
  career: CareerStanding | null;
  compact?: boolean;
}) {
  const t = useT();
  const f = useFormatters();
  if (!career || career.shared) return null;
  const pct = Math.round(career.progress * 100);
  const nextName = career.next ? t(tierKey(career.next)) : null;
  const label = nextName ? t("rank.progress", { tier: nextName }) : t("rank.max");
  const nextLine =
    nextName && career.xpToNext !== null
      ? t("rank.next", { xp: f.int(career.xpToNext), tier: nextName })
      : null;
  return (
    <div
      className={`pl-progress${compact ? " pl-progress--compact" : ""}`}
      data-tier={career.tier}
      data-metal={career.metal}
    >
      <div
        className="pl-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={nextLine ? `${pct}% · ${nextLine}` : `${pct}%`}
      >
        <span className="pl-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {!compact ? (
        <p className="pl-progress-caption">
          <span className="ds-num">{nextLine ?? label}</span>
        </p>
      ) : null}
    </div>
  );
}

"use client";
/** Visuels SVG du poste de modération /admin (refonte présentation,
 *  09/12/2026) — dessinés à la main, aucun raster ni bibliothèque.
 *
 *  - <DeskHeroArt>  : illustration d'en-tête « MODERATION DESK » — radar de
 *    commandement (balayage, anneaux gradués, quatre échos = quatre flux) et
 *    trois couloirs d'entrée qui convergent vers une porte de revue.
 *  - <FlowInsignia> : insigne animé par type de flux (map / mod / replay /
 *    creator), utilisé en en-tête de section, état vide et miniature de
 *    repli des cartes de modération.
 *
 *  Couleurs : aucune dans le markup — tout passe par des classes stylées
 *  dans app/admin/admin.css avec les jetons --ds-* (charte ATLAS §4).
 *  Animations : CSS uniquement (classes adm-anim-*), coupées sous
 *  prefers-reduced-motion. Tous les SVG sont décoratifs (aria-hidden). */
import { useId, type ReactNode } from "react";

export type FlowKind = "map" | "mod" | "replay" | "creator" | "feedback";

const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [+(cx + r * Math.cos(a)).toFixed(2), +(cy + r * Math.sin(a)).toFixed(2)];
};

/** Graduations d'un cadran : `count` traits, un sur `major` plus long. */
function ticks(cx: number, cy: number, r: number, count: number, major: number, long: number, short: number) {
  let d = "";
  for (let i = 0; i < count; i++) {
    const deg = (360 / count) * i;
    const len = i % major === 0 ? long : short;
    const [x1, y1] = polar(cx, cy, r, deg);
    const [x2, y2] = polar(cx, cy, r - len, deg);
    d += `M${x1} ${y1}L${x2} ${y2}`;
  }
  return d;
}

/** Roue dentée (insigne mod) : `teeth` dents trapézoïdales. */
function cog(cx: number, cy: number, rOut: number, rIn: number, teeth: number) {
  const step = 360 / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [deg, r] of [
      [a - step * 0.22, rOut],
      [a + step * 0.22, rOut],
      [a + step * 0.32, rIn],
      [a + step * 0.68, rIn],
    ] as const) {
      const [x, y] = polar(cx, cy, r, deg);
      pts.push(`${x} ${y}`);
    }
  }
  return `M${pts.join("L")}Z`;
}

const HERO_TICKS = ticks(110, 100, 86, 72, 6, 7, 3);
const BADGE_TICKS = ticks(32, 32, 30, 36, 3, 3.2, 1.6);
const COG = cog(32, 32, 13, 10, 8);

/* Échos radar : un par flux, positions fixes (angle°, rayon). */
const BLIPS: Array<{ kind: FlowKind; deg: number; r: number }> = [
  { kind: "map", deg: 52, r: 54 },
  { kind: "mod", deg: 148, r: 38 },
  { kind: "replay", deg: 236, r: 62 },
  { kind: "creator", deg: 318, r: 30 },
];

export function DeskHeroArt({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const sweep = `adm-sweep-${id}`;
  const fade = `adm-fade-${id}`;
  const [sx, sy] = polar(110, 100, 78, 0);
  const [ex, ey] = polar(110, 100, 78, 52);
  return (
    <svg
      className={`adm-hero-art ${className}`}
      viewBox="0 0 520 200"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={sweep} x1="0" y1="0" x2="1" y2="0.4">
          <stop className="adm-stop-amber" offset="0" stopOpacity="0" />
          <stop className="adm-stop-amber" offset="1" stopOpacity="0.38" />
        </linearGradient>
        <linearGradient id={fade} x1="0" y1="0" x2="1" y2="0">
          <stop className="adm-stop-ink" offset="0" stopOpacity="0" />
          <stop className="adm-stop-ink" offset="0.25" stopOpacity="1" />
          <stop className="adm-stop-ink" offset="1" stopOpacity="1" />
        </linearGradient>
      </defs>

      {/* Trame de fond : grille d'instrument */}
      <g className="adm-art-grid">
        {Array.from({ length: 13 }, (_, i) => (
          <line key={`v${i}`} x1={i * 40 + 20} y1="8" x2={i * 40 + 20} y2="192" />
        ))}
        {Array.from({ length: 5 }, (_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 40 + 20} x2="520" y2={i * 40 + 20} />
        ))}
      </g>

      {/* — Radar — */}
      <g className="adm-radar">
        <circle className="adm-art-disc" cx="110" cy="100" r="88" />
        <path className="adm-art-ticks" d={HERO_TICKS} />
        {[24, 46, 68].map((r) => (
          <circle key={r} className="adm-art-ring" cx="110" cy="100" r={r} />
        ))}
        <path className="adm-art-cross" d="M110 18V182M28 100H192" />
        <g className="adm-anim-sweep">
          <path
            d={`M110 100L${sx} ${sy}A78 78 0 0 1 ${ex} ${ey}Z`}
            fill={`url(#${sweep})`}
          />
          <line className="adm-art-beam" x1="110" y1="100" x2={ex} y2={ey} />
        </g>
        {BLIPS.map((b, i) => {
          const [x, y] = polar(110, 100, b.r, b.deg);
          return (
            <g key={b.kind} className={`adm-blip adm-tone-${b.kind}`} style={{ animationDelay: `${i * 0.9}s` }}>
              <circle className="adm-blip-halo adm-anim-ping" cx={x} cy={y} r="7" style={{ animationDelay: `${i * 0.9}s` }} />
              <circle className="adm-blip-core" cx={x} cy={y} r="2.6" />
            </g>
          );
        })}
        <circle className="adm-art-hub" cx="110" cy="100" r="3.5" />
      </g>

      {/* — Couloirs d'entrée → porte de revue — */}
      <g className="adm-lanes">
        {(["map", "mod", "replay"] as const).map((k, i) => {
          const y = 58 + i * 42;
          return (
            <g key={k} className={`adm-tone-${k}`}>
              <line className="adm-lane-rail" x1="226" y1={y} x2="416" y2={y} stroke={`url(#${fade})`} />
              <path className="adm-lane-link" d={`M416 ${y}C440 ${y} 446 100 470 100`} />
              {[0, 1, 2].map((p) => (
                <rect
                  key={p}
                  className="adm-packet adm-anim-packet"
                  x="226"
                  y={y - 3}
                  width="14"
                  height="6"
                  rx="2"
                  style={{ animationDelay: `${i * 0.7 + p * 1.6}s` }}
                />
              ))}
            </g>
          );
        })}
        {/* Porte : cadre, scanner vertical, voyant de validation */}
        <rect className="adm-gate" x="440" y="36" width="20" height="128" rx="4" />
        <line className="adm-gate-scan adm-anim-scan" x1="442" y1="40" x2="458" y2="40" />
        <g className="adm-gate-ok">
          <circle className="adm-gate-ring adm-anim-breathe" cx="486" cy="100" r="16" />
          <path className="adm-gate-check" d="M478 100.5l5.5 5.5 10-11" />
        </g>
      </g>
    </svg>
  );
}

/** Insigne de flux : cadre gradué commun + pictogramme propre au flux. */
export function FlowInsignia({
  kind,
  size = 48,
  className = "",
}: {
  kind: FlowKind;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={`adm-insignia adm-tone-${kind} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      data-kind={kind}
    >
      <circle className="adm-ins-plate" cx="32" cy="32" r="30" />
      <path className="adm-ins-ticks adm-anim-spin-slow" d={BADGE_TICKS} />
      <circle className="adm-ins-ring" cx="32" cy="32" r="23" />
      <g className="adm-ins-glyph">{GLYPHS[kind]}</g>
    </svg>
  );
}

const GLYPHS: Record<FlowKind, ReactNode> = {
  /* Carte : plan plié + itinéraire tracé + repère qui se pose. */
  map: (
    <>
      <path className="adm-ins-line" d="M18 23l9-3.5 10 3.5 9-3.5v21l-9 3.5-10-3.5-9 3.5z" />
      <path className="adm-ins-faint" d="M27 19.5v21M37 23v21" />
      <path className="adm-ins-accent adm-anim-route" d="M21 38c4-1 5-7 10-7s6 4 10-2" pathLength="1" />
      <g className="adm-anim-bob">
        <path className="adm-ins-fill" d="M41 22.5a3.6 3.6 0 1 0-7.2 0c0 2.6 3.6 6.3 3.6 6.3s3.6-3.7 3.6-6.3z" />
        <circle className="adm-ins-hole" cx="37.4" cy="22.4" r="1.3" />
      </g>
    </>
  ),
  /* Mod : roue dentée qui tourne autour d'un moyeu hexagonal. */
  mod: (
    <>
      <path className="adm-ins-line adm-anim-spin" d={COG} />
      <path className="adm-ins-accent" d="M32 26.5l4.8 2.75v5.5L32 37.5l-4.8-2.75v-5.5z" />
      <circle className="adm-ins-fill adm-anim-breathe" cx="32" cy="32" r="1.8" />
    </>
  ),
  /* Replay : piste temporelle qui progresse autour d'un bouton lecture. */
  replay: (
    <>
      <circle className="adm-ins-faint" cx="32" cy="32" r="15" />
      <circle
        className="adm-ins-accent adm-anim-progress"
        cx="32"
        cy="32"
        r="15"
        pathLength="1"
        transform="rotate(-90 32 32)"
      />
      <path className="adm-ins-fill" d="M28.5 25.5v13l10.5-6.5z" />
      <path className="adm-ins-line" d="M20 46.5h24M24 44.5v4M32 44.5v4M40 44.5v4" />
    </>
  ),
  /* Créateur : buste + étoile en orbite. */
  creator: (
    <>
      <circle className="adm-ins-line" cx="32" cy="27" r="6" />
      <path className="adm-ins-line" d="M20.5 44c1.6-6.2 6.2-9.5 11.5-9.5s9.9 3.3 11.5 9.5" />
      <g className="adm-anim-orbit">
        <path
          className="adm-ins-fill"
          d="M32 10.2l1.4 2.9 3.2.4-2.3 2.2.6 3.1-2.9-1.5-2.9 1.5.6-3.1-2.3-2.2 3.2-.4z"
        />
      </g>
    </>
  ),
  /* Feedback visiteur : bulle de dialogue + tiret de réponse qui s'écrit. */
  feedback: (
    <>
      <path
        className="adm-ins-line"
        d="M17 21.5h30a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H30l-8.5 6.5v-6.5H17a3 3 0 0 1-3-3v-12a3 3 0 0 1 3-3z"
      />
      <path className="adm-ins-faint" d="M22 29h18M22 34h10" />
      <path className="adm-ins-accent adm-anim-route" d="M24 49.5h22" pathLength={1} />
      <g className="adm-anim-bob">
        <circle className="adm-ins-fill" cx={44} cy={49.5} r={2.6} />
      </g>
    </>
  ),
};

/** Palette partagée des graphiques replay (SVG + canvas Chart.js).
 *
 *  Le canvas et les attributs SVG calculés en JS ne lisent pas les variables
 *  CSS : ce module RECOPIE les valeurs des tokens de `app/globals.css`
 *  (palette « WS ATLAS Pro », registre ~/CHARTES-COULEURS.md §4). Toute
 *  modification d'un token --ws-* doit être reportée ici (et inversement) —
 *  vérifié par tests/chart-palette.test.ts, qui relit globals.css.
 *
 *  Correspondance token CSS → constante JS :
 *    --ws-neutral-50   → WS.neutral50   #fafafa
 *    --ws-neutral-100  → WS.neutral100  #f5f5f5
 *    --ws-neutral-300  → WS.neutral300  #d4d4d4
 *    --ws-neutral-400  → WS.neutral400  #a3a3a3
 *    --ws-neutral-500  → WS.neutral500  #737373
 *    --ws-neutral-800  → WS.neutral800  #262626
 *    --ws-neutral-900  → WS.neutral900  #171717
 *    --ws-neutral-950  → WS.neutral950  #0a0a0a
 *    --ws-amber-400    → WS.amber400    #fbbf24
 *    --ws-amber-500    → WS.amber500    #f59e0b
 *
 *  Rôles des graphes (équivalents CSS entre parenthèses) :
 *    panneau  = neutral-900 (--card)        page    = neutral-950 (--background)
 *    texte    = neutral-300 (--text-body)   texte 2 = neutral-400 (--text-muted)
 *    filets   = neutral-50 à faible opacité (≈ color-mix(… transparent))
 *
 *  Les teintes de SÉRIES (joueurs, équipes, or « partie décidée ») restent
 *  des couleurs métier de tracé, définies et mesurées dans chart-theme.ts. */

export const WS = {
  neutral50: "#fafafa",
  neutral100: "#f5f5f5",
  neutral300: "#d4d4d4",
  neutral400: "#a3a3a3",
  neutral500: "#737373",
  neutral800: "#262626",
  neutral900: "#171717",
  neutral950: "#0a0a0a",
  amber400: "#fbbf24",
  amber500: "#f59e0b",
} as const;

/** Clé de WS → nom du token CSS correspondant (utilisé par le test de parité). */
export const WS_TOKEN_NAMES: Record<keyof typeof WS, string> = {
  neutral50: "--ws-neutral-50",
  neutral100: "--ws-neutral-100",
  neutral300: "--ws-neutral-300",
  neutral400: "--ws-neutral-400",
  neutral500: "--ws-neutral-500",
  neutral800: "--ws-neutral-800",
  neutral900: "--ws-neutral-900",
  neutral950: "--ws-neutral-950",
  amber400: "--ws-amber-400",
  amber500: "--ws-amber-500",
};

/** Ajoute un canal alpha (0..1) à une couleur #rrggbb → #rrggbbaa. */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return hex.slice(0, 7) + a.toString(16).padStart(2, "0");
}

/** Rôles sémantiques des graphes. */
export const CHART_ROLES = {
  panel: WS.neutral900,
  page: WS.neutral950,
  text: WS.neutral300,
  textSoft: WS.neutral400,
  textStrong: WS.neutral100,
  gridFaint: withAlpha(WS.neutral50, 0.08),
  grid: withAlpha(WS.neutral50, 0.09),
  gridOver: withAlpha(WS.neutral50, 0.18),
  axis: withAlpha(WS.neutral50, 0.24),
  border: withAlpha(WS.neutral50, 0.16),
  midline: withAlpha(WS.neutral50, 0.7),
  tooltipBg: withAlpha(WS.neutral900, 0.96),
} as const;

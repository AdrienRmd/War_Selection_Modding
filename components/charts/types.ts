/** Kit graphique SVG natif WS ATLAS — INTERFACES FIGÉES (refonte M0, 05/12/2026).
 *
 *  Propriété : M2 implémente chaque composant dans components/charts/<nom>.tsx
 *  en respectant ces props (ajouts optionnels permis, ruptures interdites).
 *  M3/M5a consomment ces types dès maintenant (bouchons possibles).
 *
 *  Exigences communes (docs/refonte/DS.md § Dataviz) :
 *  - SVG natif, aucune bibliothèque ; dimensionnement par ResizeObserver ;
 *  - couleurs : uniquement var(--ds-viz-1..6) dans l'ORDRE FIXE, équipes
 *    var(--ds-team-blue/red), ressources var(--ds-res-*) ; jamais de série
 *    colorée par rang ; texte en encres --ds-ink-*, jamais en couleur de série ;
 *  - animation de tracé (stroke-dashoffset / clip) coupée si !useMotionOK() ;
 *  - tooltip accessible au clavier (flèches entre points), role="img" +
 *    aria-label résumant la donnée, et vue tableau (`tableFallback`) ;
 *  - ≥ 2 séries ⇒ légende toujours présente ; un seul axe Y (jamais double). */
import type { ReactNode } from "react";

/** Couleur de série : jeton du DS (préféré) ou valeur CSS. */
export type SeriesColor =
  | "viz-1"
  | "viz-2"
  | "viz-3"
  | "viz-4"
  | "viz-5"
  | "viz-6"
  | "team-blue"
  | "team-red"
  | "res-food"
  | "res-wood"
  | "res-iron"
  | "amber"
  | "muted";

/** Formateur de valeur (axes, tooltips, tableau) — locale déjà appliquée. */
export type ValueFormatter = (value: number) => string;

export interface ChartBaseProps {
  /** Nom accessible (titre court) — obligatoire. */
  label: string;
  /** Résumé lu par les lecteurs d'écran (sinon généré depuis les données). */
  description?: string;
  /** Hauteur en px (la largeur suit le conteneur via ResizeObserver). */
  height?: number;
  /** Format des valeurs (défaut : Intl.NumberFormat de la locale courante). */
  format?: ValueFormatter;
  /** Rend un <table> visuellement masqué équivalent (défaut true). */
  tableFallback?: boolean;
  /** Désactive l'animation d'entrée (en plus de reduced-motion). */
  static?: boolean;
  className?: string;
}

/** Point d'une série temporelle : x en secondes depuis le début de partie. */
export interface TimePoint {
  t: number;
  v: number;
}

export interface TimeSeries {
  id: string;
  name: string;
  color: SeriesColor;
  points: TimePoint[];
}

/** Aire empilée (ressources nourriture/bois/fer dans le temps). */
export interface AreaStackProps extends ChartBaseProps {
  series: TimeSeries[]; // ordre = ordre d'empilement (bas → haut)
  /** Durée totale (s) pour l'axe X ; défaut = max(t). */
  durationS?: number;
  /** Format de l'axe temps (défaut mm:ss). */
  formatTime?: (seconds: number) => string;
  /** Normalise chaque instant à 100 %. */
  normalized?: boolean;
}

/** Lignes multiples (comparaison joueurs dans le temps). */
export interface LineMultiProps extends ChartBaseProps {
  series: TimeSeries[];
  durationS?: number;
  formatTime?: (seconds: number) => string;
  /** Série mise en avant (les autres passent en atténué). */
  highlightId?: string;
  /** Marqueurs verticaux (passages d'âge, événements). */
  markers?: Array<{ t: number; label: string }>;
}

export interface BarDatum {
  id: string;
  label: string;
  value: number;
  color?: SeriesColor;
  /** Icône (ex. vignette d'unité) affichée devant le libellé. */
  icon?: ReactNode;
}

/** Barres (top unités, ventilations). */
export interface BarsProps extends ChartBaseProps {
  data: BarDatum[];
  orientation?: "horizontal" | "vertical";
  /** Affiche la valeur en bout de barre (sélectif : défaut top 3). */
  directLabels?: "none" | "top3" | "all";
  /** Limite d'items ; le reste est replié dans « Autre ». */
  max?: number;
}

/** Radar 5 axes (ADN de jeu) — valeurs 0–100 (percentiles). */
export interface RadarSeries {
  id: string;
  name: string;
  color: SeriesColor;
  /** Une valeur par axe, même ordre que `axes` ; null = non mesuré (trou). */
  values: Array<number | null>;
  /** Superposition atténuée (moyenne partie / globale). */
  ghost?: boolean;
}

export interface RadarProps extends ChartBaseProps {
  axes: Array<{ id: string; label: string }>;
  series: RadarSeries[]; // ≤ 3 séries (au-delà : petits multiples)
  /** Anneaux de graduation (défaut [25, 50, 75, 100]). */
  rings?: number[];
}

/** Barre de percentile « moi / meilleur de la partie / médiane globale ». */
export interface PercentileBarProps extends ChartBaseProps {
  value: number;
  /** Repères positionnés sur la même échelle que `value`. */
  marks: Array<{ id: string; label: string; value: number; kind: "best" | "median" | "opponent" | "average" }>;
  /** Échelle [min, max] ; défaut [0, max(value, marks)]. */
  domain?: [number, number];
  /** Percentile global 0–100 si disponible (n ≥ seuil), sinon null. */
  percentile?: number | null;
  /** Taille d'échantillon affichée (« basé sur N parties »). */
  sampleSize?: number;
  lowerIsBetter?: boolean;
}

/** Sparkline (tuiles stat, tableaux). Pas d'axes ; tooltip au survol. */
export interface SparklineProps extends Omit<ChartBaseProps, "tableFallback"> {
  values: number[];
  color?: SeriesColor;
  /** Aire sous la courbe. */
  area?: boolean;
  width?: number;
}

/** Ligne de Gantt (recherches dans le temps, passages d'âge). */
export interface GanttItem {
  id: string;
  label: string;
  /** Début et fin en secondes de partie (fin = début ⇒ jalon ponctuel). */
  start: number;
  end: number;
  /** Regroupement visuel (âge, branche). */
  group?: string;
  color?: SeriesColor;
  icon?: ReactNode;
}

export interface GanttProps extends ChartBaseProps {
  items: GanttItem[];
  durationS: number;
  formatTime?: (seconds: number) => string;
  /** Repères de comparaison (plus rapide de la partie, record global). */
  references?: Array<{ t: number; label: string; kind: "match-best" | "global-record" }>;
}

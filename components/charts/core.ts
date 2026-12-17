/** Kit graphique WS ATLAS : géométrie et formatage PURS (aucun DOM, aucun
 *  React). Tout ce qui se calcule se teste ici (tests/charts-core.test.ts) ;
 *  les composants .tsx ne font que poser ces résultats dans du SVG.
 *  Refonte M2, 05/12/2026. */
import type { BarDatum, SeriesColor, TimePoint, TimeSeries } from "./types";

/* ───────────────────────── Couleurs ───────────────────────── */

const COLOR_VARS: Record<SeriesColor, string> = {
  "viz-1": "var(--ds-viz-1)",
  "viz-2": "var(--ds-viz-2)",
  "viz-3": "var(--ds-viz-3)",
  "viz-4": "var(--ds-viz-4)",
  "viz-5": "var(--ds-viz-5)",
  "viz-6": "var(--ds-viz-6)",
  "team-blue": "var(--ds-team-blue)",
  "team-red": "var(--ds-team-red)",
  "res-food": "var(--ds-res-food)",
  "res-wood": "var(--ds-res-wood)",
  "res-iron": "var(--ds-res-iron)",
  amber: "var(--ds-amber-400)",
  muted: "var(--ds-ink-faint)",
};

/** Jeton du DS → valeur CSS. Une valeur inconnue est rendue telle quelle
 *  (le type l'interdit déjà ; garde-fou pour les données JS non typées). */
export function colorVar(color: SeriesColor | undefined, fallback: SeriesColor = "viz-1"): string {
  return COLOR_VARS[color ?? fallback] ?? COLOR_VARS[fallback];
}

/** Slot catégoriel par ordre FIXE (jamais cyclé) : au-delà de 6 → muted. */
export function vizSlot(index: number): SeriesColor {
  return index >= 0 && index < 6 ? (`viz-${index + 1}` as SeriesColor) : "muted";
}

/* ───────────────────────── Échelles ───────────────────────── */

export type Scale = ((v: number) => number) & { domain: [number, number]; range: [number, number] };

export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  const fn = ((v: number) =>
    span === 0 ? (r0 + r1) / 2 : r0 + ((v - d0) / span) * (r1 - r0)) as Scale;
  fn.domain = domain;
  fn.range = range;
  return fn;
}

/** Pas « propre » (1, 2, 2,5, 5 × 10^n) pour ~count graduations. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0) || !(count > 0)) return 1;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / pow;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return nice * pow;
}

/** Domaine arrondi + graduations pour un axe de valeurs partant de 0. */
export function niceDomain(
  max: number,
  count = 4,
  min = 0,
): { domain: [number, number]; ticks: number[] } {
  const lo = Math.min(min, 0);
  const hi = max > lo ? max : lo + 1;
  const step = niceStep(hi - lo, count);
  const top = Math.ceil(hi / step - 1e-9) * step;
  const bottom = Math.floor(lo / step + 1e-9) * step;
  const ticks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { domain: [bottom, top], ticks };
}

/** Graduations temporelles en secondes (pas de 30 s, 1, 2, 5, 10, 15, 30 min, 1 h). */
const TIME_STEPS = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
export function timeTicks(durationS: number, maxTicks: number): number[] {
  if (!(durationS > 0)) return [0];
  const target = Math.max(1, maxTicks);
  const step =
    TIME_STEPS.find((s) => durationS / s <= target) ?? Math.ceil(durationS / target / 3600) * 3600;
  const ticks: number[] = [];
  for (let t = 0; t <= durationS + 1e-9; t += step) ticks.push(t);
  return ticks;
}

/* ───────────────────────── Formatage ───────────────────────── */

/** mm:ss, ou h:mm:ss au-delà d'une heure. Négatif ou non fini → 0:00. */
export function formatClock(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function intlLocale(locale: string): string {
  return locale === "zh" ? "zh-CN" : locale === "fr" ? "fr-FR" : locale === "en" ? "en-US" : locale === "ru" ? "ru-RU" : locale;
}

/** Formateur par défaut (tooltips, tableau) : 1 décimale au plus. */
export function defaultFormatter(locale: string): (v: number) => string {
  const nf = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });
  return (v) => nf.format(v);
}

/** Formateur d'axe : compact dès que l'axe atteint 10 000 (un style par axe). */
export function axisFormatter(locale: string, axisMax: number): (v: number) => string {
  const nf =
    Math.abs(axisMax) >= 10_000
      ? new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 })
      : new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });
  return (v) => nf.format(v);
}

/* ───────────────────────── Séries temporelles ───────────────────────── */

/** Points triés par t, sans NaN. */
export function cleanPoints(points: TimePoint[]): TimePoint[] {
  return points
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
}

/** Valeur interpolée linéairement à l'instant t (bornes : valeurs extrêmes ;
 *  avant le premier point d'une série qui ne commence pas à 0 → 0). */
export function valueAt(points: TimePoint[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].t) return t < points[0].t && points[0].t > 0 ? 0 : points[0].v;
  const last = points[points.length - 1];
  if (t >= last.t) return last.v;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  return b.t === a.t ? b.v : a.v + ((t - a.t) / (b.t - a.t)) * (b.v - a.v);
}

/** Union triée des instants de toutes les séries. */
export function unionTimes(series: TimeSeries[]): number[] {
  const set = new Set<number>();
  for (const s of series) for (const p of s.points) if (Number.isFinite(p.t)) set.add(p.t);
  return [...set].sort((a, b) => a - b);
}

export interface StackLayer {
  id: string;
  /** [bas, haut] pour chaque instant de `times`. */
  bands: Array<[number, number]>;
  /** Valeur brute (non normalisée) à chaque instant. */
  raw: number[];
}

/** Empilement bas → haut sur l'union des instants ; normalized ⇒ 0–100. */
export function stackSeries(
  series: TimeSeries[],
  normalized = false,
): { times: number[]; layers: StackLayer[]; totals: number[] } {
  const times = unionTimes(series);
  const cleaned = series.map((s) => cleanPoints(s.points));
  const raw = cleaned.map((pts) => times.map((t) => Math.max(0, valueAt(pts, t))));
  const totals = times.map((_, i) => raw.reduce((sum, r) => sum + r[i], 0));
  const acc = times.map(() => 0);
  const layers = series.map((s, si) => {
    const bands = times.map((_, i): [number, number] => {
      const v = normalized ? (totals[i] > 0 ? (raw[si][i] / totals[i]) * 100 : 0) : raw[si][i];
      const lo = acc[i];
      acc[i] = lo + v;
      return [lo, acc[i]];
    });
    return { id: s.id, bands, raw: raw[si] };
  });
  return { times, layers, totals };
}

/** Index de l'instant le plus proche (recherche dichotomique). */
export function nearestIndex(sorted: number[], value: number): number {
  if (sorted.length === 0) return -1;
  let lo = 0;
  let hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= value) lo = mid;
    else hi = mid;
  }
  return Math.abs(sorted[hi] - value) < Math.abs(sorted[lo] - value) ? hi : lo;
}

/* ───────────────────────── Tracés SVG ───────────────────────── */

const r2 = (v: number) => Math.round(v * 100) / 100;

export function linePath(xy: Array<[number, number]>): string {
  return xy.map(([x, y], i) => `${i === 0 ? "M" : "L"}${r2(x)},${r2(y)}`).join("");
}

/** Aire entre une ligne haute et une ligne basse (même nombre de points). */
export function areaPath(top: Array<[number, number]>, bottom: Array<[number, number]>): string {
  if (top.length === 0) return "";
  const back = [...bottom].reverse();
  return `${linePath(top)}${back.map(([x, y]) => `L${r2(x)},${r2(y)}`).join("")}Z`;
}

/** Barre à extrémité de donnée arrondie (4 px) et base carrée.
 *  horizontal : base à gauche (x0), extrémité à droite. vertical : base en bas. */
export function barPath(
  x: number,
  y: number,
  w: number,
  h: number,
  orientation: "horizontal" | "vertical",
  radius = 4,
): string {
  if (w <= 0 || h <= 0) return "";
  if (orientation === "horizontal") {
    const r = Math.min(radius, w, h / 2);
    return `M${r2(x)},${r2(y)}H${r2(x + w - r)}A${r},${r} 0 0 1 ${r2(x + w)},${r2(y + r)}V${r2(y + h - r)}A${r},${r} 0 0 1 ${r2(x + w - r)},${r2(y + h)}H${r2(x)}Z`;
  }
  const r = Math.min(radius, h, w / 2);
  return `M${r2(x)},${r2(y + h)}V${r2(y + r)}A${r},${r} 0 0 1 ${r2(x + r)},${r2(y)}H${r2(x + w - r)}A${r},${r} 0 0 1 ${r2(x + w)},${r2(y + r)}V${r2(y + h)}Z`;
}

/** Repli « Autre » : garde les `max - 1` premiers par valeur décroissante,
 *  somme le reste. Sans `max` (ou si tout tient) : tri seulement. */
export function foldBars(
  data: BarDatum[],
  max: number | undefined,
  otherLabel: string,
): BarDatum[] {
  const sorted = data.filter((d) => Number.isFinite(d.value)).sort((a, b) => b.value - a.value);
  if (!max || max < 2 || sorted.length <= max) return sorted;
  const kept = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1);
  return [
    ...kept,
    {
      id: "__other",
      label: otherLabel,
      value: rest.reduce((s, d) => s + d.value, 0),
      color: "muted",
    },
  ];
}

/** Ids des barres qui portent une étiquette directe. */
export function directLabelIds(data: BarDatum[], mode: "none" | "top3" | "all"): Set<string> {
  if (mode === "none") return new Set();
  if (mode === "all") return new Set(data.map((d) => d.id));
  return new Set(
    [...data]
      .sort((a, b) => b.value - a.value)
      .slice(0, 3)
      .map((d) => d.id),
  );
}

/* ───────────────────────── Radar ───────────────────────── */

/** Point d'un radar : axe i sur n, valeur 0–100, rayon R, centre (cx, cy).
 *  Axe 0 vers le haut, sens horaire. */
export function radarPoint(
  i: number,
  n: number,
  value: number,
  radius: number,
  cx: number,
  cy: number,
): [number, number] {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

/** Segments continus d'un radar (un null coupe le tracé : jamais de valeur
 *  inventée). Une série complète renvoie un seul segment fermé. */
export function radarSegments(values: Array<number | null>): { closed: boolean; runs: number[][] } {
  const n = values.length;
  if (n === 0) return { closed: false, runs: [] };
  if (values.every((v) => v != null && Number.isFinite(v)))
    return { closed: true, runs: [values.map((_, i) => i)] };
  const valid = (i: number) => values[i] != null && Number.isFinite(values[i] as number);
  // Démarre juste après un trou pour que les segments ne soient pas coupés au tour.
  const start = values.findIndex((_, i) => !valid(i));
  const runs: number[][] = [];
  let cur: number[] = [];
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (valid(i)) cur.push(i);
    else if (cur.length) {
      runs.push(cur);
      cur = [];
    }
  }
  if (cur.length) runs.push(cur);
  return { closed: false, runs };
}

/* ───────────────────────── Divers ───────────────────────── */

/** Positionne des étiquettes horizontales sur `maxRows` rangées (défaut 3)
 *  sans chevauchement : renvoie la rangée de chaque étiquette (entrée :
 *  centres x et largeurs). Faute de place, la rangée la plus dégagée. */
export function labelRows(
  items: Array<{ x: number; width: number }>,
  gap = 6,
  maxRows = 3,
): number[] {
  const order = items.map((it, i) => ({ ...it, i })).sort((a, b) => a.x - b.x);
  const rowEnd = new Array<number>(Math.max(1, maxRows)).fill(-Infinity);
  const rows = new Array<number>(items.length).fill(0);
  for (const it of order) {
    const left = it.x - it.width / 2;
    let row = rowEnd.findIndex((end) => left >= end + gap);
    if (row < 0) row = rowEnd.indexOf(Math.min(...rowEnd));
    rows[it.i] = row;
    rowEnd[row] = it.x + it.width / 2;
  }
  return rows;
}

/** Largeur approximative d'un texte (px) — sert aux décisions de mise en page
 *  (troncature, étiquettes qui ne tiennent pas) sans mesurer le DOM. */
export function approxTextWidth(text: string, fontSize = 12, mono = false): number {
  let w = 0;
  for (const ch of text)
    w += /[⺀-鿿＀-￯]/.test(ch)
      ? 1
      : mono
        ? 0.62
        : /[0-9]/.test(ch)
          ? 0.6
          : /[A-Z]/.test(ch)
            ? 0.66
            : 0.56;
  return w * fontSize;
}

export function truncate(text: string, maxWidth: number, fontSize = 12): string {
  if (approxTextWidth(text, fontSize) <= maxWidth) return text;
  let out = "";
  for (const ch of text) {
    if (approxTextWidth(`${out}${ch}…`, fontSize) > maxWidth) break;
    out += ch;
  }
  return `${out}…`;
}

/** Pas d'une grille de pixels plafonnée (DPR ≤ 2) : aligne les filets 1 px. */
export function crisp(v: number, dpr = 1): number {
  const d = Math.min(Math.max(dpr, 1), 2);
  return Math.round(v * d) / d + 0.5 / d;
}

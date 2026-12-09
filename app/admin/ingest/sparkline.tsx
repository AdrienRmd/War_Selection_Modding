/** Mini-histogramme SVG maison (refonte M6) — le kit components/charts (M2)
 *  n'est pas encore mergé dans vps. Barres verticales, un seul axe, couleur
 *  dataviz slot 1. Accessibilité : <figure> légendée, SVG décoratif
 *  (aria-hidden) doublé d'une table équivalente en .ds-sr-only.
 *  Mouvement (refonte /admin 09/12/2026) : montée des barres en cascade à
 *  l'affichage + repère sur le dernier créneau, CSS seulement (ingest.css),
 *  coupés sous prefers-reduced-motion. */
export type SparkPoint = { key: string; count: number };

export function Sparkline({
  points,
  caption,
  summary,
  slotLabel,
  countLabel,
  formatSlot,
  formatCount,
}: {
  points: SparkPoint[];
  caption: string;
  summary: string;
  slotLabel: string;
  countLabel: string;
  formatSlot: (key: string) => string;
  formatCount: (n: number) => string;
}) {
  const width = 240;
  const height = 56;
  const gap = 2;
  const peak = Math.max(1, ...points.map((p) => p.count));
  const barW = points.length > 0 ? (width - gap * (points.length - 1)) / points.length : width;
  return (
    <figure className="ig-spark">
      <figcaption className="ig-spark-caption">
        <span>{caption}</span>
        <span className="ig-spark-summary ds-num">{summary}</span>
      </figcaption>
      <svg
        className="ig-spark-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <line className="ig-spark-base" x1="0" x2={width} y1={height - 0.5} y2={height - 0.5} />
        {points.map((p, i) => {
          const h = p.count > 0 ? Math.max(2, (p.count / peak) * (height - 4)) : 0;
          return (
            <rect
              key={p.key}
              className={i === points.length - 1 ? "ig-spark-bar ig-spark-bar--last" : "ig-spark-bar"}
              style={{ animationDelay: `${Math.min(i * 18, 600)}ms` }}
              x={i * (barW + gap)}
              y={height - 1 - h}
              width={barW}
              height={h}
              rx="1"
            />
          );
        })}
      </svg>
      <table className="ds-sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{slotLabel}</th>
            <th scope="col">{countLabel}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row">{formatSlot(p.key)}</th>
              <td>{formatCount(p.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

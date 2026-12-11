/** Titre de hero « balayage de relevé » (mission E, 11/12/2026 — /createurs).
 *  Concept consultation Claude (une seule passe, 11/12) : le texte est peint
 *  dès la première frame (LCP préservé — jamais d'opacité 0), démarre en encre
 *  secondaire puis passe à l'encre forte pendant qu'un filet ambre vertical
 *  le traverse (~1,2 s, UNE fois) ; le filet « atterrit » en soulignement
 *  ambre qui reste. Premier mot en ink-strong, suite en ink (deux valeurs
 *  d'encre). Même famille que le décor « relevé cartographique » /maps
 *  (PageHero `animated`). CSS pur (app/pages-ds.css .pg-shimmer-*), coupé
 *  sous prefers-reduced-motion (état final direct). Composant PUR. */
export function HeroShimmerTitle({ text, id }: { text: string; id?: string }) {
  const space = text.indexOf(" ");
  const [head, tail] = space > 0 ? [text.slice(0, space), text.slice(space)] : [text, ""];
  return (
    <span className="pg-shimmer-title">
      <span className="pg-shimmer-title-text" id={id}>
        <span className="pg-shimmer-title-head">{head}</span>
        {tail ? <span className="pg-shimmer-title-tail">{tail}</span> : null}
      </span>
      <span className="pg-shimmer-scan" aria-hidden="true" />
      <span className="pg-shimmer-title-underline" aria-hidden="true" />
    </span>
  );
}

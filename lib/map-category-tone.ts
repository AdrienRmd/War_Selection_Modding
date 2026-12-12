/* Code couleur NON TEXTUEL des cartes /maps (verdict C du débat couleur,
 * 12/12/2026 — ~/rapports/20261212-1202_claude_debat-couleur-maps.md).
 *
 * Une catégorie réelle → une « tonalité » → un jeton --ds-viz-* (liseré 3 px
 * + pastille 8 px, cf. app/pages-ds.css § /maps). Le libellé reste en encre :
 * la couleur ne porte jamais seule l'information.
 *
 * Catégories réelles relevées à la source :
 * - collection (lib/collection.ts, enum) : unknown, PVE, PVP, historical,
 *   survival, other ;
 * - soumissions joueurs (components/map-editor.tsx, texte libre côté base) :
 *   历史战役, 团队对抗, 生存合作, 自定义玩法.
 * 4 catégories signifiantes ≤ 6 séries : viz-1/3/5/6. Orange (viz-2) et
 * jaune (viz-4) écartés : trop proches de l'ambre, réservé à l'interaction.
 * Inconnue / autre / jeu libre → neutre (--ds-ink-muted). Module pur, sans
 * "use client" : importable côté serveur et client (leçon RSC 85ae695). */
export type MapCategoryTone = "pvp" | "pve" | "historical" | "survival" | "neutral";

const TONES: Record<string, MapCategoryTone> = {
  pvp: "pvp",
  团队对抗: "pvp",
  pve: "pve",
  historical: "historical",
  历史战役: "historical",
  survival: "survival",
  生存合作: "survival",
};

export function mapCategoryTone(category: string | null | undefined): MapCategoryTone {
  const key = (category ?? "").trim();
  return TONES[key] ?? TONES[key.toLowerCase()] ?? "neutral";
}

/** Classe CSS portée par la carte (variable --pg-cat-tone, cf. pages-ds.css). */
export const mapCategoryToneClass = (category: string | null | undefined) =>
  `pg-cat--${mapCategoryTone(category)}`;

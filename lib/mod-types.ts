export const usageStates = [
  "active",
  "testing",
  "repair",
  "optional",
  "paused",
  "retired",
  "reference",
  "unverified",
] as const;
export const usageLabels: Record<string, [string, string]> = {
  active: ["保留方案", "Retained"],
  testing: ["待测试", "Testing"],
  repair: ["待修复验收", "Needs verification"],
  optional: ["可选", "Optional"],
  paused: ["暂停", "Paused"],
  retired: ["弃用", "Retired"],
  reference: ["参考资料", "Reference"],
  unverified: ["待核对", "Unverified"],
};
export const kindLabels: Record<string, [string, string]> = {
  gameplay: ["玩法 Mod", "Gameplay"],
  visual: ["视觉 Mod", "Visual"],
  bundle: ["大型 / 组合 Mod", "Mod collection"],
  tool: ["工具", "Tool"],
  tutorial: ["教程 / 示例", "Tutorial / example"],
  // 0028 — type libre : l'auteur saisit son propre type (colonne
  // community_mods.kind_custom), affiché tel quel, jamais traduit.
  other: ["其他类型", "Other"],
};
/** Longueur maximale du type libre (kind = "other"). */
export const KIND_CUSTOM_MAX = 60;
/** Libellé du type d'un mod. `kind = "other"` : texte saisi par l'auteur tel
 *  quel (non traduit), repli sur « Autre » si vide. Type inconnu : l'id brut
 *  (comportement historique). `label` résout une paire [zh, en] dans la
 *  locale courante (useBilingual ou équivalent). */
export function modKindLabel(
  kind: string,
  kindCustom: string | null | undefined,
  label: (pair: [string, string]) => string,
): string {
  const custom = kind === "other" ? (kindCustom ?? "").trim() : "";
  if (custom) return custom;
  return Object.hasOwn(kindLabels, kind) ? label(kindLabels[kind]) : kind;
}
export const publicationLabels: Record<string, [string, string]> = {
  all: ["全部", "All"],
  pending: ["待审核", "Pending"],
  approved: ["已公开", "Published"],
  rejected: ["需修改 / 下架", "Changes requested"],
  withdrawn: ["已撤回", "Withdrawn"],
};
export type ModBody = {
  title: string;
  title_en: string;
  author: string;
  summary: string;
  summary_en: string;
  description: string;
  description_en: string;
  instructions: string;
  instructions_en: string;
  compatibility: string;
  compatibility_en: string;
  game_version: string;
  mod_code: string;
  source_url: string;
  license: string;
  map_slug: string;
  kind: string;
  usage_status: string;
};
export type ModRecord = {
  id: string;
  owner_id: string | null;
  origin: string;
  body: string;
  status: string;
  revision: number;
  created_at: string;
  updated_at: string;
  feedback: string;
  file_key: string | null;
  file_name: string;
  file_size: number;
  sha256: string;
  review_token: string | null;
  // 0024 — 'public' | 'private' (lib/visibility.ts). Optionnel : les graines
  // du code (lib/mod-seeds.ts) n'ont pas de ligne en base → public.
  visibility?: string;
  // 0028 — type libre (kind = "other") ; absent avant la migration.
  kind_custom?: string | null;
};
export type ModEntry = ModBody & {
  id: string;
  origin: string;
  status: string;
  revision: number;
  created_at: string;
  updated_at: string;
  feedback?: string;
  file_name: string;
  file_size: number;
  sha256: string;
  has_file: boolean;
  /** 0024 — « public » | « private » (choix de l'auteur). */
  visibility?: string;
  /** 0028 — type libre saisi par l'auteur quand kind = "other". */
  kind_custom?: string;
  editable?: boolean;
  /** 0022 — votes communautaires (listing public uniquement) : total et
   *  état du lecteur. Absents des listings de gestion. */
  votes?: number;
  voted?: boolean;
  /** Le lecteur en est l'auteur (vote pour soi refusé). */
  mine?: boolean;
  /** 0026 — rang « À la une » (null/absent = pas à la une). */
  featured_rank?: number | null;
};
export const emptyMod: ModBody = {
  title: "",
  title_en: "",
  author: "",
  summary: "",
  summary_en: "",
  description: "",
  description_en: "",
  instructions: "",
  instructions_en: "",
  compatibility: "",
  compatibility_en: "",
  game_version: "",
  mod_code: "",
  source_url: "",
  license: "",
  map_slug: "",
  kind: "gameplay",
  usage_status: "testing",
};

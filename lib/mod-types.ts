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
  /** 11/12 (mission D) : titre court FR — graines curées uniquement ;
   *  chaîne vide = pas de FR (repli EN), comme tous les champs texte. */
  title_fr: string;
  author: string;
  summary: string;
  summary_en: string;
  /** 11/12 (mission D) : « à quoi sert ce mod » en une phrase FR — graines
   *  curées uniquement ; chaîne vide = repli EN. */
  summary_fr: string;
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
  // 0035 — couverture (image PNG/JPEG, R2) ; absente avant la migration.
  cover_key?: string | null;
  cover_type?: string | null;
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
  /** 0035 — couverture présente (servie par /api/mods/files/<id>?type=cover). */
  has_cover?: boolean;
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
  // 11/12 (mission D) : présents dans emptyMod pour que bodyKeys/cleanBody
  // les transportent (chaîne vide = pas de FR → repli EN à l'affichage).
  title_fr: "",
  summary_fr: "",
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

/** Ligne de code mod valide : même motif que le serveur (route /api/mods) —
 *  libellé facultatif (≤ 100 car.) puis un code mod-… (3–80 alphanum.). */
export const MOD_CODE_LINE = /^.{0,100}?\bmod-[A-Za-z0-9]{3,80}\s*$/;

/** Validation de formulaire du champ « Codes de mod en jeu » (11/12/2026 :
 *  obligatoire dans le formulaire ; le serveur garde la règle historique
 *  « code OU URL OU fichier »). Découpage identique au serveur : trim global,
 *  lignes non vides. `null` = valide. */
export function modCodeProblem(text: string, required = true): "missing" | "invalid" | null {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (!lines.length) return required ? "missing" : null;
  return lines.every((line) => MOD_CODE_LINE.test(line)) ? null : "invalid";
}

/** Champs retirés du formulaire (11/12/2026) : jamais envoyés par l'éditeur ;
 *  absents d'une requête, le serveur conserve la valeur enregistrée (édition)
 *  ou "" (création). La fiche publique continue de les afficher. */
export const MOD_FORM_OMITTED = [
  "instructions",
  "instructions_en",
  "compatibility",
  "compatibility_en",
  // 12/12/2026 — version du jeu retirée du formulaire (même mécanique).
  "game_version",
] as const;

/** Complète un corps validé avec les champs omis, repris du corps enregistré
 *  (JSON brut de community_mods.body) ou "" à défaut. Pure (testable). */
export function keepOmittedModFields<T extends object>(
  body: T,
  previousJson: string | null | undefined,
): T & Record<(typeof MOD_FORM_OMITTED)[number], string> {
  let previous: Record<string, unknown> = {};
  try {
    const parsed: unknown = previousJson ? JSON.parse(previousJson) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      previous = parsed as Record<string, unknown>;
  } catch {
    previous = {};
  }
  const out = { ...body } as T & Record<(typeof MOD_FORM_OMITTED)[number], string>;
  for (const key of MOD_FORM_OMITTED)
    if (typeof (body as Record<string, unknown>)[key] !== "string") {
      const old = previous[key];
      out[key] = typeof old === "string" ? old : "";
    }
  return out;
}

import { translate, type Locale } from "@/lib/i18n";

// Caractères Han (CJK Unified Ideographs + extension A + compatibilité).
const HAN = /[㐀-䶿一-鿿豈-﫿]/;
export const hasHan = (text: string) => HAN.test(text);

/** Résolution d'un libellé d'UI rédigé en paire (zh, en) — cœur pur de
 *  useBilingual (components/i18n.tsx), testable hors React.
 *  - zh : texte source ; en : littéral anglais ;
 *  - fr : dictionnaire (clé zh, puis clé EN, sinon anglais).
 *  Garde « texte mixte » (incident 2026-12-09) : un modèle générique comme
 *  `${c} / ${n}` → `${c} sur ${n}` (légitime pour les compteurs) peut
 *  attraper un libellé « X / Y » et laisser ses fragments en chinois
 *  (« Auteur sur 团队名（必填） »). Un libellé d'interface ne doit jamais
 *  rester partiellement chinois hors locale zh : on replie alors sur
 *  l'anglais traduit, ou l'anglais brut s'il contient lui-même du Han. */
export function resolveBilingual(zh: string, en: string, locale: Locale): string {
  if (locale === "zh") return zh;
  if (locale === "en") return en;
  const english = () => {
    const viaEn = translate(en, locale);
    return hasHan(viaEn) ? en : viaEn;
  };
  const direct = translate(zh, locale);
  if (direct === zh || direct === en) return english();
  if (hasHan(direct)) return english();
  return direct;
}

/** Contenu rédigé par un auteur (fiche mod : texte d'origine + champ EN
 *  facultatif, éventuellement rempli par la traduction automatique
 *  quotidienne, scripts/translate-en.mjs).
 *  - zh : texte d'origine ;
 *  - en : champ EN s'il existe, sinon l'origine ;
 *  - fr : l'origine si elle n'est pas en chinois (texte d'auteur français ou
 *    anglais — la page française ne doit pas basculer en anglais quand l'EN
 *    est rempli), sinon l'EN (repli historique des fiches chinoises).
 *  Renvoie `null` quand il faut passer l'origine par le dictionnaire t(). */
export function pickContent(original: string, en: string | undefined, locale: Locale): string | null {
  if (locale === "zh" || !en) return null;
  if (locale === "fr" && original && !hasHan(original)) return null;
  return en;
}

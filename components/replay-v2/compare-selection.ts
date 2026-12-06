/** « Se mesurer à » multi-joueurs (mission m15, 06/12/2026) — logique PURE.
 *
 *  - Sélection = MAX_COMPARED emplacements ; chaque emplacement porte une
 *    couleur FIXE (un joueur garde sa couleur quand on en retire un autre).
 *  - Limite de lisibilité : 5 comparés + le joueur courant = 6 séries, le
 *    plafond du DS (§ Dataviz : « au-delà de 6 séries, regrouper »).
 *  - Couleurs : comparés = viz-1 → viz-5, ORDRE FIXE du DS (validé CVD
 *    entre voisins ; sauter viz-4 rendrait aqua/magenta voisins : ΔE 0,4 en
 *    deutéranopie). Joueur courant = ambre, distingué en plus par un double
 *    codage (trait 2,5 px tracé au-dessus, pastille carrée, chip « référence »)
 *    car ambre ↔ viz-4 n'est qu'à ΔE 14 (validate_palette.js, 06/12/2026).
 *  - État dans l'URL : paramètres `vs` répétés (?code=X&p=moi&vs=A&vs=B) —
 *    répétés plutôt que séparés par des virgules (un pseudo peut en contenir).
 *  - Presets (structure vérifiée sur fixture réelle 8v8) : l'escouade
 *    (`squad`, issue de player.group) est un sous-groupe de l'équipe (`side`).
 *    Escouade ⊂ Équipe ⊂ Groupe (toute la partie). */
import type { SeriesColor } from "@/components/charts/types";
import type { MatchSheet, PlayerSheet } from "./model";

export const MAX_COMPARED = 5;
export const ME_COLOR: SeriesColor = "amber";
export const COMPARE_COLORS: readonly SeriesColor[] = ["viz-1", "viz-2", "viz-3", "viz-4", "viz-5"];
export const VS_PARAM = "vs";

/** Emplacements de sélection : nom du joueur ou null (libre). */
export type Slots = ReadonlyArray<string | null>;

export const emptySlots = (): Slots => Array.from({ length: MAX_COMPARED }, () => null);

/** Construit des emplacements depuis une liste de noms (dédoublonnée,
 *  filtrée sur les noms valides, plafonnée). */
export function slotsFrom(names: readonly string[], valid: ReadonlySet<string>): Slots {
  const out: Array<string | null> = [...emptySlots()];
  let i = 0;
  for (const n of names) {
    if (i >= MAX_COMPARED) break;
    if (!valid.has(n) || out.includes(n)) continue;
    out[i++] = n;
  }
  return out;
}

/** Noms sélectionnés dans l'ordre des emplacements. */
export const slotNames = (slots: Slots): string[] =>
  slots.filter((s): s is string => s !== null);

export const isFull = (slots: Slots) => slots.every((s) => s !== null);

/** Ajoute dans le 1er emplacement libre ; inchangé si déjà présent ou plein. */
export function addToSlots(slots: Slots, name: string): { slots: Slots; ok: boolean } {
  if (slots.includes(name)) return { slots, ok: true };
  const free = slots.indexOf(null);
  if (free < 0) return { slots, ok: false };
  const out = [...slots];
  out[free] = name;
  return { slots: out, ok: true };
}

export function removeFromSlots(slots: Slots, name: string): Slots {
  return slots.includes(name) ? slots.map((s) => (s === name ? null : s)) : slots;
}

export const colorOfSlot = (slot: number): SeriesColor => COMPARE_COLORS[slot] ?? "muted";

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

export type PresetId = "squad" | "team" | "group";
export const PRESET_IDS: readonly PresetId[] = ["squad", "team", "group"];

export interface Preset {
  id: PresetId;
  /** Tous les membres (hors joueur courant), ordre du roster. */
  members: string[];
  /** Membres retenus (plafonnés, meilleures notes d'abord si plafond). */
  picked: string[];
}

function membersOf(sheet: MatchSheet, me: PlayerSheet, id: PresetId): string[] {
  const others = sheet.players.filter((p) => p.name !== me.name);
  switch (id) {
    case "squad":
      return me.squad === null || me.side === null
        ? []
        : others.filter((p) => p.side === me.side && p.squad === me.squad).map((p) => p.name);
    case "team":
      if (me.side !== null) return others.filter((p) => p.side === me.side).map((p) => p.name);
      return me.teamId === null
        ? []
        : others.filter((p) => p.teamId === me.teamId).map((p) => p.name);
    case "group":
      return others.map((p) => p.name);
  }
}

/** Plafonne une liste : si elle dépasse, garde les meilleures notes
 *  (note absente en dernier, égalité → ordre du roster). */
export function capByScore(
  names: readonly string[],
  scoreOf: (name: string) => number | null,
  max = MAX_COMPARED,
): string[] {
  if (names.length <= max) return [...names];
  return names
    .map((n, i) => ({ n, i, s: scoreOf(n) }))
    .sort((a, b) => (b.s ?? -Infinity) - (a.s ?? -Infinity) || a.i - b.i)
    .slice(0, max)
    .map((x) => x.n);
}

/** Presets disponibles : non vides, et sans doublon (une équipe identique
 *  à l'escouade n'est pas proposée deux fois). */
export function availablePresets(
  sheet: MatchSheet,
  me: PlayerSheet,
  scoreOf: (name: string) => number | null,
): Preset[] {
  const out: Preset[] = [];
  const seen = new Set<string>();
  for (const id of PRESET_IDS) {
    const members = membersOf(sheet, me, id);
    if (members.length === 0) continue;
    const key = [...members].sort().join("\u0000");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id, members, picked: capByScore(members, scoreOf) });
  }
  return out;
}

/** Le preset est-il exactement la sélection courante ? (aria-pressed) */
export function presetActive(preset: Preset, slots: Slots): boolean {
  const sel = slotNames(slots);
  return sel.length === preset.picked.length && preset.picked.every((n) => sel.includes(n));
}

/* ------------------------------------------------------------------ */
/* URL                                                                 */
/* ------------------------------------------------------------------ */

/** Lit les `vs` d'une query string (bornés : 60 caractères, 2×MAX valeurs). */
export function readVs(search: string): string[] {
  return new URLSearchParams(search)
    .getAll(VS_PARAM)
    .map((s) => s.slice(0, 60))
    .filter(Boolean)
    .slice(0, MAX_COMPARED * 2);
}

/** Remplace les `vs` d'une URL relative (chemin + query), le reste intact. */
export function withVs(href: string, names: readonly string[]): string {
  const q = href.indexOf("?");
  const path = q < 0 ? href : href.slice(0, q);
  const params = new URLSearchParams(q < 0 ? "" : href.slice(q + 1));
  params.delete(VS_PARAM);
  for (const n of names) params.append(VS_PARAM, n);
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}

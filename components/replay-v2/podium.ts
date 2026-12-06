/** Podium MVP (mission M12) — calcul PUR, testé sans DOM.
 *
 *  « Champion de la guerre » = Player of the Match de `rateMatch` (meilleure
 *  note, égalité → part d'impact). Puis un champion par catégorie, avec sa
 *  part de l'ÉQUIPE (valeur du champion / somme de son camp). Règle « rien
 *  d'inventé » : une catégorie sans aucune valeur positive est omise ; une
 *  part non calculable (camp à somme nulle) reste null. */
import type { RatingGrade } from "@/lib/replay/rating";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";

export const PODIUM_CATEGORIES = ["kills", "army", "economy", "impact", "buildings"] as const;
export type PodiumCategory = (typeof PODIUM_CATEGORIES)[number];

export interface PodiumEntry {
  category: PodiumCategory;
  name: string;
  side: 0 | 1 | null;
  /** Valeur brute du champion (unités tuées, points d'armée, ressources…). */
  value: number;
  /** Part de son équipe, 0–100 arrondie ; null si non calculable. */
  teamShare: number | null;
  /** Écart avec le 2e de la partie (même unité que `value`), null si seul. */
  lead: number | null;
}

export interface PodiumChampion {
  name: string;
  side: 0 | 1 | null;
  win: boolean;
  score: number;
  grade: RatingGrade | null;
  /** Part d'impact MVP dans l'équipe (0–100). */
  share: number;
  /** Nombre de catégories également remportées par le champion. */
  titles: number;
}

export interface Podium {
  champion: PodiumChampion | null;
  entries: PodiumEntry[];
}

/** Valeur d'un joueur pour une catégorie (null = inconnue). */
export function categoryValue(p: PlayerSheet, c: PodiumCategory): number | null {
  const ok = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  switch (c) {
    case "kills":
      return ok(p.kills.total);
    case "army":
      return ok(p.units.armyMaxPoints);
    case "economy":
      return ok(p.resources.totals?.total);
    case "impact":
      return ok(p.share);
    case "buildings":
      return ok(p.metrics.buildings ?? null);
  }
}

/** Coéquipiers (camp, sinon id d'équipe, sinon toute la partie). */
function teammates(sheet: MatchSheet, p: PlayerSheet): PlayerSheet[] {
  if (p.side !== null) return sheet.players.filter((x) => x.side === p.side);
  if (p.teamId !== null) return sheet.players.filter((x) => x.teamId === p.teamId);
  return sheet.players;
}

export function buildPodium(sheet: MatchSheet, ratedAll: Map<string, RatedPlayer>): Podium {
  const entries: PodiumEntry[] = [];
  for (const category of PODIUM_CATEGORIES) {
    const ranked = sheet.players
      .map((p) => ({ p, v: categoryValue(p, category) }))
      .filter((x): x is { p: PlayerSheet; v: number } => x.v !== null)
      .sort((a, b) => b.v - a.v || b.p.share - a.p.share || a.p.name.localeCompare(b.p.name));
    const top = ranked[0];
    if (!top || top.v <= 0) continue;
    let teamShare: number | null;
    if (category === "impact") {
      teamShare = top.p.share; // déjà une part d'équipe
    } else {
      const sum = teammates(sheet, top.p).reduce(
        (s, x) => s + (categoryValue(x, category) ?? 0),
        0,
      );
      teamShare = sum > 0 ? Math.round((top.v / sum) * 100) : null;
    }
    entries.push({
      category,
      name: top.p.name,
      side: top.p.side,
      value: top.v,
      teamShare,
      lead: ranked.length > 1 ? top.v - ranked[1].v : null,
    });
  }

  let champion: PodiumChampion | null = null;
  for (const p of sheet.players) {
    const r = ratedAll.get(p.name);
    if (!r?.rating.playerOfTheMatch || r.rating.score === null) continue;
    champion = {
      name: p.name,
      side: p.side,
      win: p.win,
      score: r.rating.score,
      grade: r.rating.grade,
      share: p.share,
      titles: entries.filter((e) => e.name === p.name).length,
    };
  }
  return { champion, entries };
}

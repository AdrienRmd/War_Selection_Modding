/** Contributions d'équipe par catégorie de destruction (mission m13,
 *  06/12/2026) — bloc « Part de l'équipe / Points d'impact » de la fiche.
 *
 *  Données : uniquement ce que le replay expose déjà, extrait par le parser
 *  (`unitsKilledByFaction` : unités tuées par faction victime, chaque ligne
 *  portant `points` = killValue de l'unité dans le contexte de jeu). Aucune
 *  extraction supplémentaire n'est nécessaire.
 *
 *  Catégories (valeur = Σ killValue × nombre, unités de joueurs ENNEMIS
 *  uniquement — faune/décor et tirs amis exclus) :
 *  - army      « L'armée détruite »    : unités militaires (tout sauf éco,
 *                                       bâtiments, faune) ;
 *  - eco       « L'économie détruite » : travailleurs (groupe `eco` de
 *                                       unit-groups : catégorie Worker ou
 *                                       tag Worker) — killValue = pondération
 *                                       éco du jeu ;
 *  - buildings « Bâtiments détruits »  : groupe `buildings` (siège exclu) ;
 *  - elim      « Éliminations »        : 1 crédit par joueur ennemi mort en
 *                                       cours de partie, réparti entre ses
 *                                       bourreaux au prorata de la valeur
 *                                       qu'ils lui ont détruite (aucun
 *                                       crédit si personne ne l'a touché).
 *
 *  Indicateurs :
 *  - teamShare : part du joueur dans le total de SON équipe (0..1), null si
 *    l'équipe n'a rien détruit dans la catégorie ;
 *  - points    : points d'impact = part du total de la PARTIE (tous joueurs)
 *    sur 100 points par catégorie (entier arrondi). */
import type { Player, ReplayParseSuccess } from "./structure";
import { unitGroupOf } from "./unit-groups";

export type ContributionCategory = "elim" | "army" | "eco" | "buildings";
export const CONTRIBUTION_CATEGORIES: readonly ContributionCategory[] = [
  "elim",
  "army",
  "eco",
  "buildings",
];

export interface CategoryContribution {
  /** Valeur brute : crédits d'élimination (elim) ou points de valeur. */
  value: number;
  teamShare: number | null;
  points: number;
}

export interface VictimBreakdown {
  name: string;
  army: number;
  eco: number;
  buildings: number;
  /** Crédit d'élimination obtenu sur cette victime (0..1). */
  elim: number;
}

export interface PlayerContributions {
  cats: Record<ContributionCategory, CategoryContribution>;
  /** Ventilation par victime (valeur détruite), triée par total décroissant. */
  byVictim: VictimBreakdown[];
}

type DestroyCat = Exclude<ContributionCategory, "elim">;

const EXCLUDED = ["WarSelection/animals/", "WarSelection/decor/"];

/** Catégorie de destruction d'une unité tuée (null = hors périmètre). */
export function destructionCategory(gameId: string): DestroyCat | null {
  if (EXCLUDED.some((p) => gameId.startsWith(p))) return null;
  const group = unitGroupOf(gameId);
  if (group === "fauna") return null;
  if (group === "buildings") return "buildings";
  if (group === "eco") return "eco";
  return "army";
}

/** Clé d'équipe d'un joueur (équipe du replay, sinon le joueur seul). */
const teamKey = (p: Player) => (typeof p.team === "number" ? `t${p.team}` : `p${p.id}`);

/** Calcule les contributions de tous les joueurs listés (ordre conservé). */
export function buildContributions(
  result: ReplayParseSuccess,
  players: readonly Player[] = result.players,
): Map<number, PlayerContributions> {
  const byFaction = new Map<number, Player>();
  for (const p of result.players) byFaction.set(p.factionId, p);

  /* 1. Valeur détruite par joueur, par victime et par catégorie. */
  const destroyed = new Map<number, Map<number, Record<DestroyCat, number>>>();
  for (const killer of result.players) {
    const perVictim = new Map<number, Record<DestroyCat, number>>();
    for (const entry of killer.unitsKilledByFaction ?? []) {
      const victim = byFaction.get(entry.factionId);
      if (!victim || victim.id === killer.id || teamKey(victim) === teamKey(killer)) continue;
      const rec = perVictim.get(victim.id) ?? { army: 0, eco: 0, buildings: 0 };
      for (const units of entry.units.values()) {
        for (const u of units) {
          const cat = destructionCategory(u.id);
          if (!cat) continue;
          const pts = Number.isFinite(u.points) ? (u.points as number) : 0;
          rec[cat] += Math.max(0, pts) * Math.max(0, u.number);
        }
      }
      perVictim.set(victim.id, rec);
    }
    destroyed.set(killer.id, perVictim);
  }

  /* 2. Crédits d'élimination : victime morte → bourreaux au prorata. */
  const elim = new Map<number, Map<number, number>>(); // killer → victim → crédit
  for (const victim of result.players) {
    if (victim.isDead !== true || !(victim.survivalTime && victim.survivalTime > 0)) continue;
    const dealt: Array<[number, number]> = [];
    for (const [killerId, perVictim] of destroyed) {
      const r = perVictim.get(victim.id);
      if (!r) continue;
      const total = r.army + r.eco + r.buildings;
      if (total > 0) dealt.push([killerId, total]);
    }
    const sum = dealt.reduce((s, [, v]) => s + v, 0);
    if (sum <= 0) continue;
    for (const [killerId, v] of dealt) {
      const m = elim.get(killerId) ?? new Map<number, number>();
      m.set(victim.id, v / sum);
      elim.set(killerId, m);
    }
  }

  /* 3. Totaux par joueur, par équipe et pour la partie. */
  const totals = new Map<number, Record<ContributionCategory, number>>();
  for (const p of result.players) {
    const rec: Record<ContributionCategory, number> = { elim: 0, army: 0, eco: 0, buildings: 0 };
    for (const r of destroyed.get(p.id)?.values() ?? []) {
      rec.army += r.army;
      rec.eco += r.eco;
      rec.buildings += r.buildings;
    }
    for (const c of elim.get(p.id)?.values() ?? []) rec.elim += c;
    totals.set(p.id, rec);
  }
  const teamTotals = new Map<string, Record<ContributionCategory, number>>();
  const matchTotal: Record<ContributionCategory, number> = {
    elim: 0,
    army: 0,
    eco: 0,
    buildings: 0,
  };
  for (const p of result.players) {
    const rec = totals.get(p.id)!;
    const key = teamKey(p);
    const t = teamTotals.get(key) ?? { elim: 0, army: 0, eco: 0, buildings: 0 };
    for (const c of CONTRIBUTION_CATEGORIES) {
      t[c] += rec[c];
      matchTotal[c] += rec[c];
    }
    teamTotals.set(key, t);
  }

  /* 4. Sortie. */
  const out = new Map<number, PlayerContributions>();
  for (const p of players) {
    const rec = totals.get(p.id) ?? { elim: 0, army: 0, eco: 0, buildings: 0 };
    const team = teamTotals.get(teamKey(p))!;
    const cats = {} as Record<ContributionCategory, CategoryContribution>;
    for (const c of CONTRIBUTION_CATEGORIES) {
      cats[c] = {
        value: rec[c],
        teamShare: team[c] > 0 ? rec[c] / team[c] : null,
        points: matchTotal[c] > 0 ? Math.round((100 * rec[c]) / matchTotal[c]) : 0,
      };
    }
    const victims = new Set<number>([
      ...(destroyed.get(p.id)?.keys() ?? []),
      ...(elim.get(p.id)?.keys() ?? []),
    ]);
    const byVictim: VictimBreakdown[] = [...victims]
      .map((vid) => {
        const r = destroyed.get(p.id)?.get(vid) ?? { army: 0, eco: 0, buildings: 0 };
        return {
          name: result.players[vid]?.nickname ?? `#${vid}`,
          army: r.army,
          eco: r.eco,
          buildings: r.buildings,
          elim: elim.get(p.id)?.get(vid) ?? 0,
        };
      })
      .filter((v) => v.army + v.eco + v.buildings > 0 || v.elim > 0)
      .sort((a, b) => b.army + b.eco + b.buildings - (a.army + a.eco + a.buildings));
    out.set(p.id, { cats, byVictim });
  }
  return out;
}

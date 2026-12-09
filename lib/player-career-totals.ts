/** Totaux de carrière du profil joueur (/player/[name], 09/12/2026).
 *
 *  « Ce que le joueur a fait » sur TOUTES ses parties du registre
 *  replay_player_games (aucune limite de fenêtre, contrairement aux 500
 *  dernières lignes de player-profile.ts) : ressources récoltées,
 *  recherches, troupes créées, unités tuées, bâtiments ennemis détruits,
 *  joueurs éliminés.
 *
 *  Couverture HONNÊTE, par métrique : chaque colonne de la migration 0023
 *  vaut NULL quand le replay ne la mesurait pas (digest v3, statistiques de
 *  création désactivées, matrice tués/perdus absente). Le total ne somme
 *  que les parties mesurées et porte leur nombre (`games`) : la vue affiche
 *  « sur N parties » quand N < total. Aucune extrapolation.
 *
 *  Sources (digest du replay, lib/replay/digest.ts) :
 *  - ressources : rf/rw/ri (séries cumulées du replay, valeur finale) ;
 *  - recherches : rs ; troupes créées : c (bâtiments → b, à part) ;
 *  - unités tuées : k (décompte du jeu, TOUS types) — mesuré seulement si
 *    le replay porte la matrice tués/perdus (k = l = 0 sinon : partie non
 *    mesurée, exclue de la couverture),
 *    dont troupes ennemies ke (hors bâtiments, faune, tirs alliés) ;
 *  - bâtiments détruits : kb (ennemis uniquement) ;
 *  - éliminations : el = crédits ×100 (victime morte en cours de partie,
 *    créditée aux bourreaux au prorata des dégâts — règle de la fiche
 *    replay, lib/replay/contributions.ts). */
import { bindings } from "@/lib/atlas-server";
import { buildCareerTotals, type CareerTotals, type CareerTotalsRaw } from "@/lib/career-totals";

export type { CareerTotals } from "@/lib/career-totals";

/** Requête d'agrégat — index préfixé par player_name (idx_replay_player_games_name/_season), jamais de scan. */
export const CAREER_TOTALS_SQL = `SELECT
  COUNT(*) AS games, SUM(kills) AS kills,
  SUM(CASE WHEN kills > 0 OR units_lost > 0 THEN 1 ELSE 0 END) AS k_games,
  COUNT(res_food) AS res_games, SUM(res_food) AS res_food,
  SUM(res_wood) AS res_wood, SUM(res_iron) AS res_iron,
  COUNT(researches) AS rs_games, SUM(researches) AS researches,
  COUNT(units_built) AS built_games, SUM(units_built) AS units_built,
  SUM(buildings_built) AS buildings_built,
  COUNT(enemy_units_killed) AS ke_games, SUM(enemy_units_killed) AS enemy_units_killed,
  COUNT(buildings_destroyed) AS kb_games, SUM(buildings_destroyed) AS buildings_destroyed,
  COUNT(eliminations_x100) AS el_games, SUM(eliminations_x100) AS eliminations_x100
FROM replay_player_games WHERE player_name = ?`;

interface D1Like {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { first: <T>() => Promise<T | null> };
  };
}

/** Totaux de carrière d'un joueur — une requête d'agrégat. Erreur SQL
 *  (colonnes absentes : migration 0023 non appliquée) → null : la page
 *  masque la section au lieu d'échouer. */
export async function playerCareerTotals(name: string): Promise<CareerTotals | null> {
  try {
    const db = bindings().DB as unknown as D1Like;
    const raw = await db.prepare(CAREER_TOTALS_SQL).bind(name).first<CareerTotalsRaw>();
    return buildCareerTotals(raw);
  } catch {
    return null;
  }
}

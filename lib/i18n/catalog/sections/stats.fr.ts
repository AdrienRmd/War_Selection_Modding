/** Section `stats.*` — français (page /stats, 11/12/2026). */
import type { statsEn } from "./stats.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const statsFr: Shape<typeof statsEn> = {
  meta: {
    title: "Statistiques War Selection — moyennes par partie | WS ATLAS",
    description:
      "Ce que font les joueurs de War Selection en moyenne dans une partie : troupes créées, bâtiments, recherches, éliminations, ressources et durée, mois par mois, d'après les replays publiés.",
  },
  eyebrow: "Archives · Statistique",
  title: "Statistique",
  lead: "Ce que font les joueurs en moyenne dans une partie : troupes, bâtiments, recherches, éliminations et ressources — par joueur et par partie, mois par mois, d'après les replays publiés.",
  filters: "Filtres des statistiques",
  season: "Mois",
  mode: "Mode",
  modes: {
    all: "Toutes les parties",
    big: "Grandes parties",
    solo: "Solo",
  },
  summary: {
    label: "Échantillon du mois",
    participations: "Participations",
    matches: "Parties",
    players: "Joueurs",
  },
  perPlayerGame: "par joueur et par partie",
  perGame: "par partie",
  leftGameUnit: "des joueurs quittent avant la fin",
  leftGameOneIn: "≈ 1 joueur sur {n} part avant la fin",
  related: "Statistiques de la saison — modes populaires, top unités",
  groups: {
    army: "Armée",
    armyHint: "Troupes créées, destructions, éliminations de joueurs et départs avant la fin.",
    economy: "Économie",
    economyHint: "Bâtiments, recherches et ressources récoltées.",
    match: "Partie",
    matchHint: "Durée moyenne d'une partie.",
  },
  metrics: {
    unitsBuilt: "Troupes créées",
    buildingsBuilt: "Bâtiments construits",
    researches: "Recherches",
    enemyUnitsKilled: "Unités ennemies détruites au combat",
    buildingsDestroyed: "Bâtiments ennemis détruits",
    kills: "Kills — compteur du jeu",
    eliminations: "Joueurs éliminés (combat)",
    leftGame: "Départs avant la fin",
    resFood: "Nourriture récoltée",
    resWood: "Bois récolté",
    resIron: "Fer récolté",
    duration: "Durée de partie",
  },
  coverage: {
    participations: "Mesuré sur {n} participations sur {total} ({pct})",
    matches: "Mesuré sur {n} parties sur {total} ({pct})",
    meter: "Couverture {pct}",
    compact: "couverture {pct}",
  },
  state: {
    none: "Non mesuré ce mois-ci",
    few: "Trop peu de parties mesurées ({n})",
  },
  duration: {
    minutes: "{m} min",
    hours: "{h} h {m}",
  },
  empty: {
    title: "Aucune partie publiée ce mois-ci",
    body: "Choisissez un autre mois ci-dessus, ou publiez un replay pour alimenter les statistiques.",
  },
  unavailable: {
    title: "Statistiques momentanément indisponibles",
    body: "La base des replays n'a pas pu être lue. Réessayez dans quelques minutes.",
  },
  method: {
    title: "Comment ces moyennes sont calculées",
    body: "Chaque participation (un joueur dans une partie) compte une fois : la moyenne porte sur les parties où le replay a réellement mesuré la valeur (les anciens replays n'enregistrent pas tous les compteurs ; ils sont écartés plutôt que comptés à 0). La couverture indique la part de parties mesurées. La durée est moyennée par partie. Une moyenne exige au moins {min} parties mesurées.",
    ladder: "Classement du mois",
  },
};

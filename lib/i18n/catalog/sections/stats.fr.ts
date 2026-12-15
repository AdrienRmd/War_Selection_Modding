/** Section `stats.*` — français (page /stats, 11/12/2026). */
import type { statsEn } from "./stats.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const statsFr: Shape<typeof statsEn> = {
  meta: {
    title: "Moyennes par partie, mois par mois — War Selection | WS ATLAS",
    description:
      "Moyennes par partie dans War Selection : troupes créées, bâtiments, recherches, éliminations, ressources et durée par joueur, mois par mois, d'après les replays publiés.",
  },
  eyebrow: "Archives · Statistique",
  title: "Moyennes par partie",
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
  leftGameYear: "Départs avant la fin cette année : {n} ({pct})",
  related: "Statistiques de la saison — modes populaires, top unités",
  homeLead: "Vous cherchez les chiffres globaux (replays, joueurs, classement) ?",
  homeLink: "stats War Selection",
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
    communities:
      "Unités par âge & communautés : pour chaque âge, on additionne par partie les unités des types les plus produits de cet âge (les replays ne conservent que les 3 types phares par âge, bâtiments compris ; les bâtiments ne sont pas comptés) — c'est un plancher, pas la production complète. Un âge ne compte que pour les joueurs qui l'ont réellement atteint. Si le top 3 d'un âge ne contient que des bâtiments, les unités du joueur sont au-delà du top 3 : cet âge est écarté pour lui (pas compté 0), la couverture baisse d'autant. Un joueur qui a atteint un âge sans rien y produire compte 0. Les 7 âges du jeu sont distingués : pierre, bronze, fer, Moyen Âge, Moyen Âge tardif, Industriel I et II. L'âge d'une unité est celui où le jeu la débloque (prérequis de recherche et de bâtiment du jeu : par exemple le légionnaire est une unité du fer, le mousquetaire du Moyen Âge tardif). Âge de pierre : pas encore de nation, tous les joueurs ensemble. Âges du bronze et du fer : la nation du bronze (Europe ou Asie). Moyen Âge et Moyen Âge tardif : la branche (Europe de l'Ouest/de l'Est, Asie de l'Ouest/de l'Est) lue dans les unités de l'âge du joueur, ou sa nation finale si c'est une branche ; les joueurs dont la branche est inconnue sont écartés. Âges industriels : la nation industrielle du joueur. Les replays sans unités par âge sont écartés. Replays analysés avant le 12/12/2026 : ils regroupaient bronze + fer et Moyen Âge + Moyen Âge tardif dans un seul top 3 ; leurs unités sont reclassées une à une dans leur âge, mais un âge absent de ce top 3 commun n'y est pas mesuré (écarté, pas compté 0).",
  },
  communities: {
    title: "Unités par âge & communautés",
    hint: "Qui fabrique le plus à chaque époque : unités produites en moyenne par partie, par communauté, parmi les joueurs ayant atteint l'âge (types d'unités les plus produits de l'âge, bâtiments exclus).",
    allPlayers: "Tous les joueurs",
    value: "≈ {n}",
    games: "{n} parties",
    leader: "{name} fabrique le plus : ≈ {n} unités par partie",
    rankLabel: "Communautés classées par unités produites — {age}",
    more: "Voir {n} autres communautés",
    unavailable: "Les unités par âge sont momentanément indisponibles.",
    basis: {
      none: "Pas encore de nation — tous les joueurs",
      bronze: "Par nation de l'âge du bronze (Europe ou Asie)",
      branch: "Par branche du Moyen Âge (Europe de l'Ouest/de l'Est, Asie de l'Ouest/de l'Est)",
      last: "Par nation industrielle",
    },
    ages: {
      stone: "Âge de pierre",
      bronze: "Âge du bronze",
      iron: "Âge du fer",
      medieval: "Moyen Âge",
      lateMedieval: "Moyen Âge tardif",
      industrial1: "Industriel I",
      industrial2: "Industriel II",
    },
  },
};

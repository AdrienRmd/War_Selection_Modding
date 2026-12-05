import type { CatalogShape } from "./types";
import { replayUiFr } from "./sections/replay-ui.fr";

/** Catalogue français (refonte M0) — mêmes clés que en.ts. */
export const fr: CatalogShape = {
  common: {
    skipToContent: "Aller au contenu",
    basedOnGames: "Basé sur {n} parties",
    loading: "Chargement…",
    unavailable: "Données indisponibles",
    menu: "Menu",
    closeMenu: "Fermer le menu",
  },
  nav: {
    main: "Navigation principale",
    replay: "Replay",
    replayPill: "WS ATLAS · REPLAY",
    archives: "Archives",
    maps: "Cartes",
    units: "Unités",
    researches: "Recherches",
    modding: "Paramètres",
    leaderboard: "Classement",
    creators: "Créateurs",
    mods: "Mods",
    modLibrary: "Bibliothèque de mods",
    workbench: "Atelier de mods",
    live: "Live",
    signIn: "Se connecter",
    submit: "Soumettre",
  },
  footer: {
    tagline: "Archive communautaire non officielle, construite par les joueurs.",
    explore: "Explorer",
    legal: "Informations légales",
    community: "Communauté",
    legalNotice: "Mentions légales",
    privacy: "Confidentialité",
    terms: "Conditions d'utilisation",
    methodology: "Méthodologie",
    source: "Code source",
    steam: "War Selection sur Steam",
    discord: "Discord",
    contact: "Contact",
    disclaimer:
      "Projet de fans non officiel, sans lien avec Glyph Worlds. Le jeu et tout son contenu appartiennent à leurs propriétaires respectifs.",
  },
  replay: {
    rating: "Note du match",
    playerOfTheMatch: "Joueur du match",
    axes: {
      economy: "Économie",
      production: "Production",
      combat: "Combat",
      construction: "Construction",
      technology: "Technologie",
    },
    tabs: {
      resources: "Ressources",
      unitsProduced: "Unités produites",
      unitsKilled: "Unités tuées",
      buildings: "Bâtiments",
      researches: "Recherches",
    },
    compare: {
      me: "Moi",
      matchBest: "Meilleur de la partie",
      globalMedian: "Médiane globale",
      matchAverage: "Moyenne de la partie",
    },
    exploit: {
      topPercent: "Top {pct} % des {mode} cette saison",
      bestInMatch: "Le meilleur de la partie",
      personalBest: "Record personnel",
    },
    ui: replayUiFr,
  },
};

/** Catalogue i18n typé — ANGLAIS = langue de référence ET repli final.
 *  (refonte M0, 05/12/2026). Toute clé ajoutée ici DOIT l'être aussi dans
 *  fr.ts et zh.ts (le compilateur l'impose : CatalogShape).
 *  Interpolation : {nom} remplacé par vars.nom. Clés : domaine.sous.clé.
 *  Propriété des sections : docs/refonte/REGISTRE.md. */
export const en = {
  common: {
    skipToContent: "Skip to content",
    basedOnGames: "Based on {n} games",
    loading: "Loading…",
    unavailable: "Data unavailable",
    menu: "Menu",
    closeMenu: "Close menu",
  },
  nav: {
    main: "Main navigation",
    replay: "Replay",
    replayPill: "WS ATLAS · REPLAY",
    archives: "Archives",
    maps: "Maps",
    units: "Units",
    researches: "Researches",
    modding: "Parameters",
    leaderboard: "Leaderboard",
    creators: "Creators",
    mods: "Mods",
    modLibrary: "Mod library",
    workbench: "Mod workbench",
    live: "Live",
    signIn: "Sign in",
    submit: "Submit",
  },
  footer: {
    tagline: "Unofficial community archive, built by players.",
    explore: "Explore",
    legal: "Legal",
    community: "Community",
    legalNotice: "Legal notice",
    privacy: "Privacy",
    terms: "Terms of use",
    methodology: "Methodology",
    source: "Source code",
    steam: "War Selection on Steam",
    discord: "Discord",
    contact: "Contact",
    disclaimer:
      "Unofficial fan project, not affiliated with Glyph Worlds. The game and all its content belong to their respective owners.",
  },
  replay: {
    rating: "Match rating",
    playerOfTheMatch: "Player of the Match",
    axes: {
      economy: "Economy",
      production: "Production",
      combat: "Combat",
      construction: "Construction",
      technology: "Technology",
    },
    tabs: {
      resources: "Resources",
      unitsProduced: "Units produced",
      unitsKilled: "Units killed",
      buildings: "Buildings",
      researches: "Researches",
    },
    compare: {
      me: "Me",
      matchBest: "Best in match",
      globalMedian: "Global median",
      matchAverage: "Match average",
    },
    exploit: {
      topPercent: "Top {pct}% of {mode} this season",
      bestInMatch: "Best in the match",
      personalBest: "Personal best",
      rankInMatch: "#{position} of {of} in the match",
      metric: {
        res_total: "{value} resources gathered",
        res_per_min: "{value} resources per minute",
        units_created: "{value} units produced",
        kills: "{value} units killed",
        kd: "K/D ratio {value}",
        army_max: "Peak army value {value}",
        buildings: "{value} buildings",
        researches: "{value} researches",
        bronze_ms: "Bronze Age at {value}",
      },
    },
    modes: {
      big: "big team games",
      solo: "solo/duo games",
    },
    scope: {
      global: "Compared with {mode} this season",
      match: "Compared within this match",
    },
  },
} as const;

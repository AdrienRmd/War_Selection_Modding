/** Section `stats.*` — /stats page (11/12/2026): what players do on
 *  average in a game, per player and per game, by season (month).
 *  English = reference. */
export const statsEn = {
  meta: {
    title: "War Selection statistics — averages per game | WS ATLAS",
    description:
      "What War Selection players do on average in a game: troops trained, buildings, researches, kills, resources and game length, month by month, from published replays.",
  },
  eyebrow: "Archives · Statistics",
  title: "Statistics",
  lead: "What players do on average in a game: troops, buildings, researches, kills and resources — per player and per game, month by month, from published replays.",
  filters: "Statistics filters",
  season: "Month",
  mode: "Mode",
  modes: {
    all: "All games",
    big: "Big games",
    solo: "Solo",
  },
  summary: {
    label: "Sample of the month",
    participations: "Player-games",
    matches: "Games",
    players: "Players",
  },
  perPlayerGame: "per player, per game",
  perGame: "per game",
  related: "Season statistics — popular modes, top units",
  groups: {
    army: "Army",
    armyHint: "Troops trained and what they destroy.",
    economy: "Economy",
    economyHint: "Buildings, researches and resources gathered.",
    match: "Game",
    matchHint: "Average length of a game.",
  },
  metrics: {
    unitsBuilt: "Troops trained",
    buildingsBuilt: "Buildings built",
    researches: "Researches",
    enemyUnitsKilled: "Enemy troops killed",
    buildingsDestroyed: "Enemy buildings destroyed",
    kills: "Kills (game count)",
    eliminations: "Eliminations",
    resFood: "Food gathered",
    resWood: "Wood gathered",
    resIron: "Iron gathered",
    duration: "Game length",
  },
  coverage: {
    participations: "Measured in {n} of {total} player-games ({pct})",
    matches: "Measured in {n} of {total} games ({pct})",
    meter: "Coverage {pct}",
  },
  state: {
    none: "Not measured this month",
    few: "Too few measured games ({n})",
  },
  duration: {
    minutes: "{m} min",
    hours: "{h} h {m}",
  },
  empty: {
    title: "No published game this month",
    body: "Pick another month above, or publish a replay to feed the statistics.",
  },
  unavailable: {
    title: "Statistics temporarily unavailable",
    body: "The replay database could not be read. Try again in a few minutes.",
  },
  method: {
    title: "How these averages are computed",
    body: "Each player-game counts once: the average is taken over the games where the replay actually measured the value (older replays do not record every counter, they are left out rather than counted as 0). Coverage shows the share of measured games. Game length is averaged per game. Averages need at least {min} measured games.",
    ladder: "Month ranking",
  },
};

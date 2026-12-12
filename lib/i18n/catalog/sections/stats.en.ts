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
  leftGameUnit: "of players leave before the end",
  leftGameOneIn: "≈ 1 player in {n} leaves early",
  related: "Season statistics — popular modes, top units",
  groups: {
    army: "Army",
    armyHint: "Troops trained, destructions, player eliminations and early departures.",
    economy: "Economy",
    economyHint: "Buildings, researches and resources gathered.",
    match: "Game",
    matchHint: "Average length of a game.",
  },
  metrics: {
    unitsBuilt: "Troops trained",
    buildingsBuilt: "Buildings built",
    researches: "Researches",
    enemyUnitsKilled: "Enemy units destroyed in combat",
    buildingsDestroyed: "Enemy buildings destroyed",
    kills: "Kills — the game's own counter",
    eliminations: "Players eliminated (combat)",
    leftGame: "Early departures",
    resFood: "Food gathered",
    resWood: "Wood gathered",
    resIron: "Iron gathered",
    duration: "Game length",
  },
  coverage: {
    participations: "Measured in {n} of {total} player-games ({pct})",
    matches: "Measured in {n} of {total} games ({pct})",
    meter: "Coverage {pct}",
    compact: "coverage {pct}",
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
    communities:
      "Units by age & communities: for each age, the units of the 3 most-produced unit types of that age (buildings excluded) are added up per game — a floor, not the full production, since replays only keep the top 3 types per age. Stone Age: no nation yet, all players together. Bronze Age: the player's Bronze Age nation (Europe or Asia). Iron and industrial ages: the player's FINAL nation — an approximation (an Iron Age player who reached the industrial age is listed under their industrial nation). A measured game with no unit of that age counts as 0; replays without per-age units are left out.",
  },
  communities: {
    title: "Units by age & communities",
    hint: "Who builds the most in each age: units produced on average per game, by community (3 most-produced unit types of the age, buildings excluded).",
    allPlayers: "All players",
    value: "≈ {n}",
    games: "{n} games",
    leader: "{name} builds the most: ≈ {n} units per game",
    rankLabel: "Communities ranked by units produced — {age}",
    more: "Show {n} more communities",
    unavailable: "Per-age units are temporarily unavailable.",
    basis: {
      none: "No nation yet — all players",
      bronze: "By Bronze Age nation",
      last: "By final nation (approximation)",
    },
    ages: {
      stone: "Stone Age",
      bronze: "Bronze Age",
      iron: "Iron Age",
      industrial1: "Industrial I",
      industrial2: "Industrial II",
    },
  },
};

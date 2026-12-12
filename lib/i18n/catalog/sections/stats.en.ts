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
      "Units by age & communities: for each age, the units of the most-produced unit types of that age are added up per game (replays keep only the top 3 types per age, buildings included; buildings are not counted) — a floor, not the full production. An age only counts for players who actually reached it. If a player's top 3 for an age holds only buildings, their units of that age are beyond the top 3: that age is left out for them (not counted as 0), so coverage is lower. A player who reached an age but produced nothing of it counts as 0. The game's 7 ages are kept apart: Stone, Bronze, Iron, Middle Ages, Late Middle Ages, Industrial I and II. A unit's age is the one in which the game unlocks it (the game's research and building prerequisites: the Legionary is an Iron Age unit, the Musketeer a Late Middle Ages one, for example). Stone Age: no nation yet, all players together. Bronze and Iron Ages: the Bronze Age nation (Europe or Asia). Middle Ages and Late Middle Ages: the branch (Western/Eastern Europe, Western/Eastern Asia) read from the player's units of that age, or their final nation when it is a branch; players whose branch is unknown are left out. Industrial ages: the player's industrial nation. Replays without per-age units are left out. Replays analysed before 12/12/2026 kept Bronze + Iron and Middle Ages + Late Middle Ages in a single top 3: their units are sorted one by one into their age, but an age missing from that shared top 3 is not measured for them (left out, not counted as 0).",
  },
  communities: {
    title: "Units by age & communities",
    hint: "Who builds the most in each age: units produced on average per game, by community, among players who reached the age (most-produced unit types of the age, buildings excluded).",
    allPlayers: "All players",
    value: "≈ {n}",
    games: "{n} games",
    leader: "{name} builds the most: ≈ {n} units per game",
    rankLabel: "Communities ranked by units produced — {age}",
    more: "Show {n} more communities",
    unavailable: "Per-age units are temporarily unavailable.",
    basis: {
      none: "No nation yet — all players",
      bronze: "By Bronze Age nation (Europe or Asia)",
      branch: "By Middle Ages branch (Western/Eastern Europe, Western/Eastern Asia)",
      last: "By industrial nation",
    },
    ages: {
      stone: "Stone Age",
      bronze: "Bronze Age",
      iron: "Iron Age",
      medieval: "Middle Ages",
      lateMedieval: "Late Middle Ages",
      industrial1: "Industrial I",
      industrial2: "Industrial II",
    },
  },
};

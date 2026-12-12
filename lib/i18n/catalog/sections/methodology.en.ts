/** Section `methodology.*` — /methodologie explanations of the match rating
 *  (S+ → E), percentiles, play-DNA axes, highlights, leaderboard, career XP
 *  and archive counters, plus the contextual « How is this calculated? »
 *  links (mission lane-methodologie, 11/12/2026). Every number below is
 *  copied from the code (lib/replay/rating.ts, components/replay-v2/rate.ts,
 *  app/players/_ranking/ratings.ts, lib/replay/xp.ts, lib/home-live.ts).
 *  English = reference. */
export const methodologyEn = {
  link: {
    how: "How is this calculated?",
    rating: "How is the rating calculated?",
    grades: "What do S+ to E mean?",
    dna: "How are the axes calculated?",
    exploits: "How are highlights chosen?",
    ladder: "How does the leaderboard work?",
    profile: "How are ratings and ranks calculated?",
  },
  footer: {
    title: "How does it work?",
    hint: "Ratings S+ to E, play DNA, army, points and XP: every formula explained.",
  },
  parts: {
    rating: "Ratings & letters",
    replay: "Replay statistics",
    ladder: "Leaderboard & career",
  },
  ui: {
    details: "Technical details",
  },
  toc: {
    title: "On this page",
    summary: "In short",
    rating: "Match rating 0–10",
    grades: "Letters S+ to E",
    dna: "Play DNA: the five axes",
    percentiles: "Percentiles: who you are compared with",
    metricGrades: "Letter per statistic",
    exploits: "Highlights",
    army: "Army value",
    ladder: "Leaderboard",
    xp: "Career XP and ranks",
    counters: "Archive counters",
    limits: "Missing data",
  },
  summary: {
    title: "In short",
    lead: "Three different things rank players on WS ATLAS — don't mix them up:",
    rating:
      "Match rating (0.0–10.0, letter S+ to E): how well you played ONE game, compared with the other players of that game and, when enough games exist, with every game of the same mode this season.",
    points:
      "Season points: the leaderboard order. They reward playing, winning and being MVP over the month.",
    xp: "Career XP and rank: accumulated over every harvested game, never reset, never goes down (Private 2nd Class → Marshal of France).",
  },
  rating: {
    title: "Match rating 0–10: the five steps",
    lead: "The rating is computed for every player of a game, from statistics read in the replay. Nothing is invented: a statistic missing from the replay is ignored, never counted as 0.",
    step1Title: "1. Nine statistics are measured",
    step1Body:
      "Resources gathered (food + wood + iron) · resources per minute · units produced · units killed · K/D = kills ÷ max(1, losses) · peak army value · buildings · researches · first age-up time (the only one where lower is better).",
    step2Title: "2. Each statistic becomes a percentile (0–100)",
    step2Body:
      "100 = best, 0 = worst. See “Percentiles” below for the reference group.",
    step3Title: "3. Percentiles are grouped into five axes",
    step3Body:
      "Each axis is a weighted average of its statistics (table “Play DNA” below). If a statistic is missing, the weights of the others are rescaled; if all are missing, the axis is left out.",
    step4Title: "4. Base score",
    step4Body:
      "Base = (80 % × average of the known axes + 20 % × impact) ÷ 10, rounded to 0.1. Impact = your share of your team's MVP score (the “Impact share” shown on the sheet, 0–100).",
    step5Title: "5. Dominance within the match",
    step5Body:
      "Averaging five axes pulls everyone towards 4–7, so your place in the game is mixed in: final rating = 60 % × base + 40 % × (rank of your base score in the game ÷ 10). Rank goes from 0 (last) to 100 (first), ties share the average rank. Rounded to 0.1, between 0 and 10.",
    exampleTitle: "Worked example",
    example1:
      "Axes 70 / 55 / 80 / 40 / 60 → average 61. Impact share 30 %. Base = (0.8 × 61 + 0.2 × 30) ÷ 10 = 5.48 → 5.5.",
    example2:
      "Best base score of a 10-player game (rank 100): 0.6 × 5.5 + 0.4 × 10 = 7.3 → letter A.",
    example3: "Same base, in the middle of the game (rank 50): 0.6 × 5.5 + 0.4 × 5 = 5.3 → letter B.",
    potm: "Player of the Match = highest final rating of the game (tie: higher impact share).",
    noRating: "No statistic measured ⇒ no rating (shown as “—”), never a made-up value.",
    stored:
      "Leaderboard and profiles use the rating stored when the game is harvested: it is computed with the same formula, but only within the match (no global benchmark), and its impact term is your rank by impact share in the game (0–100). The match sheet can also use global benchmarks — so the two ratings of the same game can differ slightly. Older games without detailed statistics get an estimated rating, marked as such.",
  },
  grades: {
    title: "Letters S+ to E",
    lead: "The letter is derived from the 0–10 rating (never stored separately). Seven letters, lower bound included:",
    colGrade: "Letter",
    colRange: "Rating",
    colShare: "Share observed",
    colMeaning: "In words",
    sPlus: "Outstanding — usually the best of the game",
    s: "Excellent",
    a: "Very good",
    b: "Above average",
    c: "Average to below",
    d: "Weak",
    e: "Very weak — usually the last of the game",
    calibration:
      "Thresholds calibrated on 290 players from 20 real big-team games (December 2026): the share column is what was observed there. The best player of a game usually ends S or S+, the last one E.",
  },
  dna: {
    title: "Play DNA: the five axes",
    lead: "The radar of the match sheet shows these five axes, each a percentile from 0 to 100. The grey shape is the average of the game.",
    colAxis: "Axis",
    colRecipe: "Statistics (weight)",
    economy: "Resources gathered (50 %) + resources per minute (50 %)",
    production: "Units produced (100 %)",
    combat: "Units killed (40 %) + K/D (35 %) + peak army value (25 %)",
    construction: "Buildings (100 %)",
    technology: "Researches (60 %) + first age-up speed (40 %)",
  },
  percentiles: {
    title: "Percentiles: who you are compared with",
    global:
      "Global reference: every published game of the same mode (big team = 3v3 and more, or solo/duo) and the same season (month). For each statistic we store its P10, P25, P50, P75, P90, P95 and P99; your value is placed between them by linear interpolation (below P10: proportional from 0 to 10; above P99: 100).",
    minN:
      "The global reference is only used when it holds at least 30 player-games and actually separates players (P99 > P10, median above 0 for counts). Otherwise the comparison stays within the match.",
    within:
      "Within the match: your rank among the players of the game who have this statistic — 0 = worst, 100 = best, ties at the average rank (e.g. 3rd of 9 ⇒ 75).",
    blend:
      "When both exist, the higher one is kept: a player who dominates their game is rewarded, and a strong player in a strong lobby is not punished.",
    saturated:
      "If a statistic gives 99+ (global) to every measured player of a game (at least 3), it does not separate anyone: that game falls back to the within-match comparison for it.",
  },
  metricGrades: {
    title: "Letter per statistic",
    lead: "Next to each statistic (badges such as “A P82”), the letter uses the same S+ → E scale, but from the percentile of that statistic:",
    colGrade: "Letter",
    colPercentile: "Percentile",
    colMeaning: "Meaning",
    sPlus: "top 3 %",
    s: "top 10 %",
    a: "top 25 %",
    b: "above the median",
    c: "below the median",
    d: "bottom quarter",
    e: "bottom 10 %",
    zero: "A value of 0 (no resource, no kill…) is always E.",
    within:
      "In the player comparator, when the comparison is within the match: S+ = 1st of the game with a clear lead (at least 25 % ahead of the 2nd), S = 1st; everyone else is capped at A and follows the thresholds above. E for rank only in games of 8 players or more (otherwise D at worst).",
  },
  exploits: {
    title: "Highlights",
    lead: "Up to three highlights per player, always “value + statistic + rank”. They are your three best statistics by percentile, not necessarily records.",
    rule1: "Candidates: the nine statistics, measured, non-zero (except age-up time), with at least 2 players to compare.",
    rule2: "Order: highest percentile first, then best rank in the game. No duplicates: kills and K/D, or total resources and resources per minute, never appear together.",
    rule3:
      "Rank shown: “Top X % of mode this season” with global reference (X = 100 − percentile, rounded, at least 1), otherwise “Best in the match” / “Fastest in the match” for the 1st, or “#N of M in the match”.",
  },
  army: {
    body: "“Peak army value” is the highest point of the game's own army-value curve (in game points, not a unit count — the replay has no living-unit counter). It weighs 25 % of the Combat axis. The population chart estimates unit counts from that same curve (see “Population curve”).",
  },
  ladder: {
    rating:
      "“Average rating” column: mean of the match ratings of your last 8 rated games of the season in that mode, with its letter. Trend (▲ ▼ ▬) from 4 rated games: recent half vs older half, “stable” within ±0.3.",
    top: "“Top X %” = your rank ÷ number of ranked players, rounded up (1st of 200 ⇒ top 1 %).",
  },
  xp: {
    title: "Career XP and ranks",
    formula:
      "Per game: XP = round(D × M × (10 + 40 if won + performance × (1 if won, 0.4 if lost) + 10 if MVP)). Performance (max 40) = place in your team by impact share (0–25) + combat (0–15: kills relative to the game average, capped at 2×, and kills ÷ (kills + losses)).",
    factors:
      "D = duration factor: 0 under 5 minutes, full value from 20 minutes. M = 0.5 in custom games. A full ranked game gives between 10 and 100 XP.",
    ranks:
      "22 French Army ranks: rank n+1 requires ⌈1,000 × 2.5ⁿ⁻¹⌉ career XP (1,000, 2,500, 6,250…). A rank never goes down.",
    more: "Full rank table and details",
  },
  counters: {
    title: "Archive counters (home page)",
    replays: "Replays harvested: published replays, all time (+ those added in the last 24 h).",
    players: "Players tracked this year: distinct nicknames seen in games since 1 January (UTC).",
    games: "Player-games analysed: one per player and per game.",
    hours: "Hours of combat: total duration of archived games ÷ 3,600, rounded.",
  },
  limits: {
    title: "Missing data",
    kills:
      "If nobody in a game killed or lost a single unit, the replay did not record combat: kills and K/D are “not measured” for everyone (not 0).",
    counts:
      "Same for units produced, buildings, peak army and researches: zero for every player of the game ⇒ not measured.",
  },
} as const;

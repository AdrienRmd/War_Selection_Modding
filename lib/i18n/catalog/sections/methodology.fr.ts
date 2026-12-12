/** Section `methodology.*` — français (cf. methodology.en.ts). */
import type { methodologyEn } from "./methodology.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const methodologyFr: Shape<typeof methodologyEn> = {
  link: {
    how: "Comment c’est calculé ?",
    rating: "Comment la note est-elle calculée ?",
    grades: "Que veulent dire S+ à E ?",
    dna: "Comment les axes sont-ils calculés ?",
    exploits: "Comment les exploits sont-ils choisis ?",
    ladder: "Comment fonctionne le classement ?",
    profile: "Comment notes et grades sont-ils calculés ?",
  },
  footer: {
    title: "Comment ça marche ?",
    hint: "Notes S+ à E, ADN de jeu, armée, points et XP : chaque formule expliquée.",
  },
  parts: {
    rating: "Notes et lettres",
    replay: "Statistiques du replay",
    ladder: "Classement et carrière",
  },
  ui: {
    details: "Détail technique",
  },
  toc: {
    title: "Sur cette page",
    summary: "En bref",
    rating: "Note de match 0–10",
    grades: "Lettres S+ à E",
    dna: "ADN de jeu : les cinq axes",
    percentiles: "Percentiles : à qui on vous compare",
    metricGrades: "Lettre par statistique",
    exploits: "Exploits",
    army: "Valeur d’armée",
    ladder: "Classement",
    xp: "XP de carrière et grades",
    counters: "Compteurs de l’archive",
    limits: "Données manquantes",
  },
  summary: {
    title: "En bref",
    lead: "Trois choses différentes classent les joueurs sur WS ATLAS — à ne pas confondre :",
    rating:
      "Note de match (0,0–10,0, lettre S+ à E) : la qualité de votre jeu sur UNE partie, comparée aux autres joueurs de cette partie et, quand assez de parties existent, à toutes les parties du même mode sur la saison.",
    points:
      "Points de saison : l’ordre du classement. Ils récompensent le fait de jouer, de gagner et d’être MVP au cours du mois.",
    xp: "XP de carrière et grade : cumulés sur toutes les parties récoltées, jamais remis à zéro, ne baissent jamais (Soldat de 2e classe → Maréchal de France).",
  },
  rating: {
    title: "Note de match 0–10 : les cinq étapes",
    lead: "La note est calculée pour chaque joueur d’une partie, à partir des statistiques lues dans le replay. Rien n’est inventé : une statistique absente du replay est ignorée, jamais comptée comme 0.",
    step1Title: "1. Neuf statistiques sont mesurées",
    step1Body:
      "Ressources récoltées (nourriture + bois + fer) · ressources par minute · unités produites · unités tuées · K/D = tués ÷ max(1, pertes) · pic de valeur d’armée · bâtiments · recherches · temps du premier passage d’âge (la seule où plus bas = mieux).",
    step2Title: "2. Chaque statistique devient un percentile (0–100)",
    step2Body: "100 = meilleur, 0 = pire. Voir « Percentiles » plus bas pour le groupe de référence.",
    step3Title: "3. Les percentiles sont regroupés en cinq axes",
    step3Body:
      "Chaque axe est une moyenne pondérée de ses statistiques (tableau « ADN de jeu » plus bas). Si une statistique manque, les poids des autres sont réajustés ; si toutes manquent, l’axe est écarté.",
    step4Title: "4. Note de base",
    step4Body:
      "Base = (80 % × moyenne des axes connus + 20 % × impact) ÷ 10, arrondie à 0,1. Impact = votre part du score MVP de votre équipe (la « Part d’impact » affichée sur la fiche, 0–100).",
    step5Title: "5. Domination dans la partie",
    step5Body:
      "Moyenner cinq axes tasse tout le monde vers 4–7 : on mêle donc votre place dans la partie. Note finale = 60 % × base + 40 % × (rang de votre note de base dans la partie ÷ 10). Le rang va de 0 (dernier) à 100 (premier), les égalités partagent le rang moyen. Arrondi à 0,1, entre 0 et 10.",
    exampleTitle: "Exemple chiffré",
    example1:
      "Axes 70 / 55 / 80 / 40 / 60 → moyenne 61. Part d’impact 30 %. Base = (0,8 × 61 + 0,2 × 30) ÷ 10 = 5,48 → 5,5.",
    example2:
      "Meilleure note de base d’une partie à 10 joueurs (rang 100) : 0,6 × 5,5 + 0,4 × 10 = 7,3 → lettre A.",
    example3: "Même base, au milieu de la partie (rang 50) : 0,6 × 5,5 + 0,4 × 5 = 5,3 → lettre B.",
    potm: "Player of the Match = meilleure note finale de la partie (égalité : plus grande part d’impact).",
    noRating: "Aucune statistique mesurée ⇒ pas de note (affiché « — »), jamais une valeur inventée.",
    stored:
      "Le classement et les profils utilisent la note enregistrée à la récolte de la partie : même formule, mais uniquement en comparaison intra-partie (sans référentiel global), et son terme d’impact est votre rang de part d’impact dans la partie (0–100). La fiche de match peut aussi utiliser le référentiel global — les deux notes d’une même partie peuvent donc légèrement différer. Les anciennes parties sans statistiques détaillées reçoivent une note estimée, signalée comme telle.",
  },
  grades: {
    title: "Lettres S+ à E",
    lead: "La lettre est dérivée de la note 0–10 (jamais stockée à part). Sept lettres, borne basse incluse :",
    colGrade: "Lettre",
    colRange: "Note",
    colShare: "Part observée",
    colMeaning: "En clair",
    sPlus: "Exceptionnel — en général le meilleur de la partie",
    s: "Excellent",
    a: "Très bon",
    b: "Au-dessus de la moyenne",
    c: "Moyen à un peu en dessous",
    d: "Faible",
    e: "Très faible — en général le dernier de la partie",
    calibration:
      "Seuils calibrés sur 290 joueurs de 20 vraies parties en grande équipe (décembre 2026) : la colonne « part » est ce qui y a été observé. Le meilleur joueur d’une partie finit en général S ou S+, le dernier E.",
  },
  dna: {
    title: "ADN de jeu : les cinq axes",
    lead: "Le radar de la fiche de match affiche ces cinq axes, chacun en percentile de 0 à 100. La forme grise est la moyenne de la partie.",
    colAxis: "Axe",
    colRecipe: "Statistiques (poids)",
    economy: "Ressources récoltées (50 %) + ressources par minute (50 %)",
    production: "Unités produites (100 %)",
    combat: "Unités tuées (40 %) + K/D (35 %) + pic de valeur d’armée (25 %)",
    construction: "Bâtiments (100 %)",
    technology: "Recherches (60 %) + rapidité du premier passage d’âge (40 %)",
  },
  percentiles: {
    title: "Percentiles : à qui on vous compare",
    global:
      "Référentiel global : toutes les parties publiées du même mode (grande équipe = 3v3 et plus, ou solo/duo) et de la même saison (mois). Pour chaque statistique on stocke P10, P25, P50, P75, P90, P95 et P99 ; votre valeur est placée entre eux par interpolation linéaire (sous P10 : proportionnel de 0 à 10 ; au-delà de P99 : 100).",
    minN:
      "Le référentiel global n’est utilisé que s’il compte au moins 30 parties-joueur et sépare vraiment les joueurs (P99 > P10, médiane au-dessus de 0 pour les comptages). Sinon la comparaison reste intra-partie.",
    within:
      "Intra-partie : votre rang parmi les joueurs de la partie qui ont cette statistique — 0 = pire, 100 = meilleur, égalités au rang moyen (ex. 3e sur 9 ⇒ 75).",
    blend:
      "Quand les deux existent, on garde le plus haut : un joueur qui domine sa partie est récompensé, et un bon joueur dans un lobby relevé n’est pas pénalisé.",
    saturated:
      "Si une statistique donne 99+ (global) à tous les joueurs mesurés d’une partie (au moins 3), elle ne départage personne : cette partie repasse en comparaison intra-partie pour elle.",
  },
  metricGrades: {
    title: "Lettre par statistique",
    lead: "À côté de chaque statistique (badges du type « A P82 »), la lettre suit la même échelle S+ → E, mais d’après le percentile de cette statistique :",
    colGrade: "Lettre",
    colPercentile: "Percentile",
    colMeaning: "Signification",
    sPlus: "top 3 %",
    s: "top 10 %",
    a: "top 25 %",
    b: "au-dessus de la médiane",
    c: "sous la médiane",
    d: "dernier quart",
    e: "10 % les plus bas",
    zero: "Une valeur nulle (aucune ressource, aucun kill…) vaut toujours E.",
    within:
      "Dans le comparateur de joueurs, quand la comparaison est intra-partie : S+ = 1er de la partie avec une avance franche (au moins 25 % devant le 2e), S = 1er ; tous les autres sont plafonnés à A et suivent les seuils ci-dessus. E au rang seulement dans les parties de 8 joueurs ou plus (sinon D au pire).",
  },
  exploits: {
    title: "Exploits",
    lead: "Jusqu’à trois exploits par joueur, toujours « valeur + statistique + rang ». Ce sont vos trois meilleures statistiques en percentile, pas forcément des records.",
    rule1: "Candidates : les neuf statistiques, mesurées, non nulles (sauf le temps de passage d’âge), avec au moins 2 joueurs à comparer.",
    rule2: "Ordre : percentile le plus haut d’abord, puis meilleur rang dans la partie. Pas de doublon : kills et K/D, ou ressources totales et ressources par minute, n’apparaissent jamais ensemble.",
    rule3:
      "Rang affiché : « Top X % des (mode) cette saison » avec référentiel global (X = 100 − percentile, arrondi, au moins 1), sinon « Le meilleur de la partie » / « Le plus rapide de la partie » pour le 1er, ou « Ne sur M dans la partie ».",
  },
  army: {
    body: "Le « pic de valeur d’armée » est le point le plus haut de la courbe de valeur d’armée du jeu lui-même (en points du jeu, pas un nombre d’unités — le replay n’a pas de compteur d’unités vivantes). Il pèse 25 % de l’axe Combat. Le graphique de population estime les effectifs à partir de cette même courbe (voir « Courbe de population »).",
  },
  ladder: {
    rating:
      "Colonne « Note moyenne » : moyenne des notes de match de vos 8 dernières parties notées de la saison dans ce mode, avec sa lettre. Tendance (▲ ▼ ▬) dès 4 parties notées : moitié récente contre moitié ancienne, « stable » à ±0,3.",
    top: "« Top X % » = votre rang ÷ nombre de joueurs classés, arrondi au supérieur (1er sur 200 ⇒ top 1 %).",
  },
  xp: {
    title: "XP de carrière et grades",
    formula:
      "Par partie : XP = arrondi(D × M × (10 + 40 si victoire + performance × (1 si victoire, 0,4 si défaite) + 10 si MVP)). Performance (max 40) = place dans votre équipe selon la part d’impact (0–25) + combat (0–15 : kills rapportés à la moyenne de la partie, plafonnés à 2×, et kills ÷ (kills + pertes)).",
    factors:
      "D = facteur de durée : 0 sous 5 minutes, pleine valeur dès 20 minutes. M = 0,5 en partie personnalisée. Une partie classée complète rapporte entre 10 et 100 XP.",
    ranks:
      "22 grades de l’armée française : le grade n+1 demande ⌈1 000 × 2,5ⁿ⁻¹⌉ XP de carrière (1 000, 2 500, 6 250…). Un grade ne baisse jamais.",
    more: "Tableau complet des grades et détails",
  },
  counters: {
    title: "Compteurs de l’archive (accueil)",
    replays: "Replays récoltés : replays publiés depuis le début (+ ceux ajoutés ces dernières 24 h).",
    players: "Joueurs suivis cette année : pseudos distincts vus en partie depuis le 1er janvier (UTC).",
    games: "Parties joueur analysées : une par joueur et par partie.",
    hours: "Heures de combat : durée totale des parties archivées ÷ 3 600, arrondie.",
  },
  limits: {
    title: "Données manquantes",
    kills:
      "Si personne dans une partie n’a tué ni perdu une seule unité, le replay n’a pas enregistré les combats : kills et K/D sont « non mesurés » pour tous (pas 0).",
    counts:
      "Idem pour unités produites, bâtiments, pic d’armée et recherches : zéro pour tous les joueurs de la partie ⇒ non mesuré.",
  },
};

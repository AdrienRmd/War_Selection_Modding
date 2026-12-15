# Calibrage v2 — rules 2 (T5, MESURE — pas une gate)

- Protocole GELÉ (commit 909debc) : 160 duels, split 50/50, hash 2960117a…
- Split mesuré ici : **calibration** (80 duels) ; proba sur 32 seeds par duel (draws = 0,5) ; Brier = moyenne (P − 1)².
- Baselines binaires (documenté) : puissance brute (Σ count·dps·hp) et Elo (mmr le plus élevé).

## Verdict global

| Modèle | Brier ↓ | Précision (P ≥ 0,5) ↑ |
|---|---|---|
| **Moteur v2** | **0.383** | **61.3 %** |
| Puissance brute (dps×hp) | 0.362 | 63.7 % |
| Elo seul (n = 71) | 0.391 | 64.8 % |

Lecture : le moteur ne bat pas la baseline puissance brute et bat l'Elo seul.

## Stratification

### Par âge du duel (dernier âge produit)

| Âge | Duels | P moyenne gagnant observé |
|---|---|---|
| 2 | 15 | 100.0 % |
| 3 | 25 | 56.3 % |
| 4 | 3 | 66.7 % |
| 5 | 37 | 48.6 % |

### Par archétype du gagnant observé

| Archétype | Duels | P moyenne |
|---|---|---|
| cavalry | 2 | 100.0 % |
| melee | 21 | 81.0 % |
| mixed | 8 | 75.0 % |
| ranged | 42 | 50.1 % |
| siege | 7 | 43.1 % |

## Biais de causalité (documenté — pourquoi la fidélité n'est pas une gate)

- Les compositions sont celles de la FIN de partie : l'armée du gagnant est souvent une CONSÉQUENCE de la victoire (avance éco/tech, adversaire déjà affaibli), pas sa cause.
- Mesure : ratio de coût supply (gagnant/perdant) — médiane **1.30** ; le gagnant observé a une armée STRICTEMENT plus chère dans 52/80 duels, moins chère dans 27.
- Le moteur ramène les deux camps au même budget duel (max des deux) : il EFFACE donc une partie de ce qui a fait gagner — l'écart mesuré mélange défauts du moteur ET biais des données.
- L'issue réelle dépend aussi du niveau des joueurs (micro, timing) que le moteur ne modélise pas — l'Elo seul explique une part mesurable ci-dessus.

## Détail (20 premiers duels du split)

| # | Code | Âge | Arch. gagnant | P moteur | Brute | Elo |
|---|---|---|---|---|---|---|
| 1 | 04B8pXw4Wt3 | 5 | melee | 1.00 | ✓ | ✗ |
| 2 | 0CSaVJP5KN5 | 5 | ranged | 0.00 | ✗ | ✗ |
| 3 | 0SSA7tW7i3k | 3 | melee | 1.00 | ✓ | = |
| 4 | 0a7CP8R8Uw2 | 5 | ranged | 1.00 | ✓ | ✓ |
| 5 | 0cL40GCwqWl | 3 | siege | 0.00 | ✓ | ✓ |
| 6 | 0veulQc7LG5 | 5 | siege | 1.00 | ✓ | — |
| 7 | 15p7zidiJAb | 5 | ranged | 0.00 | ✗ | ✗ |
| 8 | 1MEiUu1071l | 3 | ranged | 0.00 | ✗ | ✓ |
| 9 | 1WQGtocESN6 | 3 | melee | 0.00 | ✗ | ✓ |
| 10 | 1YsRop8OL2c | 5 | ranged | 0.00 | ✗ | ✓ |
| 11 | 1dePCCL8er6 | 3 | ranged | 1.00 | ✓ | ✓ |
| 12 | 1jqBZwMMzdk | 5 | mixed | 1.00 | ✓ | ✓ |
| 13 | 1xjX9t226z1 | 5 | mixed | 1.00 | ✓ | — |
| 14 | 22VibguKeMc | 5 | ranged | 1.00 | ✓ | ✗ |
| 15 | 27wL7yor45e | 3 | melee | 0.00 | ✗ | ✓ |
| 16 | 2H8sgWuyoKb | 5 | siege | 0.00 | ✓ | ✗ |
| 17 | 2htJj1w0tOg | 2 | melee | 1.00 | ✓ | ✗ |
| 18 | 2k4hBONBjFk | 2 | melee | 1.00 | ✓ | ✓ |
| 19 | 2yAvFEmYNl6 | 3 | ranged | 0.00 | ✓ | ✓ |
| 20 | 303jwwVJ7uj | 5 | ranged | 0.00 | ✗ | ✓ |

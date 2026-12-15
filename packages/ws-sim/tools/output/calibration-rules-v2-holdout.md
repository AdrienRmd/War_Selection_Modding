# Calibrage v2 — rules 2 (T5, MESURE — pas une gate)

- Protocole GELÉ (commit 909debc) : 160 duels, split 50/50, hash 2960117a…
- Split mesuré ici : **holdout** (80 duels) ; proba sur 32 seeds par duel (draws = 0,5) ; Brier = moyenne (P − 1)².
- Baselines binaires (documenté) : puissance brute (Σ count·dps·hp) et Elo (mmr le plus élevé).

## Verdict global

| Modèle | Brier ↓ | Précision (P ≥ 0,5) ↑ |
|---|---|---|
| **Moteur v2** | **0.330** | **66.3 %** |
| Puissance brute (dps×hp) | 0.350 | 65.0 % |
| Elo seul (n = 68) | 0.349 | 66.2 % |

Lecture : le moteur BAT la baseline puissance brute et bat l'Elo seul.

## Stratification

### Par âge du duel (dernier âge produit)

| Âge | Duels | P moyenne gagnant observé |
|---|---|---|
| 2 | 10 | 90.0 % |
| 3 | 29 | 69.0 % |
| 4 | 4 | 75.0 % |
| 5 | 37 | 57.3 % |

### Par archétype du gagnant observé

| Archétype | Duels | P moyenne |
|---|---|---|
| cavalry | 5 | 80.0 % |
| melee | 23 | 78.3 % |
| mixed | 8 | 75.0 % |
| ranged | 38 | 59.0 % |
| siege | 6 | 46.9 % |

## Biais de causalité (documenté — pourquoi la fidélité n'est pas une gate)

- Les compositions sont celles de la FIN de partie : l'armée du gagnant est souvent une CONSÉQUENCE de la victoire (avance éco/tech, adversaire déjà affaibli), pas sa cause.
- Mesure : ratio de coût supply (gagnant/perdant) — médiane **1.24** ; le gagnant observé a une armée STRICTEMENT plus chère dans 49/80 duels, moins chère dans 30.
- Le moteur ramène les deux camps au même budget duel (max des deux) : il EFFACE donc une partie de ce qui a fait gagner — l'écart mesuré mélange défauts du moteur ET biais des données.
- L'issue réelle dépend aussi du niveau des joueurs (micro, timing) que le moteur ne modélise pas — l'Elo seul explique une part mesurable ci-dessus.

## Détail (20 premiers duels du split)

| # | Code | Âge | Arch. gagnant | P moteur | Brute | Elo |
|---|---|---|---|---|---|---|
| 1 | 07XIbNMIbsc | 4 | melee | 1.00 | ✓ | ✓ |
| 2 | 0GQ8s5zvnma | 3 | melee | 1.00 | ✓ | ✓ |
| 3 | 0Xr07AjFT4h | 3 | mixed | 0.00 | ✗ | ✓ |
| 4 | 0bRzMNk1fI2 | 5 | ranged | 0.00 | ✗ | — |
| 5 | 0hrQlgrCscc | 5 | ranged | 1.00 | ✓ | ✓ |
| 6 | 12VsnczBqZk | 5 | ranged | 1.00 | ✓ | = |
| 7 | 1Fnan1Teje0 | 2 | melee | 1.00 | ✓ | = |
| 8 | 1MtjFRcREA1 | 2 | melee | 1.00 | ✗ | ✓ |
| 9 | 1XRuaPE3ME3 | 3 | melee | 1.00 | ✗ | ✗ |
| 10 | 1adwN27CJV5 | 2 | cavalry | 1.00 | ✓ | ✓ |
| 11 | 1gffFI8Z4Hj | 3 | melee | 1.00 | ✓ | — |
| 12 | 1nqdl9av1Qi | 5 | ranged | 1.00 | ✓ | ✗ |
| 13 | 1y0GQm3yLq5 | 3 | ranged | 1.00 | ✓ | ✓ |
| 14 | 24jWY1Aeekc | 5 | ranged | 1.00 | ✓ | ✓ |
| 15 | 2DMLu5v8eud | 2 | melee | 1.00 | ✓ | ✓ |
| 16 | 2WWr7ZVRd24 | 3 | melee | 1.00 | ✓ | ✓ |
| 17 | 2jkkSRp93Ke | 5 | ranged | 0.00 | ✗ | ✗ |
| 18 | 2sCdnlgezTh | 5 | ranged | 1.00 | ✗ | ✓ |
| 19 | 301Ud8u8Dbj | 5 | cavalry | 1.00 | ✓ | ✗ |
| 20 | 355kZlFtvBf | 2 | mixed | 1.00 | ✗ | ✗ |

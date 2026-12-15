# Calibrage moteur v0 — rules v1 (T5)

- Source : télémétrie locale replay_player_games (duels solo classé, 2 joueurs, 10 cas).
- Méthode : composition de combat du dernier âge produit, roster ws-sim, budget = max supply des deux armées, seed = fnv1a32(code).
- Le moteur v0 est une abstraction assumée : l'écart mesuré est le livrable.

| # | Match | Gagnant observé (compo) | Perdant (compo) | Âge | Prédiction moteur | Verdict |
|---|---|---|---|---|---|---|
| 1 | zcBxsPock2k | Deredak (M×34 M×20 R×20 M×20 M×17) | WarChampion (R×88 M×46 R×16) | 0/0 | WarChampion | ✗ |
| 2 | y5hPIzNRBBf | Abu__Waseem (M×66) | Penta (M×23 M×9 M×5) | 0/0 | Abu__Waseem | ✓ |
| 3 | vlVZgYhYCPk | 1nkognit0 (M×72 M×68 M×52 R×38 R×30 R×27) | StoneSlinger (R×58 R×25 R×18 M×16) | 0/0 | 1nkognit0 | ✓ |
| 4 | uHSc5PWhzr4 | Deredak (C×25 C×13) | xxxx (M×73 R×5 M×4) | 0/0 | xxxx | ✗ |
| 5 | s6vODxqqrA9 | Abu__Waseem (M×42) | 3608535795 (R×5) | 0/0 | Abu__Waseem | ✓ |
| 6 | lHihEXos9Yg | Crystalize (R×91 M×60 R×48 M×42) | chief (M×127 C×30 S×1) | 0/0 | chief | ✗ |
| 7 | iTqlq9HD3Aa | welf (R×36 R×20 M×15) | 890 (R×43 M×21) | 0/0 | welf | ✓ |
| 8 | hsCOFA7htv9 | Noob Brasileiro (R×42 S×18) | Aboba Fletcher (R×28 M×25 M×20 R×15) | 2/0 | Noob Brasileiro | ✓ |
| 9 | dUayxBA5UEe | 蓝萌萌 (M×48 R×27 R×22) | TimeChieftain (M×40 M×25) | 0/0 | 蓝萌萌 | ✓ |
| 10 | d57baWzwfH1 | intp-oh (R×19) | REGENT (M×21) | 0/0 | intp-oh | ✓ |

## Verdict

- **7/10 prédictions dans la bonne direction (70 %)** — seuil gate R1 : ≥ 8/10.

## Détail des duels

- **zcBxsPock2k** : moteur B en 10 rounds (pertes 47/111) — observé : Deredak gagnant. Armée gagnante observée : WarSelection/3/ae/asigaru×34, WarSelection/2/a/lance_knight_heavy×20, WarSelection/3/ae/arquebusier×20, WarSelection/3/ae/samurai×20, WarSelection/2/a/lance_knight×17 ; perdante : WarSelection/2/e/archer×88, WarSelection/3/ew/pikeman×46, WarSelection/3/ew/longbow×16.
- **y5hPIzNRBBf** : moteur A en 13 rounds (pertes 37/28) — observé : Abu__Waseem gagnant. Armée gagnante observée : WarSelection/2/a/lance_knight×66 ; perdante : WarSelection/2/a/lance_knight×23, WarSelection/2/a/lance_knight_heavy×9, WarSelection/1/warrior×5.
- **vlVZgYhYCPk** : moteur A en 6 rounds (pertes 117/87) — observé : 1nkognit0 gagnant. Armée gagnante observée : WarSelection/3/aw/janissary×72, WarSelection/2/a/lance_knight×68, WarSelection/2/a/lance_knight_heavy×52, WarSelection/3/aw/sarbaz×38, WarSelection/3/aw/basibozuk×30, WarSelection/2/a/archer_light×27 ; perdante : WarSelection/2/e/archer×58, WarSelection/3/ew/longbow×25, WarSelection/3/ew/musketeer×18, WarSelection/1/warrior×16.
- **uHSc5PWhzr4** : moteur B en 7 rounds (pertes 5/38) — observé : Deredak gagnant. Armée gagnante observée : WarSelection/2/a/horseman×25, WarSelection/3/aw/sipah×13 ; perdante : WarSelection/2/e/lance_knight×73, WarSelection/3/ew/longbow×5, WarSelection/3/ew/pikeman×4.
- **s6vODxqqrA9** : moteur A en 3 rounds (pertes 5/1) — observé : Abu__Waseem gagnant. Armée gagnante observée : WarSelection/2/a/lance_knight×42 ; perdante : WarSelection/1/slinger×5.
- **lHihEXos9Yg** : moteur B en 11 rounds (pertes 42/241) — observé : Crystalize gagnant. Armée gagnante observée : WarSelection/3/ae/chokonu×91, WarSelection/2/a/lance_knight×60, WarSelection/3/ae/bowman×48, WarSelection/2/a/lance_knight_heavy×42 ; perdante : WarSelection/2/e/legioneer×127, WarSelection/2/e/horseman×30, WarSelection/3/ee/ram×1.
- **iTqlq9HD3Aa** : moteur A en 62 rounds (pertes 64/62) — observé : welf gagnant. Armée gagnante observée : WarSelection/3/aw/sarbaz×36, WarSelection/2/a/archer_light×20, WarSelection/3/aw/elephant×15 ; perdante : WarSelection/2/e/archer×43, WarSelection/3/ew/pikeman×21.
- **hsCOFA7htv9** : moteur A en 9 rounds (pertes 88/41) — observé : Noob Brasileiro gagnant. Armée gagnante observée : WarSelection/5/gb/machinegunner×42, WarSelection/5/cannon×18 ; perdante : WarSelection/3/ew/grenadier×28, WarSelection/2/e/lance_knight×25, WarSelection/3/ew/halberdier×20, WarSelection/3/ew/longbow×15.
- **dUayxBA5UEe** : moteur A en 16 rounds (pertes 65/72) — observé : 蓝萌萌 gagnant. Armée gagnante observée : WarSelection/2/e/lance_knight×48, WarSelection/3/ee/crossbow×27, WarSelection/2/e/archer×22 ; perdante : WarSelection/2/e/lance_knight×40, WarSelection/2/e/legioneer×25.
- **d57baWzwfH1** : moteur A en 10 rounds (pertes 21/10) — observé : intp-oh gagnant. Armée gagnante observée : WarSelection/1/slinger×19 ; perdante : WarSelection/1/warrior×21.

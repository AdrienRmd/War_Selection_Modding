# Équilibrage Battle Lab — rules v1

- Matchs : 2000 (seed 20261215, budget supply 100, pool âges 2-3 : 70 unités)
- Égalités : 23 — rounds moyens : 17.0
- Généré : 2026-12-15T15:56:23.880Z (npx tsx tools/balance.ts)

## Matrice de contres par classe (lignes = classe dominante de A, victoire de A)

| A \ B | melee | ranged | siege | cavalry |
|---|---|---|---|---|
| **melee** | 53 % (304) | 61 % (199) | 41 % (88) | 62 % (200) |
| **ranged** | 37 % (217) | 59 % (111) | 38 % (40) | 43 % (120) |
| **siege** | 61 % (94) | 64 % (50) | 50 % (18) | 78 % (49) |
| **cavalry** | 28 % (194) | 52 % (120) | 27 % (51) | 51 % (122) |

## Taux de victoire par classe (armée dont c'est la classe dominante)

| Classe | Victoires | Matchs | Taux |
|---|---|---|---|
| melee | 899 | 1600 | 56 % |
| ranged | 410 | 968 | 42 % |
| siege | 259 | 408 | 63 % |
| cavalry | 409 | 978 | 42 % |

## Unités les plus présentes dans les armées gagnantes (≥ 30 apparitions)

| Unité | Classe | Âge | Taux de victoire | Apparitions |
|---|---|---|---|---|
| WarSelection/3/ew/landsknecht | melee | 3 | 78 % | 152 |
| WarSelection/3/ew/knight | cavalry | 3 | 76 % | 129 |
| WarSelection/3/ee/landsknecht | melee | 3 | 72 % | 149 |
| WarSelection/3/ew/morgenstern | melee | 3 | 71 % | 157 |
| WarSelection/3/ae/asigaru-yari | melee | 3 | 68 % | 144 |
| WarSelection/3/aw/ballista | siege | 3 | 67 % | 123 |
| WarSelection/2/e/legioneer | melee | 2 | 66 % | 127 |
| WarSelection/3/ee/husaria | cavalry | 3 | 66 % | 148 |
| WarSelection/3/aw/cannon/elevation | siege | 3 | 65 % | 136 |
| WarSelection/3/ew/cannon/elevation | siege | 3 | 64 % | 143 |
| WarSelection/3/ew/pikeman | melee | 3 | 64 % | 128 |
| WarSelection/3/ee/catapult | siege | 3 | 62 % | 133 |
| WarSelection/3/ee/knight | cavalry | 3 | 61 % | 148 |
| WarSelection/3/ee/halberdier | melee | 3 | 60 % | 129 |
| WarSelection/3/ew/cuirassier | cavalry | 3 | 60 % | 129 |

## Lecture / déséquilibres à surveiller

- Un taux hors [35 %, 65 %] sur une paire ≥ 50 matchs = déséquilibre à justifier (T6).
- Ce rapport est un artefact de bump : régénérer à chaque changement de règles.

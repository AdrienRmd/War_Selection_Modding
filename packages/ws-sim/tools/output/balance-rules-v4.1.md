# Équilibrage v4 + GATES R1 — rules 4.1

- Panel : 8 archétypes/âge (unité médiane par classe, budget supply 100), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG 20261215 + âge.
- Duels : chaque paire, 32 seeds (alternance des sens). v3 mesurée sur le MÊME panel pour comparaison.
- **Holdout réel NON mesuré** : consommé par la mesure finale v3 (rapport 20261216-0700) — tout réglage v4 sur ce panel synthétique uniquement.
- **Gate 1 (figée) : aucune compo > 60 % de victoire contre le reste du panel de son âge.**
- **Gate 2 (figée) : ≥ 1 cycle complet par âge (winrates directionnels > 50 %).**

## Règles v4 figées (RULES_V4)

| Constante | Valeur |
|---|---|
| version | 4.1 |
| ROUND_SECONDS | 2 |
| MAX_ROUNDS | 200 |
| CONTACT_BAND | 17000 |
| OPENING_MARGIN | 10000 |
| MARCH_PCT | 15 |
| FIELD_DEPTH | 100000 |
| KITE_STEP_PCT | 100 |
| KITE_ACC_PCT | 60 |
| OPT_PCT | 50 |
| P_MAX_RANGED | 900 |
| P_EDGE_RANGED | 300 |
| P_MAX_SIEGE | 650 |
| P_EDGE_SIEGE | 450 |
| REL_PCT | 85 |
| EVADE_K | 2 |
| SIZE_K | 6 |
| P_FLOOR | 50 |
| P_CAP | 950 |
| SIEGE_MIN_RANGE_PCT | 20 |
| SHOOTER_MELEE_PCT | 40 |
| SIEGE_MELEE_PCT | 10 |
| SHOCK_SPEED_REF | 50000 |
| SHOCK_VS_MELEE_PCT | 50 |
| FRONT_LIMIT | 12 |
| MARCH_SHIELD_PCT | 65 |
| DISPERSION_MIN | 850 |
| DISPERSION_MAX | 1150 |
| ARMOR_FLOOR_PCT | 10 |
| CAVALRY_TAG | 25 |
| STRONG_COUNTER_RATIO | 2 |

## Âge 1 — panel de 3 compositions

- age1-melee-pure : 1/maceman×100
- age1-ranged-pure : 1/slinger×100
- age1-melee+ranged : 1/maceman×50, 1/slinger×50
- doublons retirés : melee+cavalry (= melee-pure), ranged+cavalry (= ranged-pure), melee+siege (= melee-pure)

| Composition | v4 vs panel | v3 vs panel (même panel) |
|---|---|---|
| age1-melee-pure | 50.0 % | 50.0 % |
| age1-ranged-pure | 0.0 % | 50.0 % |
| age1-melee+ranged | 100.0 % | 50.0 % |

Matrice directionnelle v4 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | melee+ranged |
|---|---|---|---|
| melee-pure | — | 100 | 0 |
| ranged-pure | 0 | — | 0 |
| melee+ranged | 100 | 100 | — |

**Gate 1 (âge 1) : FAIL** — max age1-melee+ranged à 100.0 % (v3 même panel : PASS, max 50.0 %).

**Gate 2 (âge 1) : FAIL** — aucun cycle complet (v3 même panel : PASS).

## Âge 2 — panel de 6 compositions

- age2-melee-pure : 2/e/lance_knight×100
- age2-ranged-pure : 2/a/archer_light×100
- age2-cavalry-pure : 2/a/mounted_archer×50
- age2-melee+ranged : 2/e/lance_knight×50, 2/a/archer_light×50
- age2-melee+cavalry : 2/e/lance_knight×50, 2/a/mounted_archer×25
- age2-ranged+cavalry : 2/a/archer_light×50, 2/a/mounted_archer×25
- doublons retirés : melee+siege (= melee-pure)

| Composition | v4 vs panel | v3 vs panel (même panel) |
|---|---|---|
| age2-melee-pure | 60.0 % | 40.0 % |
| age2-ranged-pure | 0.0 % | 20.0 % |
| age2-cavalry-pure | 41.3 % | 80.0 % |
| age2-melee+ranged | 80.0 % | 60.0 % |
| age2-melee+cavalry | 98.8 % | 60.0 % |
| age2-ranged+cavalry | 20.0 % | 40.0 % |

Matrice directionnelle v4 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | melee+ranged | melee+cavalry | ranged+cavalry |
|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 100 | 0 | 0 | 100 |
| ranged-pure | 0 | — | 0 | 0 | 0 | 0 |
| cavalry-pure | 0 | 100 | — | 0 | 6 | 100 |
| melee+ranged | 100 | 100 | 100 | — | 0 | 100 |
| melee+cavalry | 100 | 100 | 94 | 100 | — | 100 |
| ranged+cavalry | 0 | 100 | 0 | 0 | 0 | — |

**Gate 1 (âge 2) : FAIL** — max age2-melee+cavalry à 98.8 % (v3 même panel : FAIL, max 80.0 %).

**Gate 2 (âge 2) : FAIL** — aucun cycle complet (v3 même panel : PASS).

## Âge 3 — panel de 8 compositions

- age3-melee-pure : 3/aw/janissary×100
- age3-ranged-pure : 3/aw/sarbaz×100
- age3-cavalry-pure : 3/ee/cuirassier×50
- age3-siege-pure : 3/ee/cannon/elevation×33
- age3-melee+ranged : 3/aw/janissary×50, 3/aw/sarbaz×50
- age3-melee+cavalry : 3/aw/janissary×50, 3/ee/cuirassier×25
- age3-ranged+cavalry : 3/aw/sarbaz×50, 3/ee/cuirassier×25
- age3-melee+siege : 3/aw/janissary×50, 3/ee/cannon/elevation×16

| Composition | v4 vs panel | v3 vs panel (même panel) |
|---|---|---|
| age3-melee-pure | 21.4 % | 42.9 % |
| age3-ranged-pure | 0.0 % | 0.0 % |
| age3-cavalry-pure | 71.4 % | 71.4 % |
| age3-siege-pure | 46.9 % | 69.6 % |
| age3-melee+ranged | 28.6 % | 14.3 % |
| age3-melee+cavalry | 81.3 % | 77.2 % |
| age3-ranged+cavalry | 85.7 % | 43.8 % |
| age3-melee+siege | 64.7 % | 51.3 % |

Matrice directionnelle v4 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 0 | 50 | 0 | 0 | 0 | 0 |
| ranged-pure | 0 | — | 0 | 0 | 0 | 0 | 0 | 0 |
| cavalry-pure | 100 | 100 | — | 100 | 100 | 0 | 0 | 100 |
| siege-pure | 50 | 100 | 0 | — | 100 | 0 | 0 | 78 |
| melee+ranged | 100 | 100 | 0 | 0 | — | 0 | 0 | 0 |
| melee+cavalry | 100 | 100 | 100 | 100 | 100 | — | 0 | 69 |
| ranged+cavalry | 100 | 100 | 100 | 100 | 100 | 100 | — | 0 |
| melee+siege | 100 | 100 | 0 | 22 | 100 | 31 | 100 | — |

**Gate 1 (âge 3) : FAIL** — max age3-ranged+cavalry à 85.7 % (v3 même panel : FAIL, max 77.2 %).

**Gate 2 (âge 3) : PASS** — cycle cavalry-pure → melee+siege → ranged+cavalry → cavalry-pure (v3 même panel : PASS).

## Âge 4 — panel de 8 compositions

- age4-melee-pure : 4/chn/soldier×100
- age4-ranged-pure : 4/gb/tank_mark×12
- age4-cavalry-pure : 4/pl/horseman×50
- age4-siege-pure : 4/it/howitzer×11
- age4-melee+ranged : 4/chn/soldier×50, 4/gb/tank_mark×6
- age4-melee+cavalry : 4/chn/soldier×50, 4/pl/horseman×25
- age4-ranged+cavalry : 4/gb/tank_mark×6, 4/pl/horseman×26
- age4-melee+siege : 4/chn/soldier×50, 4/it/howitzer×5

| Composition | v4 vs panel | v3 vs panel (même panel) |
|---|---|---|
| age4-melee-pure | 98.2 % | 56.3 % |
| age4-ranged-pure | 28.6 % | 29.5 % |
| age4-cavalry-pure | 30.8 % | 38.4 % |
| age4-siege-pure | 42.9 % | 42.9 % |
| age4-melee+ranged | 54.5 % | 43.8 % |
| age4-melee+cavalry | 71.4 % | 15.6 % |
| age4-ranged+cavalry | 42.9 % | 57.1 % |
| age4-melee+siege | 29.0 % | 53.6 % |

Matrice directionnelle v4 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 100 | 100 | 100 | 97 | 100 | 91 |
| ranged-pure | 0 | — | 100 | 0 | 0 | 0 | 100 | 0 |
| cavalry-pure | 0 | 0 | — | 100 | 13 | 3 | 0 | 100 |
| siege-pure | 0 | 100 | 0 | — | 100 | 0 | 0 | 100 |
| melee+ranged | 0 | 100 | 84 | 0 | — | 100 | 97 | 0 |
| melee+cavalry | 3 | 100 | 97 | 100 | 0 | — | 100 | 100 |
| ranged+cavalry | 0 | 0 | 100 | 100 | 0 | 0 | — | 100 |
| melee+siege | 9 | 100 | 0 | 0 | 94 | 0 | 0 | — |

**Gate 1 (âge 4) : FAIL** — max age4-melee-pure à 98.2 % (v3 même panel : PASS, max 57.1 %).

**Gate 2 (âge 4) : PASS** — cycle ranged-pure → cavalry-pure → siege-pure → ranged-pure (v3 même panel : PASS).

## Âge 5 — panel de 4 compositions

- age5-ranged-pure : 5/plu/soldier×100
- age5-cavalry-pure : 5/cavalryman×50
- age5-siege-pure : 5/faustpatrone×50
- age5-ranged+cavalry : 5/plu/soldier×50, 5/cavalryman×25
- doublons retirés : melee+ranged (= ranged-pure), melee+cavalry (= cavalry-pure), melee+siege (= siege-pure)

| Composition | v4 vs panel | v3 vs panel (même panel) |
|---|---|---|
| age5-ranged-pure | 0.0 % | 0.0 % |
| age5-cavalry-pure | 100.0 % | 100.0 % |
| age5-siege-pure | 33.3 % | 33.3 % |
| age5-ranged+cavalry | 66.7 % | 66.7 % |

Matrice directionnelle v4 (ligne bat colonne, % des seeds) :

| | ranged-pure | cavalry-pure | siege-pure | ranged+cavalry |
|---|---|---|---|---|
| ranged-pure | — | 0 | 0 | 0 |
| cavalry-pure | 100 | — | 100 | 100 |
| siege-pure | 100 | 0 | — | 0 |
| ranged+cavalry | 100 | 0 | 100 | — |

**Gate 1 (âge 5) : FAIL** — max age5-cavalry-pure à 100.0 % (v3 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 5) : FAIL** — aucun cycle complet (v3 même panel : FAIL).

## Verdict global des gates R1 (figées d'avance)

| Âge | Compos | v4 Gate 1 (max) | v4 Gate 2 | v3 Gate 1 (max) | v3 Gate 2 |
|---|---|---|---|---|---|
| 1 | 3 | FAIL (100.0 %) | FAIL | PASS (50.0 %) | PASS |
| 2 | 6 | FAIL (98.8 %) | FAIL | FAIL (80.0 %) | PASS |
| 3 | 8 | FAIL (85.7 %) | PASS | FAIL (77.2 %) | PASS |
| 4 | 8 | FAIL (98.2 %) | PASS | PASS (57.1 %) | PASS |
| 5 | 4 | FAIL (100.0 %) | FAIL | FAIL (100.0 %) | FAIL |

- **Gate 1 v4 : FAIL**
- **Gate 2 v4 : FAIL**

## Leviers testés (variantes, même panel)

| Variante | Résultat (P/F = gate 1 et max %, +c/−c = cycle) |
|---|---|
| référence RULES_V4 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F99(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F98(melee-pure)+c a5 F100(cavalry-pure)-c |
| KITE_ACC_PCT 40 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F99(melee-pure)+c a5 F100(cavalry-pure)-c |
| KITE_ACC_PCT 80 | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F84(melee+cavalry)+c a3 F86(ranged+cavalry)+c a4 F98(melee-pure)+c a5 F100(cavalry-pure)-c |
| KITE_STEP_PCT 50 | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F98(melee+cavalry)+c a3 F86(ranged+cavalry)+c a4 F98(melee-pure)+c a5 F100(cavalry-pure)-c |
| KITE_STEP_PCT 75 (v3) | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F98(melee-pure)+c a5 F100(cavalry-pure)-c |
| FIELD_DEPTH 400 (v3) | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(cavalry-pure)-c a3 F86(ranged+cavalry)+c a4 F71(cavalry-pure)+c a5 F100(cavalry-pure)-c |
| FIELD_DEPTH 200 | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F80(melee+cavalry)+c a3 F86(ranged+cavalry)+c a4 F91(melee-pure)+c a5 F100(cavalry-pure)-c |
| FIELD_DEPTH 50 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F99(melee-pure)+c a5 F100(cavalry-pure)-c |
| REL_PCT 70 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F95(melee-pure)+c a5 F100(cavalry-pure)-c |
| EVADE_K 1 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F98(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F99(melee-pure)+c a5 F100(cavalry-pure)-c |
| MARCH_PCT 20 | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+cavalry)-c a3 F100(melee+cavalry)+c a4 F100(melee-pure)+c a5 F100(ranged+cavalry)-c |
| v4 (FRONT 8, sans bouclier) | G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c |
| FRONT_LIMIT 12 seul | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F85(ranged+cavalry)+c a4 F65(melee-pure)+c a5 F100(cavalry-pure)-c |
| bouclier 65 seul (FRONT 8) | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F99(melee+cavalry)-c a3 F86(ranged+cavalry)+c a4 F91(melee-pure)+c a5 F100(cavalry-pure)-c |

Note de faisabilité (inchangée) : avec 4 compos et des issues quasi déterministes, la gate 1 de l'âge 5 est arithmétiquement hors d'atteinte (≥ 1 compo à 2/3).

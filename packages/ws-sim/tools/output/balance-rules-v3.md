# Équilibrage v3 + GATES R1 — rules 3

- Panel : 8 archétypes/âge (unité médiane par classe, budget supply 100), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG 20261215 + âge.
- Duels : chaque paire, 32 seeds (alternance des sens → biais d'ordre annulé). v2 mesurée sur le MÊME panel pour comparaison.
- **Gate 1 (figée) : aucune compo > 60 % de victoire contre le reste du panel de son âge.**
- **Gate 2 (figée) : ≥ 1 cycle pierre-feuille-ciseaux complet par âge (winrates directionnels > 50 %).**

## Règles v3 figées (RULES_V3)

| Constante | Valeur |
|---|---|
| version | 3 |
| ROUND_SECONDS | 2 |
| MAX_ROUNDS | 200 |
| CONTACT_BAND | 17000 |
| OPENING_MARGIN | 10000 |
| MARCH_PCT | 15 |
| SIEGE_MIN_RANGE_PCT | 20 |
| SHOOTER_MELEE_PCT | 40 |
| SIEGE_MELEE_PCT | 10 |
| SHOCK_SPEED_REF | 50000 |
| SHOCK_VS_MELEE_PCT | 50 |
| FRONT_LIMIT | 8 |
| RETREAT_DEPTH | 400000 |
| KITE_FIRE_PCT | 35 |
| KITE_STEP_PCT | 75 |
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

| Composition | v3 vs panel | v2 vs panel (même panel) |
|---|---|---|
| age1-melee-pure | 50.0 % | 50.0 % |
| age1-ranged-pure | 50.0 % | 0.0 % |
| age1-melee+ranged | 50.0 % | 100.0 % |

Matrice directionnelle v3 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | melee+ranged |
|---|---|---|---|
| melee-pure | — | 0 | 100 |
| ranged-pure | 100 | — | 0 |
| melee+ranged | 0 | 100 | — |

**Gate 1 (âge 1) : PASS** — max age1-melee-pure à 50.0 % (v2 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 1) : PASS** — cycle melee-pure → melee+ranged → ranged-pure → melee-pure (v2 même panel : FAIL).

## Âge 2 — panel de 6 compositions

- age2-melee-pure : 2/e/lance_knight×100
- age2-ranged-pure : 2/a/archer_light×100
- age2-cavalry-pure : 2/a/mounted_archer×50
- age2-melee+ranged : 2/e/lance_knight×50, 2/a/archer_light×50
- age2-melee+cavalry : 2/e/lance_knight×50, 2/a/mounted_archer×25
- age2-ranged+cavalry : 2/a/archer_light×50, 2/a/mounted_archer×25
- doublons retirés : melee+siege (= melee-pure)

| Composition | v3 vs panel | v2 vs panel (même panel) |
|---|---|---|
| age2-melee-pure | 40.0 % | 51.9 % |
| age2-ranged-pure | 20.0 % | 20.0 % |
| age2-cavalry-pure | 80.0 % | 40.0 % |
| age2-melee+ranged | 60.0 % | 93.8 % |
| age2-melee+cavalry | 60.0 % | 60.0 % |
| age2-ranged+cavalry | 40.0 % | 34.4 % |

Matrice directionnelle v3 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | melee+ranged | melee+cavalry | ranged+cavalry |
|---|---|---|---|---|---|---|
| melee-pure | — | 0 | 0 | 100 | 100 | 0 |
| ranged-pure | 100 | — | 0 | 0 | 0 | 0 |
| cavalry-pure | 100 | 100 | — | 100 | 0 | 100 |
| melee+ranged | 0 | 100 | 0 | — | 100 | 100 |
| melee+cavalry | 0 | 100 | 100 | 0 | — | 100 |
| ranged+cavalry | 100 | 100 | 0 | 0 | 0 | — |

**Gate 1 (âge 2) : FAIL** — max age2-cavalry-pure à 80.0 % (v2 même panel : FAIL, max 93.8 %).

**Gate 2 (âge 2) : PASS** — cycle melee-pure → melee+ranged → ranged-pure → melee-pure (v2 même panel : PASS).

## Âge 3 — panel de 8 compositions

- age3-melee-pure : 3/aw/janissary×100
- age3-ranged-pure : 3/aw/sarbaz×100
- age3-cavalry-pure : 3/ee/cuirassier×50
- age3-siege-pure : 3/ee/cannon/elevation×33
- age3-melee+ranged : 3/aw/janissary×50, 3/aw/sarbaz×50
- age3-melee+cavalry : 3/aw/janissary×50, 3/ee/cuirassier×25
- age3-ranged+cavalry : 3/aw/sarbaz×50, 3/ee/cuirassier×25
- age3-melee+siege : 3/aw/janissary×50, 3/ee/cannon/elevation×16

| Composition | v3 vs panel | v2 vs panel (même panel) |
|---|---|---|
| age3-melee-pure | 42.9 % | 14.3 % |
| age3-ranged-pure | 0.0 % | 0.0 % |
| age3-cavalry-pure | 71.4 % | 85.7 % |
| age3-siege-pure | 69.6 % | 100.0 % |
| age3-melee+ranged | 14.3 % | 28.6 % |
| age3-melee+cavalry | 77.2 % | 71.4 % |
| age3-ranged+cavalry | 43.8 % | 42.9 % |
| age3-melee+siege | 51.3 % | 57.1 % |

Matrice directionnelle v3 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 0 | 0 | 100 | 0 | 0 | 100 |
| ranged-pure | 0 | — | 0 | 0 | 0 | 0 | 0 | 0 |
| cavalry-pure | 100 | 100 | — | 100 | 100 | 0 | 0 | 100 |
| siege-pure | 100 | 100 | 0 | — | 100 | 0 | 88 | 100 |
| melee+ranged | 0 | 100 | 0 | 0 | — | 0 | 0 | 0 |
| melee+cavalry | 100 | 100 | 0 | 100 | 100 | — | 100 | 41 |
| ranged+cavalry | 100 | 100 | 0 | 6 | 100 | 0 | — | 0 |
| melee+siege | 0 | 100 | 0 | 0 | 100 | 59 | 100 | — |

**Gate 1 (âge 3) : FAIL** — max age3-melee+cavalry à 77.2 % (v2 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 3) : PASS** — cycle melee-pure → melee+siege → melee+cavalry → melee-pure (v2 même panel : FAIL).

## Âge 4 — panel de 8 compositions

- age4-melee-pure : 4/chn/soldier×100
- age4-ranged-pure : 4/gb/tank_mark×12
- age4-cavalry-pure : 4/pl/horseman×50
- age4-siege-pure : 4/it/howitzer×11
- age4-melee+ranged : 4/chn/soldier×50, 4/gb/tank_mark×6
- age4-melee+cavalry : 4/chn/soldier×50, 4/pl/horseman×25
- age4-ranged+cavalry : 4/gb/tank_mark×6, 4/pl/horseman×26
- age4-melee+siege : 4/chn/soldier×50, 4/it/howitzer×5

| Composition | v3 vs panel | v2 vs panel (même panel) |
|---|---|---|
| age4-melee-pure | 56.3 % | 44.2 % |
| age4-ranged-pure | 29.5 % | 57.1 % |
| age4-cavalry-pure | 38.4 % | 0.0 % |
| age4-siege-pure | 42.9 % | 71.4 % |
| age4-melee+ranged | 43.8 % | 56.3 % |
| age4-melee+cavalry | 15.6 % | 28.1 % |
| age4-ranged+cavalry | 57.1 % | 29.0 % |
| age4-melee+siege | 53.6 % | 56.3 % |

Matrice directionnelle v3 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 0 | 0 | 100 | 100 | 0 | 94 |
| ranged-pure | 0 | — | 100 | 0 | 0 | 6 | 100 | 0 |
| cavalry-pure | 100 | 0 | — | 100 | 0 | 69 | 0 | 0 |
| siege-pure | 100 | 0 | 0 | — | 100 | 0 | 0 | 100 |
| melee+ranged | 0 | 6 | 100 | 0 | — | 100 | 100 | 0 |
| melee+cavalry | 0 | 78 | 31 | 0 | 0 | — | 0 | 0 |
| ranged+cavalry | 100 | 0 | 100 | 100 | 0 | 100 | — | 0 |
| melee+siege | 6 | 0 | 100 | 0 | 100 | 100 | 69 | — |

**Gate 1 (âge 4) : PASS** — max age4-ranged+cavalry à 57.1 % (v2 même panel : FAIL, max 71.4 %).

**Gate 2 (âge 4) : PASS** — cycle melee-pure → ranged-pure → cavalry-pure → melee-pure (v2 même panel : PASS).

## Âge 5 — panel de 4 compositions

- age5-ranged-pure : 5/plu/soldier×100
- age5-cavalry-pure : 5/cavalryman×50
- age5-siege-pure : 5/faustpatrone×50
- age5-ranged+cavalry : 5/plu/soldier×50, 5/cavalryman×25
- doublons retirés : melee+ranged (= ranged-pure), melee+cavalry (= cavalry-pure), melee+siege (= siege-pure)

| Composition | v3 vs panel | v2 vs panel (même panel) |
|---|---|---|
| age5-ranged-pure | 0.0 % | 33.3 % |
| age5-cavalry-pure | 100.0 % | 100.0 % |
| age5-siege-pure | 33.3 % | 0.0 % |
| age5-ranged+cavalry | 66.7 % | 66.7 % |

Matrice directionnelle v3 (ligne bat colonne, % des seeds) :

| | ranged-pure | cavalry-pure | siege-pure | ranged+cavalry |
|---|---|---|---|---|
| ranged-pure | — | 0 | 0 | 0 |
| cavalry-pure | 100 | — | 100 | 100 |
| siege-pure | 100 | 0 | — | 0 |
| ranged+cavalry | 100 | 0 | 100 | — |

**Gate 1 (âge 5) : FAIL** — max age5-cavalry-pure à 100.0 % (v2 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 5) : FAIL** — aucun cycle complet (v2 même panel : FAIL).

## Verdict global des gates R1 (figées d'avance)

| Âge | Compos | v3 Gate 1 (max) | v3 Gate 2 | v2 Gate 1 (max) | v2 Gate 2 |
|---|---|---|---|---|---|
| 1 | 3 | PASS (50.0 %) | PASS | FAIL (100.0 %) | FAIL |
| 2 | 6 | FAIL (80.0 %) | PASS | FAIL (93.8 %) | PASS |
| 3 | 8 | FAIL (77.2 %) | PASS | FAIL (100.0 %) | FAIL |
| 4 | 8 | PASS (57.1 %) | PASS | FAIL (71.4 %) | PASS |
| 5 | 4 | FAIL (100.0 %) | FAIL | FAIL (100.0 %) | FAIL |

- **Gate 1 v3 : FAIL**
- **Gate 2 v3 : FAIL**

Note de faisabilité : avec des issues quasi déterministes (0/100 %), un panel de N compos totalise N(N−1)/2 victoires ; la gate 1 exige ≤ 60 % × (N−1) victoires par compo. Pour N = 4 (âge 5 dédoublonné) : 6 victoires à répartir avec ≤ 1,8 chacune → au moins une compo à 2/3 = 66,7 % — la gate 1 y est ARITHMÉTIQUEMENT hors d'atteinte tant que les matchs ne sont pas serrés.

# Équilibrage v5 « stats exactes » + GATES R1 — rules 5

- Panel : 8 archétypes/âge (unité médiane par classe, budget supply 100), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG 20261215 + âge.
- Duels : chaque paire, 32 seeds (alternance des sens). v4 mesurée sur le MÊME panel pour comparaison.
- **Holdout réel NON mesuré** (consommé par la mesure finale v3).
- **Gate 1 (figée) : aucune compo > 60 % de victoire contre le reste du panel de son âge.**
- **Gate 2 (figée) : ≥ 1 cycle complet par âge (winrates directionnels > 50 %).**
- **Aucun réglage** : v5 applique les stats du dataset ; un FAIL est un résultat à rapporter, pas un signal de retouche.

## Hypothèses v5 figées (RULES_V5)

| Constante | Valeur |
|---|---|
| version | 5 |
| TICK_MS | 50 |
| ROUND_MS | 2000 |
| MAX_ROUNDS | 200 |
| OPENING_MARGIN | 10000 |
| FRONT_WIDTH | 40000 |
| AOE_FRONTAL_SECTOR_DEG | 180 |
| MIN_DAMAGE_PER_HIT | 0 |
| ARMOR_TYPED_NEUTRAL_PCT | 100 |
| STRONG_COUNTER_RATIO | 2 |

## Âge 1 — panel de 3 compositions

- age1-melee-pure : 1/maceman×100
- age1-ranged-pure : 1/slinger×100
- age1-melee+ranged : 1/maceman×50, 1/slinger×50
- doublons retirés : melee+cavalry (= melee-pure), ranged+cavalry (= ranged-pure), melee+siege (= melee-pure)

| Composition | v5 vs panel | v4 vs panel (même panel) |
|---|---|---|
| age1-melee-pure | 50.0 % | 50.0 % |
| age1-ranged-pure | 0.0 % | 0.0 % |
| age1-melee+ranged | 100.0 % | 100.0 % |

Matrice directionnelle v5 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | melee+ranged |
|---|---|---|---|
| melee-pure | — | 100 | 0 |
| ranged-pure | 0 | — | 0 |
| melee+ranged | 100 | 100 | — |

**Gate 1 (âge 1) : FAIL** — max age1-melee+ranged à 100.0 % (v4 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 1) : FAIL** — aucun cycle complet (v4 même panel : FAIL).

## Âge 2 — panel de 6 compositions

- age2-melee-pure : 2/e/lance_knight×100
- age2-ranged-pure : 2/a/archer_light×100
- age2-cavalry-pure : 2/a/mounted_archer×50
- age2-melee+ranged : 2/e/lance_knight×50, 2/a/archer_light×50
- age2-melee+cavalry : 2/e/lance_knight×50, 2/a/mounted_archer×25
- age2-ranged+cavalry : 2/a/archer_light×50, 2/a/mounted_archer×25
- doublons retirés : melee+siege (= melee-pure)

| Composition | v5 vs panel | v4 vs panel (même panel) |
|---|---|---|
| age2-melee-pure | 60.0 % | 20.0 % |
| age2-ranged-pure | 0.0 % | 20.6 % |
| age2-cavalry-pure | 40.0 % | 60.0 % |
| age2-melee+ranged | 100.0 % | 60.0 % |
| age2-melee+cavalry | 80.0 % | 60.0 % |
| age2-ranged+cavalry | 20.0 % | 79.4 % |

Matrice directionnelle v5 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | melee+ranged | melee+cavalry | ranged+cavalry |
|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 100 | 0 | 0 | 100 |
| ranged-pure | 0 | — | 0 | 0 | 0 | 0 |
| cavalry-pure | 0 | 100 | — | 0 | 0 | 100 |
| melee+ranged | 100 | 100 | 100 | — | 100 | 100 |
| melee+cavalry | 100 | 100 | 100 | 0 | — | 100 |
| ranged+cavalry | 0 | 100 | 0 | 0 | 0 | — |

**Gate 1 (âge 2) : FAIL** — max age2-melee+ranged à 100.0 % (v4 même panel : FAIL, max 79.4 %).

**Gate 2 (âge 2) : FAIL** — aucun cycle complet (v4 même panel : PASS).

## Âge 3 — panel de 8 compositions

- age3-melee-pure : 3/aw/janissary×100
- age3-ranged-pure : 3/aw/sarbaz×100
- age3-cavalry-pure : 3/ee/cuirassier×50
- age3-siege-pure : 3/ee/cannon/elevation×33
- age3-melee+ranged : 3/aw/janissary×50, 3/aw/sarbaz×50
- age3-melee+cavalry : 3/aw/janissary×50, 3/ee/cuirassier×25
- age3-ranged+cavalry : 3/aw/sarbaz×50, 3/ee/cuirassier×25
- age3-melee+siege : 3/aw/janissary×50, 3/ee/cannon/elevation×16

| Composition | v5 vs panel | v4 vs panel (même panel) |
|---|---|---|
| age3-melee-pure | 14.3 % | 14.3 % |
| age3-ranged-pure | 0.0 % | 0.0 % |
| age3-cavalry-pure | 71.4 % | 71.4 % |
| age3-siege-pure | 57.1 % | 57.1 % |
| age3-melee+ranged | 39.3 % | 28.6 % |
| age3-melee+cavalry | 85.7 % | 71.4 % |
| age3-ranged+cavalry | 46.4 % | 85.7 % |
| age3-melee+siege | 85.7 % | 71.4 % |

Matrice directionnelle v5 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 100 | 0 | 0 | 0 | 0 | 0 | 0 |
| ranged-pure | 0 | — | 0 | 0 | 0 | 0 | 0 | 0 |
| cavalry-pure | 100 | 100 | — | 100 | 100 | 0 | 100 | 0 |
| siege-pure | 100 | 100 | 0 | — | 100 | 0 | 0 | 100 |
| melee+ranged | 100 | 100 | 0 | 0 | — | 0 | 75 | 0 |
| melee+cavalry | 100 | 100 | 100 | 100 | 100 | — | 100 | 0 |
| ranged+cavalry | 100 | 100 | 0 | 100 | 25 | 0 | — | 0 |
| melee+siege | 100 | 100 | 100 | 0 | 100 | 100 | 100 | — |

**Gate 1 (âge 3) : FAIL** — max age3-melee+cavalry à 85.7 % (v4 même panel : FAIL, max 85.7 %).

**Gate 2 (âge 3) : PASS** — cycle cavalry-pure → siege-pure → melee+siege → cavalry-pure (v4 même panel : PASS).

## Âge 4 — panel de 8 compositions

- age4-melee-pure : 4/chn/soldier×100
- age4-ranged-pure : 4/gb/tank_mark×12
- age4-cavalry-pure : 4/pl/horseman×50
- age4-siege-pure : 4/it/howitzer×11
- age4-melee+ranged : 4/chn/soldier×50, 4/gb/tank_mark×6
- age4-melee+cavalry : 4/chn/soldier×50, 4/pl/horseman×25
- age4-ranged+cavalry : 4/gb/tank_mark×6, 4/pl/horseman×26
- age4-melee+siege : 4/chn/soldier×50, 4/it/howitzer×5

| Composition | v5 vs panel | v4 vs panel (même panel) |
|---|---|---|
| age4-melee-pure | 28.6 % | 58.0 % |
| age4-ranged-pure | 81.3 % | 39.7 % |
| age4-cavalry-pure | 0.0 % | 57.1 % |
| age4-siege-pure | 85.7 % | 55.8 % |
| age4-melee+ranged | 48.7 % | 17.4 % |
| age4-melee+cavalry | 28.6 % | 46.4 % |
| age4-ranged+cavalry | 51.3 % | 57.6 % |
| age4-melee+siege | 75.9 % | 31.3 % |

Matrice directionnelle v5 (ligne bat colonne, % des seeds) :

| | melee-pure | ranged-pure | cavalry-pure | siege-pure | melee+ranged | melee+cavalry | ranged+cavalry | melee+siege |
|---|---|---|---|---|---|---|---|---|
| melee-pure | — | 0 | 100 | 0 | 0 | 100 | 0 | 0 |
| ranged-pure | 100 | — | 100 | 0 | 100 | 100 | 100 | 69 |
| cavalry-pure | 0 | 0 | — | 0 | 0 | 0 | 0 | 0 |
| siege-pure | 100 | 100 | 100 | — | 100 | 0 | 100 | 100 |
| melee+ranged | 100 | 0 | 100 | 0 | — | 100 | 41 | 0 |
| melee+cavalry | 0 | 0 | 100 | 100 | 0 | — | 0 | 0 |
| ranged+cavalry | 100 | 0 | 100 | 0 | 59 | 100 | — | 0 |
| melee+siege | 100 | 31 | 100 | 0 | 100 | 100 | 100 | — |

**Gate 1 (âge 4) : FAIL** — max age4-siege-pure à 85.7 % (v4 même panel : PASS, max 58.0 %).

**Gate 2 (âge 4) : PASS** — cycle melee-pure → melee+cavalry → siege-pure → melee-pure (v4 même panel : PASS).

## Âge 5 — panel de 4 compositions

- age5-ranged-pure : 5/plu/soldier×100
- age5-cavalry-pure : 5/cavalryman×50
- age5-siege-pure : 5/faustpatrone×50
- age5-ranged+cavalry : 5/plu/soldier×50, 5/cavalryman×25
- doublons retirés : melee+ranged (= ranged-pure), melee+cavalry (= cavalry-pure), melee+siege (= siege-pure)

| Composition | v5 vs panel | v4 vs panel (même panel) |
|---|---|---|
| age5-ranged-pure | 33.3 % | 0.0 % |
| age5-cavalry-pure | 33.3 % | 100.0 % |
| age5-siege-pure | 66.7 % | 33.3 % |
| age5-ranged+cavalry | 66.7 % | 66.7 % |

Matrice directionnelle v5 (ligne bat colonne, % des seeds) :

| | ranged-pure | cavalry-pure | siege-pure | ranged+cavalry |
|---|---|---|---|---|
| ranged-pure | — | 100 | 0 | 0 |
| cavalry-pure | 0 | — | 100 | 0 |
| siege-pure | 100 | 0 | — | 100 |
| ranged+cavalry | 100 | 100 | 0 | — |

**Gate 1 (âge 5) : FAIL** — max age5-siege-pure à 66.7 % (v4 même panel : FAIL, max 100.0 %).

**Gate 2 (âge 5) : PASS** — cycle ranged-pure → cavalry-pure → siege-pure → ranged-pure (v4 même panel : FAIL).

## Verdict global des gates R1 (figées d'avance)

| Âge | Compos | v5 Gate 1 (max) | v5 Gate 2 | v4 Gate 1 (max) | v4 Gate 2 |
|---|---|---|---|---|---|
| 1 | 3 | FAIL (100.0 %) | FAIL | FAIL (100.0 %) | FAIL |
| 2 | 6 | FAIL (100.0 %) | FAIL | FAIL (79.4 %) | PASS |
| 3 | 8 | FAIL (85.7 %) | PASS | FAIL (85.7 %) | PASS |
| 4 | 8 | FAIL (85.7 %) | PASS | PASS (58.0 %) | PASS |
| 5 | 4 | FAIL (66.7 %) | PASS | FAIL (100.0 %) | FAIL |

- **Gate 1 v5 : FAIL**
- **Gate 2 v5 : FAIL**

## Sensibilité des hypothèses (INFORMATION — aucune variante appliquée)

| Variante | Résultat (P/F = gate 1 et max %, +c/−c = cycle) |
|---|---|
| référence RULES_V5 | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F100(melee+ranged)-c a3 F86(melee+cavalry)+c a4 F86(siege-pure)+c a5 F67(siege-pure)+c |
| H-front FRONT_WIDTH 20 u | G1 0/5 G2 2/5 | a1 F100(melee+ranged)-c a2 F100(melee+ranged)-c a3 F86(melee+siege)+c a4 F86(siege-pure)-c a5 F67(siege-pure)+c |
| H-front FRONT_WIDTH 80 u | G1 0/5 G2 2/5 | a1 F100(melee-pure)-c a2 F100(melee+ranged)-c a3 F86(melee+cavalry)+c a4 F86(siege-pure)+c a5 F95(cavalry-pure)-c |
| H-zone secteur frontal 360° | G1 0/5 G2 3/5 | a1 F98(melee-pure)-c a2 F100(melee+ranged)-c a3 F86(melee+cavalry)+c a4 F86(siege-pure)+c a5 F67(siege-pure)+c |
| H-zone secteur frontal 90° | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F100(melee+ranged)-c a3 F86(melee+cavalry)+c a4 F86(siege-pure)+c a5 F67(siege-pure)+c |
| H-armure plancher 1 PV | G1 0/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F100(melee+ranged)-c a3 F86(melee+cavalry)+c a4 F86(ranged-pure)+c a5 F67(siege-pure)+c |


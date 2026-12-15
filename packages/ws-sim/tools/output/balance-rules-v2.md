# Équilibrage v2 + GATES R1 — rules 2

- Panel : 8 archétypes/âge (unité médiane par classe en dps, budget supply 100, génération déterministe seed 20261215).
- Duels : toutes les paires intra-âge, 32 seeds (alternance des sens → biais d'ordre annulé).
- **Gate 1 (figée) : aucune compo > 60 % de victoire contre le reste du panel de son âge.**
- **Gate 2 (figée) : ≥ 1 cycle pierre-feuille-ciseaux complet par âge (winrates directionnels > 50 %).**

## Âge 1 — panel de 6 compositions

- age1-melee-pure : 1/maceman×100
- age1-ranged-pure : 1/slinger×100
- age1-melee+ranged : 1/maceman×50, 1/slinger×50
- age1-melee+cavalry : 1/maceman×100
- age1-ranged+cavalry : 1/slinger×100
- age1-melee+siege : 1/maceman×100

| Composition | Taux de victoire vs panel |
|---|---|
| age1-melee-pure | 61.9 % |
| age1-ranged-pure | 5.0 % |
| age1-melee+ranged | 100.0 % |
| age1-melee+cavalry | 61.9 % |
| age1-ranged+cavalry | 12.5 % |
| age1-melee+siege | 61.9 % |

**Gate 1 (âge 1) : FAIL** — max age1-melee+ranged à 100.0 % (seuil 60 %).

**Gate 2 (âge 1) : FAIL** — aucun cycle complet trouvé.

## Âge 2 — panel de 7 compositions

- age2-melee-pure : 2/e/lance_knight×100
- age2-ranged-pure : 2/a/archer_light×100
- age2-cavalry-pure : 2/a/mounted_archer×50
- age2-melee+ranged : 2/e/lance_knight×50, 2/a/archer_light×50
- age2-melee+cavalry : 2/e/lance_knight×50, 2/a/mounted_archer×25
- age2-ranged+cavalry : 2/a/archer_light×50, 2/a/mounted_archer×25
- age2-melee+siege : 2/e/lance_knight×100

| Composition | Taux de victoire vs panel |
|---|---|
| age2-melee-pure | 47.4 % |
| age2-ranged-pure | 33.3 % |
| age2-cavalry-pure | 33.3 % |
| age2-melee+ranged | 97.4 % |
| age2-melee+cavalry | 50.0 % |
| age2-ranged+cavalry | 31.3 % |
| age2-melee+siege | 46.9 % |

**Gate 1 (âge 2) : FAIL** — max age2-melee+ranged à 97.4 % (seuil 60 %).

**Gate 2 (âge 2) : PASS** — cycle age2-melee-pure → age2-cavalry-pure → age2-ranged-pure → age2-melee-pure.

## Âge 3 — panel de 8 compositions

- age3-melee-pure : 3/aw/janissary×100
- age3-ranged-pure : 3/aw/sarbaz×100
- age3-cavalry-pure : 3/ee/cuirassier×50
- age3-siege-pure : 3/ee/cannon/elevation×33
- age3-melee+ranged : 3/aw/janissary×50, 3/aw/sarbaz×50
- age3-melee+cavalry : 3/aw/janissary×50, 3/ee/cuirassier×25
- age3-ranged+cavalry : 3/aw/sarbaz×50, 3/ee/cuirassier×25
- age3-melee+siege : 3/aw/janissary×50, 3/ee/cannon/elevation×16

| Composition | Taux de victoire vs panel |
|---|---|
| age3-melee-pure | 14.3 % |
| age3-ranged-pure | 0.0 % |
| age3-cavalry-pure | 85.7 % |
| age3-siege-pure | 100.0 % |
| age3-melee+ranged | 28.6 % |
| age3-melee+cavalry | 71.4 % |
| age3-ranged+cavalry | 42.9 % |
| age3-melee+siege | 57.1 % |

**Gate 1 (âge 3) : FAIL** — max age3-siege-pure à 100.0 % (seuil 60 %).

**Gate 2 (âge 3) : FAIL** — aucun cycle complet trouvé.

## Âge 4 — panel de 8 compositions

- age4-melee-pure : 4/chn/soldier×100
- age4-ranged-pure : 4/gb/tank_mark×12
- age4-cavalry-pure : 4/pl/horseman×50
- age4-siege-pure : 4/it/howitzer×11
- age4-melee+ranged : 4/chn/soldier×50, 4/gb/tank_mark×6
- age4-melee+cavalry : 4/chn/soldier×50, 4/pl/horseman×25
- age4-ranged+cavalry : 4/gb/tank_mark×6, 4/pl/horseman×26
- age4-melee+siege : 4/chn/soldier×50, 4/it/howitzer×5

| Composition | Taux de victoire vs panel |
|---|---|
| age4-melee-pure | 44.2 % |
| age4-ranged-pure | 57.1 % |
| age4-cavalry-pure | 0.0 % |
| age4-siege-pure | 71.4 % |
| age4-melee+ranged | 56.7 % |
| age4-melee+cavalry | 28.6 % |
| age4-ranged+cavalry | 29.5 % |
| age4-melee+siege | 56.3 % |

**Gate 1 (âge 4) : FAIL** — max age4-siege-pure à 71.4 % (seuil 60 %).

**Gate 2 (âge 4) : PASS** — cycle age4-melee-pure → age4-ranged+cavalry → age4-siege-pure → age4-melee-pure.

## Âge 5 — panel de 7 compositions

- age5-ranged-pure : 5/plu/soldier×100
- age5-cavalry-pure : 5/cavalryman×50
- age5-siege-pure : 5/faustpatrone×50
- age5-melee+ranged : 5/plu/soldier×100
- age5-melee+cavalry : 5/cavalryman×50
- age5-ranged+cavalry : 5/plu/soldier×50, 5/cavalryman×25
- age5-melee+siege : 5/faustpatrone×50

| Composition | Taux de victoire vs panel |
|---|---|
| age5-ranged-pure | 43.2 % |
| age5-cavalry-pure | 89.6 % |
| age5-siege-pure | 9.4 % |
| age5-melee+ranged | 40.1 % |
| age5-melee+cavalry | 90.1 % |
| age5-ranged+cavalry | 67.2 % |
| age5-melee+siege | 9.4 % |

**Gate 1 (âge 5) : FAIL** — max age5-melee+cavalry à 90.1 % (seuil 60 %).

**Gate 2 (âge 5) : FAIL** — aucun cycle complet trouvé.

## Verdict global des gates R1 (figées d'avance)

- **Gate 1 (aucune compo > 60 % vs panel) : FAIL**
- **Gate 2 (≥ 1 cycle PFC par âge) : FAIL**

Un FAIL n'est PAS un bug de mesure : c'est le levier du prochain bump de règles (charge/front/role), à arbitrer avec ce rapport à l'appui (T6).

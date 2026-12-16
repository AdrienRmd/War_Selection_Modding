# Banc équilibrage mêlée 4.2 (balance-v3) — v4 « 4 » vs leviers isolés vs 4.2

Généré par `npx tsx tools/balance-melee-v4-2.ts --levers --gates` (16 seeds par bataille ; gates : panel tools/panel-v3.ts, 32 seeds). Dégâts en PV (cause « tir » = touches + à-côtés + tir en repli).

### (a) cas Adrien — 60 archers légers (2/a) vs 12 éléphants (3/aw) — seed 18

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | B | 173 (346 s) | 18 | 16 | A tir 821 / contact 469 (melee-tireur 469) | B tir 0 / contact 3002 (melee 3002) | 60/60 | 2/12 | 0-16-0 · 173 r |
| L1 front par profondeur | B | 94 (188 s) | 18 | 16 | A tir 821 / contact 217 (melee-tireur 217) | B tir 0 / contact 3016 (melee 3016) | 60/60 | 2/12 | 0-16-0 · 94 r |
| L2 armes de zone (50 %) | B | 71 (142 s) | 18 | 16 | A tir 821 / contact 159 (melee-tireur 159) | B tir 0 / contact 3007 (melee 3007) | 60/60 | 1/12 | 0-16-0 · 72 r |
| L3 choc lourd + ébranlé | B | 173 (346 s) | 18 | 16 | A tir 821 / contact 466 (melee-tireur 466) | B tir 0 / contact 3019 (choc 37, melee 2982) | 60/60 | 2/12 | 0-16-0 · 173 r |
| L4 repli à pied 50 % | B | 173 (346 s) | 18 | 16 | A tir 839 / contact 469 (melee-tireur 469) | B tir 0 / contact 3002 (melee 3002) | 60/60 | 2/12 | 0-16-0 · 173 r |
| L5 armorTyped tir | B | 173 (346 s) | 18 | 16 | A tir 657 / contact 469 (melee-tireur 469) | B tir 0 / contact 3002 (melee 3002) | 60/60 | 2/12 | 0-16-0 · 173 r |
| L7 sprint de charge (cav.) | B | 169 (338 s) | 14 | 13 | A tir 704 / contact 469 (melee-tireur 469) | B tir 0 / contact 3012 (melee 3012) | 60/60 | 2/12 | 0-16-0 · 171 r |
| **4.2 complète** | B | 33 (66 s) | 6 | 5 | A tir 213 / contact 77 (melee-tireur 77) | B tir 0 / contact 3002 (choc 407, melee 2595) | 60/60 | 0/12 | 0-16-0 · 33 r |

### (a') 60 arcs longs (3/ew) vs 12 éléphants — seed 18

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 17 (34 s) | — | 16 | A tir 6041 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 17 r |
| L1 front par profondeur | A | 17 (34 s) | — | 16 | A tir 6041 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 17 r |
| L2 armes de zone (50 %) | A | 17 (34 s) | — | 16 | A tir 6041 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 17 r |
| L3 choc lourd + ébranlé | A | 17 (34 s) | — | 16 | A tir 6041 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 17 r |
| L4 repli à pied 50 % | A | 17 (34 s) | — | 16 | A tir 6129 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 16 r |
| L5 armorTyped tir | A | 20 (40 s) | — | 19 | A tir 6169 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 20 r |
| L7 sprint de charge (cav.) | A | 16 (32 s) | — | 15 | A tir 6415 / contact 0 | B tir 0 / contact 0 | 0/60 | 12/12 | 16-0-0 · 15 r |
| **4.2 complète** | B | 103 (206 s) | 15 | 13 | A tir 4180 / contact 1606 (melee-tireur 1606) | B tir 0 / contact 3605 (choc 153, melee 3452) | 60/60 | 11/12 | 14-2-0 · 86 r |

### (b) charge — 15 cuirassiers (3/ew) vs ligne de 30 mousquetaires (3/ew) — seed 7

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 20 (40 s) | 8 | 6 | A tir 0 / contact 1663 (choc 368, melee 1296) | B tir 125 / contact 53 (melee-tireur 53) | 0/15 | 30/30 | 16-0-0 · 21 r |
| L1 front par profondeur | A | 17 (34 s) | 8 | 6 | A tir 0 / contact 1658 (choc 643, melee 1014) | B tir 125 / contact 39 (melee-tireur 39) | 0/15 | 30/30 | 16-0-0 · 18 r |
| L2 armes de zone (50 %) | A | 20 (40 s) | 8 | 6 | A tir 0 / contact 1663 (choc 368, melee 1296) | B tir 125 / contact 53 (melee-tireur 53) | 0/15 | 30/30 | 16-0-0 · 21 r |
| L3 choc lourd + ébranlé | A | 20 (40 s) | 8 | 6 | A tir 0 / contact 1663 (choc 368, melee 1296) | B tir 125 / contact 53 (melee-tireur 53) | 0/15 | 30/30 | 16-0-0 · 21 r |
| L4 repli à pied 50 % | A | 19 (38 s) | 6 | 4 | A tir 0 / contact 1757 (choc 336, melee 1422) | B tir 85 / contact 52 (melee-tireur 52) | 0/15 | 30/30 | 16-0-0 · 19 r |
| L5 armorTyped tir | A | 20 (40 s) | 8 | 6 | A tir 0 / contact 1663 (choc 368, melee 1296) | B tir 100 / contact 53 (melee-tireur 53) | 0/15 | 30/30 | 16-0-0 · 21 r |
| L7 sprint de charge (cav.) | A | 20 (40 s) | 6 | 4 | A tir 0 / contact 1669 (choc 333, melee 1335) | B tir 75 / contact 62 (melee-tireur 62) | 0/15 | 30/30 | 16-0-0 · 20 r |
| **4.2 complète** | A | 15 (30 s) | 5 | 3 | A tir 0 / contact 1716 (choc 604, melee 1112) | B tir 45 / contact 41 (melee-tireur 41) | 0/15 | 30/30 | 16-0-0 · 15 r |

### (b') charge — 15 chevaliers (3/ee) vs 30 arcs longs (3/ew) — seed 7

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 29 (58 s) | 13 | 11 | A tir 0 / contact 1880 (choc 288, melee 1592) | B tir 1298 / contact 284 (melee-tireur 284) | 8/15 | 30/30 | 16-0-0 · 29 r |
| L1 front par profondeur | A | 29 (58 s) | 13 | 11 | A tir 0 / contact 1880 (choc 288, melee 1592) | B tir 1298 / contact 284 (melee-tireur 284) | 8/15 | 30/30 | 16-0-0 · 29 r |
| L2 armes de zone (50 %) | A | 29 (58 s) | 13 | 11 | A tir 0 / contact 1880 (choc 288, melee 1592) | B tir 1298 / contact 284 (melee-tireur 284) | 8/15 | 30/30 | 16-0-0 · 29 r |
| L3 choc lourd + ébranlé | A | 29 (58 s) | 13 | 11 | A tir 0 / contact 1880 (choc 288, melee 1592) | B tir 1298 / contact 284 (melee-tireur 284) | 8/15 | 30/30 | 16-0-0 · 29 r |
| L4 repli à pied 50 % | A | 27 (54 s) | 10 | 8 | A tir 0 / contact 1836 (choc 287, melee 1549) | B tir 928 / contact 295 (melee-tireur 295) | 6/15 | 30/30 | 16-0-0 · 27 r |
| L5 armorTyped tir | A | 29 (58 s) | 13 | 11 | A tir 0 / contact 1880 (choc 288, melee 1592) | B tir 1039 / contact 284 (melee-tireur 284) | 7/15 | 30/30 | 16-0-0 · 29 r |
| L7 sprint de charge (cav.) | A | 28 (56 s) | 11 | 9 | A tir 0 / contact 1851 (choc 218, melee 1633) | B tir 1108 / contact 291 (melee-tireur 291) | 7/15 | 30/30 | 16-0-0 · 27 r |
| **4.2 complète** | A | 22 (44 s) | 6 | 4 | A tir 0 / contact 1864 (choc 395, melee 1469) | B tir 411 / contact 288 (melee-tireur 288) | 3/15 | 30/30 | 16-0-0 · 22 r |

### (c) 30 piquiers (3/ew) vs 30 mousquetaires (3/ew) — seed 7

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 25 (50 s) | 17 | 15 | A tir 0 / contact 1805 (melee 1805) | B tir 1841 / contact 141 (melee-tireur 141) | 23/30 | 30/30 | 16-0-0 · 26 r |
| L1 front par profondeur | A | 24 (48 s) | 17 | 15 | A tir 0 / contact 1696 (melee 1696) | B tir 1841 / contact 134 (melee-tireur 134) | 23/30 | 30/30 | 16-0-0 · 25 r |
| L2 armes de zone (50 %) | A | 25 (50 s) | 17 | 15 | A tir 0 / contact 1805 (melee 1805) | B tir 1841 / contact 141 (melee-tireur 141) | 23/30 | 30/30 | 16-0-0 · 26 r |
| L3 choc lourd + ébranlé | A | 25 (50 s) | 17 | 15 | A tir 0 / contact 1805 (melee 1805) | B tir 1841 / contact 141 (melee-tireur 141) | 23/30 | 30/30 | 16-0-0 · 26 r |
| L4 repli à pied 50 % | A | 20 (40 s) | 12 | 10 | A tir 0 / contact 1810 (melee 1810) | B tir 1170 / contact 151 (melee-tireur 151) | 15/30 | 30/30 | 16-0-0 · 20 r |
| L5 armorTyped tir | A | 25 (50 s) | 17 | 15 | A tir 0 / contact 1805 (melee 1805) | B tir 1841 / contact 141 (melee-tireur 141) | 23/30 | 30/30 | 16-0-0 · 26 r |
| L7 sprint de charge (cav.) | A | 25 (50 s) | 17 | 15 | A tir 0 / contact 1805 (melee 1805) | B tir 1841 / contact 141 (melee-tireur 141) | 23/30 | 30/30 | 16-0-0 · 26 r |
| **4.2 complète** | A | 17 (34 s) | 12 | 10 | A tir 0 / contact 1714 (melee 1714) | B tir 1170 / contact 97 (melee-tireur 97) | 14/30 | 30/30 | 16-0-0 · 17 r |

### (c') 30 épéistes (2/e) vs 30 archers (2/e) — âge 2 — seed 7

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| L1 front par profondeur | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| L2 armes de zone (50 %) | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| L3 choc lourd + ébranlé | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| L4 repli à pied 50 % | A | 21 (42 s) | 11 | 9 | A tir 0 / contact 1717 (melee 1717) | B tir 975 / contact 142 (melee-tireur 142) | 13/30 | 30/30 | 16-0-0 · 21 r |
| L5 armorTyped tir | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| L7 sprint de charge (cav.) | A | 23 (46 s) | 14 | 12 | A tir 0 / contact 1741 (melee 1741) | B tir 1244 / contact 140 (melee-tireur 140) | 17/30 | 30/30 | 16-0-0 · 23 r |
| **4.2 complète** | A | 21 (42 s) | 11 | 9 | A tir 0 / contact 1717 (melee 1717) | B tir 975 / contact 142 (melee-tireur 142) | 13/30 | 30/30 | 16-0-0 · 21 r |

### preset « Grande bataille » — seed 18

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 30 (60 s) | 6 | 4 | A tir 6702 / contact 1224 (choc-tenu 72, melee 1152) | B tir 4673 / contact 651 (melee 632, choc 6, melee-tireur 13) | 64/67 | 58/58 | 7-9-0 · 29 r |
| L1 front par profondeur | B | 26 (52 s) | 6 | 4 | A tir 5243 / contact 1243 (choc-tenu 72, melee 1171) | B tir 5530 / contact 664 (melee 645, choc 6, melee-tireur 13) | 67/67 | 46/58 | 7-9-0 · 29 r |
| L2 armes de zone (50 %) | B | 26 (52 s) | 6 | 4 | A tir 5243 / contact 1199 (choc-tenu 72, melee 1127) | B tir 5530 / contact 681 (melee 657, choc 12, melee-tireur 13) | 67/67 | 46/58 | 6-10-0 · 28 r |
| L3 choc lourd + ébranlé | A | 28 (56 s) | 6 | 4 | A tir 6536 / contact 1296 (choc 144, melee 1152) | B tir 4512 / contact 626 (melee 605, choc 8, melee-tireur 13) | 61/67 | 58/58 | 7-9-0 · 29 r |
| L4 repli à pied 50 % | A | 54 (108 s) | 6 | 4 | A tir 6471 / contact 1206 (choc-tenu 72, melee 1134) | B tir 5437 / contact 651 (melee 632, choc 6, melee-tireur 13) | 65/67 | 58/58 | 7-9-0 · 28 r |
| L5 armorTyped tir | A | 34 (68 s) | 6 | 4 | A tir 6296 / contact 1212 (choc-tenu 72, melee 1140) | B tir 4714 / contact 664 (melee 633, choc 6, melee-tireur 25) | 65/67 | 58/58 | 9-7-0 · 32 r |
| L7 sprint de charge (cav.) | B | 30 (60 s) | 5 | 3 | A tir 3699 / contact 1104 (choc-tenu 65, melee 977, melee-tireur 62) | B tir 5977 / contact 714 (melee 710, choc-tenu 4) | 67/67 | 39/58 | 0-16-0 · 31 r |
| **4.2 complète** | B | 23 (46 s) | 5 | 3 | A tir 3574 / contact 1002 (choc-tenu 65, melee 814, melee-tireur 124) | B tir 5958 / contact 1010 (melee 1005, choc 5) | 67/67 | 40/58 | 0-16-0 · 25 r |

### preset « Duel historique » — seed 42

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 7 (14 s) | 5 | 3 | A tir 289 / contact 1326 (melee 1326) | B tir 0 / contact 111 (choc-tenu 67, melee 45) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L1 front par profondeur | A | 7 (14 s) | 5 | 3 | A tir 289 / contact 1438 (melee 1438) | B tir 0 / contact 111 (choc-tenu 67, melee 45) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L2 armes de zone (50 %) | A | 7 (14 s) | 5 | 3 | A tir 289 / contact 1326 (melee 1326) | B tir 0 / contact 111 (choc-tenu 67, melee 45) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L3 choc lourd + ébranlé | A | 7 (14 s) | 5 | 3 | A tir 289 / contact 1326 (melee 1326) | B tir 0 / contact 111 (choc-tenu 67, melee 45) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L4 repli à pied 50 % | A | 7 (14 s) | 5 | 3 | A tir 313 / contact 1326 (melee 1326) | B tir 0 / contact 111 (choc-tenu 67, melee 45) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L5 armorTyped tir | A | 7 (14 s) | 5 | 3 | A tir 231 / contact 1326 (melee 1326) | B tir 0 / contact 134 (choc-tenu 67, melee 67) | 1/24 | 8/8 | 16-0-0 · 7 r |
| L7 sprint de charge (cav.) | A | 6 (12 s) | 4 | 2 | A tir 315 / contact 1280 (melee 1280) | B tir 0 / contact 208 (choc-tenu 67, melee 140) | 2/24 | 8/8 | 16-0-0 · 6 r |
| **4.2 complète** | A | 6 (12 s) | 4 | 2 | A tir 252 / contact 1440 (melee 1440) | B tir 0 / contact 208 (choc-tenu 67, melee 140) | 2/24 | 8/8 | 16-0-0 · 6 r |

### preset « Charge contre piques » — seed 11

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | B | 32 (64 s) | 5 | 3 | A tir 1158 / contact 1112 (choc 303, choc-tenu 96, melee 713) | B tir 1346 / contact 2353 (melee 2147, melee-tireur 205) | 26/26 | 26/34 | 7-9-0 · 31 r |
| L1 front par profondeur | B | 23 (46 s) | 5 | 3 | A tir 955 / contact 823 (choc 303, choc-tenu 96, melee 425) | B tir 1299 / contact 2218 (melee 2100, melee-tireur 118) | 26/26 | 19/34 | 0-16-0 · 29 r |
| L2 armes de zone (50 %) | B | 32 (64 s) | 5 | 3 | A tir 1158 / contact 1112 (choc 303, choc-tenu 96, melee 713) | B tir 1346 / contact 2353 (melee 2147, melee-tireur 205) | 26/26 | 26/34 | 7-9-0 · 31 r |
| L3 choc lourd + ébranlé | B | 32 (64 s) | 5 | 3 | A tir 1158 / contact 1112 (choc 303, choc-tenu 96, melee 713) | B tir 1346 / contact 2353 (melee 2147, melee-tireur 205) | 26/26 | 26/34 | 7-9-0 · 31 r |
| L4 repli à pied 50 % | B | 32 (64 s) | 5 | 3 | A tir 1061 / contact 1498 (choc 303, choc-tenu 96, melee 1014, melee-tireur 85) | B tir 446 / contact 2984 (melee 2829, melee-tireur 155) | 26/26 | 30/34 | 0-16-0 · 33 r |
| L5 armorTyped tir | A | 33 (66 s) | 5 | 3 | A tir 1424 / contact 1424 (choc 303, choc-tenu 96, melee 1026) | B tir 538 / contact 2858 (melee 2748, melee-tireur 110) | 14/26 | 34/34 | 13-3-0 · 34 r |
| L7 sprint de charge (cav.) | A | 35 (70 s) | 4 | 2 | A tir 1540 / contact 1176 (choc 475, melee 701) | B tir 190 / contact 2795 (melee 2729, melee-tireur 66) | 14/26 | 34/34 | 16-0-0 · 38 r |
| **4.2 complète** | B | 30 (60 s) | 4 | 2 | A tir 1012 / contact 1145 (choc 405, melee 686, melee-tireur 54) | B tir 102 / contact 3660 (melee 3556, melee-tireur 104) | 26/26 | 27/34 | 0-16-0 · 30 r |

### preset « Canons et samouraïs » — seed 23

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 40 (80 s) | 7 | 5 | A tir 1676 / contact 1830 (melee 1670, melee-tireur 160) | B tir 579 / contact 1632 (melee 1425, choc 206) | 25/28 | 36/36 | 4-12-0 · 33 r |
| L1 front par profondeur | A | 40 (80 s) | 7 | 5 | A tir 1676 / contact 1830 (melee 1670, melee-tireur 160) | B tir 579 / contact 1632 (melee 1425, choc 206) | 25/28 | 36/36 | 4-12-0 · 33 r |
| L2 armes de zone (50 %) | B | 21 (42 s) | 7 | 5 | A tir 1036 / contact 795 (melee 740, melee-tireur 55) | B tir 843 / contact 1717 (melee 996, choc 722) | 28/28 | 20/36 | 0-16-0 · 20 r |
| L3 choc lourd + ébranlé | A | 40 (80 s) | 7 | 5 | A tir 1676 / contact 1830 (melee 1670, melee-tireur 160) | B tir 579 / contact 1632 (melee 1425, choc 206) | 25/28 | 36/36 | 4-12-0 · 33 r |
| L4 repli à pied 50 % | B | 23 (46 s) | 7 | 5 | A tir 993 / contact 940 (melee 805, melee-tireur 135) | B tir 1314 / contact 1184 (choc 178, melee 1006) | 28/28 | 21/36 | 0-16-0 · 25 r |
| L5 armorTyped tir | A | 40 (80 s) | 7 | 5 | A tir 1633 / contact 1825 (melee 1672, melee-tireur 153) | B tir 579 / contact 1652 (melee 1446, choc 206) | 25/28 | 36/36 | 4-12-0 · 33 r |
| L7 sprint de charge (cav.) | A | 27 (54 s) | 6 | 4 | A tir 2171 / contact 1184 (melee 1120, melee-tireur 63) | B tir 1328 / contact 513 (choc 88, melee 426) | 17/28 | 36/36 | 4-12-0 · 29 r |
| **4.2 complète** | B | 16 (32 s) | 6 | 4 | A tir 972 / contact 648 (melee 600, melee-tireur 48) | B tir 1271 / contact 1436 (choc 307, melee 1129) | 28/28 | 14/36 | 0-16-0 · 16 r |

### preset « Pluie de flèches » — seed 12

| Règles | Vainqueur (seed) | Rounds | 1er contact | Rounds de tir libre | Dégâts A (PV) | Dégâts B (PV) | Pertes A | Pertes B | V-D-N A sur 16 seeds · durée moy. |
|---|---|---|---|---|---|---|---|---|---|
| v4 (« 4 ») | A | 61 (122 s) | 4 | 2 | A tir 601 / contact 2779 (melee 2021, melee-tireur 758) | B tir 392 / contact 769 (choc 5, melee 688, melee-tireur 76) | 18/20 | 24/24 | 16-0-0 · 57 r |
| L1 front par profondeur | A | 61 (122 s) | 4 | 2 | A tir 601 / contact 2779 (melee 2021, melee-tireur 758) | B tir 392 / contact 769 (choc 5, melee 688, melee-tireur 76) | 18/20 | 24/24 | 16-0-0 · 57 r |
| L2 armes de zone (50 %) | A | 61 (122 s) | 4 | 2 | A tir 601 / contact 2779 (melee 2021, melee-tireur 758) | B tir 392 / contact 769 (choc 5, melee 688, melee-tireur 76) | 18/20 | 24/24 | 16-0-0 · 57 r |
| L3 choc lourd + ébranlé | A | 61 (122 s) | 4 | 2 | A tir 601 / contact 2779 (melee 2021, melee-tireur 758) | B tir 392 / contact 769 (choc 5, melee 688, melee-tireur 76) | 18/20 | 24/24 | 16-0-0 · 57 r |
| L4 repli à pied 50 % | A | 60 (120 s) | 4 | 2 | A tir 323 / contact 3100 (melee 2371, melee-tireur 729) | B tir 353 / contact 763 (choc 5, melee 701, melee-tireur 57) | 17/20 | 24/24 | 16-0-0 · 59 r |
| L5 armorTyped tir | A | 62 (124 s) | 4 | 2 | A tir 528 / contact 2826 (melee 2068, melee-tireur 758) | B tir 392 / contact 773 (choc 5, melee 692, melee-tireur 76) | 18/20 | 24/24 | 16-0-0 · 59 r |
| L7 sprint de charge (cav.) | A | 74 (148 s) | 5 | 4 | A tir 504 / contact 2879 (melee 2084, melee-tireur 795) | B tir 410 / contact 891 (melee 731, choc 45, melee-tireur 115) | 19/20 | 24/24 | 16-0-0 · 64 r |
| **4.2 complète** | A | 56 (112 s) | 5 | 4 | A tir 201 / contact 3251 (melee-tireur 768, melee 2484) | B tir 287 / contact 814 (choc 52, melee 708, melee-tireur 55) | 17/20 | 24/24 | 15-1-0 · 62 r |


### Gates R1 (panel synthétique, 32 seeds)

- v4 « 4 » : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c
- L1 front par profondeur : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P60(melee-pure)+c a5 F96(ranged+cavalry)-c
- L2 armes de zone (50 %) : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c
- L3 choc lourd + ébranlé : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c
- L4 repli à pied 50 % : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F69(melee+cavalry)+c a3 F86(ranged+cavalry)+c a4 P60(ranged+cavalry)+c a5 F100(cavalry-pure)-c
- L5 armorTyped tir : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F80(ranged+cavalry)+c a3 F86(ranged+cavalry)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c
- L7 sprint de charge (cav.) : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F79(ranged+cavalry)+c a3 F86(melee+siege)+c a4 P58(melee-pure)+c a5 F100(cavalry-pure)-c
- 4.2 : G1 1/5 G2 3/5 | a1 F100(melee+ranged)-c a2 F70(melee+cavalry)+c a3 F86(melee+cavalry)+c a4 P59(melee-pure)+c a5 F100(cavalry-pure)-c

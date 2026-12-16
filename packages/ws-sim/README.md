# @ws/sim — moteur de bataille Battle Lab (R0)

Package TypeScript **pur** : zéro dépendance runtime, zéro React/DOM, zéro
import serveur. Importable par le futur client `/lab` ET par le Worker
(re-simulation anti-triche A2). Généré dans le cadre du
[cadrage Battle Lab](../../../Partage-AEIC/Notes/Notes/WS%20ATLAS%20-%20jeu%20Battle%20Lab%20(cadrage).md)
— phase **R0/R1 : moteur avant interface**.

## API publique (T1)

```ts
import { simulate, dailyChallenge, RULES_VERSION, SimError } from "@ws/sim";

// Bataille par rounds — déterministe octet près (F2).
const log = simulate({
  seed: 42,
  armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
  armyB: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
  rulesVersion: RULES_VERSION, // "1" — strict, sinon SimError
  budgetSupply: 60, // optionnel : validation F3 des deux côtés
});
// log.result.winner, log.rounds (replay rejouable), log.stats — entiers.

// Défi quotidien dérivable (F1) — même jour UTC → même défi pour tous.
const challenge = dailyChallenge("2026-12-15"); // seed, budget, pool, ennemi
```

Le **log est le replay** (F2) : pas d'animation serveur, la mise en scène
est client. Toute entrée invalide (unité inconnue, budget dépassé, bornes
A3) lève une `SimError` — partagée client/serveur, aucune soumission
invalide ne peut scorer (F3/A3).

## Déterminisme : entiers + PRNG seedé (T2)

- **Virgule fixe ×1000** partout (SCALE) : hp 80 → 80000, dps 12.7/s →
  12727. Aucun flottant dans le chemin de simulation — conversions
  uniquement à la frontière de génération du roster (`tools/gen-roster.mjs`).
  Test de pureté : aucun appel `Math.random(`/`parseFloat(`/`Date.now(`,
  toutes les valeurs numériques du log et du roster sont entières.
- **PRNG mulberry32** (choix documenté dans `src/rng.ts`) : 1 uint32
  d'état, auditable, qualité suffisante pour un bruit de bataille borné.
  L'anti-triche ne repose PAS sur l'imprévisibilité du PRNG mais sur la
  re-simulation serveur : connaître le flux ne donne aucun score.
- **Ordre de consommation figé** (contrat `src/rng.ts`) : par round,
  stacks A puis B triées par id — 1 tirage dispersion chacune, + 1 tirage
  de départage en cas d'égalité exacte de ciblage.
- **Golden tests** (`src/data/golden.json`, 21 cas) : hash SHA-256 du log
  sérialisé — un duel rejoué dans 6 mois avec le même `rulesVersion`
  donne le même log. Régénération EXPLICITE uniquement :
  `npx tsx packages/ws-sim/tools/regen-golden.ts` (T4 : jamais
  silencieusement, jamais au test).

## Modèle de combat v0 (F2 — abstraction assumée tant que non calibrée)

1. **Rounds simultanés** : tous les dégâts d'un round sont calculés sur
   l'état de début de round puis appliqués ensemble.
2. **Engagement** : une mêlée ferme la distance `INITIAL_GAP` (120 m
   abstraits) à sa vitesse → `ceil(gap/speed)` rounds de fermeture, puis
   attaque. Les unités à distance (portée ≥ 25) tirent dès le round 1.
   La cavalerie engage donc avant l'infanterie — la charge est réelle.
3. **Contres réels du dataset** : les bonus de dégâts par tag de cible
   (`weapons[].damage.damages[]`, ex. lancier +15 dmg vs tag 25
   « Cavalier ») sont précalculés dans le roster (`dpsByTag`). Le ciblage
   maximise dps/hp → les contres s'appliquent d'eux-mêmes.
4. **Armure** : espérance de la distribution zonale (précalculée en
   fixe) réduit les dégâts par attaquante et par round ; plancher 10 %
   (jamais d'invulnérabilité).
5. **Dispersion ±15 %** par stack et par round (bruit borné du PRNG).
6. **Pertes** : dégâts résiduels reportés de round en round (pas de perte
   d'arrondi de masse) ; conservation testée (pertes ≤ engagées).
7. Fin : annihilation (draw si simultanée) ou nul au round 150.

**Abstractions assumées v0** (écart mesuré par le calibrage T5) : pas de
kiting, pas de charge bonus (levier identifié au calibrage), armure en
espérance et non en tirage, une seule arme offensive par unité, duels
terrestres uniquement (marine/aviation hors moteur v0).

## Données : le roster (F3)

`src/data/units.ts` — GÉNÉRÉ par `tools/gen-roster.mjs` depuis le dataset
public wsunitstats servi par le site (115 unités de combat terrestre des
âges 1-5, entiers fixe). La consommation de `supply` du dataset est le
coût d'une unité (F3 : ancrage réel). Régénérer après bump de dataset :
`node tools/gen-roster.mjs` → bump `RULES_VERSION` (T3).

**roster-v3 (16/12/2026) — toutes les unités terrestres du jeu.** Le
générateur lit aussi les armes de **tourelle** (chars, blindés, archers
montés « tourelle ») et les armes à **dégâts bonus seuls** (bélier à main,
mortier à gaz, Dévastateur de Div), auparavant rejetées comme « sans arme ».
Les 44 unités ajoutées vivent dans `src/data/units-ext.ts` (aplati + brut
v5), pas dans `units.ts` : les 115 unités historiques, `DATASET_SNAPSHOT(_V5)`,
les goldens et le **pool du défi** (`idsOfAge`) restent identiques à
l'octet. `roster`/`rosterV5`/`getUnit` couvrent les 159 unités ;
`allIdsOfAge(age)` = pool complet ; `DATASET_SNAPSHOT_EXT` = hash de
l'extension (pas encore porté par les logs : au prochain bump de règles).
Exclusions restantes (test `roster-v3.test.ts`) : unités sans arme
(éclaireurs, opérateurs, saboteur, forme de transport de Wonder Emma),
posture immobile (sniper « in_position »), aviation, flotte, bâtiments,
ouvriers, faune et horde (hors âges).

**Âges.** `age` (1-5) = dossier du gameId = bucket du lab. Le jeu a
7 âges (rangs 0-6) : `gameAgeOf(id)` (`src/data/game-age.ts`, généré
depuis `lib/replay/unit-age.json`) donne le rang réel. Mapping :
1→0 pierre · 2→1 bronze / 2 fer · 3→3 Moyen Âge / 4 Moyen Âge tardif
(+ `3/ee/ram` → 2 fer) · 4→5 RI 1 · 5→6 RI 2.

## Outils (hors bundle)

| Script | Usage | Sortie |
|---|---|---|
| `tools/gen-roster.mjs` | extraction dataset → roster | `src/data/units.ts` |
| `tools/regen-golden.ts` | régénération EXPLICITE des golden | `src/data/golden.json` |
| `tools/balance.ts` | 2 000 duels seedés, matrice de contres | `tools/output/balance-rules-v1.md` |
| `tools/calibrate.ts` | confrontation télémétrie réelle (10 duels) | `tools/output/calibration-rules-v1.md` |
| `tools/regen-golden-v3.ts` | golden v3 (outcome/log découplés) | `src/data/golden-v3.json` |
| `tools/balance-v3.ts` | gates R1 sur panel dédoublonné (`tools/panel-v3.ts`), v3 vs v2 | `tools/output/balance-rules-v3.md` |
| `tools/calibrate-v3.ts` | MESURE holdout gelé (jamais de réglage) | `tools/output/calibration-rules-v3-holdout.md` |
| `tools/regen-golden-v4.ts` | golden v4 (outcome/log découplés) | `src/data/golden-v4.json` |
| `tools/balance-v4.ts` | gates R1 sur le même panel, v4 vs v3 ; `--sweep` = leviers | `tools/output/balance-rules-v4.md` |
| `tools/regen-duel-diorama.ts` | log v4 du diorama — v5 « grande bataille » (âge 3, 6 vs 7 types, seed 18 ; `--scan` pour comparer les seeds) | `diorama/data/duel.json` |

## Tests (T4)

`tests/ws-sim/` — 60 tests : golden (21 cas), déterminisme/idempotence,
validation des entrées, contres réels, symétrie contrôlée, conservation,
défi quotidien, contrats d'API (import Node nu, perf < 10 ms/duel).
`npm test` (vitest) les exécute avec la suite du site (1724 tests).

## Rules version (T3)

v3 (`src/v3/`, `RULES_VERSION_V3 = "3"`, supportée, pas encore active) :
bandes de portée dérivées du dataset (bande de contact = plus longue
allonge de mêlée ; tireurs : portée min/max ; zone morte du siège),
première frappe pendant l'approche, choc de cavalerie asymétrique (fort
contre tireurs/siège, partiel contre mêlée, nul contre lanciers), front
en emplacements de supply, repli des tireurs purs. Constantes : `RULES_V3`.
Chaque acte du log v3 porte sa cause (`tir`, `choc`, `choc-tenu`,
`melee`, `melee-tireur`) et chaque round sa phase.

v4 (`src/v4/`, `RULES_VERSION_V4 = "4"`, supportée, pas encore active) :
positions 1D PAR STACK ; précision par tir (un jet PRNG par tireur et par
round → touche ou à-côté, pHit dérivée de la distance/portée, de la
vitesse et du supply de la cible, malus en repli) ; les tireurs tiennent
leur distance de fiabilité et reculent en tirant devant une mêlée non
accrochée (bord du champ = acculés) ; le siège ne recule jamais.
Constantes : `RULES_V4`. Holdout réel NON mesuré en v4 (consommé par v3).

v4.2 (`RULES_VERSION_V4 = "4.2"`, balance-v3 16/12 — **version du labo**) :
même moteur `src/v4/`, paramètres `RULES_V4_2` = v4 + leviers d'équilibrage
de la mêlée (feedback « les tireurs règnent, les éléphants ne font rien »).
La v4 d'origine reste supportée et rejouée bit-à-bit sous
`RULES_VERSION_V4_0 = "4"` (`RULES_V4`, leviers à 0 ; golden v4 / v4-form
inchangées). Leviers, sources et valeurs : `src/v4/rules.ts` § 4.2 —
L1 front par profondeur (files ⌈n/rangs⌉ bornées par le front adverse,
rangs qui frappent = allonge/2·size ; le front v4 reste un plancher),
L2 armes de mêlée de zone du dataset (½ des victimes ⌊rayon/size⌋),
L3 choc des éléphants + ligne ébranlée (≥ 35 % de pertes) qui ne tient
plus la charge, L4 repli des tireurs À PIED à ½ pas, L5 `armorTyped`
« ranged » du dataset (cavalerie/éléphants ×0,8), L7 sprint de charge de
la cavalerie (×1,87 sur 100 m). Munitions (L6) et sprint d'infanterie :
évalués, écartés (0). Banc : `npx tsx tools/balance-melee-v4-2.ts
[--levers] [--gates]` → `tools/output/balance-melee-v4.2.md` ; golden :
`src/data/golden-v4.2.json` (`tools/regen-golden-v4.ts --v4.2`).
**Breaking change d'équilibrage assumé (BÊTA)** : les liens du labo (sans
version dans le hash) rejouent désormais en 4.2 — issues différentes.
**L8 front partagé entre doublons** (intégration vague 3) : les copies
d'une même unité (limits-v3, stackIds `id#n`) qui frappent la même cible
au contact partagent le budget de frappeurs de la troupe fusionnée — scinder
une troupe ne multiplie plus ses frappeurs. Sans doublon : aucun effet
(goldens inchangées). Banc : `tools/split-front-v4-2.ts` →
`tools/output/split-front-v4.2.md`. Le panel des gates (`tools/panel-v3.ts`)
reste figé sur le roster historique (`units.ts`), pas sur l'extension.

`RULES_VERSION = "1"`. Tout rééquilibrage = bump + régénération golden +
rapport d'équilibrage. Le moteur garde les N dernières versions actives
(support multi-versions : prévu au premier bump, v0 = "1" strict).

## Vague 2 (v4) — positions initiales libres + formations par troupe

Entrées OPTIONNELLES par stack (`StackInput`), v4 uniquement — les autres
versions les refusent (`SimError unsupported-option`), sans bump de
version : sans elles, log bit-à-bit identique (golden v4 rejouées).

- `x` (mètres, centre de la troupe, axe A→B) : remplace le placement auto
  de CETTE stack. g = ouverture v4 inchangée (`openingGapV4`) ; camp A
  `[0, g/2 − 5 m]`, camp B `[g/2 + 5 m, g]` (`campBoundsV4`, mm) ; hors
  champ / hors camp → `SimError invalid-position` (jamais de clamp).
- `formation` : clé de `FORMATIONS[famille]` (`src/formations.ts`, valeurs
  de formations-v7, marquées [F]/[S]/[P]) ; null = défaut de rôle ; clé
  hors famille → `SimError invalid-formation`. Famille :
  `formationFamilyOf(unit)` (mapping du contrat inter-lanes).
- Effets = RAPPORT à la formation par défaut du rôle (les stats du roster
  sont celles de la formation habituelle) : vitesse, frappeurs au contact,
  attaque, défense de face / de flanc (2e attaquant de contact du round),
  bonus de choc donné / reçu (carré et hérisson TIENNENT la charge),
  dégâts de tir / d'artillerie subis, fraction de tir (un tirage PRNG par
  tireur TIRANT), précision, concentration du siège. Rapports et produits
  bornés à [0,25 ; 4] ; défaut = ×1 exact, aucune arithmétique ajoutée.
- Golden dédiées : `src/data/golden-v4-form.json`
  (`npx tsx tools/regen-golden-v4-form.ts`) ; tests
  `tests/ws-sim/formations.test.ts`.

## Laboratoire de bataille (BÊTA) — page publique

`public/lab/battle-table.html` (lien de nav « Labo de bataille · BÊTA ») est
générée par `node diorama3d/build.mjs` puis copiée telle quelle dans
`public/lab/`. Page autonome (Three.js + moteur inlinés, aucune ressource
distante) :

- `lab/entry.ts` est bundlé par esbuild avec le moteur **v4 tel quel**
  (`simulateV4`) : la page re-simule dans le navigateur la composition lue
  dans le hash d'URL (`#s=<seed>&b=<budget|0>&A=<id*n,…>&B=…`, ids sans
  `WarSelection/`, ordre = placement latéral). Même lien → même bataille.
- `lab/battle-lab.ts` (hors moteur, testé par `tests/ws-sim/battle-lab.test.ts`) :
  sérialisation du lien, seuils du composeur, bilan par escouade, effectifs
  par round, état vivant d'une stack (report des dégâts = règle moteur),
  presets.
- **Troupes illimitées + doublons** (limits-v3) : plus de plafond de jeu.
  `LAB_WARN` = avertissements NON bloquants (jauge ambre + phrase) au-delà
  de 200 soldats ou 16 troupes par armée (200 contre 200 : aucun
  avertissement) ; `LAB_LIMITS` = seuils techniques DURS (64 troupes,
  1 000 / troupe, 10 000 / armée, budget libre ou 1–100 000). Le moteur v4
  admet la même unité dans plusieurs stacks : stackId `id` (1re
  occurrence), puis `id#2`, `id#3`… (`src/stacks.ts` : `stackIdsOf`,
  `unitIdOf`) ; clés du log `A:id#2`, stats partagées (`bands[id#2]` =
  alias), bilan distinct par stack (« Archers n°2 »). 64 stacks / camp en
  v4 ; v1/v2/v3/v5 inchangées (doublon refusé, 12 stacks). Lien : l'id
  répété est accepté ; un lien sans doublon est inchangé octet près. Banc :
  `node --expose-gc --experimental-strip-types tools/perf-limits-v3.ts` ;
  QA navigateur : `diorama3d/qa/limits-v3.test.mjs`.
- Sans hash : la page s'ouvre sur le composeur, chargé avec la grande
  bataille (seed 18, `diorama/data/duel.json`, identique au caractère près).
- **Composer la bataille** (compose-v2) : assistant en 4 étapes (Bataille ·
  Armées · Terrain · Lancer), gabarits `diorama3d/compose/compose.{html,css,js}`
  injectés par `build.mjs` (le JS n'est pas dans le `String.raw` de la scène).
  Étape 3 = placement libre à l'échelle (mètres) + formation par troupe.
- Lien étendu, **purement additif** : `&fA=<clé,…>&xA=<m,…>` (idem `fB`/`xB`),
  listes alignées sur `A`/`B`, case vide = défaut. `fA` = clé de formation du
  contrat (`FORMATIONS`, `familyOf`), `xA` = centre de la troupe en mètres sur
  l'axe A→B, dans la zone du camp (`deployZone` : A ≤ g/2 − 5, B ≥ g/2 + 5,
  g = `openingGap`/1000). Sans placement, le hash est celui d'avant, octet
  pour octet ; un ancien décodeur ignore ces paramètres.
- Intégré au moteur v4 (sim-form-v2, 16/12) : la sonde au chargement
  (`ENGINE_PLACES`) est vraie, la bataille part des positions et formations
  du lien. Le mapping de familles et les clés viennent du moteur
  (`src/formations.ts`) ; `familyOf`/`FORMATIONS` du labo en dérivent. Un lien
  hors zone est refusé par l'UI avant simulation (g = `openingGapV4`).
  Repli conservé : sur un moteur qui ignorerait `x`/`formation`, placement
  auto + note. L'ordre latéral
  (haut → bas) reste de la présentation (couloirs du rendu 3D).
- Tests d'interaction : `diorama3d/qa/compose-v2.test.mjs` (Playwright,
  page servie en statique, `URL=` / `HEAD_URL=`).

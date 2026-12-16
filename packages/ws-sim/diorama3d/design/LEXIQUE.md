# Lexique figé — Laboratoire de bataille (refonte « Composer la bataille »)

Version 1, 16/12/2026, lot L3 (design-v3). Source : cadrage `20261216-1024_dev-analyste_cadrage-refonte-bataille.md`, §4.1 complété ; points ouverts §6.4 arbitrés ci-dessous.

**Règle** : l'interface parle au non-joueur. Un terme technique n'apparaît que s'il n'a pas d'équivalent courant, et il porte alors une infobulle « ? » d'une phrase. Le code, les liens de partage et le journal technique gardent leurs noms internes (`supply`, `seed`, `stack`, `A`/`B`) : le lexique ne vise que les libellés affichés.

## 1. Arbitrages (§6.4 du cadrage)

| Point | Décision | Raison (pour le non-joueur) |
|---|---|---|
| Troupe / Régiment / Escouade | **Troupe** | C'est un mot courant, sans échelle implicite. Un « régiment » compte un millier d'hommes, ce qui sonne faux pour 8 cavaliers ; une « escouade » (une dizaine) est du jargon et sonne faux pour 23 piquiers. Le pluriel « vos troupes » se lit naturellement. |
| Armée bleue-rouge / Camp A-B | **Armée bleue / Armée rouge**, avec la lettre A/B en petit | La couleur est ce que l'œil voit déjà sur le terrain et dans les jauges, alors que A et B sont arbitraires. La lettre reste discrète pour le lien de partage et le journal. La couleur n'est jamais seule : elle est toujours accompagnée du libellé (daltonisme). |
| Coût / supply | **Coût** (en points) ; « Budget de l'armée » | « Supply » est un anglicisme de jeu de stratégie ; « coût » se comprend sans explication. L'infobulle cite « supply » pour que les connaisseurs du jeu fassent le lien. |

## 2. Table des termes (interface)

| Actuel (labo v4) | Figé (interface) | Niveau | Infobulle « ? » (si le terme reste) |
|---|---|---|---|
| supply | **Coût** (points) | essentiel | Ce que coûte l'armée, en points. Dans le jeu, on parle de « supply ». |
| Budget supply | **Budget de l'armée** | essentiel | Le nombre de points que chaque armée peut dépenser. Chaque soldat coûte des points selon sa puissance. |
| budget 0 / sans plafond | **Budget libre** (Réglages avancés) | technique | — (case à cocher explicite : « pas de plafond ») |
| seed | **N° de bataille** (Réglages avancés) | technique | Le numéro qui fixe le hasard de la bataille. Le même numéro rejoue exactement la même bataille. |
| seed aléatoire | **Aléatoire** (bouton) | technique | — |
| preset | **Bataille** (carte de scénario) | essentiel | — |
| Vide | **Créer la mienne** | essentiel | — |
| composeur | **Composer la bataille** (assistant en 4 étapes) | essentiel | — |
| escouade / stack | **Troupe** | essentiel | — |
| effectif / count | **Soldats** (« 10 / 12 ») | essentiel | — |
| Camp A / Camp B | **Armée bleue / Armée rouge** (A/B en petit) | essentiel | — |
| couloir | *supprimé* (placement libre) | — | — |
| — (nouveau) | **Zone de déploiement** | utile | — (libellé visuel « Déploiement bleu / rouge ») |
| — (nouveau) | **No man's land** | utile | La bande centrale entre les deux zones : personne ne s'y déploie, c'est là que les armées se rencontrent. |
| autoPlacement | **Placement auto** | utile | — |
| — (nouveau) | **Formation** | essentiel | La façon dont les soldats se rangent. Elle change ce que la troupe fait bien et ce qu'elle craint. |
| — (nouveau) | **Cap** (« cap +15° ») | technique | — (affiché en petit ; « Face à l'ennemi » remet à 0°) |
| allonge / portée 17–130 | **Portée : courte / moyenne / longue** (≤ 20 / ≤ 110 / > 110) ; valeur brute en Détails | utile | Distance à laquelle la troupe peut frapper : courte = au contact, longue = tir de loin. |
| zone de fiabilité 73,5–86,2 | **Tir précis jusqu'à 86** | utile | En deçà de cette distance, les tirs touchent presque toujours ; au-delà, ils se dispersent. |
| dégâts/s 7,2 | **Attaque** (jauge 1–5, relative à l'âge) ; valeur en Détails | utile | Puissance de frappe comparée aux autres troupes du même âge, de 1 à 5. |
| armure 1,6 | **Protection** (jauge 1–5) ; valeur en Détails | utile | — (le mot suffit) |
| vitesse 50 | **Vitesse** (jauge 1–5) ; valeur en Détails | utile | — |
| « contre Cavalier ×2,6 » | **Fort contre : cavalerie** / **Faible contre : …** | utile | — |
| cls / kind | **Famille** : Infanterie · Piquiers et hallebardiers · Tireurs · Cavalerie · Machines | utile | — |
| âge 3 | **Âge 3** (badge) | utile | — (onglets du catalogue ; « Âge » est un mot du jeu, suffisamment parlant) |
| Tags « Terrestre, Vivant » | *supprimé* (Détails techniques seulement) | technique | — |
| PV / PV effectifs | **Santé** (« 513 / 660 ») | essentiel | Les points de vie qui restent à toute la troupe, au même instant que le nombre de soldats. |
| infligés / reçus | **Dégâts infligés · Dégâts subis** (effectifs, depuis le début) | essentiel | Dégâts réellement utiles depuis le début de la bataille : les coups sur des soldats déjà tombés ne comptent pas. |
| dégâts bruts (overkill compris) | **Dégâts bruts** (Détails techniques) | technique | — (sous-libellé : « avec l'excès sur des soldats déjà tombés ») |
| précision 55 % | **Précision** (Détails techniques) | technique | — |
| distance tenue 90,5 | **Distance tenue** (Détails techniques) | technique | — |
| règles v4 / v5 | **Règles** (Réglages avancés, Détails) | technique | La version des règles de combat utilisée pour simuler la bataille. |
| round | **Round** (ligne de statut) | essentiel | — (mot courant en français ; le statut le complète en phrase : « Round 6 · les deux armées se battent au contact ») |
| debout | **debout** (score : « 23 / 26 ») | essentiel | — |
| nom barré (anéantie) | badge **anéantie** | essentiel | — |
| Bilan round | *supprimé* (une information = un endroit : le score en direct) | — | — |
| lien de partage | **Copier le lien** | essentiel | — (toast : « il rejoue exactement cette bataille ») |
| Lancer | **Lancer la bataille** (bouton ambre) | essentiel | — |

## 3. Formations affichées (2 à 4 par catégorie, la première est le défaut)

| Catégorie | Formations |
|---|---|
| Piquiers et hallebardiers | **Phalange** · Hérisson · Colonne de marche |
| Archers et arbalétriers | **Ligne dispersée** · Rangs serrés |
| Mousquetaires et tireurs à poudre | **Ligne (3 rangs)** · Carré · Colonne |
| Infanterie de mêlée | **Mur de boucliers** · Tortue · Coin |
| Cavalerie de choc | **Ligne (en muraille)** · Coin · Colonne |
| Cavalerie légère, archers montés | **Harcèlement dispersé** · Ligne de charge |
| Machines | **Batterie groupée** · Batterie dispersée |

Chaque formation affiche : un schéma en points, une phrase « ce que ça fait », une puce + et une puce −, et une référence historique en petit (« Inspiré de : … »). Les textes sont dans `maquettes/etape-3-terrain.html` (constante `FORM`).

## 4. Phrases types (validation, en clair, à l'étape fautive)

- « L'armée rouge dépasse son budget de 6 points (46 / 40). Retirez des soldats ou augmentez le budget. »
- « L'armée bleue n'a aucune troupe. Ajoutez-en au moins une. »
- « L'armée bleue a 9 troupes : 8 au plus. Retirez-en 1. »
- « L'armée rouge compte 170 soldats : 160 au plus. »
- Terrain : « Refusé : les Hallebardiers chevaucheraient les Piquiers. » / « Refusé : les Piquiers doivent rester dans la zone rouge. »
- Écart : « L'armée rouge coûte 15 % de moins (34 points contre 40). »

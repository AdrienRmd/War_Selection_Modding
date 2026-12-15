# Anti-solveur du défi quotidien — design (R0.5, AVANT toute UI)

**Problème** (revue Claude 15/12, point c.1) : le moteur tourne côté client
à < 1 ms par simulation, avec adversaire et seed du jour publics. Un script
de hill-climbing teste des milliers de compositions en minutes et trouve
l'optimum → le classement D1 est mort le premier jour.

## Design retenu (arbitrage orchestrateur, à implémenter en R2)

### 1. Le score n'est pas « gagné/perdu », c'est un taux de victoire sur des seeds SERVEUR secrètes

- Le serveur dérive **M seeds de scoring** (ex. 64) de
  `fnv1a32(seedJour + "|" + k + "|" + SEL_SECRET)` où `SEL_SECRET` est un
  secret serveur révélé **après la clôture UTC du jour** (transparence
  a posteriori : n'importe qui peut re-vérifier les scores après révélation).
- Score d'une soumission = taux de victoire de la compo du joueur contre
  l'adversaire du jour sur ces M seeds (+ départage ci-dessous).
- La re-simulation serveur reste la SEULE source de score (A1/A2) — le
  client n'envoie que `{seed, inputs, rulesVersion}`.

### 2. L'aperçu client utilise D'AUTRES seeds

- Le client simule librement sur `fnv1a32(seedJour + "|" + k + "|" + "public")`
  — seeds publiques, différentes des seeds de scoring.
- Un solveur qui optimise sur les seeds d'aperçu **sur-apprend** : son score
  réel sur les seeds secrètes régresse vers la performance « honnête » de
  sa compo (la dispersion ±15 % du moteur rend l'optimisation seed-spécifique
  peu généralisable — c'est mesurable : différence de score
  optimisé-public vs scoré-secret).

### 3. Départage défini (les optima ex æquo ne polluent pas le classement)

Ordre de départage, versionné avec `rulesVersion` :
1. taux de victoire (décroissant) ;
2. **ratio de pertes infligées/subies** (décroissant) ;
3. rounds de victoire moyens (croissant — gagner vite départage) ;
4. timestamp de soumission (premier arrivé gagne, déterministe).

### 4. Coût d'attaque : 1 soumission scorée par jour (F6)

- Déjà cadré : une seule soumission scorée par joueur et par jour UTC
  (409/429 sur la 2e) — le hill-climbing en ligne ne peut pas itérer sur
  les seeds secrètes : chaque essai coûte un jour.
- Throttle A3 (patron auth_attempts, 429 + Retry-After) sur l'endpoint.

### 5. Honnêteté assumée (limites documentées)

- Un solveur qui trouve LA composition objectivement optimale (celle qui
  gagne ~100 % sur TOUTES les seeds) gagne quand même : les gates
  d'équilibrage (aucune compo > 60 % vs panel, cycle PFC) sont la vraie
  défense — le défi doit être conçu pour que l'optimum demande de la
  COMPRÉHENSION des contres, pas de la brute force. Les gates R1 v2
  (`tools/output/balance-rules-v2.md`) mesurent cet état : FAIL actuel
  documenté (compo melee+ranged dominante) → levier du prochain bump.
- Le secret n'est pas cryptographiquement éternel : révélé à la clôture,
  il protège la fenêtre de jeu seulement — c'est le modèle Wordle-sportif
  voulu (pas de jackpot à voler, zéro monétisation).

## Squelette d'API serveur (R2 — pas d'implémentation ici)

```ts
// worker/lab/submit.ts (esquisse, hors périmètre R0.5)
// 1. zod strict : { seed: string(dateUTC), inputs: ArmyInput,
//    rulesVersion: "2" } — bornes A3 identiques au moteur (SimError).
// 2. re-simulation : for k in 0..63:
//      log = simulate({ seed: fnv1a32(`${seedJour}|${k}|${SECRET}`),
//                       armyA: inputs, armyB: challenge.enemy,
//                       rulesVersion: "2", budgetSupply: challenge.budget })
// 3. score = wins/64 ; départage = [ratio pertes, rounds moyens, created_at].
// 4. écriture D1 (lab_submissions) UNIQUE (user, jour) + streak — jamais
//    d'état client.
// 5. après clôture UTC : publier { selSecret, seeds[], logs-hash } pour
//    vérification communautaire (transparence a posteriori).
```

**Interdits inchangés** : le client n'envoie jamais score/log/état (A1) ;
le classement n'est alimenté QUE par re-simulation (A2) ; aucun timer (A4).

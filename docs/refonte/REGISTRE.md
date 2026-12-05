# Registre de propriété des fichiers — refonte WS ATLAS (M1 à M6)

Établi par M0 le 05/12/2026. Plan de référence : `~/rapports/20261205-2030_claude_consultation-ws-atlas.md`.

**Règle :** un fichier n'a qu'**un seul écrivain** par mission. Tout fichier hors de ton périmètre se modifie par une demande à l'intégrateur (M7), jamais directement. Les fichiers **figés par M0** n'acceptent que des **ajouts compatibles** : nouveaux champs optionnels, nouvelles clés, nouveaux exports. Pas de renommage, pas de suppression, pas de changement de type.

## Organisation git

- Une branche `refonte/mX` par mission, créée depuis `vps` (après le merge de M0), dans un worktree `~/war_selecion-mX`. Dans le worktree, `node_modules` est un **lien symbolique** vers `~/war_selecion/node_modules`.
- Merge `--no-ff` dans `vps` par l'intégrateur (M7) seul. `git push origin vps:experiments` uniquement aux points de déploiement. **Jamais de force-push.**

### RAM

- **Interdit** : `npm run build`.
- **Autorisé** : `npx tsc --noEmit -p .` et `npx vitest run <fichiers> --maxWorkers=1`.
- 4 agents simultanés au maximum.
- Un `vinext dev` éphémère pour la vérification visuelle est toléré : environ 700 Mo, port ≥ 5190, à arrêter juste après.

## ⚠️ Contrat de récolte : point critique tranché en M0

**Résultat du `grep -rn buildReplayDigest ~/War-Selection` :** le récolteur **n'a pas de copie** du digest.

- Le cron est défini dans `/etc/cron.d`, toutes les 2 h à `:30`, et lance `bash ~/war_selecion/scripts/replay-nightly.sh --backfill 300`.
- Ce script exécute `scripts/replay-nightly.mjs`, qui **importe directement** `../lib/replay/{parser,context,analysis,digest}.ts` via `node --import tsx`, **depuis l'arbre de travail `~/war_selecion`**.
- Les seules autres occurrences sont deux fichiers inertes : une copie de hotfix périmée, `~/War-Selection/staging/hotfix-20261101-wt/lib/replay/digest.ts`, et un harnais e2e de validation.

**Conséquences pour toutes les missions :**

1. **Le digest v4 n'a pas besoin de copie côté récolteur.** Dès que `lib/replay/digest.ts` produit les champs v4 dans `~/war_selecion`, la récolte nocturne les envoie. M6 n'a donc rien à dupliquer : son rôle se limite au backfill et à `/admin/ingest`.
2. **Tout merge dans `~/war_selecion` qui touche `lib/replay/**` (ou ce que ces fichiers importent, comme `lib/researches`) prend effet au run cron suivant**, *avant même le déploiement*. Un `digest.ts` cassé, c'est une récolte cassée. Donc :
   - merger M1 dans `vps` **seulement après** `tsc --noEmit` et `vitest` au vert ;
   - et seulement **après** que le serveur déployé accepte le v4 (fait en M0 : le `cleanDigest` v4 est en production).
3. Le serveur **ignore** silencieusement un champ v4 invalide (jamais de 400). Un bogue de calcul v4 dégrade donc la donnée sans bloquer l'ingestion. Le v3 reste accepté à l'identique (tests `tests/replay-digest-v4.test.ts` et `tests/replay-ingest.test.ts`).
4. `scripts/replay-nightly.{sh,mjs}` appartiennent à **M6**. Aucune autre mission ne les touche. `/etc/cron.d` reste **intouchable** (sinon `cron-edit`).

## Fichiers figés par M0 (ajouts compatibles uniquement)

| Fichier | Contenu figé | Qui peut ajouter |
|---|---|---|
| `lib/replay/digest.ts`, types `DigestPlayer` / `ReplayDigest` | champs v4 `rf rw ri c b rs am rt`, `v`, `DIGEST_VERSION=4`, `DIGEST_V4_BOUNDS` | **M1** (calcul dans `buildReplayDigest`) |
| `lib/replay-stats.ts` → `cleanDigest` | validation v4 (bornes, ignore-si-invalide) | M1 (`applyReplayStats` : alimentation des benchmarks) |
| `drizzle/0019_replay_benchmarks.sql`, `db/schema.ts` → `replayBenchmarks` | table `(mode, season, metric)` unique, `n`, `p10` à `p99` REAL | personne (nouvelle migration 0020+ si besoin) |
| `lib/replay/rating.ts` | `RATING_AXES`, `BENCHMARK_METRICS`, `AXIS_METRICS`, `BenchmarkQuantiles`, `BenchmarksResponse`, `percentileFromQuantiles`, `percentileWithin`, `gradeOf`, `GRADE_THRESHOLDS`, `combineScore`, `toDigestRating`, `PlayerRating`, `Exploit`, `playerMetrics` | **M1** (`ratePlayer`, `buildExploits`) |
| `components/charts/types.ts` | props de `AreaStack`, `LineMulti`, `Bars`, `Radar`, `PercentileBar`, `Sparkline`, `Gantt` | **M2** |
| `components/motion/**` | `useMotionOK`, `Reveal`, `Tilt`, `Spotlight`, `Counter` | intégrateur seul |
| `app/ds/tokens.css`, `app/ds/ds.css` | jetons et primitives | intégrateur seul ; une mission qui a besoin d'un jeton le demande à l'intégrateur |
| `lib/i18n/catalog/{en,fr,zh,types,index}.ts` | API `makeT`, `translateKey`, `CatalogKey` | **chaque mission ajoute SA section** (voir plus bas) dans les 3 langues |
| `components/atlas-shell.tsx`, `atlas-nav.tsx`, `site-footer.tsx` | shell, menu, footer | intégrateur seul |
| `app/layout.tsx` | ordre CSS (design system en dernier), script `ds-js`, préchargement des polices | intégrateur seul ; M4 pour le passage à EN par défaut (`requestLocale`, `lib/page-metadata.ts`) |

### Sections du catalogue i18n par mission

Chaque mission n'écrit que dans sa section. En cas de conflit, ce sont des ajouts disjoints : merge trivial.

| Section | Mission |
|---|---|
| `common.*`, `nav.*`, `footer.*` | M0, puis intégrateur |
| `replay.*` (note, axes, onglets, comparateur, exploits) | M1 (libellés moteur), M3 (UI) |
| `charts.*` | M2 |
| `home.*` | M4 |
| `players.*`, `rank.*` | M5a |
| `pages.*` (archives, créateurs, mods, live, légal) | M5b |
| `admin.ingest.*` | M6 |

## Périmètres exclusifs par mission

| Mission | Écrit dans (exclusif) | Lit / consomme |
|---|---|---|
| **M1 Moteur** | `lib/replay/digest.ts` (calcul v4 + `v: DIGEST_VERSION`), `lib/replay/rating.ts` (implémentations), `lib/replay-benchmarks.ts` (nouveau), `lib/replay-stats.ts` (`applyReplayStats` → benchmarks), `app/api/replay/benchmarks/**` ou l'action `benchmarks` de `app/api/replay/[[...path]]/route.ts`, `tests/replay-*.test.ts` hors fichiers M0 | types M0 |
| **M2 Graphiques** | `components/charts/*.tsx` (hors `types.ts`), `app/dev/charts/**` (noindex), `tests/charts-*.test.ts` | `types.ts`, jetons `--ds-viz-*`, `useMotionOK` |
| **M3 Replay UI** | `app/replay/**`, `components/replay-v2/**`, `app/replay.css` puis sa suppression en fin de mission, suppression de `components/replay/**` en fin de mission | M1 (`rating`, benchmarks), M2 (charts), sur bouchons au départ |
| **M4 Accueil et 3D** | `app/page.tsx`, `components/hero3d/**`, `lib/page-metadata.ts` (repli EN), `app/atlas.css` (sections hero) | motion, jetons |
| **M5a Joueurs** | `app/players/**`, `app/player/**`, `app/season-statistics/**`, `app/players.css` | types M1 (`PlayerRating`, insigne de rang) |
| **M5b Autres pages** | `app/{maps,units,researches,modding,createurs,mods,workbench,steam,legal,privacy,terms,methodologie,contact,submit,submissions}/**` et leurs CSS dédiées (suppression progressive) | jetons, motion |
| **M6 Récolte** | `scripts/replay-nightly.{sh,mjs}`, `scripts/backfill-digest-v4.mjs`, `app/admin/ingest/**`, `~/War-Selection/**` (docs, état) | contrat d'ingestion, digest v4 |
| **M7 Intégrateur** | `app/layout.tsx`, shell, `app/ds/**`, `components/motion/**`, `package.json`/lock (retrait de recharts et chart.js en fin de refonte), `app/globals.css`, `app/pro.css`, `app/command.css`, `app/community.css` | tout |

**Fichiers partagés à risque**, à modifier uniquement par l'intégrateur : `app/globals.css`, `app/pro.css`, `app/command.css`, `app/community.css`, `lib/i18n.ts`, `lib/english.ts`, `lib/french.ts`. Ce sont les dictionnaires historiques à clés chinoises : aucune nouvelle entrée pour le nouveau code.

## État de la production après M0

- Migration 0019 appliquée par `deploy/vps/apply-0019.sh` (backup `~/backups/pre-0019-*.tar.gz`). Table `replay_benchmarks` vide (M1 la remplit).
- Le serveur accepte les digests v3 et v4. Le récolteur produit encore du v3 jusqu'au merge de M1.
- Tag de rollback : `pre-refonte-m0`.

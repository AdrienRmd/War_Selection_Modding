# WS ATLAS — Design system « instrument de commandement »

Refonte M0 du 05/12/2026. Ce design system est la source unique pour tout le code de la refonte (M1 à M6).

| Fichier | Contenu |
|---|---|
| `app/ds/tokens.css` | Jetons (`--ds-*`), `@font-face` Geist, remap des sémantiques historiques |
| `app/ds/ds.css` | Base, shell, primitives, préférences d'accessibilité |
| `components/motion/` | `useMotionOK`, `Reveal`, `Tilt`, `Spotlight`, `Counter` |
| `components/charts/types.ts` | Interfaces figées du kit graphique (implémentation : M2) |
| `lib/i18n/catalog/` | Catalogue i18n typé : `en` (référence et repli), `fr`, `zh` |
| `components/i18n-catalog.tsx` | Hook `useT()` et composant `<Tk k="…"/>` |

**Ordre de chargement** (`app/layout.tsx`) : les 11 feuilles historiques, puis `pro.css`, puis `ds/tokens.css`, puis `ds/ds.css`. Le design system est **toujours chargé en dernier**. Les feuilles historiques sont supprimées page par page, au fil des migrations, jamais globalement à l'aveugle.

## Règles pour le nouveau code

1. **Jetons `--ds-*` uniquement.** Ni hex en dur, ni `--ws-neutral-*`. Seul `--ws-amber-400/500` est toléré, via `--ds-amber-*`.
2. **Classes neuves préfixées.** `ds-` pour les primitives, `atlas-` pour le shell, `<mission>-` pour une page (exemple : `rv-` pour replay-v2 — `rp-` est déjà pris par les feuilles historiques `replay.css`/`wsva.css`). Aucun sélecteur d'élément nu (`nav`, `h2`…) dans les nouvelles feuilles.
3. **Libellés via le catalogue typé.** `t("replay.rating")`. Jamais de clé chinoise dans le nouveau code.
4. **Mouvement uniquement via `components/motion`.** Le test reduced-motion n'est jamais réécrit ailleurs.

## Palette

| Rôle | Jeton | Valeur |
|---|---|---|
| Fond | `--ds-bg` | `#07090C` |
| Surface 1 (cartes) | `--ds-surface-1` | `#0D1117` |
| Surface 2 (surélevée, popovers) | `--ds-surface-2` | `#141A23` |
| Surface 3 (survol) | `--ds-surface-3` | `#1B2330` |
| Filet | `--ds-line` | `rgba(255,255,255,.08)` |
| Filet fort | `--ds-line-strong` | `rgba(255,255,255,.14)` |
| Accent de marque | `--ds-amber-400/500` | `#FBBF24` / `#F59E0B` |
| Équipe bleue | `--ds-team-blue` | `#4C8DFF` |
| Équipe rouge | `--ds-team-red` | `#FF5A5F` |

### Encres

Contrastes mesurés (WCAG) :

| Jeton | Valeur | sur `bg` | sur `surface-2` | Usage |
|---|---|---|---|---|
| `--ds-ink-strong` | `#F0F3F7` | 17,9 | 15,7 | titres, chiffres |
| `--ds-ink` | `#C9D1DC` | 13,0 | 11,4 | texte courant |
| `--ds-ink-muted` | `#8B96A5` | 6,7 | 5,8 | secondaire (AA) |
| `--ds-ink-faint` | `#6B7686` | 4,3 | 3,8 | légendes non essentielles (≥ 3:1 seulement) |
| ambre 400 | `#FBBF24` | 11,9 | 10,5 | accent, texte de la pilule `#07090C` sur ambre 11,9 |

### Dataviz

Les données utilisent 6 couleurs catégorielles en **ordre fixe**, jamais cyclées. Elles sont validées pour le daltonisme par `validate_palette.js` (skill dataviz), en mode sombre, sur `#0D1117` et sur `#141A23`, avec le verdict ALL PASS :

- pire écart CVD entre voisins : ΔE 11,1 (jaune ↔ aqua) ;
- pire écart en vision normale : ΔE 20,1 ;
- contraste de chaque couleur ≥ 3:1.

| Slot | Jeton | Hex |
|---|---|---|
| 1 | `--ds-viz-1` | `#338CED` (bleu) |
| 2 | `--ds-viz-2` | `#E76624` (orange) |
| 3 | `--ds-viz-3` | `#00A888` (aqua) |
| 4 | `--ds-viz-4` | `#D28E05` (jaune) |
| 5 | `--ds-viz-5` | `#E24D8B` (magenta) |
| 6 | `--ds-viz-6` | `#9887EF` (violet) |

Les couleurs d'équipe `#4C8DFF` et `#FF5A5F` sont aussi validées : CVD ΔE 23,2 et vision normale ΔE 33,6.

**Règles de la dataviz :**
- Ressources : `--ds-res-food` = viz-4, `--ds-res-wood` = viz-3, `--ds-res-iron` = viz-1.
- Au-delà de 6 séries : regrouper en « Autre » ou passer en petits multiples.
- Nuage de points (toutes les paires comparées) : 3 séries au maximum.
- Statuts `--ds-good/warn/bad` : réservés, toujours accompagnés d'une icône et d'un libellé.
- Lettres de note : `--ds-grade-s` (ambre), `a` (vert), `b` (bleu), `c` (gris), `d` (rouge), via `.ds-grade[data-grade="S"]`.
- Le texte reste toujours dans les encres `--ds-ink-*`, jamais dans la couleur de la série.
- Un seul axe Y : jamais de graphique à double axe.

## Typographie

- **Geist Sans** pour le texte et **Geist Mono** pour les chiffres, les étiquettes en capitales et la pilule. Les fichiers sont auto-hébergés dans `public/fonts/`, avec la licence `OFL.txt` (SIL OFL 1.1).
- Fontes variables de graisse **400 à 600** : ne pas demander 700 ou plus, ce serait du gras synthétique. Sous-ensembles latin et latin-ext. Le chinois retombe sur les polices CJK système (PingFang, YaHei, Noto).
- Les deux fichiers latin sont préchargés (`<link rel=preload>` dans le layout), avec `font-display: swap`.
- **Chiffres** : `.ds-num` (mono tabulaire). `table`, `time`, `[data-num]` et `.stat-value` sont aussi en `tabular-nums`.
- Échelle : `--ds-text-xs` à `--ds-text-3xl`, plus `--ds-text-hero` (clamp). Titres en graisse 600, `letter-spacing: -0.025em`. Étiquettes `.ds-eyebrow` en mono capitales, espacées de 0,14 em.

## Shell

`components/atlas-shell.tsx` (serveur) et `components/atlas-nav.tsx` (client). Les exports historiques `AtlasHeader`, `AtlasFooter` et `PageTitle` sont conservés.

- **Ordre du menu** : pilule ambre **WS ATLAS · REPLAY**, puis Archives (Cartes, Unités, Recherches, Paramètres), Leaderboard, Créateurs, Mods (Bibliothèque, Atelier), et **Live** (`/steam`, avec une pastille verte qui pulse).
- **À partir de 1100 px** : barre en ligne avec menus déroulants (`HeaderMenu`, accessibilité clavier existante).
- **Entre 1100 et 1279 px** : la marque se réduit à l'emblème.
- **En dessous de 1100 px** : pilule, compte, soumettre, puis bouton ≡ qui ouvre un panneau à plat (Échap le referme, un changement de route aussi). Sous 640 px, la pilule affiche « Replay » et « Soumettre » devient une icône.
- **Verre** (`blur(12px) saturate(160%)` + arête haute `--ds-line-highlight`) : **uniquement** la barre, les panneaux flottants et les tooltips (`.ds-glass`). Jamais sur les cartes de données.
- **Lien d'évitement** : `.ds-skip` mène vers `#ds-content` (ancre posée après le header).

## Signatures de mouvement (extraites de NDI)

Motifs relevés dans `/var/www/html/ndi2026/assets/hero-nuit-*.css` et `commun-*.css` :

| Motif NDI | Transposition WS ATLAS |
|---|---|
| `.nuit-nav` : verre `blur(18px) saturate(160%)`, bord haut plus clair, ombre portée | `.atlas-shell-header`, `.nav-menu-panel`, `.ds-glass` (flou ramené à 12 px) |
| `[aria-current]` teinté accent sur fond translucide | liens actifs : texte ambre sur `--ds-amber-soft` |
| pression `.presse` / `:active` → `scale(.96)` + `--ease-spring` | liens, pilule, boutons du shell |
| révélation décalée `animation-delay: calc(var(--i) * 75ms)` | `<Reveal index={i}>` → `--ds-i × --ds-stagger` (70 ms) |
| `html:not(.js)` : contenu visible sans JS | masquage seulement sous `html.ds-js`, avec garde-fou 3 s |
| `:focus-visible { outline: 2px solid accent; outline-offset }` | contour ambre 2 px, décalé de 3 px |
| `.fond-anime` : grain en tuile 96 px | `--ds-grain` (feTurbulence) en tuile 96 px sur `body::after` |
| `radial-gradient` de halo | `.ds-spotlight` : halo radial qui suit le curseur (`--ds-mx/--ds-my`) |
| `prefers-reduced-transparency`, `prefers-contrast: more` | gérés tous les deux (section 4 de `ds.css`) |

- **Easing** : `--ds-ease: cubic-bezier(.2,.8,.2,1)`.
- **Durées** : survols sur 150, 200 ou 250 ms (`--ds-dur-fast/--ds-dur/--ds-dur-slow`), révélation sur 640 ms.

## Primitives de mouvement (`components/motion`)

- **`useMotionOK()`** est la **seule source de vérité**. Il vaut `true` si l'utilisateur ne demande pas `prefers-reduced-motion: reduce` et que la page n'a pas posé `html[data-motion="off"]`. Il vaut `false` au rendu serveur. Côté CSS, la même règle passe par `@media (prefers-reduced-motion: reduce)` dans `ds.css`.
- **`<Reveal index as once>`** : révélation au défilement (IntersectionObserver). Avec reduced-motion, le contenu est visible tout de suite.
- **`<Tilt max spotlight>`** : inclinaison 3D CSS plus projecteur. Inactif au tactile et avec reduced-motion (le projecteur reste, sans inclinaison). **`<Spotlight>`** donne le projecteur seul, pour les cartes de données.
- **`<Counter value decimals format>`** : compteur 0 → valeur à l'entrée dans le champ. Le rendu serveur et reduced-motion affichent la valeur finale. Le nom accessible porte toujours la valeur finale.
- **Squelettes** : `.ds-skeleton`, avec largeur et hauteur fixées par l'appelant à la forme exacte du contenu.

## Points d'attention pour M1 à M6

- La 3D (three.js, M4) passe par un `import()` dynamique, avec `useMotionOK()` à false ⇒ image fixe.
- Les pages historiques héritent déjà de la palette par le remap (`--background`, `--card`, `--border`, `--text-*`, `--font-sans`). Toute régression visuelle d'une page non migrée relève de M5b.
- Le repli du **moteur historique** (`requestLocale` : cookie, puis `Accept-Language`, puis **fr**) n'est **pas** modifié par M0. Le passage à EN par défaut appartient à M4 (risque SEO : canonical, `og:locale`). Le **catalogue typé**, lui, se replie déjà sur `en`.

/** Règles v5 « stats exactes » (demande utilisateur 16/12 : « reprendre
 *  exactement les mêmes stats que sur War Selection ») — entiers uniquement.
 *
 *  PRINCIPE : le combat consomme les champs BRUTS du dataset wsunitstats
 *  (roster src/data/units-v5.ts, généré par tools/gen-roster.mjs) SANS
 *  agrégation : plus de dps aplati, plus d'armure moyenne, plus de courbe
 *  de précision ni de dispersion inventées. Chaque valeur du chemin de
 *  combat vient d'un champ du dataset ; les SEULS paramètres qui n'en
 *  viennent pas sont listés ci-dessous comme HYPOTHÈSES DE MODÉLISATION
 *  (formules du moteur de jeu non publiques) — nommées, documentées, et
 *  jamais retouchées pour faire passer une gate.
 *
 *  Table champ → usage (tout en virgule fixe ×1000, temps en ms) :
 *  - health            : PV d'une unité (cumul de dégâts / health = morts)
 *  - regenerationSpeed : PV/s rendus au blessé de la stack, chaque round
 *  - movement.speed    : ×16 = entier moteur moveSpeed (H-vitesse)
 *  - size              : rayon de collision → largeur de front, rangs,
 *                        victimes des armes de zone
 *  - armorZonal        : distribution (épaisseur, poids) TIRÉE PAR COUP
 *  - armorTyped        : multiplicateur (%) par type de dégâts de l'arme
 *  - weapons[] et turrets[].weapons[] : une arme = un cycle réel
 *      distance.min/max : bande de tir ; distance.stop : un impact déjà
 *      engagé n'est perdu que si la cible est au-delà de stop (H-stop)
 *      attackDelay / attackTime / attacksPerAction : instants des tirs de
 *      l'action (premier à delay, dernier à time, répartis régulièrement)
 *      attacksPerAttack × damage.damagesCount : coups par tir
 *      rechargePeriod : période entre deux débuts d'action (H-cycle)
 *      damage.damages : base (tag 0) + bonus par tag cible, ADDITIFS
 *      damage.damageType : type (ranged/fire) → armorTyped de la cible
 *      damage.areaType/radius/angle : nombre de victimes par coup (H-zone)
 *      projectile.speed : temps de vol (H-projectile)
 *  - supply, tags, cls, age : budget, contres, ciblage (inchangés v1-v4)
 *
 *  HYPOTHÈSES (formules non publiques — cf. rapport v5) :
 *  H-armure   : dégât d'un coup = max(MIN_DAMAGE_PER_HIT, brut × typé% − épaisseur
 *               de la zone tirée). Le dataset (arbre moteur) porte aussi
 *               damage.armorDec = 0 et armorMult = 65536 (= ×1) sur les 343
 *               armes du jeu : neutres, donc omis.
 *  H-cycle    : rechargePeriod court depuis le DÉBUT d'une action ; une
 *               action ne chevauche jamais la suivante : période =
 *               max(rechargePeriod, attackTime).
 *  H-vitesse  : moveSpeed (entier moteur = movement.speed × 16) est en
 *               milli-unités de distance par tick de 50 ms (même convention
 *               que regeneration, en milli-PV par tick : 10 → 0,2 PV/s).
 *               Massier : 608 → 12,16 u/s ; flèche 217,6 u/s (≈ ×18).
 *  H-projectile : projectile.speed en unités de distance par seconde,
 *               trajectoire rectiligne (vol = distance / vitesse).
 *  H-stop     : début d'action si min ≤ d ≤ max ; un impact en vol arrive
 *               tant que d ≤ stop.
 *  H-zone     : victimes par coup = (rayon / taille cible)² (disques
 *               jointifs), × min(angle, AOE_FRONTAL_SECTOR_DEG)/360 pour une
 *               arme frontale, bornées à [1, effectif de la stack cible].
 *  H-dispersion : spread (%) est conservé dans le roster mais N'EST PAS
 *               appliqué : tout coup touche la stack visée (loi de
 *               dispersion du jeu non publique ; un tir dévié dans une
 *               formation dense touche un voisin). Écart signalé.
 *  H-cumul    : dégâts cumulés par stack, morts = cumul / health (report
 *               du reste sur le blessé) — pas de PV individuels.
 *  H-régén    : regenerationSpeed s'applique en continu, y compris au
 *               combat, au seul blessé de la stack.
 *  H-front    : au contact, frappent au plus front × rangs unités :
 *               front = FRONT_WIDTH / (2 × size), rangs = allonge /
 *               (2 × size) (au moins 1).
 *  Doctrine (IA, pas des stats) : ciblage v4 (contre fort > rôle > score
 *  > proximité), tireurs qui s'arrêtent à leur portée max, mêlée qui
 *  marche au contact. PAS de repli en tirant : aucun champ du dataset ne
 *  permet de tirer en mouvement (une stack qui marche ne commence une
 *  action qu'à la fin de son déplacement ; les tourelles tirent en
 *  marchant). PAS de bonus de charge, PAS de dispersion ±15 %, PAS de
 *  courbe de précision : la seule part aléatoire est le tirage de la zone
 *  d'armure, coup par coup.
 *
 *  Bump : incrémenter RULES_VERSION_V5 → régénérer golden v5 (T4/T6). */

export const RULES_VERSION_V5 = "5";

/** Virgule fixe ×1000 (identique v1-v4). */
export const SCALE = 1000;

/** Tick du moteur de jeu (ms) — exporter wsunitstats : « game ticks are
 *  50 ms » (Constants.TICK_TIME). */
export const TICK_MS = 50;

/** Durée d'un round du LOG (ms) — granularité d'affichage, pas de calcul :
 *  les tirs sont résolus à la milliseconde. Identique v4 (2 s). */
export const ROUND_MS = 2000;

/** Limite de rounds avant nul (400 s de bataille). */
export const MAX_ROUNDS = 200;

/** Marge d'ouverture (milli-unités) — identique v4. */
export const OPENING_MARGIN = 10_000;

/** H-front : largeur de front (milli-unités) d'une stack au contact.
 *  40 u = 8 fantassins (taille 2,5) côte à côte, 5 cavaliers (4), 3
 *  éléphants (5,6). Modélisation (aucun champ du dataset). */
export const FRONT_WIDTH = 40_000;

/** H-zone : secteur ennemi (degrés) d'une arme frontale : l'ennemi est
 *  devant, la moitié arrière du disque est hors de la formation adverse. */
export const AOE_FRONTAL_SECTOR_DEG = 180;

/** H-armure : dégât minimal d'un coup après armure (milli-PV). 0 : une
 *  épaisseur ≥ dégât annule le coup (aucun plancher inventé). */
export const MIN_DAMAGE_PER_HIT = 0;

/** armorTyped absent = 100 % (aucun multiplicateur). */
export const ARMOR_TYPED_NEUTRAL_PCT = 100;

/** Diviseur d'affichage de la vitesse dans l'exporter (moveSpeed / 16). */
export const MOVEMENT_SPEED_MODIFIER = 16;

/** Seuil d'un contre réel fort (dégât brut ciblé / dégât de base). */
export const STRONG_COUNTER_RATIO = 2;

/** Ciblage par rôle (doctrine identique v2-v4). */
export const ROLE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  cavalry: ["ranged", "siege", "melee", "cavalry"],
  melee: ["melee", "cavalry", "ranged", "siege"],
  ranged: ["melee", "cavalry", "ranged", "siege"],
  siege: ["melee", "ranged", "cavalry", "siege"],
};

/** Constantes v5 regroupées (export public unique). */
export const RULES_V5 = {
  version: RULES_VERSION_V5,
  TICK_MS,
  ROUND_MS,
  MAX_ROUNDS,
  OPENING_MARGIN,
  FRONT_WIDTH,
  AOE_FRONTAL_SECTOR_DEG,
  MIN_DAMAGE_PER_HIT,
  ARMOR_TYPED_NEUTRAL_PCT,
  STRONG_COUNTER_RATIO,
} as const;

/** Forme des paramètres v5 (outillage : simulateV5With). */
export type ParamsV5 = { readonly [K in Exclude<keyof typeof RULES_V5, "version">]: number };

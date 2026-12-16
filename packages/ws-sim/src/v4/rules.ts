/** Règles v4 « précision & tirailleurs » (demande utilisateur 16/12) —
 *  entiers uniquement (fixe ×1000, probabilités en pour-mille).
 *
 *  Ce qui change par rapport à v3 :
 *  1. POSITIONS 1D PAR STACK : chaque stack a sa propre abscisse x (A part
 *     de 0 et regarde vers +x, B part de l'ouverture et regarde vers −x).
 *     La distance d'un duel de stacks = |xa − xb|. Les stacks ne marchent
 *     plus au pas d'une « tête » de camp : la mêlée avance pendant que les
 *     tireurs tiennent leur position (le front se dissocie).
 *  2. PRÉCISION PAR TIR : chaque tireur d'une stack lance un jet PRNG par
 *     round → touché ou à-côté. pHit (‰) DÉRIVÉE des stats :
 *       pHit = courbe(distance, portée, classe)
 *            × esquive(vitesse de la cible, vitesse médiane de l'âge du tireur)
 *            × gabarit(supply de la cible, supply médian de l'âge)
 *            × (KITE_ACC_PCT % si le tireur recule en tirant)
 *     bornée à [P_FLOOR, P_CAP]. Dégâts sur les TOUCHES seulement ; une
 *     touche vaut dps × 1000 / P_MAX(classe) (ESPÉRANCE à mi-portée contre
 *     la cible médiane de l'âge = dps du dataset, comme v3) ; armure par
 *     touche inchangée.
 *  3. STANDOFF DES TIREURS : un tireur ne ferme JAMAIS la distance sous sa
 *     DISTANCE DE FIABILITÉ (hold = borne haute de la zone où pHit ≥
 *     REL_PCT % du plateau). Si une mêlée/cavalerie de choc ennemie va
 *     entrer dans cette bande ce round, il RECULE en tirant (pas de repli =
 *     pas de marche × KITE_STEP_PCT %, i.e. sa vitesse du moment), borné
 *     par le bord du champ
 *     (FIELD_DEPTH derrière sa ligne de départ). Le siège ne recule pas.
 *  Le reste (choc asymétrique, front en supply, armure plancher, ciblage
 *  par rôle et contres réels) est repris de v3.
 *
 *  Bump : incrémenter RULES_VERSION_V4 → régénérer golden v4 + rapports
 *  d'équilibrage (jamais silencieusement — T4/T6).
 *  4.2 (balance-v3) : RULES_VERSION_V4 = "4.2" (RULES_V4_2, leviers § 4.2
 *  ci-dessous) ; la v4 d'origine reste rejouable sous RULES_VERSION_V4_0 =
 *  "4" (RULES_V4, leviers coupés). */
import { UNITS } from "../data/units.ts";
import { UNITS_V5 } from "../data/units-v5.ts";

/** Version v4 COURANTE (labo, nouvelles simulations v4) : « 4.2 » =
 *  équilibrage mêlée balance-v3 (16/12). Leviers ci-dessous (§ 4.2). */
export const RULES_VERSION_V4 = "4.2";

/** v4 d'ORIGINE, GELÉE (leviers 4.2 tous coupés) — toujours supportée et
 *  rejouée bit-à-bit (golden v4 / v4-form). */
export const RULES_VERSION_V4_0 = "4";

/** Échelle de virgule fixe (×1000) — identique v1..v3. */
export const SCALE = 1000;

/** Durée abstraite d'un round (s). */
export const ROUND_SECONDS = 2;

/** Limite de rounds avant nul. */
export const MAX_ROUNDS = 200;

/** BANDE DE CONTACT (fixe) — dérivée : plus longue allonge de mêlée du
 *  roster (identique v3). Portée au-delà = tireur. */
export const CONTACT_BAND: number = UNITS.reduce(
  (max, u) => (u.cls === "melee" && u.range > max ? u.range : max),
  0,
);

/** Ouverture = plus longue portée + pas des deux plus rapides + marge. */
export const OPENING_MARGIN = 10_000;

/** Pas de marche : vitesse × ROUND_SECONDS × MARCH_PCT % (identique v3). */
export const MARCH_PCT = 15;

/** Profondeur de champ derrière chaque ligne de départ (fixe) : un
 *  tirailleur qui recule finit par buter sur le bord (« acculé »).
 *  RÉGLÉE sur le panel synthétique (400 → 100) : c'est le levier qui
 *  borne le kiting « gratuit » (archer monté d'âge 2 : 100 % → ≤ 60 %
 *  contre le panel) SANS toucher à la règle « rapide fuit, lent
 *  rattrapé » ni au malus de précision en repli (sans effet mesurable
 *  sur les gates : cf. tools/output/balance-rules-v4.md). */
export const FIELD_DEPTH = 100_000;

/** Pas de repli en % du pas de marche : 100 = « repli à la vitesse du
 *  moment » (demande utilisateur) — le coût du repli est porté par la
 *  PRÉCISION (KITE_ACC_PCT), pas par la vitesse. RÉGLÉ sur le panel
 *  synthétique (v3 : 75 ; 100 → gate 1 PASS à l'âge 4, mêmes cycles). La
 *  vitesse du dataset décide seule : tirailleur plus rapide que son
 *  poursuivant = insubmersible jusqu'au bord ; plus lent = rattrapé. */
export const KITE_STEP_PCT = 100;

/** Malus de PRÉCISION d'un tireur qui recule en tirant (pHit × %). */
export const KITE_ACC_PCT = 60;

/** COURBE DE DISTANCE (constantes de forme, ‰) — plateau de P_MAX de la
 *  portée min jusqu'à OPT_PCT % de la bande [min, max] (mi-portée), puis
 *  décroissance linéaire jusqu'à P_EDGE à la portée max.
 *  - tireurs : courbe NETTE (900 → 300) ;
 *  - siège  : courbe PLATE (650 → 450) — engin lent, tir de zone. */
export const OPT_PCT = 50;
export const P_MAX_RANGED = 900;
export const P_EDGE_RANGED = 300;
export const P_MAX_SIEGE = 650;
export const P_EDGE_SIEGE = 450;

/** Zone de FIABILITÉ : distances où la courbe vaut ≥ REL_PCT % du plateau
 *  (de la mi-portée à `relHi`). Distance de maintien d'un tireur = relHi. */
export const REL_PCT = 85;

/** ESQUIVE : facteur‰ = 1000 × (EVADE_K + 1) × réf / (EVADE_K × réf + v),
 *  réf = vitesse MÉDIANE de l'âge du tireur (dérivée du dataset). v = réf →
 *  ×1 ; cavalerie 125 contre réf 55 → ×0,68 ; siège 25 → ×1,2. */
export const EVADE_K = 2;

/** GABARIT : facteur‰ = 1000 × (SIZE_K + supply) / (SIZE_K + réf), réf =
 *  supply MÉDIAN de l'âge du tireur. Fantassin ×1, cavalier ×1,14,
 *  éléphant (4) ×1,43, char lourd (14) ×2,9 (borné par P_CAP). */
export const SIZE_K = 6;

/** Bornes de pHit (‰) : jamais certain, jamais impossible. */
export const P_FLOOR = 50;
export const P_CAP = 950;

/** Zone morte du siège (identique v3). */
export const SIEGE_MIN_RANGE_PCT = 20;
/** Tireur / engin pris au contact : dps de mêlée en % (identique v3). */
export const SHOOTER_MELEE_PCT = 40;
export const SIEGE_MELEE_PCT = 10;

/** Choc (identique v3). */
export const SHOCK_SPEED_REF = 50_000;
export const SHOCK_VS_MELEE_PCT = 50;

/** Largeur de front en emplacements de supply (identique v3). */
export const FRONT_LIMIT = 8;

/** Dispersion des dégâts par round (‰, ±15 %) — identique v3. */
export const DISPERSION_MIN = 850;
export const DISPERSION_MAX = 1150;

/** Plancher de dégâts après armure (%). */
export const ARMOR_FLOOR_PCT = 10;

/** Tag porté par toute la cavalerie (lanciers arc-boutés reconnaissables). */
export const CAVALRY_TAG = 25;

/** Seuil d'un contre réel fort (dps ciblé / dps de base). */
export const STRONG_COUNTER_RATIO = 2;

/** Ciblage par rôle (identique v2/v3). */
export const ROLE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  cavalry: ["ranged", "siege", "melee", "cavalry"],
  melee: ["melee", "cavalry", "ranged", "siege"],
  ranged: ["melee", "cavalry", "ranged", "siege"],
  siege: ["melee", "ranged", "cavalry", "siege"],
};

/* ── § 4.2 — ÉQUILIBRAGE MÊLÉE (balance-v3, feedback Adrien 16/12) ──────
 *  Chaque levier vaut 0 = COUPÉ dans RULES_V4 (version "4", bit-à-bit) et
 *  n'est actif que dans RULES_V4_2. Sources : [F] fait (doc formations v6 /
 *  v7 ou champ du dataset wsunitstats), [P] proposition documentée. */

/** L1 FRONT PAR PROFONDEUR (1 = actif). Lève le plafond fixe de
 *  FRONT_LIMIT emplacements de supply (qui reste un PLANCHER : une petite
 *  stack garde son front v4) : une stack au contact présente
 *  ⌈effectif / rangs⌉ files, bornées par la largeur du front adverse
 *  (+ enveloppement) — « le contact de mêlée est proportionnel au
 *  chevauchement des fronts » (v6 §3.0) ; largeur d'une file = 2 × size du
 *  dataset (rayon de collision, units-v5). Chaque file frappe sur
 *  ⌊allonge / (2 × size)⌋ rangs (≥ 1, ≤ profondeur) : allonge et size du
 *  dataset — piquier 17 / 5 → 3 rangs (« seuls les 3 à 5 premiers rangs
 *  tiennent la pique abaissée », v6 [F] ; « les piques des 5 premiers rangs
 *  dépassent », v7 [F]), hallebarde 2, épée 1, éléphant 1. */
export const FRONT_BY_DEPTH = 0;
/** Rangs de la « ligne serrée ordinaire » (référence ×1 des stats, v7 §0) :
 *  infanterie de mêlée 4 [P] (mur de boucliers 4 rangs, v7 ; ligne
 *  napoléonienne 3 [F]) ; cavalerie 2 [F] (ligne « en muraille » sur 2
 *  rangs, v7 §5) ; gros gabarit (éléphants, supply ≥ HEAVY_SUPPLY) 1 [P]
 *  (ligne d'éléphants espacés devant l'armée — pas de source dans v6/v7) ;
 *  tireurs 3 [F] (ligne de 2–3 rangs, v6/v7) ; siège 1. */
export const DEPTH_INFANTRY = 4;
export const DEPTH_CAVALRY = 2;
export const DEPTH_HEAVY = 1;
export const DEPTH_SHOOTER = 3;
export const DEPTH_SIEGE = 1;
/** Files d'ENVELOPPEMENT au-delà du front adverse. 4.2 : 0 = chevauchement
 *  PUR des fronts (v6 §3.0) — 2 (une par aile) évalué : gate 1 âge 4
 *  59 → 70 %, écarté. */
export const FRONT_WRAP = 0;
/** L8 FRONT PARTAGÉ ENTRE DOUBLONS (1 = actif ; intégration vague 3,
 *  arbitrage limits-v3 × balance-v3). Depuis limits-v3, la même unité peut
 *  occuper plusieurs stacks ; le front L1 (et son plancher v4) étant calculé
 *  PAR STACK, scinder une troupe en N copies multipliait ses frappeurs
 *  (banc tools/split-front-v4-2.ts : 100 piquiers vs 60 lansquenets
 *  0-16 en 1 troupe → 16-0 en 5). Actif : les copies vivantes d'une même
 *  unité, d'un même camp, qui frappent la MÊME cible au contact ce round
 *  partagent le budget de frappeurs de la troupe fusionnée
 *  (contactStrikersV4 sur l'effectif cumulé des copies), servi dans l'ordre
 *  des stacks ; une copie suivante n'ouvre pas de flanc (même nth que la
 *  1re). Sans doublon : aucun effet (goldens 4 / 4.2 inchangées). */
export const DUP_FRONT_POOL = 0;
/** Supply à partir duquel une mêlée est un « gros gabarit » (éléphants :
 *  supply 4–6 dans le dataset, toute autre mêlée ≤ 1). */
export const HEAVY_SUPPLY = 4;

/** L2 ARMES DE ZONE AU CONTACT (1 = actif) — champ du dataset
 *  weapons[].damage.areaType/radius/angle (units-v5) : éléphant zone 14 m
 *  sur 250°, massier/hache frontale 9 m, hallebarde zone 10 m, sipahi /
 *  mamelouk frontale 15 m… ignorés par v4 (dps mono-cible). Victimes par
 *  coup en 1D = files adverses couvertes par la corde du coup :
 *  ⌊rayon / size cible⌋ (× angle/180 si l'arc frontal < 180°), bornées à
 *  [1, effectif]. Version 1D volontairement prudente de l'H-zone v5
 *  ((rayon/size)², disque plein). AOE_PCT = part des victimes atteintes
 *  pleinement [P]. */
export const MELEE_AOE = 0;
export const AOE_PCT = 100;

/** L7 SPRINT DE CHARGE (% du pas ; 0 = coupé). Sur les CHARGE_DIST
 *  derniers mètres avant son PREMIER contact, une mêlée accélère :
 *  cavalerie et gros gabarit ×1,87 (manuel de cavalerie britannique de
 *  1904 : trot 8 mph → galop 15 mph, v6 §3.1 [F] ; « charge 6–8 m/s sur
 *  les 50–100 derniers mètres », v6 [P]) ; infanterie ×1,44 (manuel de
 *  1807 : 75 → 108 pas/min, pas rapide, v6 §3.1 [F]). Budget de sprint
 *  = CHARGE_DIST de distance parcourue, une fois par stack. C'est ce qui
 *  rend le repli des tireurs RATTRAPABLE par la cavalerie. 4.2 : cavalerie
 *  et gros gabarit seulement — le pas rapide de l'infanterie est une
 *  cadence de marche, pas une charge, et mesuré déstabilisant (gate 1 âge
 *  2 : 70 → 96 %, armes combinées) : CHARGE_SPRINT_INF_PCT reste 0. */
export const CHARGE_SPRINT_CAV_PCT = 0;
export const CHARGE_SPRINT_INF_PCT = 0;
export const CHARGE_DIST = 100_000;

/** L3 CHOC. (a) HEAVY_CHARGE (1 = actif) : le gros gabarit charge comme la
 *  cavalerie de choc au premier contact (bonus dérivé de la vitesse, règle
 *  v3). (b) SHAKEN_PCT : une cible qui a déjà perdu ≥ SHAKEN_PCT % de son
 *  effectif engagé NE TIENT PLUS la charge (« si la cible a déjà perdu
 *  plus de 30–40 % de sa cohésion, cette pénalité disparaît », v6 §3.5 ;
 *  « les charges réussies frappent une formation déjà ébranlée », v6 §2)
 *  — 0 = coupé. */
export const HEAVY_CHARGE = 0;
export const SHAKEN_PCT = 0;

/** L4 REPLI DES TIREURS À PIED (% du pas de marche ; 0 = coupé → règle
 *  KITE_STEP_PCT). Un fantassin tireur ne tire pas en marchant : il
 *  s'arrête, tire, repart (v5 : « aucun champ du dataset ne permet de
 *  tirer en mouvement ») ; le tir parthe est une technique MONTÉE (v7 §6
 *  [F]). Un round de repli-en-tirant à pied couvre donc la moitié de sa
 *  marche [P]. La cavalerie qui tire garde KITE_STEP_PCT. */
export const FOOT_KITE_PCT = 0;

/** L5 ARMURE TYPÉE CONTRE LE TIR (1 = actif) — champ armorTyped du
 *  dataset : toute la cavalerie et les éléphants ont `ranged: 80` (tir
 *  léger ×0,80), baliste/onagre 60, bélier 40. Appliqué aux volées des
 *  armes de type « ranged » (arcs, arbalètes, mousquets) — pas au siège
 *  (type vide). Ignoré par v4. */
export const RANGED_ARMOR_TYPED = 0;

/** L6 MUNITIONS (volées par tireur ; 0 = illimitées). Évalué, cf. rapport. */
export const AMMO_VOLLEYS = 0;

/** Champs du dataset brut (units-v5) utilisés par les leviers 4.2 —
 *  dérivés une fois, par id : size (mm), arme de mêlée de zone (rayon mm,
 *  arc ‰ de degré, type), % armorTyped ranged, type de dégâts de l'arme
 *  de tir. */
export interface V4DatasetExtras {
  readonly size: number;
  readonly aoe: { readonly area: string; readonly radius: number; readonly angle: number } | null;
  readonly rangedTypedPct: number;
  readonly rangedDmgType: string;
}
export const V4_EXTRAS: Readonly<Record<string, V4DatasetExtras>> = (() => {
  const out: Record<string, V4DatasetExtras> = {};
  for (const u of UNITS_V5) {
    const melee = u.weapons.find((w) => w.kind === "melee");
    const ranged = u.weapons.find((w) => w.kind === "range");
    out[u.id] = {
      size: u.size,
      aoe:
        melee && melee.area !== "single" && melee.radius > 0
          ? { area: melee.area, radius: melee.radius, angle: melee.angle }
          : null,
      rangedTypedPct: (u.armorTyped as Readonly<Record<string, number>>).ranged ?? 100,
      rangedDmgType: ranged ? ranged.dmgType : "",
    };
  }
  return out;
})();

/** Médiane entière (élément bas) d'une liste. */
function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

/** RÉFÉRENCES PAR ÂGE (dérivées du dataset) : vitesse et supply médians
 *  des unités de l'âge — la cible « médiane » d'une époque, contre
 *  laquelle l'espérance de dps à mi-portée vaut le dps du dataset. */
export const AGE_REFS: Readonly<Record<string, { speed: number; supply: number }>> = (() => {
  const out: Record<string, { speed: number; supply: number }> = {};
  const ages = [...new Set(UNITS.map((u) => u.age))];
  for (const age of ages) {
    const us = UNITS.filter((u) => u.age === age);
    out[String(age)] = {
      speed: median(us.map((u) => u.speed)),
      supply: Math.max(1, median(us.map((u) => u.supply))),
    };
  }
  return out;
})();

/** Constantes v4 regroupées (export public unique). */
export const RULES_V4 = {
  version: RULES_VERSION_V4_0,
  ROUND_SECONDS,
  MAX_ROUNDS,
  CONTACT_BAND,
  OPENING_MARGIN,
  MARCH_PCT,
  FIELD_DEPTH,
  KITE_STEP_PCT,
  KITE_ACC_PCT,
  OPT_PCT,
  P_MAX_RANGED,
  P_EDGE_RANGED,
  P_MAX_SIEGE,
  P_EDGE_SIEGE,
  REL_PCT,
  EVADE_K,
  SIZE_K,
  P_FLOOR,
  P_CAP,
  SIEGE_MIN_RANGE_PCT,
  SHOOTER_MELEE_PCT,
  SIEGE_MELEE_PCT,
  SHOCK_SPEED_REF,
  SHOCK_VS_MELEE_PCT,
  FRONT_LIMIT,
  DISPERSION_MIN,
  DISPERSION_MAX,
  ARMOR_FLOOR_PCT,
  CAVALRY_TAG,
  STRONG_COUNTER_RATIO,
  FRONT_BY_DEPTH,
  DEPTH_INFANTRY,
  DEPTH_CAVALRY,
  DEPTH_HEAVY,
  DEPTH_SHOOTER,
  DEPTH_SIEGE,
  FRONT_WRAP,
  DUP_FRONT_POOL,
  HEAVY_SUPPLY,
  MELEE_AOE,
  AOE_PCT,
  CHARGE_SPRINT_CAV_PCT,
  CHARGE_SPRINT_INF_PCT,
  CHARGE_DIST,
  HEAVY_CHARGE,
  SHAKEN_PCT,
  FOOT_KITE_PCT,
  RANGED_ARMOR_TYPED,
  AMMO_VOLLEYS,
} as const;

/** Constantes 4.2 : v4 + leviers d'équilibrage mêlée ACTIFS (balance-v3).
 *  Valeurs justifiées levier par levier ci-dessus et dans le rapport
 *  ~/rapports/*_dev-js_balance-v3.md. */
export const RULES_V4_2 = {
  ...RULES_V4,
  version: RULES_VERSION_V4,
  FRONT_BY_DEPTH: 1,
  DUP_FRONT_POOL: 1,
  MELEE_AOE: 1,
  AOE_PCT: 50,
  CHARGE_SPRINT_CAV_PCT: 187,
  HEAVY_CHARGE: 1,
  SHAKEN_PCT: 35,
  FOOT_KITE_PCT: 50,
  RANGED_ARMOR_TYPED: 1,
} as const;

/** Forme des paramètres v4 (outillage d'équilibrage : simulateV4With). */
export type ParamsV4 = { readonly [K in Exclude<keyof typeof RULES_V4, "version">]: number };

/** Paramètres d'une version v4 supportée (null si autre version). */
export function paramsOfV4(rulesVersion: string): ParamsV4 | null {
  if (rulesVersion === RULES_VERSION_V4) return RULES_V4_2;
  if (rulesVersion === RULES_VERSION_V4_0) return RULES_V4;
  return null;
}

/** FORMATIONS PAR TROUPE (vague 2, demande Adrien 16/12) — table figée,
 *  entiers uniquement (‰ = ×1000, angles en degrés, distances en mm).
 *
 *  SOURCE DES VALEURS : `~/missions/20261216-bataille/formations-v7-valeurs.md`
 *  (mission dev-analyste ws-form-v2). Marquage repris valeur par valeur :
 *    [F] fait sourcé · [S] source secondaire · [P] proposition (TOUS les
 *    multiplicateurs de jeu sont des propositions — l'histoire donne des
 *    géométries, jamais des « ×1,3 »).
 *
 *  SÉMANTIQUE MOTEUR (v4) — les valeurs sont ABSOLUES (référence ×1 = la
 *  même unité en « ligne serrée ordinaire », doc v7 §0). Le moteur
 *  n'applique que le RAPPORT à la formation PAR DÉFAUT du rôle
 *  (`relativeFormationEffects`) : les stats du roster sont celles de
 *  l'unité dans sa formation habituelle, calibrées par les gates v4. Une
 *  troupe sans formation (null) ou dans sa formation par défaut a donc des
 *  facteurs ×1 EXACTS → comportement bit-à-bit inchangé (golds v4).
 *  Chaque rapport est borné à [250 ; 4000] ‰ (borne v6/v7 du produit des
 *  multiplicateurs), le produit appliqué à un même dégât aussi.
 *
 *  CONTRAT INTER-LANES (figé, identique côté compose-v2) : clés de
 *  formation, familles, défauts de rôle et mapping unité→famille. */
import type { UnitSpec } from "./types.ts";

export type FormationFamily =
  | "pike"
  | "archer"
  | "gunpowder"
  | "melee"
  | "cavalry"
  | "light_cav"
  | "siege"
  /** familles ATYPIQUES (éléphants, chars de l'âge 4, bélier) : formation
   *  UNIQUE « Sans formation », neutre pour le moteur (correctif M1). */
  | "unformed";

/** Paramètres d'une formation (‰ sauf mention). Champ = valeur doc v7, le
 *  défaut doc §0 quand la fiche ne le donne pas. */
export interface FormationParams {
  /** libellé FR court (affichage) */
  readonly label: string;
  /** profondeur en rangs (géométrie — informatif, le moteur v4 est 1D) */
  readonly ranks: number;
  /** largeur de CONTACT relative (front engagé) — > 1000 = plus large */
  readonly width: number;
  /** vitesse de déplacement */
  readonly speed: number;
  /** dégâts de mêlée infligés */
  readonly atk: number;
  /** défense de mêlée DE FACE */
  readonly def: number;
  /** dégâts subis DE FLANC (> 1000 = pire ; sans objet si arc = 360) */
  readonly flank: number;
  /** dégâts subis des tirs légers (arc, arbalète, mousquet) — > 1000 = pire */
  readonly missile: number;
  /** dégâts subis de l'artillerie / du siège — > 1000 = pire */
  readonly art: number;
  /** tenue face à une charge REÇUE (anti-charge) */
  readonly brace: number;
  /** force du choc DONNÉ en chargeant */
  readonly impact: number;
  /** fraction ABSOLUE des tireurs qui tirent à chaque volée */
  readonly fire: number;
  /** idem pour les arbalètes (tir à plat), si différent */
  readonly fireXbow?: number;
  /** précision du tir (pHit) */
  readonly accuracy: number;
  /** concentration des pièces (siège) : dégâts de volée */
  readonly focus: number;
  /** demi-angle de l'arc frontal (degrés) ; 360 = aucun flanc */
  readonly arc: number;
  /** espacement entre pièces (mm) — siège, informatif */
  readonly spacing?: number;
}

const BASE = {
  width: 1000,
  speed: 1000,
  atk: 1000,
  def: 1000,
  flank: 2000,
  missile: 1000,
  art: 1000,
  brace: 1000,
  impact: 1000,
  fire: 1000,
  accuracy: 1000,
  focus: 1000,
  arc: 60,
} as const;

/** TABLE DES FORMATIONS — [famille][clé]. Marques par valeur (doc v7). */
export const FORMATIONS: Readonly<Record<FormationFamily, Readonly<Record<string, FormationParams>>>> = {
  pike: {
    phalanx: {
      ...BASE,
      label: "Phalange",
      ranks: 16, // [F] syntagma 16×16
      width: 600, // [P]
      speed: 800, // [P]
      atk: 1150, // [P] poussée
      def: 1400, // [P] (5 rangs de pointes [F])
      flank: 2800, // [P] (« désordre irrémédiable », Polybe [F])
      missile: 900, // [P] (piques levées contre les flèches [F])
      art: 1500, // [P] masse profonde
      brace: 2000, // [P] de face
      arc: 45, // [P]
    },
    hedgehog: {
      ...BASE,
      label: "Hérisson",
      ranks: 8, // [P] bloc carré/rond (non donné par v7)
      width: 450, // [P]
      speed: 200, // [P] (« essentiellement statique » [F])
      atk: 700, // [P]
      flank: 1000, // conséquence de arc 360
      missile: 1500, // [P] (Falkirk [F])
      art: 2000, // [P]
      brace: 2200, // [P] toutes directions
      arc: 360, // [F] piques sur toutes les faces
    },
    column: {
      ...BASE,
      label: "Colonne",
      ranks: 32, // [P] déduit de width à effectif égal (non donné par v7)
      width: 250, // [P]
      speed: 1300, // [P]
      atk: 600, // [P]
      flank: 2500, // [P]
      missile: 1200, // [P]
      art: 2000, // [P] (≈ 12 tués/boulet contre 3 en ligne [F])
      brace: 400, // [P] (piques verticales en marche [F])
    },
  },
  archer: {
    loose_line: {
      ...BASE,
      label: "Ligne espacée",
      ranks: 2, // [P]
      width: 1800, // [P] (v6 dispersé ×2,5–4 / ligne mince ×2)
      speed: 1150, // [P]
      def: 750, // [P]
      flank: 1300, // [P]
      missile: 500, // [P] (v6 0,3–0,5)
      art: 500, // = missile (défaut doc §0)
      brace: 400, // [P] (v6 0,25–0,4) — pieux hors clé
      fire: 1000, // [P] arc
      fireXbow: 950, // [P] arbalète
    },
    deep_ranks: {
      ...BASE,
      label: "Rangs serrés",
      ranks: 4, // [F] modèle v6 d'Azincourt (disposition débattue)
      width: 600, // [P]
      def: 1150, // [P]
      flank: 2000, // [P]
      missile: 1300, // [P]
      art: 1300, // = missile
      brace: 1200, // [P]
      fire: 900, // [P] arc (v6 0,85–1,0)
      fireXbow: 500, // [P] arbalète (v6 0,45–0,6)
      accuracy: 850, // [P] tir indirect des rangs arrière
    },
  },
  gunpowder: {
    fire_line: {
      ...BASE,
      label: "Ligne de feu",
      ranks: 3, // [F]
      flank: 2300, // [P] (v6 2,0–2,5)
      fire: 750, // [P] (v6 0,67–0,8 ; 2/3 tirent sur 3 rangs [F])
    },
    square: {
      ...BASE,
      label: "Carré",
      ranks: 4, // [F] par face
      width: 300, // [P] périmètre / 4
      speed: 300, // [P]
      atk: 900, // [P]
      flank: 1000, // conséquence de arc 360
      missile: 1500, // [P]
      art: 2500, // [P] (mitraille, v6)
      brace: 3000, // [P] (v6 2,5–3,5 ; Waterloo [F])
      fire: 250, // [P] une face sur quatre
      arc: 360, // [F]
    },
    assault_column: {
      ...BASE,
      label: "Colonne d'assaut",
      ranks: 9, // [F] 3 divisions × 3 rangs
      width: 330, // [P]
      speed: 1200, // [P] (v6 1,15–1,3)
      atk: 1200, // [P]
      flank: 1500, // [P]
      missile: 1400, // [P]
      art: 2500, // [P] (≈ 4× plus de tués par boulet [F])
      brace: 1200, // [P]
      impact: 1350, // [P]
      fire: 220, // [F] 200 tireurs sur 900
    },
  },
  melee: {
    shield_wall: {
      ...BASE,
      label: "Mur de boucliers",
      ranks: 4, // [P] (3 rangs d'élite [F] + 1)
      width: 900, // [P]
      speed: 700, // [P]
      atk: 850, // [P]
      def: 1450, // [P]
      missile: 550, // [P] (Hastings [F])
      art: 550, // = missile
      brace: 1400, // [P]
    },
    testudo: {
      ...BASE,
      label: "Tortue",
      ranks: 6, // [P] (non donné par v7)
      width: 600, // [P]
      speed: 400, // [P]
      atk: 400, // [P] (combat gêné [F])
      def: 1200, // [P]
      flank: 1000, // conséquence de arc 360
      missile: 250, // [P] plancher de la borne (Plutarque [F])
      art: 800, // [P] (les pierres ne glissent pas)
      brace: 700, // [P] (Carrhes [F])
      arc: 360, // [F] (Dion Cassius)
    },
    wedge: {
      ...BASE,
      label: "Coin",
      ranks: 10, // [F] Saxo
      width: 200, // [P] largeur de CONTACT (pointe) ; base 0,5
      atk: 1250, // [P] (MTW +3 att. [S])
      def: 850, // [P] (MTW −3 déf. [S])
      flank: 1800, // [P]
      missile: 1200, // [P]
      art: 1200, // = missile
      impact: 1400, // [P]
    },
  },
  cavalry: {
    wedge: {
      ...BASE,
      label: "Coin",
      ranks: 12, // [F] Phocas
      width: 350, // [P] largeur de CONTACT ; base 0,6
      atk: 1200, // [P]
      def: 850, // [P]
      flank: 1500, // [P]
      missile: 1200, // [P]
      art: 1400, // [P]
      impact: 1400, // [P] (v6 1,25–1,5)
    },
    cavalry_line: {
      ...BASE,
      label: "Ligne (en muraille)",
      ranks: 2, // [F]
      flank: 2000, // [P] (v6 1,8–2,2)
    },
    column: {
      ...BASE,
      label: "Colonne",
      ranks: 8, // [P] (non donné par v7)
      width: 300, // [P]
      speed: 1200, // [P]
      flank: 1600, // [P]
      art: 1800, // [P]
      brace: 700, // [P]
      impact: 600, // [P] (« charge faible »)
    },
  },
  light_cav: {
    skirmish: {
      ...BASE,
      label: "Harcèlement",
      ranks: 1, // [P]
      width: 2500, // [P] ordre ouvert
      speed: 1150, // [P]
      def: 700, // [P]
      flank: 1100, // [P]
      missile: 400, // [P] (v6 0,35–0,5)
      art: 400, // = missile
      brace: 400, // [P]
      impact: 300, // [P]
      fire: 600, // [P] cercle cantabre
      accuracy: 800, // [P]
    },
  },
  siege: {
    battery_grouped: {
      ...BASE,
      label: "Batterie groupée",
      ranks: 1,
      flank: 3000, // [P]
      art: 1300, // [P] contre-batterie
      brace: 300, // [P] valeur « au contact » (1,6 sous 300 m non intégrée)
      focus: 1250, // [P] (Grande Batterie [F])
      arc: 25, // [P]
      spacing: 12_000, // [S] 12 m
    },
    battery_spread: {
      ...BASE,
      label: "Batterie dispersée",
      ranks: 1,
      def: 800, // [P] pièces isolées
      flank: 3000, // [P]
      art: 750, // [P] (v6 0,7–0,85)
      brace: 1200, // [P]
      focus: 850, // [P]
      arc: 40, // [P]
      spacing: 25_000, // [P] ≈ 2× l'espacement normal
    },
  },
  /* Atypiques (M1, QA 16/12) : aucune formation de mêlée / tir / batterie ne
   * s'applique à un éléphant, un char ou un bélier. Formation unique = défaut
   * → effets relatifs ×1 EXACTS, toujours (aucun choix possible). */
  unformed: {
    none: {
      ...BASE,
      label: "Sans formation",
      ranks: 1,
    },
  },
};

/** Formation par défaut de chaque famille (formation null) — CONTRAT. */
export const DEFAULT_FORMATION: Readonly<Record<FormationFamily, string>> = {
  pike: "phalanx",
  archer: "loose_line",
  gunpowder: "fire_line",
  melee: "shield_wall",
  cavalry: "wedge",
  light_cav: "skirmish",
  siege: "battery_grouped",
  unformed: "none",
};

/** Portée au-delà de laquelle une unité tire (= CONTACT_BAND v4, plus
 *  longue allonge de mêlée du roster : 17 m). Dupliquée ici pour garder
 *  le module indépendant de v4 ; testée égale à CONTACT_BAND. */
export const MOUNTED_SHOOTER_MIN_RANGE = 17_000;

const MOUNTED_SHOOTER_ID = /mounted_archer|mounted_crossbow|dragoon|oglan|camel_machinegun/;
// springald (baliste à torsion, âge 3) : tireur pré-poudre → archer (contrat ;
// arbitrage intégration compose-v2 16/12 — l'UI le classait déjà ainsi).
const PRE_POWDER_ID = /archer|bowman|longbow|crossbow|chokonu|slinger|springald/;
const PIKE_ID = /pike|pikeman|halberd|landsknecht|yari/;
const CROSSBOW_ID = /crossbow|chokonu/;

type FamilyInput = Pick<UnitSpec, "id" | "cls" | "range">;

/** Sorte d'unité ATYPIQUE (famille `unformed`) — affichage (tiroir, icône,
 *  rôle) et mapping. Dernier segment de l'id :
 *  - éléphants : `elephant`, `elephant_*` (âge 3, aw) ;
 *  - chars : `tank_*` de l'âge 4 ;
 *  - bélier : `ram`. */
export type AtypicalKind = "elephant" | "tank" | "ram";
export function atypicalKindOf(unit: Pick<UnitSpec, "id">): AtypicalKind | null {
  const id = unit.id.toLowerCase();
  const last = id.slice(id.lastIndexOf("/") + 1);
  if (/^elephant(_[a-z]+)?$/.test(last)) return "elephant";
  if (/^tank_[a-z]+$/.test(last) && /(^|\/)4\//.test(id)) return "tank";
  if (last === "ram") return "ram";
  return null;
}

/** Famille de formation d'une unité — mapping du CONTRAT (même règle côté UI) :
 *  atypique (éléphant, char âge 4, bélier) → unformed ; siege → siege ;
 *  cavalerie qui tire (id d'archer monté connu OU portée > 17 m) →
 *  light_cav ; autre cavalerie → cavalry ; tireur pré-poudre (arc,
 *  arbalète, fronde…) → archer ; autre tireur → gunpowder ; mêlée à piques
 *  / hallebardes → pike ; reste de la mêlée → melee. */
export function formationFamilyOf(unit: FamilyInput): FormationFamily {
  if (atypicalKindOf(unit)) return "unformed";
  const id = unit.id.toLowerCase();
  switch (unit.cls) {
    case "siege":
      return "siege";
    case "cavalry":
      return MOUNTED_SHOOTER_ID.test(id) || unit.range > MOUNTED_SHOOTER_MIN_RANGE
        ? "light_cav"
        : "cavalry";
    case "ranged":
      return PRE_POWDER_ID.test(id) ? "archer" : "gunpowder";
    default:
      return PIKE_ID.test(id) ? "pike" : "melee";
  }
}

/** Formation par défaut (formation null) d'une unité. */
export function defaultFormationOf(unit: FamilyInput): string {
  return DEFAULT_FORMATION[formationFamilyOf(unit)];
}

/** Clés de formation valides pour une unité (ordre de la table). */
export function formationsOf(unit: FamilyInput): readonly string[] {
  return Object.keys(FORMATIONS[formationFamilyOf(unit)]);
}

/** Formation EFFECTIVE : null/absent → défaut de rôle ; clé inconnue ou
 *  hors famille → null (l'appelant lève la SimError). */
export function resolveFormation(unit: FamilyInput, formation: string | null | undefined): string | null {
  if (formation === null || formation === undefined) return defaultFormationOf(unit);
  return Object.prototype.hasOwnProperty.call(FORMATIONS[formationFamilyOf(unit)], formation)
    ? formation
    : null;
}

/** Arbalète (fire spécifique) ? */
export function isCrossbowUnit(unit: Pick<UnitSpec, "id">): boolean {
  return CROSSBOW_ID.test(unit.id.toLowerCase());
}

/** Bornes de chaque rapport et du produit appliqué à un dégât (‰). */
export const FORMATION_FACTOR_MIN = 250;
export const FORMATION_FACTOR_MAX = 4000;

export const clampFactor = (f: number): number =>
  Math.min(FORMATION_FACTOR_MAX, Math.max(FORMATION_FACTOR_MIN, f));

/** Effets RELATIFS (‰) d'une formation par rapport au défaut de rôle —
 *  ce que le moteur applique. Défaut → tout vaut 1000 et `neutral`. */
export interface FormationEffects {
  readonly family: FormationFamily;
  readonly formation: string;
  readonly neutral: boolean;
  /** 360° : pas de flanc (les attaques de flanc sont prises de face) */
  readonly allRound: boolean;
  readonly width: number;
  readonly speed: number;
  readonly atk: number;
  readonly def: number;
  /** dégâts subis DE FLANC, rapport des intakes ABSOLUES de flanc :
   *  intake = `flank` (arc < 360) ou 1000/`def` (360° : le flanc est une
   *  face) — ex. hérisson 1,0 / phalange 2,8 → 357 ‰ */
  readonly flank: number;
  readonly missile: number;
  readonly art: number;
  readonly brace: number;
  readonly impact: number;
  readonly fire: number;
  readonly accuracy: number;
  readonly focus: number;
}

/** Intake ABSOLUE (‰) d'un coup de flanc : flanc, ou face si 360°. */
const flankIntake = (p: FormationParams) =>
  p.arc >= 360 ? Math.floor((1000 * 1000) / p.def) : p.flank;

/** Rapport borné a/b en ‰ (entier). */
const ratio = (a: number, b: number) => clampFactor(Math.floor((a * 1000) / b));

export function relativeFormationEffects(
  unit: FamilyInput,
  formation: string,
): FormationEffects {
  const family = formationFamilyOf(unit);
  const defKey = DEFAULT_FORMATION[family];
  const f = FORMATIONS[family][formation];
  const d = FORMATIONS[family][defKey];
  if (!f) throw new Error(`formation ${formation} hors famille ${family}`);
  const xbow = isCrossbowUnit(unit);
  const fireOf = (p: FormationParams) => (xbow && p.fireXbow !== undefined ? p.fireXbow : p.fire);
  const neutral = formation === defKey;
  const r = (k: keyof typeof BASE) => (neutral ? 1000 : ratio(f[k], d[k]));
  return {
    family,
    formation,
    neutral,
    allRound: f.arc >= 360,
    width: r("width"),
    speed: r("speed"),
    atk: r("atk"),
    def: r("def"),
    flank: neutral ? 1000 : ratio(flankIntake(f), flankIntake(d)),
    missile: r("missile"),
    art: r("art"),
    brace: r("brace"),
    impact: r("impact"),
    fire: neutral ? 1000 : Math.min(1000, ratio(fireOf(f), fireOf(d))),
    accuracy: r("accuracy"),
    focus: r("focus"),
  };
}

/** Effets d'une formation ABSOLUE « tenue » contre la charge (carré,
 *  hérisson) : brace absolu ≥ ce seuil → la charge de face est TENUE. */
export const HOLD_BRACE_MIN = 2000;

/** No man's land central (mm) : camp A ≤ g/2 − 5 m, camp B ≥ g/2 + 5 m. */
export const NO_MANS_LAND = 10_000;

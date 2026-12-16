#!/usr/bin/env node
/** Générateur du roster ws-sim — FRONTIÈRE de conversion flottant→entier.
 *
 *  Lit les fiches d'unités du dataset public wsunitstats (copie servie par
 *  le site, ~/War-Selection/datasets/served/content) et produit
 *  src/data/units.json : entiers en virgule fixe ×1000 (SCALE du moteur).
 *  C'est le SEUL endroit où les valeurs flottantes du dataset sont lues ;
 *  le moteur de simulation ne consomme ensuite que des entiers (T2).
 *
 *  Extraction par unité (cf. README.md §Modèle pour la sémantique) :
 *   - hp        : health × 1000
 *   - armor     : espérance de la distribution armorZonal × 1000
 *                 (Σ value·probabilité / 100, toujours entier : probas en %)
 *   - supply    : supply.consume (entier de la donnée source)
 *   - speed     : movement.speed × 1000
 *   - range     : portée max de l'arme principale × 1000
 *   - dps       : round(dégâts base / recharge × 1000) — milli-dégâts/s
 *   - dpsByTag  : idem pour chaque bonus damageTypeTag > 0 (contre réel)
 *   - cls       : melee | ranged | siege | cavalry (terrestre, v0)
 *   - tags      : ids numériques des tags d'unité (cibles des bonus)
 *
 *  Unités retenues : unités de COMBAT terrestres contrôlables des âges 1-5
 *  (siège mobile inclus — béliers, catapultes…), hors bâtiments, ouvriers,
 *  aviation, flotte, faune, décor (v0 = duels terrestres ; documenté).
 *
 *  ROSTER v5 « stats exactes » (src/data/units-v5.ts, mêmes unités, même
 *  ordre) : champs BRUTS du dataset, sans agrégation, en virgule fixe ×1000
 *  (temps en ms, distances en milli-unités) — cf. toV5() pour la table
 *  champ → source. Les fichiers v1-v4 (units.ts, roster-meta.ts) ne sont
 *  RÉÉCRITS QUE si leur contenu change (le hash DATASET_SNAPSHOT des
 *  logs v2-v4 en dépend : zéro diff tant que le dataset ne change pas).
 *
 *  Usage : node tools/gen-roster.mjs [--dataset <chemin content/>]
 *  Régénérer après un bump de dataset → bump RULES_VERSION (T3/T6).
 */
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const datasetArgIdx = process.argv.indexOf("--dataset");
const DATASET =
  datasetArgIdx >= 0 && process.argv[datasetArgIdx + 1]
    ? process.argv[datasetArgIdx + 1]
    : path.join(process.env.HOME, "War-Selection/datasets/served/content");
const OUT_DIR = path.join(ROOT, "src", "data");
const SCALE = 1000;

/** Tables du site, lues DANS le dépôt (racine = ../../ du package) — la
 *  génération ne dépend plus d'un clone ~/war_selecion (roster-v3). */
const REPO_ROOT = path.dirname(path.dirname(ROOT));
const SIEGE_TABLE = path.join(REPO_ROOT, "lib/replay/unit-siege.json");
/** Rangs d'âge du JEU (7 âges, 0-6) des dossiers 2-3 (gen-unit-age.mjs). */
const AGE_TABLE = path.join(REPO_ROOT, "lib/replay/unit-age.json");
/** Dossier de gameId → rang d'âge du jeu quand il est univoque
 *  (1 = pierre, 4 = révolution industrielle 1, 5 = révolution industrielle 2).
 *  Dossiers 2 (bronze|fer) et 3 (Moyen Âge|Moyen Âge tardif) : table. */
const AGE_RANK_BY_FOLDER = { 1: 0, 4: 5, 5: 6 };

/** Tags d'exclusion (cf. lib/replay/unit-groups.ts, localisé fr.json). */
const TAG_BUILDING = 2;
const TAG_WORKER = 3;
const TAG_AVIATION = 14;
const TAG_FLEET = 16;
const TAG_COMBAT_FLEET = 7;
const TAG_WILD_ANIMAL = 33;
const TAG_HORSEMAN = 25;
const TAG_HORSE = 35;
const TAG_VEHICLE = 34;

const BUILDING_CATEGORIES = new Set([
  "unitCategoryDefBuild",
  "unitCategoryEcoBuild",
  "unitCategoryProdBuild",
  "unitCategoryTC",
  "unitCategoryGameplayBuild",
]);

/** Sièges mobiles : engins de siège classés par le site (unit-siege.json)
 *  qui ont une vitesse > 0 — les tours/pillbox statiques restent exclus. */
async function loadSiegeIds() {
  if (!existsSync(SIEGE_TABLE)) {
    throw new Error(`table siège introuvable : ${SIEGE_TABLE}`);
  }
  const t = JSON.parse(await readFile(SIEGE_TABLE, "utf8"));
  return new Set(t.units);
}

function expectArmor(fiche) {
  const zones = fiche.armorZonal;
  if (!Array.isArray(zones) || zones.length === 0) return 0;
  let sum = 0;
  for (const z of zones) sum += Math.round(z.value * SCALE) * z.probability;
  return Math.floor(sum / 100);
}

/** Arme « principale » : dégâts de base les plus élevés (les fiches
 *  n'exposent qu'une arme offensive en pratique ; défensif si plusieurs). */
function mainWeapon(fiche) {
  const weapons = (fiche.weapons ?? []).filter((w) => w?.damage?.damages);
  if (weapons.length === 0) return null;
  return weapons.reduce((best, w) => {
    const dmgBest = baseDamage(best);
    const dmgW = baseDamage(w);
    if (dmgW !== dmgBest) return dmgW > dmgBest ? w : best;
    return (w.weaponId ?? 0) < (best.weaponId ?? 0) ? w : best;
  });
}

/** Armes de TOURELLE (chars, blindés, archers montés « tourelle »…) :
 *  ignorées jusqu'au roster v2 → ces unités étaient rejetées « unarmed ».
 *  roster-v3 : repli UNIQUEMENT quand la coque n'a aucune arme à dégâts
 *  (les 115 unités historiques gardent strictement leur arme). */
function turretWeapons(fiche) {
  return (fiche.turrets ?? []).flatMap((t) =>
    (t.weapons ?? []).filter(
      (w) => w?.damage?.damages && w.enabled !== false && w.autoAttack !== false,
    ),
  );
}

/** Meilleure arme (dégâts de base max, puis plus gros bonus, puis id). */
function pickWeapon(weapons) {
  if (weapons.length === 0) return null;
  return weapons.reduce((best, w) => {
    const b = baseDamage(best);
    const x = baseDamage(w);
    if (x !== b) return x > b ? w : best;
    const bb = maxBonus(best);
    const xb = maxBonus(w);
    if (xb !== bb) return xb > bb ? w : best;
    return (w.weaponId ?? 0) < (best.weaponId ?? 0) ? w : best;
  });
}

/** Plus gros bonus de dégâts par tag (damageTypeTag > 0) d'une arme. */
function maxBonus(weapon) {
  let m = 0;
  for (const d of weapon?.damage?.damages ?? []) {
    if (tagIdOf(d.type) !== null && d.value > m) m = d.value;
  }
  return m;
}

function baseDamage(weapon) {
  const base = (weapon?.damage?.damages ?? []).find(
    (d) => d.type === "damageTypeBase",
  );
  return base?.value ?? 0;
}

/** dps en virgule fixe (milli-dégâts/s) pour un montant de dégâts par coup. */
function dpsFixe(damagePerHit, rechargeSeconds) {
  if (!rechargeSeconds || rechargeSeconds <= 0) return 0;
  return Math.round((damagePerHit * SCALE) / rechargeSeconds);
}

function tagIdOf(damageType) {
  const m = /<\*unitTag#(\d+)>/.exec(damageType ?? "");
  return m ? Number(m[1]) : null;
}

/* ------------------------------------------------------------------ */
/* ROSTER v5 — champs bruts (×1000), aucune agrégation.                 */
/* ------------------------------------------------------------------ */

/** ×1000 arrondi à l'entier (frontière flottant → fixe). */
const fx = (v) => Math.round((v ?? 0) * SCALE);

/** Facteur d'affichage de la vitesse dans l'exporter wsunitstats
 *  (ModelTransformingServiceImpl : movement.speed = moveSpeed / 16). On
 *  restitue l'entier MOTEUR `moveSpeed` (milli-unités par tick de 50 ms,
 *  hypothèse documentée H-vitesse dans src/v5/rules.ts). */
const MOVEMENT_SPEED_MODIFIER = 16;

/** Types de dégâts (weapon.damage.damageType) → nom du type d'armure
 *  (armorTyped[].type). 1 = damageTypeRanged (Constants.DAMAGE_TYPE_NAMES
 *  de l'exporter) ; 2 = damageTypeFire (déduit : seuls les lance-flammes
 *  ont damageType 2 et seuls eux portent armorTyped Fire 0). */
const DAMAGE_TYPE_NAMES = { 1: "ranged", 2: "fire" };
const ARMOR_TYPED_NAMES = { damageTypeRanged: "ranged", damageTypeFire: "fire" };
const AREA_TYPES = {
  damageAreaSingle: "single",
  damageAreaArea: "area",
  damageAreaFrontal: "frontal",
};

/** Dégâts d'une arme par tag cible : clé "0" = damageTypeBase (tag 0
 *  genericUnitTag, porté par toutes les unités), sinon id du tag. Valeurs
 *  nulles omises (n'ajoutent rien). */
function damagesV5(weapon) {
  const out = {};
  for (const d of weapon?.damage?.damages ?? []) {
    const key = d.type === "damageTypeBase" ? 0 : tagIdOf(d.type);
    if (key === null || !d.value) continue;
    out[String(key)] = (out[String(key)] ?? 0) + fx(d.value);
  }
  return out;
}

/** Une arme v5 (ou null si elle ne peut jamais frapper : désactivée,
 *  sans attaque automatique, aucun dégât > 0). */
function weaponV5(w, turretId) {
  if (w.enabled === false || w.autoAttack === false) return null;
  const damages = damagesV5(w);
  if (!Object.values(damages).some((v) => v > 0)) return null;
  const dmg = w.damage ?? {};
  const kind = w.weaponType === "weaponTypeMelee" ? "melee" : "range";
  return {
    wid: (turretId >= 0 ? `T${turretId}` : "") + `W${w.weaponId ?? 0}`,
    turret: turretId,
    kind,
    min: fx(w.distance?.min),
    max: fx(w.distance?.max),
    stop: fx(w.distance?.stop),
    recharge: fx(w.rechargePeriod),
    delay: fx(w.attackDelay),
    time: fx(w.attackTime),
    apa: w.attacksPerAttack ?? 1,
    apx: w.attacksPerAction ?? 1,
    dcount: dmg.damagesCount ?? 1,
    area: AREA_TYPES[dmg.areaType] ?? "single",
    radius: fx(dmg.radius),
    angle: fx(dmg.angle),
    dmgType: DAMAGE_TYPE_NAMES[dmg.damageType] ?? "",
    spread: fx(w.spread),
    projSpeed: fx(w.projectile?.speed),
    damages,
  };
}

/** Fiche v5 complète d'une unité retenue (cls/tags/age identiques v1). */
function toV5(fiche, base) {
  const weapons = [];
  for (const w of fiche.weapons ?? []) {
    const v = weaponV5(w, -1);
    if (v) weapons.push(v);
  }
  for (const t of fiche.turrets ?? []) {
    for (const w of t.weapons ?? []) {
      const v = weaponV5(w, t.turretId ?? 0);
      if (v) weapons.push(v);
    }
  }
  const armorTyped = {};
  for (const a of fiche.armorTyped ?? []) {
    const name = ARMOR_TYPED_NAMES[a.type];
    if (name) armorTyped[name] = a.probability;
  }
  return {
    id: base.id,
    age: base.age,
    nation: base.nation,
    cls: base.cls,
    tags: base.tags,
    health: fx(fiche.health),
    regen: fx(fiche.regenerationSpeed),
    speed: fx(fiche.movement?.speed),
    moveSpeed: Math.round((fiche.movement?.speed ?? 0) * MOVEMENT_SPEED_MODIFIER),
    supply: base.supply,
    viewRange: fx(fiche.viewRange),
    size: fx(fiche.size),
    // probabilités = POIDS (somme ≠ 100 possible : exporter wsunitstats)
    armorZonal: (fiche.armorZonal ?? []).map((z) => [fx(z.value), z.probability ?? 1]),
    armorTyped,
    weapons,
  };
}

/** Rang d'âge du JEU (0-6) d'une unité du lab : dossier univoque (1/4/5)
 *  ou table du site (dossiers 2-3, graphe de prérequis). Absent = erreur
 *  (jamais de rang inventé). */
function gameAgeRank(gameId, folder, table) {
  if (folder in AGE_RANK_BY_FOLDER) return AGE_RANK_BY_FOLDER[folder];
  const r = table[gameId];
  if (!Number.isInteger(r)) throw new Error(`rang d'âge introuvable : ${gameId}`);
  return r;
}

function countBy(list, key) {
  const out = {};
  for (const u of list) out[u[key]] = (out[u[key]] ?? 0) + 1;
  return out;
}

async function readStatus() {
  const p = path.join(path.dirname(DATASET), "status.json");
  if (!existsSync(p)) return { datasetId: "inconnu", gameVersion: "inconnu" };
  const s = JSON.parse(await readFile(p, "utf8"));
  return { datasetId: s.datasetId ?? "inconnu", gameVersion: s.gameVersion ?? "inconnu" };
}

/** N'écrit que si le contenu change (sortie déterministe, zéro bruit). */
async function writeIfChanged(file, content) {
  if (existsSync(file) && (await readFile(file, "utf8")) === content) return false;
  await writeFile(file, content);
  return true;
}

async function walk(dir, out = []) {
  const entries = await readdirSafe(dir);
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.isFile() && e.name.endsWith(".json")) out.push(p);
  }
  return out;
}

async function readdirSafe(dir) {
  try {
    const { readdir } = await import("node:fs/promises");
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function main() {
  const unitsDir = path.join(DATASET, "units", "WarSelection");
  if (!existsSync(unitsDir)) {
    throw new Error(`dataset introuvable : ${unitsDir}`);
  }
  const siegeIds = await loadSiegeIds();
  const files = await walk(unitsDir);
  const roster = [];
  const rosterV5 = [];
  const rosterExt = [];
  const rosterV5Ext = [];
  const ageRank = {};
  const ageTable = JSON.parse(await readFile(AGE_TABLE, "utf8"));
  const rejected = { buildings: 0, eco: 0, air: 0, fleet: 0, fauna: 0, unarmed: 0, static: 0, other: 0 };

  for (const file of files.sort()) {
    const fiche = JSON.parse(await readFile(file, "utf8"));
    const gameId = fiche.gameId;
    if (!gameId || !gameId.startsWith("WarSelection/")) continue;
    const parts = gameId.split("/");
    const age = Number(parts[1]);
    if (!Number.isInteger(age) || age < 1 || age > 5) {
      rejected.other++;
      continue; // animals / decor / helpers / horde
    }

    const category = fiche.category ?? "";
    const tags = new Set((fiche.tags ?? []).map((t) => t.gameId));
    const ficheId = gameId.replace(/^WarSelection\//, "");
    const isSiege = siegeIds.has(ficheId);

    if (!fiche.controllable) {
      rejected.other++;
      continue;
    }
    if (tags.has(TAG_WILD_ANIMAL)) {
      rejected.fauna++;
      continue;
    }
    if (category === "unitCategoryAir" || tags.has(TAG_AVIATION)) {
      rejected.air++;
      continue;
    }
    if (category === "unitCategoryFleet" || tags.has(TAG_FLEET) || tags.has(TAG_COMBAT_FLEET)) {
      rejected.fleet++;
      continue;
    }
    if (category === "unitCategoryWorker" || tags.has(TAG_WORKER)) {
      rejected.eco++;
      continue;
    }
    // Bâtiments hors siège ; siège = engins mobiles uniquement (speed > 0).
    const speed = Math.round((fiche.movement?.speed ?? 0) * SCALE);
    if (BUILDING_CATEGORIES.has(category) || tags.has(TAG_BUILDING)) {
      if (isSiege && speed > 0) {
        // engin de siège mobile (bélier…) — conservé
      } else {
        rejected.buildings++;
        continue;
      }
    }

    // Roster historique (v1-v2) : arme de coque à dégâts de base > 0.
    // Extension roster-v3 : arme de tourelle en repli, ou arme dont les
    // seuls dégâts sont des bonus par tag (bélier à main, mortier à gaz…).
    let weapon = mainWeapon(fiche);
    let legacy = !!weapon && baseDamage(weapon) > 0;
    if (!legacy) {
      const hull = (fiche.weapons ?? []).filter(
        (w) => w?.damage?.damages && w.autoAttack !== false && w.enabled !== false,
      );
      weapon = pickWeapon(hull.length > 0 ? hull : turretWeapons(fiche));
      if (weapon && baseDamage(weapon) <= 0 && maxBonus(weapon) <= 0) weapon = null;
    }
    const base = baseDamage(weapon);
    if (!weapon) {
      rejected.unarmed++;
      if (process.env.GEN_TRACE) console.log("unarmed:", gameId);
      continue; // éclaireur/pisteur sans arme, saboteur (capacité), etc.
    }
    if (!legacy && speed <= 0) {
      rejected.static++;
      continue; // posture déployée immobile (sniper « in_position ») : la
      // forme mobile est l'unité jouable ; vitesse 0 = fermeture impossible.
    }

    const recharge = weapon.rechargePeriod ?? 0;
    const range = Math.round((weapon.distance?.max ?? 0) * SCALE);
    const weaponType = weapon.weaponType ?? "";

    // Classe : siège (marqueur site) > cavalerie (tags) > mêlée/distance.
    let cls;
    if (isSiege) cls = "siege";
    else if (tags.has(TAG_HORSEMAN) || tags.has(TAG_HORSE)) cls = "cavalry";
    else if (weaponType === "weaponTypeMelee") cls = "melee";
    else if (
      weaponType === "weaponTypeRange" ||
      weaponType === "weaponTypeAerialBomb" ||
      weaponType === "weaponTypeTurret"
    )
      cls = "ranged";
    else {
      rejected.other++;
      continue;
    }
    // Un « cavalier » sans tag cheval mais classé siège reste siège ;
    // les véhicules lourds (tag 34) suivent leur arme (mêlée/distance).
    if (cls !== "siege" && !tags.has(TAG_VEHICLE)) {
      if (cls === "melee" && weaponType !== "weaponTypeMelee") cls = "ranged";
    }

    // Contres réels : bonus de dégâts par tag cible (damageTypeTag).
    const dpsByTag = {};
    for (const d of weapon.damage.damages ?? []) {
      const tagId = tagIdOf(d.type);
      if (tagId === null || !d.value || d.value <= 0) continue;
      dpsByTag[String(tagId)] = dpsFixe(base + d.value, recharge);
    }

    (legacy ? roster : rosterExt).push({
      id: gameId,
      age,
      nation: fiche.nation?.nationId ?? 0,
      cls,
      tags: [...tags].sort((a, b) => a - b),
      hp: Math.round(fiche.health * SCALE),
      armor: expectArmor(fiche),
      supply: Math.round(fiche.supply?.consume ?? 0),
      speed,
      range,
      dps: dpsFixe(base, recharge),
      dpsByTag,
    });
    const flat = legacy ? roster[roster.length - 1] : rosterExt[rosterExt.length - 1];
    (legacy ? rosterV5 : rosterV5Ext).push(toV5(fiche, flat));
    ageRank[gameId] = gameAgeRank(gameId, age, ageTable);
  }

  const byAge = {};
  const byCls = {};
  for (const u of roster) {
    byAge[u.age] = (byAge[u.age] ?? 0) + 1;
    byCls[u.cls] = (byCls[u.cls] ?? 0) + 1;
  }

  const meta = {
    dataset: path.basename(path.dirname(DATASET)),
    generatedAt: new Date().toISOString(),
    scale: SCALE,
    count: roster.length,
    byAge,
    byCls,
    rejected,
  };

  await mkdir(OUT_DIR, { recursive: true });
  // Sortie TypeScript (pas JSON) : importable sans attribut "with" en ESM
  // Node nu ET bundlé Worker/client sans configuration (T1/A2).
  const unitsSrc =
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN.\n" +
    " *  Frontière de conversion flottant→fixe : entiers ×1000 uniquement. */\n" +
    "export const UNITS = " + JSON.stringify(roster) + " as const;\n";
  // v1-v4 : réécrits SEULEMENT si le roster aplati change (sinon le
  // generatedAt de roster-meta bougerait sans raison).
  if (await writeIfChanged(path.join(OUT_DIR, "units.ts"), unitsSrc)) {
    await writeFile(
      path.join(OUT_DIR, "roster-meta.ts"),
      "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN. */\n" +
      "export const ROSTER_META = " + JSON.stringify(meta, null, 2) + " as const;\n",
    );
    console.log("units.ts / roster-meta.ts : MIS À JOUR (roster aplati modifié)");
  } else {
    console.log("units.ts / roster-meta.ts : inchangés");
  }
  // v5 : champs bruts. Méta SANS horodatage (sortie octet-stable).
  const status = await readStatus();
  const metaV5 = {
    datasetId: status.datasetId,
    gameVersion: status.gameVersion,
    scale: SCALE,
    count: rosterV5.length,
    weapons: rosterV5.reduce((n, u) => n + u.weapons.length, 0),
  };
  const v5Src =
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN.\n" +
    " *  Roster v5 « stats exactes » : champs bruts du dataset wsunitstats,\n" +
    " *  entiers ×1000 (temps en ms, distances en milli-unités). */\n" +
    "export const ROSTER_V5_META = " + JSON.stringify(metaV5) + " as const;\n" +
    "export const UNITS_V5 = " + JSON.stringify(rosterV5) + " as const;\n";
  const v5Changed = await writeIfChanged(path.join(OUT_DIR, "units-v5.ts"), v5Src);
  console.log(`units-v5.ts : ${v5Changed ? "écrit" : "inchangé"} (${metaV5.count} unités, ${metaV5.weapons} armes, ${metaV5.gameVersion})`);

  // Extension roster-v3 (fichier SÉPARÉ : units.ts / units-v5.ts et donc
  // DATASET_SNAPSHOT(_V5) + goldens restent octet-identiques). Sortie
  // déterministe, sans horodatage.
  const metaExt = {
    datasetId: status.datasetId,
    gameVersion: status.gameVersion,
    scale: SCALE,
    count: rosterExt.length,
    byAge: countBy(rosterExt, "age"),
    byCls: countBy(rosterExt, "cls"),
    weapons: rosterV5Ext.reduce((n, u) => n + u.weapons.length, 0),
    rejected,
  };
  const extSrc =
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN.\n" +
    " *  Extension roster-v3 : unités de combat terrestres du jeu absentes du\n" +
    " *  roster historique (armes de tourelle, dégâts bonus seuls). Mêmes\n" +
    " *  conventions que units.ts (aplati v1-v4) et units-v5.ts (brut v5). */\n" +
    "export const ROSTER_EXT_META = " + JSON.stringify(metaExt, null, 2) + " as const;\n" +
    "export const UNITS_EXT = " + JSON.stringify(rosterExt) + " as const;\n" +
    "export const UNITS_V5_EXT = " + JSON.stringify(rosterV5Ext) + " as const;\n";
  const extChanged = await writeIfChanged(path.join(OUT_DIR, "units-ext.ts"), extSrc);
  console.log(`units-ext.ts : ${extChanged ? "écrit" : "inchangé"} (${rosterExt.length} unités, par âge ${JSON.stringify(metaExt.byAge)})`);

  const sortedRank = Object.fromEntries(Object.entries(ageRank).sort(([a], [b]) => (a < b ? -1 : 1)));
  const rankSrc =
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN.\n" +
    " *  Rang d'âge du JEU (7 âges : 0 pierre, 1 bronze, 2 fer, 3 Moyen Âge,\n" +
    " *  4 Moyen Âge tardif, 5 révolution industrielle 1, 6 révolution\n" +
    " *  industrielle 2) de chaque unité du lab. Dossiers 1/4/5 : univoques ;\n" +
    " *  dossiers 2-3 : lib/replay/unit-age.json (graphe de prérequis). */\n" +
    "export const GAME_AGE_RANK: Readonly<Record<string, number>> = " + JSON.stringify(sortedRank, null, 1) + ";\n";
  const rankChanged = await writeIfChanged(path.join(OUT_DIR, "game-age.ts"), rankSrc);
  console.log(`game-age.ts : ${rankChanged ? "écrit" : "inchangé"} (${Object.keys(sortedRank).length} unités)`);

  console.log(
    `roster: ${roster.length} unités — par âge ${JSON.stringify(byAge)} — par classe ${JSON.stringify(byCls)}`,
  );
  console.log(`exclues: ${JSON.stringify(rejected)}`);
  console.log(`source: ${DATASET}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

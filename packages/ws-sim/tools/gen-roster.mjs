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

const SIEGE_TABLE = path.join(
  process.env.HOME,
  "war_selecion/lib/replay/unit-siege.json",
);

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
  const rejected = { buildings: 0, eco: 0, air: 0, fleet: 0, fauna: 0, unarmed: 0, other: 0 };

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

    const weapon = mainWeapon(fiche);
    const base = baseDamage(weapon);
    if (!weapon || base <= 0) {
      rejected.unarmed++;
      continue; // king sans arme, décor controllable, etc.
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
      weaponType === "weaponTypeAerialBomb"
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

    roster.push({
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
  await writeFile(
    path.join(OUT_DIR, "units.ts"),
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN.\n" +
    " *  Frontière de conversion flottant→fixe : entiers ×1000 uniquement. */\n" +
    "export const UNITS = " + JSON.stringify(roster) + " as const;\n",
  );
  await writeFile(
    path.join(OUT_DIR, "roster-meta.ts"),
    "/** GÉNÉRÉ par tools/gen-roster.mjs — NE PAS ÉDITER À LA MAIN. */\n" +
    "export const ROSTER_META = " + JSON.stringify(meta, null, 2) + " as const;\n",
  );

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

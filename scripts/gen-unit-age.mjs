#!/usr/bin/env node
// Génère lib/replay/unit-age.json : rang d'âge (0-6, cf. lib/replay/age-nation.ts)
// à partir duquel chaque unité des dossiers 2 et 3 est disponible.
//
// Pourquoi : les dossiers de gameId ne recouvrent pas les 7 âges du jeu —
//   dossier 2 = âge du bronze (rang 1, recherches 3/4/90/91) + âge du fer
//              (rang 2, recherches 1/2) ;
//   dossier 3 = Moyen Âge (rang 3, recherches 5-8) + Moyen Âge tardif
//              (rang 4, recherches 9/15/16/17).
// Source unique : le graphe de prérequis du dataset du jeu
// (lib/units-index.json `s.sources[].{by,reqR,reqU}` et
// lib/researches-index.json `producers[].{by,reqR,reqU}`). Les listes reqR
// et reqU sont des ALTERNATIVES (ex. légionnaire : forge du bronze OU forge
// médiévale ; canon : n'importe quelle nation RI1). Rang d'une source =
// max(min rang des reqR, rang du producteur, min rang des reqU) ; rang d'une
// unité = min sur ses sources. Une unité sans source (hôtel de ville,
// merveille) prend le rang minimal de son dossier. Résultat borné à [1, 4]
// (dossiers 2-3 = âges bronze → Moyen Âge tardif). Exemples sourcés :
// 3/ee/ram (bélier, écurie du bronze + recherche 1 « Iron Age of Europe »)
// = âge du fer ; 2/aw/fisher (recherche 7 « Middle Ages of West Asia ») =
// Moyen Âge.
//
// Usage : node scripts/gen-unit-age.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const units = JSON.parse(readFileSync(join(root, "lib/units-index.json"), "utf8")).units;
const researchesRaw = JSON.parse(readFileSync(join(root, "lib/researches-index.json"), "utf8"));
const researches = Array.isArray(researchesRaw) ? researchesRaw : researchesRaw.researches;

/** Transitions d'âge du jeu → rang (miroir de AGE_RANK_RESEARCH). */
const AGE_RANK_RESEARCH = [
  [1, [3, 4, 90, 91]],
  [2, [1, 2]],
  [3, [5, 6, 7, 8]],
  [4, [9, 15, 16, 17, 66]],
  [5, [59, 61, 62, 63, 64, 65, 67, 68, 69, 70, 71, 72, 73]],
  [6, [93, 114, 115, 116, 118, 121, 125, 126, 131, 135, 136, 145, 146]],
];
const transitionRank = new Map();
for (const [rank, ids] of AGE_RANK_RESEARCH) for (const id of ids) transitionRank.set(id, rank);

/** Plage de rangs de chaque dossier d'unités. */
/** Rang par défaut (unité sans source) et bornes, dossiers 2-3. */
const FOLDER_DEFAULT = { 2: 1, 3: 3 };
const RANK_MIN = 1;
const RANK_MAX = 4;

const unitById = new Map(units.map((u) => [u.id, u]));
const researchById = new Map(researches.map((r) => [r.gameId, r]));
const INF = 99;

function folderOf(id) {
  return String(id).split("/")[0];
}

/** Minimum d'une liste d'alternatives (liste vide → aucune contrainte). */
function anyOf(list, rankOf) {
  if (list.length === 0) return 0;
  return Math.min(...list.map(rankOf));
}

function researchRank(id, stack) {
  if (transitionRank.has(id)) return transitionRank.get(id);
  const key = `r${id}`;
  if (stack.has(key)) return INF; // cycle : chemin écarté
  stack.add(key);
  const producers = researchById.get(id)?.producers ?? [];
  // Recherche sans producteur connu : n'ajoute aucune contrainte.
  const best = producers.length === 0 ? 0 : Math.min(...producers.map((p) => sourceRank(p, stack)));
  stack.delete(key);
  return best;
}

function sourceRank(source, stack) {
  return Math.max(
    anyOf(source.reqR ?? [], (id) => researchRank(id, stack)),
    source.by ? unitRank(source.by, stack) : 0,
    anyOf(source.reqU ?? [], ([id]) => unitRank(id, stack)),
  );
}

/** Rang brut d'une unité (dossier 1 = pierre ; 4/5 = industriel). */
function unitRank(id, stack) {
  const folder = folderOf(id);
  if (folder === "1") return 0;
  if (folder === "4" || folder === "5") return 5;
  const u = unitById.get(id);
  if (!u || !(folder in FOLDER_DEFAULT)) return 0; // hors dataset : pas de contrainte
  if (stack.has(id)) return INF; // cycle (transformations réciproques) : chemin écarté
  stack.add(id);
  const sources = u.s?.sources ?? [];
  const best = sources.length === 0 ? INF : Math.min(...sources.map((s) => sourceRank(s, stack)));
  stack.delete(id);
  return best === INF ? FOLDER_DEFAULT[folder] : best;
}

const out = {};
for (const u of units) {
  const folder = folderOf(u.id);
  if (folder !== "2" && folder !== "3") continue;
  out[`WarSelection/${u.id}`] = Math.min(RANK_MAX, Math.max(RANK_MIN, unitRank(u.id, new Set())));
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
const json = `${JSON.stringify(sorted, null, 1)}\n`;
const target = join(root, "lib/replay/unit-age.json");
if (process.argv.includes("--check")) {
  const current = readFileSync(target, "utf8");
  if (current !== json) {
    console.error("lib/replay/unit-age.json est périmé : relancer node scripts/gen-unit-age.mjs");
    process.exit(1);
  }
  console.log("unit-age.json à jour");
} else {
  writeFileSync(target, json);
  const counts = {};
  for (const r of Object.values(sorted)) counts[r] = (counts[r] ?? 0) + 1;
  console.log(`unit-age.json : ${Object.keys(sorted).length} unités`, counts);
}

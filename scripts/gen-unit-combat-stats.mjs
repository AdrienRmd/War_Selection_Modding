#!/usr/bin/env node
// Génère lib/unit-combat-stats.json : stats de combat par unité pour la fiche
// /units (m33-unitsstats, 17/12/2026). Lecture seule du dataset wus-data publié.
// Usage : node scripts/gen-unit-combat-stats.mjs  (WUS_SERVED_DIR pour surcharger)
//
// Source : export officiel du jeu (dataset wus-data, mêmes fiches que
// lib/units-index.json et que le roster du simulateur packages/ws-sim). Par
// arme (corps ET tourelles) : dégâts de base + bonus par tag, rechargement
// (rechargePeriod, s), dispersion (spread, % — plus bas = plus précis ;
// absente = tir sans dispersion, ex. mêlée), portée min/max, zone d'effet
// (areaType + radius), tirs par attaque, charges ; par unité : vitesse de
// déplacement (movement.speed).
//
// Provenance par unité : champ `src` — "dataset" (export officiel) ou
// { fandom: "<Page>" } (wiki War Selection, CC BY-SA, lien « Source » affiché).
// Le croisement avec le wiki (https://war-selection.fandom.com/wiki/<Page>)
// est prévu mais bloqué au 17/12/2026 (défi Cloudflare 403, non contourné) :
// toutes les unités restent à croiser ; `incomplete` liste celles dont une arme
// n'a aucun dégât chiffré dans l'export (à compléter).
//
// Sortie déterministe (aucune horodatation locale) : relancer sur le même
// dataset produit un fichier identique (test de parité tests/unit-combat-stats).
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const servedDir = process.env.WUS_SERVED_DIR ?? "/home/ubuntu/War-Selection/datasets/served";
const unitsRoot = join(servedDir, "content/units/WarSelection");
const meta = JSON.parse(readFileSync(join(servedDir, "updated-at.json"), "utf8"));
// WUS_COMBAT_OUT : chemin de sortie alternatif (test de parité, sans toucher lib/).
const outPath =
  process.env.WUS_COMBAT_OUT ?? new URL("../lib/unit-combat-stats.json", import.meta.url);
if (!existsSync(unitsRoot)) {
  console.error(`[gen-unit-combat-stats] ${unitsRoot} introuvable — définis WUS_SERVED_DIR.`);
  process.exit(1);
}

const AREA = { damageAreaSingle: "single", damageAreaArea: "area", damageAreaFrontal: "frontal" };
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

const weaponStats = (w, turret) => {
  const out = {};
  if (turret !== undefined) out.turret = turret;
  if (typeof w.weaponType === "string") out.type = w.weaponType;
  const damages = w.damage?.damages ?? [];
  const base = damages.find((d) => d.type === "damageTypeBase");
  out.damage = num(base?.value) ?? 0;
  const bonus = damages
    .filter((d) => d.type !== "damageTypeBase" && num(d.value) !== undefined && d.value > 0)
    .map((d) => [d.type, d.value]);
  if (bonus.length > 0) out.bonus = bonus;
  if (num(w.rechargePeriod) !== undefined) out.reload = w.rechargePeriod;
  if (num(w.spread) !== undefined && w.spread > 0) out.spread = w.spread;
  if (num(w.distance?.min) !== undefined && w.distance.min > 0) out.min = w.distance.min;
  if (num(w.distance?.max) !== undefined) out.max = w.distance.max;
  const area = AREA[w.damage?.areaType];
  if (area && area !== "single") out.area = area;
  if (num(w.damage?.radius) !== undefined && w.damage.radius > 0) out.radius = w.damage.radius;
  if (num(w.attacksPerAttack) !== undefined && w.attacksPerAttack > 1)
    out.shots = w.attacksPerAttack;
  if (num(w.charges) !== undefined) out.charges = w.charges;
  if (w.enabled === false) out.disabled = true;
  return out;
};

const units = {};
const pending = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!entry.name.endsWith(".json")) continue;
    const id = relative(unitsRoot, full)
      .replace(/\\/g, "/")
      .replace(/\.json$/, "");
    const fiche = JSON.parse(readFileSync(full, "utf8"));
    const weapons = [
      ...(fiche.weapons ?? []).map((w) => weaponStats(w)),
      ...(fiche.turrets ?? []).flatMap((t) =>
        (t.weapons ?? []).map((w) => weaponStats(w, t.turretId)),
      ),
    ];
    const speed = num(fiche.movement?.speed);
    if (weapons.length === 0 && speed === undefined) continue;
    const entry_ = { src: "dataset" };
    if (speed !== undefined) entry_.speed = speed;
    if (weapons.length > 0) entry_.weapons = weapons;
    units[id] = entry_;
    // À compléter : arme sans aucun dégât chiffré dans l'export.
    if (weapons.some((w) => w.damage === 0 && !w.bonus)) pending.push(id);
  }
};
walk(unitsRoot);

// Garde-fou : forme du dataset (point de contrôle connu, cf. ws-sim roster v5).
const slinger = units["1/slinger"]?.weapons?.[0];
if (
  !slinger ||
  slinger.damage !== 9 ||
  slinger.reload !== 1.9 ||
  slinger.spread !== 11 ||
  slinger.max !== 80
) {
  console.error(
    "[gen-unit-combat-stats] point de contrôle 1/slinger invalide — dataset dérivé ?",
    slinger,
  );
  process.exit(1);
}

const out = {
  datasetId: meta.datasetId,
  gameVersion: meta.gameVersion,
  wiki: {
    base: "https://war-selection.fandom.com/wiki/",
    license: "CC BY-SA 3.0",
    status: "blocked",
    checkedAt: "2026-12-17",
    note: "Cloudflare challenge (HTTP 403) via residential proxy and direct; not bypassed. Cross-check pending for every unit.",
  },
  incomplete: pending,
  units,
};
writeFileSync(outPath, `${JSON.stringify(out)}\n`);
const weaponCount = Object.values(units).reduce((n, u) => n + (u.weapons?.length ?? 0), 0);
console.log(
  `[gen-unit-combat-stats] ${Object.keys(units).length} unités, ${weaponCount} armes, ${pending.length} à compléter → lib/unit-combat-stats.json`,
);

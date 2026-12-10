#!/usr/bin/env node
// career-shared.mjs — flag « pseudo partagé » de player_career (10/12/2026).
//
//   node --import tsx scripts/career-shared.mjs [--state-dir DIR] [--dry-run]
//        [--min-interval-h H] [--stamp FILE]
//
// Calcul GLOBAL des chevauchements de parties par pseudo (garde du design
// §3 : ≥ 3 paires simultanées ET ≥ 1 % des parties — lib/replay/xp.ts
// sharedNames), trop coûteux pour l'ingestion : lancé par
// scripts/replay-nightly.sh (best effort) au plus une fois par
// --min-interval-h heures (défaut 20, fichier --stamp). Lecture seule de la
// base, écriture d'UNE instruction UPDATE via wrangler. Sans table
// player_career (migration 0025 non appliquée) : sortie 0 sans rien faire.
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sharedNames } from "../lib/replay/xp.ts";
import { PROD_STATE_DIR, hasTable, parseArgs, sqlString, sqliteOf, wranglerFile } from "./lib/xp-db.mjs";

const { flag, opt } = parseArgs(process.argv.slice(2));
const DRY = flag("dry-run");
const stateDir = path.resolve(opt("state-dir", PROD_STATE_DIR));
const MIN_H = Math.max(0, Number(opt("min-interval-h", "20")) || 0);
const STAMP = opt("stamp", null);
const log = (m) => console.log(`[career-shared] ${m}`);

if (STAMP && existsSync(STAMP) && MIN_H > 0) {
  const last = Date.parse(readFileSync(STAMP, "utf8").trim());
  if (Number.isFinite(last) && Date.now() - last < MIN_H * 3_600_000) {
    log(`dernier calcul il y a ${Math.round((Date.now() - last) / 60_000)} min (< ${MIN_H} h) — sauté`);
    process.exit(0);
  }
}

const db = new DatabaseSync(sqliteOf(stateDir), { readOnly: true });
if (!hasTable(db, "player_career")) {
  log("table player_career absente (migration 0025 non appliquée) — rien à faire");
  db.close();
  process.exit(0);
}
const rows = db.prepare("SELECT player_name, started_at, duration_s FROM replay_player_games").all();
const before = db.prepare("SELECT COUNT(*) AS n FROM player_career WHERE shared = 1").get().n;
db.close();
const shared = sharedNames(rows);
log(`${rows.length} ligne(s) — ${shared.size} pseudo(s) partagé(s) (avant : ${before})`);
if (DRY) {
  log("DRY-RUN : rien d'écrit");
  process.exit(0);
}
wranglerFile(
  stateDir,
  `UPDATE player_career SET shared = CASE WHEN player_name IN (SELECT value FROM json_each(${sqlString(
    JSON.stringify([...shared]),
  )})) THEN 1 ELSE 0 END WHERE shared <> CASE WHEN player_name IN (SELECT value FROM json_each(${sqlString(
    JSON.stringify([...shared]),
  )})) THEN 1 ELSE 0 END;\n`,
  { tag: "career-shared" },
);
if (STAMP) writeFileSync(STAMP, new Date().toISOString());
log("flags mis à jour");

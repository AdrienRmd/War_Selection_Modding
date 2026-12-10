#!/usr/bin/env node
// backfill-xp.mjs — XP de carrière rétroactive (migration 0025, 10/12/2026).
//
//   node --import tsx scripts/backfill-xp.mjs --state-dir DIR [--dry-run]
//        [--batch N] [--all] [--top N] [--report-file F] [--config F]
//
// Calcule l'XP v{XP_VERSION} (lib/replay/xp.ts, le MÊME module que
// l'ingestion) de chaque ligne de replay_player_games, partie par partie,
// depuis les colonnes du registre (won, mvp, kills, units_lost, impact_pct,
// duration_s, mode_key), puis :
//   1. UPDATE replay_player_games.xp / xp_v par LOTS de codes (--batch,
//      défaut 400 parties ≈ 5 000 lignes ; une transaction wrangler par lot) ;
//   2. reconstruit player_career (SUM depuis le registre, idempotent) ;
//   3. pose le flag `shared` (garde des pseudos partagés).
// REPRENABLE : seules les parties dont une ligne a xp NULL, xp_v ≠ version
// ou une valeur différente du calcul sont réécrites (--all : toutes).
// --dry-run : AUCUNE écriture — comptes, distribution, simulation du top.
//
// GARDE : la base de PRODUCTION (.wrangler/state du dépôt) n'est acceptée
// qu'avec XP_BACKFILL_PROD=1 (posé par deploy/vps/apply-0025.sh, après
// backup). Tests / dry-run : une COPIE (sqlite3 .backup) dans un état /tmp.
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";
import path from "node:path";
import {
  XP_VERSION,
  careerOrphansSql,
  careerUpsertSql,
  sharedNames,
  xpForLedgerGame,
} from "../lib/replay/xp.ts";
import { RANK_TIERS, tierForXp } from "../app/players/_ranking/tiers.ts";
import { hasColumn, hasTable, isProdState, parseArgs, sqlString, sqliteOf, wranglerFile } from "./lib/xp-db.mjs";

const { flag, opt } = parseArgs(process.argv.slice(2));
const DRY = flag("dry-run");
const ALL = flag("all");
const BATCH = Math.max(1, Number(opt("batch", "400")) || 400);
const TOP = Math.max(0, Number(opt("top", "10")) || 10);
const CONFIG = opt("config", "dist/server/wrangler.json");
const STATE = opt("state-dir");
const log = (m) => console.log(`[backfill-xp] ${m}`);

if (!STATE) {
  console.error("[backfill-xp] --state-dir requis (état miniflare : …/state contenant v3/d1)");
  process.exit(2);
}
const stateDir = path.resolve(STATE);
if (isProdState(stateDir) && process.env.XP_BACKFILL_PROD !== "1") {
  console.error(
    "[backfill-xp] REFUS : base de PRODUCTION (.wrangler/state). Passer par deploy/vps/apply-0025.sh " +
      "(backup + XP_BACKFILL_PROD=1), ou travailler sur une copie (sqlite3 .backup) dans /tmp.",
  );
  process.exit(3);
}

const file = sqliteOf(stateDir);
log(`état ${stateDir} — base ${path.basename(file)}${DRY ? " — DRY-RUN (aucune écriture)" : ""}`);
const db = new DatabaseSync(file, { readOnly: true });
const migrated = hasColumn(db, "replay_player_games", "xp") && hasTable(db, "player_career");
if (!migrated && !DRY) {
  console.error("[backfill-xp] migration 0025 non appliquée (colonnes xp/xp_v, table player_career) — arrêt");
  process.exit(4);
}

const t0 = Date.now();
const rows = db
  .prepare(
    `SELECT code, player_name, won, mvp, kills, units_lost, impact_pct, duration_s, mode_key, started_at${
      migrated ? ", xp, xp_v" : ", NULL AS xp, NULL AS xp_v"
    } FROM replay_player_games ORDER BY code`,
  )
  .all();
const careerBefore = migrated ? db.prepare("SELECT COUNT(*) AS n FROM player_career").get().n : 0;
db.close();

// Calcul partie par partie (les lignes d'un code sont contiguës : ORDER BY code).
const updates = []; // [code, [[name, xp], …]]
const perName = new Map(); // pseudo → { xp, games }
const dist = [];
let pendingRows = 0;
let codes = 0;
for (let i = 0; i < rows.length; ) {
  let j = i;
  while (j < rows.length && rows[j].code === rows[i].code) j++;
  const game = rows.slice(i, j);
  const xp = xpForLedgerGame(game);
  codes += 1;
  let stale = ALL;
  const values = [];
  for (const r of game) {
    const v = xp.get(r.player_name)?.xp ?? 0;
    values.push([r.player_name, v]);
    dist.push(v);
    const acc = perName.get(r.player_name) ?? { xp: 0, games: 0 };
    acc.xp += v;
    acc.games += 1;
    perName.set(r.player_name, acc);
    if (r.xp !== v || r.xp_v !== XP_VERSION) {
      stale = true;
      pendingRows += 1;
    }
  }
  if (stale) updates.push([game[0].code, values]);
  i = j;
}
const shared = sharedNames(rows);
log(`${rows.length} ligne(s), ${codes} partie(s), ${perName.size} pseudo(s) — calcul ${Date.now() - t0} ms`);
log(`à écrire : ${updates.length} partie(s), ${pendingRows} ligne(s) obsolète(s)${ALL ? " (--all : toutes réécrites)" : ""}`);
log(`pseudos partagés (garde ≥ 3 chevauchements ET ≥ 1 %) : ${shared.size}`);

/* Statistiques + simulation (rapport). */
const sorted = [...dist].sort((a, b) => a - b);
const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null);
const mean = sorted.length ? sorted.reduce((s, v) => s + v, 0) / sorted.length : null;
const careers = [...perName.entries()].map(([name, a]) => ({
  name,
  xp: a.xp,
  games: a.games,
  shared: shared.has(name),
  tier: tierForXp(a.xp),
  level: RANK_TIERS.indexOf(tierForXp(a.xp)) + 1,
}));
careers.sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
const gradeCounts = {};
for (const c of careers) gradeCounts[c.tier] = (gradeCounts[c.tier] ?? 0) + 1;
const report = {
  at: new Date().toISOString(),
  dryRun: DRY,
  xpVersion: XP_VERSION,
  stateDir,
  migrated,
  rows: rows.length,
  codes,
  names: perName.size,
  careerRowsBefore: careerBefore,
  pendingCodes: updates.length,
  pendingRows,
  lots: Math.ceil(updates.length / BATCH),
  sharedNames: shared.size,
  xpPerGame: {
    min: sorted[0] ?? null,
    p10: q(0.1),
    median: q(0.5),
    mean: mean === null ? null : Math.round(mean * 10) / 10,
    p90: q(0.9),
    max: sorted.at(-1) ?? null,
    zero: sorted.filter((v) => v === 0).length,
    eq100: sorted.filter((v) => v === 100).length,
  },
  gradeCounts,
  top: careers.slice(0, TOP),
  topShared: careers.filter((c) => c.shared).slice(0, 5),
};
log(`XP/partie : min ${report.xpPerGame.min} · p10 ${report.xpPerGame.p10} · médiane ${report.xpPerGame.median} · moyenne ${report.xpPerGame.mean} · p90 ${report.xpPerGame.p90} · max ${report.xpPerGame.max} · à 0 : ${report.xpPerGame.zero} · à 100 : ${report.xpPerGame.eq100}`);
log(`top ${TOP} (pseudos partagés inclus, comme sur le site) :`);
for (const [i, c] of report.top.entries())
  log(`  ${String(i + 1).padStart(2)}. ${c.name}${c.shared ? " [partagé]" : ""} — ${c.xp} XP, ${c.games} parties → grade ${c.level} ${c.tier}`);
const REPORT_FILE = opt("report-file");
if (REPORT_FILE) writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));

if (DRY) {
  log("DRY-RUN : rien d'écrit.");
  process.exit(0);
}

/* 1. XP par ligne, par lots de codes (reprise : relancer suffit). */
for (let i = 0; i < updates.length; i += BATCH) {
  const lot = updates.slice(i, i + BATCH);
  // Une instruction D1 est bornée à 100 Ko (SQLITE_TOOBIG) : le lot est
  // découpé en plusieurs UPDATE ≤ ~60 Ko, exécutés dans le MÊME fichier.
  const statements = [];
  let chunk = [];
  let size = 0;
  const flush = () => {
    if (chunk.length === 0) return;
    statements.push(
      `UPDATE replay_player_games AS g SET xp = json_extract(j.value, '$[2]'), xp_v = ${XP_VERSION}
     FROM json_each(${sqlString(JSON.stringify(chunk))}) AS j
     WHERE g.code = json_extract(j.value, '$[0]') AND g.player_name = json_extract(j.value, '$[1]');`,
    );
    chunk = [];
    size = 0;
  };
  for (const [code, values] of lot)
    for (const [n, v] of values) {
      const entry = [code, n, v];
      size += JSON.stringify(entry).length + 1;
      chunk.push(entry);
      if (size > 60_000) flush();
    }
  flush();
  wranglerFile(stateDir, statements.join("\n") + "\n", { config: CONFIG, tag: "backfill-xp" });
  log(`lot ${i / BATCH + 1}/${report.lots} OK (${lot.length} parties)`);
}

/* 2. Carrière reconstruite depuis le registre ; 3. flag pseudo partagé. */
const now = new Date().toISOString();
wranglerFile(
  stateDir,
  [
    careerUpsertSql("1 = 1").replace("?", sqlString(now)),
    careerOrphansSql("1 = 1"),
    `UPDATE player_career SET shared = CASE WHEN player_name IN (SELECT value FROM json_each(${sqlString(
      JSON.stringify([...shared]),
    )})) THEN 1 ELSE 0 END`,
  ].join(";\n") + ";\n",
  { config: CONFIG, tag: "backfill-xp-career" },
);
log(`player_career reconstruite ; ${shared.size} pseudo(s) partagé(s) marqué(s). Terminé en ${Date.now() - t0} ms.`);

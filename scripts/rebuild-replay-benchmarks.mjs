#!/usr/bin/env node
// rebuild-replay-benchmarks.mjs — recalcul complet de la table dérivée
// replay_benchmarks depuis les replays publiés (mission m10, 06/12/2026).
// Même calcul que rebuildAllBenchmarks() (lib/replay-benchmarks.ts) — la
// partie pure est partagée (lib/replay-benchmarks-pure.ts) — mais exécutable
// sous Node/tsx, sans session admin (POST /api/replay/stats-rebuild exige un
// cookie admin + same-origin).
//
//   node --import tsx scripts/rebuild-replay-benchmarks.mjs [--dry-run]
//        [--d1-sqlite PATH]
//
// Défaut : la base D1 locale du clone courant
// (.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite).
// --dry-run : lecture seule, affiche les tranches calculées, n'écrit rien.
// Écriture : une transaction (DELETE + INSERT) — idempotent, table dérivée.
// Règle : sauvegarde horodatée de la base AVANT l'écriture.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const optIdx = args.indexOf("--d1-sqlite");
const D1_DIR = path.join(
  process.cwd(),
  ".wrangler",
  "state",
  "v3",
  "d1",
  "miniflare-D1DatabaseObject",
);

function resolveDb() {
  if (optIdx >= 0 && args[optIdx + 1]) return args[optIdx + 1];
  if (!existsSync(D1_DIR)) throw new Error(`base D1 introuvable (${D1_DIR}) — --d1-sqlite PATH`);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  if (files.length !== 1)
    throw new Error(`${files.length} bases dans ${D1_DIR} — préciser --d1-sqlite PATH`);
  return path.join(D1_DIR, files[0]);
}

const { BENCHMARK_SOURCE_SELECT, computeAllBenchmarks } =
  await import("../lib/replay-benchmarks-pure.ts");

const file = resolveDb();
const db = new DatabaseSync(file, { readOnly: dry });
db.exec("PRAGMA busy_timeout = 10000");
const rows = db.prepare(BENCHMARK_SOURCE_SELECT).all();
const computed = computeAllBenchmarks(rows);

const summary = {};
for (const q of computed)
  (summary[`${q.mode}/${q.season}`] ??= []).push(`${q.metric}(n=${q.n},p50=${q.p50})`);
console.log(
  `[benchmarks] base=${path.basename(file)} replays publiés=${rows.length} lignes=${computed.length}`,
);
for (const key of Object.keys(summary).sort()) {
  if (key.endsWith("/all")) console.log(`  ${key}: ${summary[key].join(" ")}`);
}

if (dry) {
  console.log("[benchmarks] --dry-run : aucune écriture");
} else {
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO replay_benchmarks (mode, season, metric, n, p10, p25, p50, p75, p90, p95, p99, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("DELETE FROM replay_benchmarks");
    for (const q of computed)
      insert.run(
        q.mode,
        q.season,
        q.metric,
        q.n,
        q.p10,
        q.p25,
        q.p50,
        q.p75,
        q.p90,
        q.p95,
        q.p99,
        now,
      );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  console.log(`[benchmarks] écrit : ${computed.length} lignes (updated_at=${now})`);
}
db.close();

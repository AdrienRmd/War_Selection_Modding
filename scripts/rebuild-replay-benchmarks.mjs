#!/usr/bin/env node
// rebuild-replay-benchmarks.mjs — recalcul de la table dérivée
// replay_benchmarks depuis les replays publiés, sous Node/tsx (hors worker).
// Mission m10 (06/12/2026) ; --all-only + lecture paginée + retry BUSY :
// correctif P1 fuite workerd v317 (16/12/2026) — le recalcul horaire des
// tranches « all » ne tourne PLUS dans l'isolate (≈ 230 Mo de déchets V8
// jamais collectés par refresh), mais ici, en cron horaire.
//
//   node --import tsx scripts/rebuild-replay-benchmarks.mjs
//        [--all-only] [--dry-run] [--d1-sqlite PATH] [--page-rows N]
//
// --all-only : seulement les tranches (mode, "all") de chaque mode — même
//   calcul que POST /api/replay/benchmarks-refresh?force=1 (refreshBenchmarks
//   du worker : benchmarkPageQuery → collectMetricValues →
//   benchmarksFromValues). Sans l'option : rebuild complet (toutes tranches,
//   DELETE de la table entière), comme POST /api/replay/stats-rebuild.
// --dry-run : lecture seule, affiche les tranches calculées, n'écrit rien.
// Défaut : la base D1 locale du clone courant
// (.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite).
//
// Écriture : une transaction courte (BEGIN IMMEDIATE, DELETE + INSERT) —
// idempotente, table dérivée. Concurrence avec le worker : base en WAL
// (lectures non bloquantes), busy_timeout 10 s puis nouveaux essais
// 5/15/60 s sur SQLITE_BUSY. En prod : lancer sous le verrou partagé
//   flock -w 300 /run/user/1000/ws-d1-ecriture.lock …
// Option inconnue ⇒ refus (code 2) : jamais de rebuild complet par erreur.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  computeAllSeasonsSlices,
  computeAllSlices,
  withBusyRetry,
  writeBenchmarks,
} from "./lib/benchmarks-sqlite.mjs";

const KNOWN_FLAGS = new Set(["--all-only", "--dry-run"]);
const KNOWN_OPTS = new Set(["--d1-sqlite", "--page-rows"]);
const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (KNOWN_FLAGS.has(a)) opts[a] = true;
  else if (KNOWN_OPTS.has(a) && args[i + 1] !== undefined) opts[a] = args[++i];
  else {
    console.error(`[benchmarks] option inconnue ou incomplète : ${a}`);
    process.exit(2);
  }
}
const dry = Boolean(opts["--dry-run"]);
const allOnly = Boolean(opts["--all-only"]);
const pageRows = opts["--page-rows"] ? Number(opts["--page-rows"]) : undefined;
if (pageRows !== undefined && !(Number.isInteger(pageRows) && pageRows > 0)) {
  console.error("[benchmarks] --page-rows : entier > 0 attendu");
  process.exit(2);
}

const D1_DIR = path.join(
  process.cwd(),
  ".wrangler",
  "state",
  "v3",
  "d1",
  "miniflare-D1DatabaseObject",
);

function resolveDb() {
  if (opts["--d1-sqlite"]) return opts["--d1-sqlite"];
  if (!existsSync(D1_DIR)) throw new Error(`base D1 introuvable (${D1_DIR}) — --d1-sqlite PATH`);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  if (files.length !== 1)
    throw new Error(`${files.length} bases dans ${D1_DIR} — préciser --d1-sqlite PATH`);
  return path.join(D1_DIR, files[0]);
}

const pure = await import("../lib/replay-benchmarks-pure.ts");
const t0 = Date.now();
const stamp = () => new Date().toISOString();
const file = resolveDb();
const db = new DatabaseSync(file, { readOnly: dry });
db.exec("PRAGMA busy_timeout = 10000");

let slices = null;
let rows;
if (allOnly) {
  slices = computeAllSeasonsSlices(db, pure, { pageRows });
  rows = slices.flatMap((s) => s.rows);
  console.log(
    `[benchmarks] ${stamp()} base=${path.basename(file)} --all-only ` +
      slices.map((s) => `${s.mode}: ${s.replays} replays → ${s.rows.length} lignes`).join(" ; "),
  );
} else {
  const all = computeAllSlices(db, pure, { pageRows });
  rows = all.rows;
  console.log(
    `[benchmarks] ${stamp()} base=${path.basename(file)} replays publiés=${all.replays} lignes=${rows.length}`,
  );
}

const summary = {};
for (const q of rows)
  (summary[`${q.mode}/${q.season}`] ??= []).push(`${q.metric}(n=${q.n},p50=${q.p50})`);
for (const key of Object.keys(summary).sort()) {
  if (key.endsWith("/all")) console.log(`  ${key}: ${summary[key].join(" ")}`);
}

let exitCode = 0;
if (dry) {
  console.log("[benchmarks] --dry-run : aucune écriture");
} else {
  try {
    const { value, attempts } = await withBusyRetry(
      () => writeBenchmarks(db, pure, { slices, rows }),
      {
        onRetry: (n, ms) =>
          console.log(
            `[benchmarks] base occupée (SQLITE_BUSY) — essai ${n + 1} dans ${ms / 1000} s`,
          ),
      },
    );
    console.log(
      `[benchmarks] écrit : ${value.written} lignes (updated_at=${value.updatedAt}, essais=${attempts})`,
    );
  } catch (e) {
    console.error(`[benchmarks] ÉCHEC écriture : ${e instanceof Error ? e.message : String(e)}`);
    exitCode = 1;
  }
}
db.close();
const mem = process.memoryUsage();
console.log(
  `[benchmarks] fin ${stamp()} durée=${Date.now() - t0} ms rss=${Math.round(mem.rss / 1048576)} Mo`,
);
process.exitCode = exitCode;

#!/usr/bin/env node
/** steam-seed.mjs — seed idempotent de l'historique Steam Charts
 *  (War Selection, appid 1022450) dans la D1 locale LUE PAR LE SITE.
 *
 *  Données : db/seeds/steam-history.sql (versionné, généré une fois depuis le
 *  JSON utilisateur qui reste hors repo). Tables cibles = celles que lit la
 *  page /steam (lib/steam-server.ts) : steam_monthly, steam_samples, steam_meta.
 *  Toutes les écritures sont des upserts « si différent » (ON CONFLICT … DO
 *  UPDATE … WHERE valeur IS NOT excluded.valeur) : un rejeu ne modifie AUCUNE
 *  ligne (total_changes() = 0, affiché en fin d'exécution).
 *
 *  Usage (depuis ~/war_selecion) :
 *    node scripts/steam-seed.mjs                      # applique le seed (backup frais d'abord)
 *    node scripts/steam-seed.mjs --check              # compte les lignes, n'écrit rien
 *    node scripts/steam-seed.mjs --build-sql FICHIER.json   # régénère le .sql versionné
 *  Env : STATE_DIR (défaut .wrangler/state = --persist-to de `npm start`). */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const SQL_FILE = join(repo, "db/seeds/steam-history.sql");
const STATE_DIR = process.env.STATE_DIR || ".wrangler/state";
const args = process.argv.slice(2);
const log = (m) => console.log(`[${new Date().toISOString()}] steam-seed ${m}`);

/* ---------------- génération du SQL versionné depuis le JSON ---------------- */

const q = (v) =>
  v === null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
/** Entier exact (×10 / ×100) ; refuse toute valeur qui perdrait de la précision. */
const scaled = (v, k, what) => {
  if (v === null || v === undefined) return null;
  const n = Math.round(v * k);
  if (Math.abs(n - v * k) > 1e-6) throw new Error(`${what} : ${v} non représentable ×${k}`);
  return n;
};

function buildSql(jsonPath) {
  const d = JSON.parse(readFileSync(jsonPath, "utf8"));
  const months = d.monthly;
  if (!Array.isArray(months) || months.length === 0) throw new Error("monthly vide");
  const seen = new Set();
  let prev = null;
  for (const m of [...months].sort((a, b) => a.month.localeCompare(b.month))) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m.month)) throw new Error(`mois invalide ${m.month}`);
    if (seen.has(m.month)) throw new Error(`mois en double ${m.month}`);
    seen.add(m.month);
    if (prev) {
      const [y, mo] = prev.split("-").map(Number);
      const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
      if (next !== m.month) throw new Error(`trou dans la série : ${prev} → ${m.month}`);
    }
    prev = m.month;
    if (!Number.isInteger(m.peak_players) || m.peak_players < 0)
      throw new Error(`pic invalide ${m.month}`);
  }
  const maxPeak = months.reduce((a, m) => (m.peak_players > a.peak_players ? m : a));
  if (
    d.all_time_peak &&
    (maxPeak.peak_players !== d.all_time_peak.value || maxPeak.month !== d.all_time_peak.month)
  )
    throw new Error(
      `record incohérent : ${maxPeak.month}/${maxPeak.peak_players} vs ${JSON.stringify(d.all_time_peak)}`,
    );

  const live = d.live_snapshot_2026_12_02;
  // Sonde API officielle du 2026-12-02 à 13:49 UTC (secondes Unix, UTC).
  const liveTs = Date.parse("2026-12-02T13:49:00Z") / 1000;
  const header = {
    date: "2026-12-02",
    players: live.player_count_2h_ago,
    peak24h: live.peak_24h,
    record: d.all_time_peak.value,
    ts: Date.parse("2026-12-02T12:00:00Z") / 1000,
  };

  const lines = [
    "-- Seed Steam Charts — War Selection (appid 1022450). GÉNÉRÉ par",
    "-- `node scripts/steam-seed.mjs --build-sql <json>` : ne pas éditer à la main.",
    `-- Source : données mensuelles transmises par l'utilisateur le ${d.meta.captured} (${months.length} mois`,
    `-- ${months[0].month} → ${months.at(-1).month}, record ${d.all_time_peak.value} en ${d.all_time_peak.month})`,
    `-- + sonde API Steam officielle ${new Date(liveTs * 1000).toISOString()} = ${live.api_probe_13h49_utc} joueurs.`,
    "-- Idempotent : upsert « si différent » — un rejeu ne modifie aucune ligne.",
    "-- Unités : moyenne/gain ×10, gain % ×100 (entiers, cf. db/schema.ts steamMonthly).",
    "",
  ];
  for (const m of months) {
    const vals = [
      m.month,
      scaled(m.avg_players, 10, `${m.month} avg`),
      scaled(m.gain, 10, `${m.month} gain`),
      scaled(m.gain_pct, 100, `${m.month} gain_pct`),
      m.peak_players,
    ];
    lines.push(
      `INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES (${vals.map(q).join(", ")}, 'seed')`,
      "  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source",
      "  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;",
    );
  }
  lines.push(
    "",
    `-- Échantillon live initial : ${live.api_probe_13h49_utc} joueurs à ${new Date(liveTs * 1000).toISOString()} (API officielle).`,
    `INSERT INTO steam_samples (ts, players, source) VALUES (${liveTs}, ${live.api_probe_13h49_utc}, 'api')`,
    "  ON CONFLICT(ts) DO UPDATE SET players = excluded.players, source = excluded.source",
    "  WHERE steam_samples.players IS NOT excluded.players OR steam_samples.source IS NOT excluded.source;",
    "",
    "-- En-tête live (pic 24 h, record absolu) lu par steamSummary() ; updated_at ne bouge que si la valeur change.",
    `INSERT INTO steam_meta (key, value, updated_at) VALUES ('seed_header', ${q(JSON.stringify(header))}, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
    "  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    "  WHERE steam_meta.value IS NOT excluded.value;",
    "",
  );
  writeFileSync(SQL_FILE, lines.join("\n"));
  log(`SQL écrit : ${SQL_FILE} (${months.length} mois + 1 échantillon + 1 méta)`);
}

/* ---------------- application à la D1 locale du site ---------------- */

const W = [
  "--import",
  "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js",
  "d1",
  "execute",
  "DB",
  "--local",
  "--config",
  "dist/server/wrangler.json",
  "--persist-to",
  STATE_DIR,
  "--json",
];
const d1 = (...extra) =>
  JSON.parse(
    execFileSync(process.execPath, [...W, ...extra], {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );

const COUNTS = `SELECT (SELECT COUNT(*) FROM steam_monthly) AS months, (SELECT COUNT(*) FROM steam_samples) AS samples,
  (SELECT COUNT(*) FROM steam_meta) AS meta, (SELECT MAX(peak) FROM steam_monthly) AS record`;

function apply() {
  const before = d1(`--command=${COUNTS}`)[0].results[0];
  log(`avant : ${JSON.stringify(before)}`);
  if (args.includes("--check")) return;
  // Backup frais du STATE_DIR (patron deploy/vps/apply-00xx.sh) avant écriture.
  const backups = join(homedir(), "backups");
  mkdirSync(backups, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const tgz = join(backups, `pre-steam-seed-${stamp}.tar.gz`);
  execFileSync("tar", ["czf", tgz, "-C", dirname(join(repo, STATE_DIR)), "state"], { cwd: repo });
  log(`backup : ${tgz}`);
  // Le fichier + SELECT total_changes() passent dans la MÊME connexion :
  // total_changes = nombre exact de lignes insérées/modifiées par le seed.
  const sql = readFileSync(SQL_FILE, "utf8") + "\nSELECT total_changes() AS changes;\n";
  const res = d1(`--command=${sql}`);
  const changes = res.at(-1).results[0].changes;
  const after = d1(`--command=${COUNTS}`)[0].results[0];
  log(`après : ${JSON.stringify(after)}`);
  log(
    changes === 0
      ? "rejeu : 0 ligne modifiée (no-op)"
      : `${changes} ligne(s) insérée(s)/modifiée(s)`,
  );
}

try {
  const i = args.indexOf("--build-sql");
  if (i >= 0) buildSql(args[i + 1]);
  else apply();
} catch (e) {
  log(
    `ERREUR ${String(e.stderr || e.message)
      .replace(/\s+/g, " ")
      .slice(0, 400)}`,
  );
  process.exitCode = 1;
}

// xp-db.mjs — outillage partagé backfill-xp.mjs / career-shared.mjs (10/12/2026).
// Lecture : SQLite de la D1 locale (miniflare) en LECTURE SEULE (node:sqlite).
// Écriture : UNIQUEMENT via `wrangler d1 execute --local --persist-to <état>`
// (même canal que deploy/vps/apply-00xx.sh), jamais en écrivant le fichier.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PROD_STATE_DIR = path.join(REPO_ROOT, ".wrangler", "state");

export function parseArgs(argv) {
  const flag = (name) => argv.includes(`--${name}`);
  const opt = (name, fallback = null) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
  };
  return { flag, opt };
}

const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/** true si `dir` désigne la base de PRODUCTION (.wrangler/state du dépôt). */
export const isProdState = (dir) => real(dir) === real(PROD_STATE_DIR);

/** Fichier SQLite unique de la D1 d'un état miniflare. */
export function sqliteOf(stateDir) {
  const dir = path.join(stateDir, "v3", "d1", "miniflare-D1DatabaseObject");
  const files = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    : [];
  if (files.length !== 1) throw new Error(`base D1 introuvable ou ambiguë dans ${dir} (${files.length} fichier(s))`);
  return path.join(dir, files[0]);
}

/** Exécute un fichier SQL sur l'état via wrangler (transaction wrangler).
 *  Le fichier temporaire est supprimé en cas de succès (conservé sinon,
 *  pour diagnostic). */
export function wranglerFile(stateDir, sql, { config = "dist/server/wrangler.json", tag = "xp" } = {}) {
  const file = path.join("/tmp", `${tag}-${process.pid}-${Date.now()}.sql`);
  writeFileSync(file, sql);
  execFileSync(
    process.execPath,
    [
      "--import",
      "./scripts/sites-env.mjs",
      "./node_modules/wrangler/bin/wrangler.js",
      "d1",
      "execute",
      "DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      stateDir,
      "--file",
      file,
    ],
    { cwd: REPO_ROOT, stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" },
  );
  unlinkSync(file);
  return file;
}

/** Littéral SQL d'une chaîne (quotes doublées). */
export const sqlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

export const hasColumn = (db, table, col) =>
  db.prepare(`SELECT COUNT(*) AS n FROM pragma_table_info('${table}') WHERE name = ?`).get(col).n === 1;
export const hasTable = (db, table) =>
  db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?").get(table).n === 1;

// Comptes de test des scripts manuels (scripts/test-*.mjs, capture-*.mjs).
//
// Depuis le 09/12/2026 la connexion est Discord SEULE : /api/auth/signup et
// /api/auth/signin n'existent plus (et ne doivent PAS revenir). Les scripts
// obtiennent donc leur session en SEEDANT directement la D1 locale servie par
// le serveur de test : un compte « Discord » factice (discord_id test-…,
// has_password 0, hash de mot de passe invérifiable) + une ligne sessions dont
// seul le SHA-256 du jeton est stocké, exactement comme createSession().
//
// GARDE-FOU : la D1 locale par défaut (.wrangler/state) est, sur le VPS, la
// base de PRODUCTION (systemd ws-atlas). Le répertoire doit donc être donné
// explicitement (E2E_STATE_DIR = le --persist-to du serveur de test, répertoire
// EXISTANT) et ne peut JAMAIS être la base par défaut : comparaison après
// résolution des liens symboliques (realpath), et refus aussi si l'un des deux
// chemins contient l'autre. Aucune soupape (revue R2-1).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_STATE = join(ROOT, ".wrangler/state");
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// realpath du chemin, ou de son plus proche ancêtre existant + le reste.
function realish(path) {
  let head = resolve(path);
  const tail = [];
  while (!existsSync(head)) {
    tail.unshift(head.slice(dirname(head).length + 1));
    head = dirname(head);
  }
  return join(realpathSync(head), ...tail);
}

// b est a, ou se trouve sous a.
const nested = (a, b) => {
  const rel = relative(a, b);
  return rel === "" || (rel.split(sep)[0] !== ".." && !isAbsolute(rel));
};

function stateDir() {
  const raw = process.env.E2E_STATE_DIR;
  if (!raw)
    throw new Error(
      "E2E_STATE_DIR requis : le --persist-to de la D1 locale du serveur de test " +
        "(le signup n'existe plus, les comptes de test sont seedés en SQL).",
    );
  const requested = resolve(ROOT, raw);
  if (!existsSync(requested))
    throw new Error(
      `E2E_STATE_DIR introuvable : ${requested} (démarrer le serveur de test d'abord)`,
    );
  const dir = realpathSync(requested);
  const prod = realish(DEFAULT_STATE);
  if (nested(dir, prod) || nested(prod, dir))
    throw new Error(
      `E2E_STATE_DIR (${dir}) recouvre ${prod} = base de PRODUCTION sur le VPS : refusé. ` +
        "Utiliser une base scratch dédiée.",
    );
  return dir;
}

function wranglerConfig() {
  const config = resolve(ROOT, process.env.E2E_WRANGLER_CONFIG || "dist/server/wrangler.json");
  if (!existsSync(config))
    throw new Error(`Config wrangler introuvable : ${config} (build requis)`);
  return config;
}

const sql = (value) => `'${String(value).replace(/'/g, "''")}'`;

/**
 * Crée (si absent, clé = email) un compte de test et lui ouvre une session.
 * Renvoie { cookie: "atlas_session=<jeton>", email, displayName }.
 * Un pseudo déjà porté par un AUTRE email fait échouer l'insertion de la
 * session (user_id NULL) : erreur explicite plutôt qu'un compte silencieux.
 */
export function seedTestSession({ email, displayName }) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const discordId = "test-" + createHash("sha256").update(email).digest("hex").slice(0, 16);
  const now = Date.now();
  const userId = `(SELECT id FROM users WHERE email = ${sql(email)})`;
  const command = [
    "INSERT OR IGNORE INTO users (id, email, display_name, password_hash, created_at, discord_id, discord_username, has_password)",
    `VALUES (${sql(randomUUID())}, ${sql(email)}, ${sql(displayName)}, '!test-no-password', ${now}, ${sql(discordId)}, ${sql(displayName)}, 0);`,
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at)",
    `VALUES (${sql(tokenHash)}, ${userId}, ${now + SESSION_TTL_MS}, ${now});`,
  ].join(" ");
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
      wranglerConfig(),
      "--persist-to",
      stateDir(),
      "--command",
      command,
    ],
    { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] },
  );
  return { cookie: `atlas_session=${token}`, email, displayName };
}

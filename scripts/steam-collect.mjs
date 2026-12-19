#!/usr/bin/env node
/** steam-collect.mjs — relevé des joueurs simultanés Steam de War Selection
 *  (appid 1022450), exécuté toutes les 10 min par le timer systemd UTILISATEUR
 *  `ws-steam-collect.timer` (deploy/vps/systemd-user/).
 *
 *  Source UNIQUE : API Steam officielle ISteamUserStats/GetNumberOfCurrentPlayers
 *  (1 GET sans clé). Aucun scraping de site tiers.
 *
 *  Écriture : POST http://127.0.0.1:8787/api/steam/ingest (X-Ingest-Secret =
 *  env INGEST_SECRET, sinon ~/war_selecion/.dev.vars) → upsert dans la table
 *  steam_samples de la D1 que lit la page /steam : le site lit exactement ce
 *  que le collecteur écrit (même binding DB, même fichier SQLite).
 *
 *  Garanties :
 *   - anti double-run : le script se ré-exécute sous `flock -n` sur
 *     ~/ws-atlas-logs/.steam-collect.lock (verrou partagé avec l'ancien cron
 *     steam-collect.ts) ; verrou occupé → ligne SKIP, exit 0 ;
 *   - idempotent : horodatage arrondi à la minute UTC, upsert par ts ;
 *   - fail-closed : toute erreur (réseau, HTTP, JSON inattendu, ingest) →
 *     ligne ERREUR + exit 1, aucune écriture partielle, site non affecté.
 *
 *  Journal (stdout, ajouté par systemd à ~/ws-atlas-logs/steam-collect.log) :
 *    [AAAA-MM-JJTHH:MM:SS.sssZ] steam-collect.mjs <OK|SKIP|ERREUR> <message>
 *
 *  Usage : node scripts/steam-collect.mjs [--dry-run] [--ingest-url URL] */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const STEAM_APP_ID = 1022450;
export const STEAM_API_URL = `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${STEAM_APP_ID}`;
export const LOCK_FILE = join(homedir(), "ws-atlas-logs/.steam-collect.lock");
const LOCK_BUSY = 75; // EX_TEMPFAIL : code de sortie de flock si verrou pris
const UA = "ws-atlas-steam-collect/1.1 (+https://stats.warselection.fr)";
const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

export const logLine = (level, msg, now = new Date()) =>
  `[${now.toISOString()}] steam-collect.mjs ${level} ${msg}`;

/** player_count de la réponse officielle ({"response":{"player_count":N,"result":1}}). */
export function parsePlayerCount(json) {
  const r = json?.response;
  if (
    !r ||
    r.result !== 1 ||
    !Number.isInteger(r.player_count) ||
    r.player_count < 0 ||
    r.player_count > 1_000_000
  )
    throw new Error(`réponse Steam inattendue : ${JSON.stringify(json).slice(0, 200)}`);
  return r.player_count;
}

/** Secondes Unix UTC arrondies à la minute (clé d'idempotence). */
export const minuteTs = (ms) => Math.floor(ms / 60_000) * 60;

function secret() {
  if (process.env.INGEST_SECRET) return process.env.INGEST_SECRET;
  try {
    const m = readFileSync(join(repo, ".dev.vars"), "utf8").match(/^INGEST_SECRET=(.*)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch {
    /* absent : erreur ci-dessous */
  }
  throw new Error("INGEST_SECRET introuvable (env ou .dev.vars)");
}

export async function collect(args) {
  const dryRun = args.includes("--dry-run");
  const i = args.indexOf("--ingest-url");
  const ingestUrl = i >= 0 ? args[i + 1] : "http://127.0.0.1:8787/api/steam/ingest";

  const res = await fetch(STEAM_API_URL, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`API Steam HTTP ${res.status}`);
  const players = parsePlayerCount(await res.json());
  const ts = minuteTs(Date.now());
  const at = new Date(ts * 1000).toISOString();
  if (dryRun) return `dry-run ${players} joueurs @ ${at} (rien écrit)`;

  // Upsert idempotent par ts : un 2e POST est sans risque. Une seule reprise,
  // après 10 s, sur 503 (« worker restarted mid-request ») ou erreur réseau.
  // Budget : 20 + 20 + 10 + 20 = 70 s < TimeoutStartSec=90.
  const body = JSON.stringify({ samples: [{ ts, players, source: "api" }] });
  let post, text, note = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      post = await fetch(ingestUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ingest-Secret": secret() },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      text = await post.text();
      if (post.status !== 503 || attempt === 2) break;
      note = ` (reprise après HTTP 503)`;
    } catch (e) {
      if (attempt === 2 || e?.name === "TimeoutError") throw e;
      note = ` (reprise après ${e?.cause?.code ?? e?.message ?? "erreur réseau"})`;
    }
    await new Promise((r) => setTimeout(r, Number(process.env.STEAM_RETRY_MS ?? 10_000)));
  }
  if (post.status !== 201) throw new Error(`ingest HTTP ${post.status} : ${text.slice(0, 200)}${note}`);
  return `${players} joueurs @ ${at} (ts ${ts}) → ingest ${text}${note}`;
}

async function main() {
  const args = process.argv.slice(2);
  // Anti double-run : ré-exécution sous flock (une seule instance à la fois).
  if (!process.env.STEAM_COLLECT_LOCKED) {
    const r = spawnSync(
      "/usr/bin/flock",
      [
        "-n",
        "-E",
        String(LOCK_BUSY),
        LOCK_FILE,
        process.execPath,
        fileURLToPath(import.meta.url),
        ...args,
      ],
      {
        stdio: "inherit",
        env: { ...process.env, STEAM_COLLECT_LOCKED: "1" },
      },
    );
    if (r.status === LOCK_BUSY) {
      console.log(logLine("SKIP", `verrou ${LOCK_FILE} occupé — relevé déjà en cours`));
      return 0;
    }
    if (r.status === null)
      console.log(logLine("ERREUR", `flock : ${r.error?.message ?? r.signal}`));
    return r.status ?? 1;
  }
  try {
    console.log(logLine("OK", await collect(args)));
    return 0;
  } catch (e) {
    console.log(
      logLine("ERREUR", `${e?.message ?? String(e)}${e?.cause?.code ? ` (${e.cause.code})` : ""}`),
    );
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main();

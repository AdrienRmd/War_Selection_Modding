/** steam-collect.ts — collecte des joueurs simultanés Steam (appid 1022450)
 *  pour la page /steam (mission 02/12/2026).
 *
 *  Usage (depuis ~/war_selecion) :
 *    node --import tsx scripts/steam-collect.ts               # 1 échantillon live
 *    node --import tsx scripts/steam-collect.ts --seed FICHIER.tsv
 *    … --dry-run                                               # aucune écriture
 *    … --ingest-url http://127.0.0.1:8787/api/steam/ingest     # défaut
 *
 *  SOURCES AUTORISÉES : API Steam officielle GetNumberOfCurrentPlayers (une
 *  requête GET, sans clé) et le seed TSV fourni par l'utilisateur. Aucun
 *  scraping de tiers. Écriture via POST /api/steam/ingest (X-Ingest-Secret :
 *  env INGEST_SECRET, sinon ~/war_selecion/.dev.vars — jamais en dur).
 *  Cron : /etc/cron.d/ws-atlas-steam (toutes les 2 h à :45, flock). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSteamPlayerCount, parseSteamSeed, seedHeaderTs, STEAM_API_URL } from "../lib/steam";

const UA = "ws-atlas-steam-collect/1.0 (+https://stats.warselection.fr)";
const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const dryRun = args.includes("--dry-run");
const ingestUrl = opt("ingest-url", "http://127.0.0.1:8787/api/steam/ingest")!;
const seedFile = opt("seed");
const log = (msg: string) => console.log(`[${new Date().toISOString()}] steam-collect ${msg}`);

function secret(): string {
  if (process.env.INGEST_SECRET) return process.env.INGEST_SECRET;
  try {
    const vars = readFileSync(join(repo, ".dev.vars"), "utf8");
    const m = vars.match(/^INGEST_SECRET=(.*)$/m);
    if (m) return m[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    /* absent : traité ci-dessous */
  }
  throw new Error("INGEST_SECRET introuvable (env ou .dev.vars)");
}

async function post(payload: unknown) {
  if (dryRun) {
    log(`dry-run — payload non envoyé : ${JSON.stringify(payload).slice(0, 300)}`);
    return;
  }
  const res = await fetch(ingestUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Ingest-Secret": secret() },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (res.status !== 201) throw new Error(`ingest HTTP ${res.status} : ${text.slice(0, 200)}`);
  log(`ingest OK ${text}`);
}

async function collectLive() {
  const res = await fetch(STEAM_API_URL, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`API Steam HTTP ${res.status}`);
  const players = parseSteamPlayerCount(await res.json());
  // Horodatage arrondi à la minute : un re-lancement dans la même minute
  // remplace l'échantillon (upsert par ts) au lieu de le dupliquer.
  const ts = Math.floor(Date.now() / 60_000) * 60;
  log(`API Steam : ${players} joueurs (ts ${ts})`);
  await post({ samples: [{ ts, players, source: "api" }] });
}

async function loadSeed(file: string) {
  const seed = parseSteamSeed(readFileSync(file, "utf8"));
  if (seed.months.length === 0) throw new Error("seed vide");
  const payload: Record<string, unknown> = { months: seed.months };
  if (seed.header) {
    const ts = seedHeaderTs(seed.header);
    payload.meta = { seed_header: JSON.stringify({ ...seed.header, ts }) };
    payload.samples = [{ ts, players: seed.header.players, source: "seed" }];
  }
  log(
    `seed : ${seed.months.length} mois (${seed.months.at(-1)?.month} → ${seed.months[0]?.month}), en-tête ${seed.header ? JSON.stringify(seed.header) : "absent"}`,
  );
  await post(payload);
}

try {
  if (seedFile) await loadSeed(seedFile);
  else await collectLive();
} catch (e) {
  log(`ERREUR ${(e as Error).message}`);
  process.exitCode = 1;
}

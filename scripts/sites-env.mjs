import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const runtimeRoot = process.env.SITES_RUNTIME_ROOT || path.join(projectRoot, ".sites-runtime");

process.env.CLOUDFLARE_CF_FETCH_ENABLED ||= "false";
process.env.WRANGLER_SEND_METRICS ||= "false";
// Journal disque wrangler DÉSACTIVÉ par défaut (12/12/2026) : il écrit tous
// les niveaux, debug compris, et atteignait ~1 Go/jour en prod. La prod
// n'écrit donc plus de journal wrangler par défaut.
// À activer uniquement pour un diagnostic (crash / fuite mémoire) :
//   WRANGLER_WRITE_LOGS=true <commande de démarrage>
// Sous `wrangler dev`, un échec ProxyWorker→worker tue le service avec un
// « ✘ [ERROR] » vide sur la console : le vrai message (error.cause, niveau
// debug) n'existe que dans ce fichier
// (.sites-runtime/wrangler/logs/wrangler-<date>.log, un fichier par
// démarrage). Rotation : purge > LOG_RETENTION_DAYS au démarrage
// (ci-dessous) ; wrangler purge lui-même au-delà de 30 j.
process.env.WRANGLER_WRITE_LOGS ||= "false";
process.env.WRANGLER_LOG_PATH ||= path.join(runtimeRoot, "wrangler/logs");
process.env.WRANGLER_REGISTRY_PATH ||= path.join(runtimeRoot, "wrangler/dev-registry");
process.env.MINIFLARE_REGISTRY_PATH ||= path.join(runtimeRoot, "wrangler/registry");

process.chdir(projectRoot);
for (const directory of [
  path.dirname(process.env.WRANGLER_LOG_PATH),
  process.env.WRANGLER_REGISTRY_PATH,
  process.env.MINIFLARE_REGISTRY_PATH,
]) {
  mkdirSync(directory, { recursive: true });
}

// Rotation simple du journal wrangler : fichiers `wrangler-*.log` de plus de
// 7 jours supprimés au démarrage (best effort, ne bloque jamais le start).
const LOG_RETENTION_DAYS = 7;
export function purgeOldWranglerLogs(dir, now = Date.now(), retentionDays = LOG_RETENTION_DAYS) {
  let removed = 0;
  if (dir.endsWith(".log")) return removed; // chemin de fichier explicite : rien à purger
  try {
    for (const name of readdirSync(dir)) {
      if (!name.startsWith("wrangler-") || !name.endsWith(".log")) continue;
      const file = path.join(dir, name);
      try {
        if (now - statSync(file).mtimeMs > retentionDays * 86_400_000) {
          unlinkSync(file);
          removed += 1;
        }
      } catch {
        // fichier disparu / illisible : ignoré
      }
    }
  } catch {
    // répertoire absent : rien à purger
  }
  return removed;
}
purgeOldWranglerLogs(process.env.WRANGLER_LOG_PATH);

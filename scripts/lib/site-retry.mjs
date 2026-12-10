// site-retry.mjs — retry/backoff des 503 PASSAGERS de /admin/ingest/api/*
// (10/12/2026, correctif racine du backfill v5 arrêté sur SQLITE_BUSY).
//
// Le serveur (app/admin/ingest/api/[[...path]]/route.ts) renvoie 503 dans
// deux cas qu'il distingue par le corps :
//   - kill-switch : {"error":"Ingest disabled: INGEST_SECRET missing."} →
//     configuration, inutile d'insister (arrêt du run, comme avant) ;
//   - toute autre exception, dont SQLITE_BUSY quand wrangler écrit la même
//     base : {"error":"Temporary failure."} → passager, on réessaie.
// Avant ce module, les deux arrêtaient le run (« arrêt (configuration) »).

/** Délais de backoff par défaut (ms) : 3 nouvelles tentatives après l'essai initial. */
export const DEFAULT_BACKOFF_MS = [5_000, 15_000, 60_000];

/** Lit les délais depuis une chaîne « 5000,15000,60000 » (vide/invalide → défaut). */
export function parseBackoff(raw) {
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BACKOFF_MS;
  const delays = raw.split(",").map((s) => Number(s.trim()));
  return delays.every((d) => Number.isFinite(d) && d >= 0) ? delays : DEFAULT_BACKOFF_MS;
}

/** « config » si le 503 est le kill-switch d'ingest, sinon « transient ». */
export function classify503(bodyText) {
  return typeof bodyText === "string" && /Ingest disabled/i.test(bodyText) ? "config" : "transient";
}

/**
 * Envoie via `send()` (→ Response) ; sur 503 passager, attend delays[i] puis
 * renvoie, au plus delays.length fois. Une exception de `send` (réseau,
 * timeout) est propagée telle quelle à l'appelant (déjà gérée comme passager).
 * @param {() => Promise<Response>} send
 * @param {{ delays?: number[], sleep?: (ms: number) => Promise<void>, onRetry?: (attempt: number, delayMs: number) => void }} [options]
 * @returns {Promise<{ status: number, body: string, attempts: number, busy: boolean, config: boolean }>}
 *   busy = 503 passager encore présent après tous les essais ;
 *   config = 503 kill-switch (pas de nouvel essai).
 */
export async function sendWithBackoff(send, { delays = DEFAULT_BACKOFF_MS, sleep, onRetry } = {}) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let attempt = 1; ; attempt += 1) {
    const res = await send();
    const status = res.status;
    const body = status === 503 ? await res.text().catch(() => "") : "";
    if (status !== 503) return { status, body, attempts: attempt, busy: false, config: false };
    if (classify503(body) === "config") return { status, body, attempts: attempt, busy: false, config: true };
    if (attempt > delays.length) return { status, body, attempts: attempt, busy: true, config: false };
    const delay = delays[attempt - 1];
    onRetry?.(attempt, delay);
    await wait(delay);
  }
}

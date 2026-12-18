/** Prolonge une tâche de fond au-delà de la réponse (m35-latence) :
 *  `waitUntil` du runtime Workers (export de « cloudflare:workers »,
 *  rattaché à la requête courante). Hors requête, hors runtime ou sous
 *  mock de test (export absent) : silencieusement sans effet — la promesse
 *  continue de toute façon dans l'isolate. */
import * as workers from "cloudflare:workers";

export function runInBackground(task: Promise<unknown>): void {
  try {
    const fn = (workers as unknown as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
    if (typeof fn === "function") fn(task);
  } catch {
    // Export absent (mock vitest) ou appel hors contexte de requête.
  }
}

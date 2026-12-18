/** Cache mémoire « stale-while-revalidate » + singleflight (m35-latence,
 *  18/12/2026) — module-level, une entrée par cache, par isolate.
 *
 *  Contexte : le service tourne sur un isolate unique (wrangler dev
 *  --local) où une requête SQL lourde gèle toutes les autres. Un cache à
 *  TTL simple fait payer la reconstruction au visiteur qui tombe sur
 *  l'expiration (diagnostic 20261218-1103 : ~4 s toutes les 60–90 s).
 *  Ici :
 *   - valeur fraîche (âge < ttlMs) → servie telle quelle ;
 *   - valeur périmée → servie IMMÉDIATEMENT, et UNE reconstruction part en
 *     tâche de fond (le visiteur n'attend jamais le recalcul) ;
 *   - aucune valeur (démarrage à froid) → seule attente possible, partagée :
 *     N appels simultanés = UNE seule exécution de `load` (singleflight) ;
 *   - échec de reconstruction → la dernière valeur reste servie, nouvel
 *     essai au plus tôt après `retryMs` (pas de martèlement d'une D1 en
 *     panne). À froid, l'échec est propagé à l'appelant (qui choisit son
 *     repli) et rien n'est mis en cache.
 *  La reconstruction de fond est confiée à `schedule` (waitUntil du runtime
 *  en production) pour qu'elle survive à la fin de la requête qui l'a
 *  déclenchée. Pur et testable : horloge et planificateur injectables. */

export interface SwrOptions<T> {
  /** Durée de fraîcheur (ms). Au-delà : servi périmé + reconstruction. */
  ttlMs: number;
  /** Calcul de la valeur (requête D1…). Doit lever en cas d'échec. */
  load: () => Promise<T>;
  /** Délai minimal entre deux tentatives après un échec (défaut 30 s,
   *  borné à ttlMs). */
  retryMs?: number;
  /** Horloge (tests). */
  now?: () => number;
  /** Prolonge la vie d'une tâche de fond (waitUntil). */
  schedule?: (task: Promise<unknown>) => void;
}

export interface SwrCache<T> {
  /** Valeur courante (fraîche ou périmée) ; n'attend `load` qu'à froid. */
  get(): Promise<T>;
  /** Réinitialise l'entrée — réservé aux tests. */
  reset(): void;
  /** Nombre d'exécutions de `load` lancées (observabilité/tests). */
  readonly loads: number;
}

export function createSwrCache<T>(opts: SwrOptions<T>): SwrCache<T> {
  const now = opts.now ?? (() => Date.now());
  const retryMs = Math.min(opts.retryMs ?? 30_000, opts.ttlMs);
  let entry: { value: T; at: number } | null = null;
  let inflight: Promise<T> | null = null;
  let generation = 0;
  let loads = 0;

  function refresh(): Promise<T> {
    if (inflight) return inflight;
    const gen = generation;
    loads += 1;
    const run = (async () => {
      try {
        // Microtâche d'abord : même un `load` qui lève de façon synchrone
        // passe par le finally APRÈS l'enregistrement de `inflight`.
        const value = await Promise.resolve().then(opts.load);
        if (gen === generation) entry = { value, at: now() };
        return value;
      } catch (err) {
        // Valeur périmée conservée ; prochaine tentative dans retryMs.
        if (gen === generation && entry)
          entry = { value: entry.value, at: now() - opts.ttlMs + retryMs };
        throw err;
      } finally {
        if (gen === generation) inflight = null;
      }
    })();
    inflight = run;
    try {
      opts.schedule?.(run.catch(() => undefined));
    } catch {
      // Hors contexte de requête : la promesse tourne quand même.
    }
    return run;
  }

  return {
    get(): Promise<T> {
      if (entry) {
        if (now() - entry.at >= opts.ttlMs) refresh().catch(() => undefined);
        return Promise.resolve(entry.value);
      }
      return refresh();
    },
    reset() {
      generation += 1;
      entry = null;
      inflight = null;
      loads = 0;
    },
    get loads() {
      return loads;
    },
  };
}

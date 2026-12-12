/** Synchronisation des votes côté client (anomalie « le vote se perd au
 *  changement de catégorie », 12/12/2026).
 *
 *  Cause confirmée : les filtres de catégorie (collection /maps, /mods)
 *  DÉMONTENT les cartes masquées ; au retour, VoteButton remonte avec les
 *  props SSR d'origine — le vote, pourtant enregistré, « disparaît ». Et une
 *  navigation pleine page (liens natifs, components/site-link.tsx) pendant
 *  la requête peut l'annuler.
 *
 *  Trois parades, sans état serveur nouveau :
 *   1. mémoire de page (`known`) : dernier état connu par cible, partagé par
 *      toutes les instances — un remontage reprend l'état réel, et deux
 *      boutons de la même cible (vitrine + liste) restent d'accord ;
 *   2. `fetch(..., { keepalive: true })` : la requête survit au départ de
 *      la page ;
 *   3. filet localStorage `atlas.votes.pending` écrit AVANT la requête, lu
 *      au montage (rejoué silencieusement, requêtes idempotentes) et purgé
 *      au retour — succès OU erreur définitive. Seule une requête coupée par
 *      le départ de la page (aucune réponse) le laisse en place.
 *
 *  Module pur (aucun React) : testé dans tests/vote-sync.test.ts. */
import type { VoteTarget } from "@/lib/votes";

export const PENDING_KEY = "atlas.votes.pending";

export interface VoteState {
  voted: boolean;
  count: number;
}

export interface PendingVote {
  type: VoteTarget;
  id: string;
  next: boolean;
}

/** Sous-ensemble de Storage utilisé (injectable en test). */
export type VoteStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const TYPES: readonly string[] = ["creator", "map", "mod"];

export const voteKey = (type: VoteTarget, id: string) => `${type}:${id}`;

/* ------------------------------------------------------------------ */
/* Mémoire de page                                                     */

const known = new Map<string, VoteState>();
const listeners = new Map<string, Set<(s: VoteState) => void>>();

export function knownVote(type: VoteTarget, id: string): VoteState | undefined {
  return known.get(voteKey(type, id));
}

/** Enregistre l'état d'une cible et prévient les autres instances. */
export function rememberVote(type: VoteTarget, id: string, state: VoteState) {
  const key = voteKey(type, id);
  known.set(key, state);
  for (const fn of listeners.get(key) ?? []) fn(state);
}

export function subscribeVote(type: VoteTarget, id: string, fn: (s: VoteState) => void) {
  const key = voteKey(type, id);
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(fn);
  return () => {
    set.delete(fn);
    if (!set.size) listeners.delete(key);
  };
}

/** Tests uniquement. */
export function resetVoteMemory() {
  known.clear();
  listeners.clear();
  replays.clear();
}

/* ------------------------------------------------------------------ */
/* Filet localStorage                                                  */

export function defaultStorage(): VoteStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // stockage refusé (navigation privée stricte)
  }
}

function isPending(v: unknown): v is PendingVote {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.type === "string" &&
    TYPES.includes(p.type) &&
    typeof p.id === "string" &&
    p.id.length > 0 &&
    p.id.length <= 200 &&
    typeof p.next === "boolean"
  );
}

/** Entrées valides uniquement (JSON corrompu → liste vide). */
export function readPending(storage: VoteStorage | null): PendingVote[] {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(PENDING_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isPending).slice(-50) : [];
  } catch {
    return [];
  }
}

function writeAll(storage: VoteStorage, list: PendingVote[]) {
  try {
    if (list.length) storage.setItem(PENDING_KEY, JSON.stringify(list));
    else storage.removeItem(PENDING_KEY);
  } catch {
    /* quota/stockage indisponible : le filet est best-effort */
  }
}

/** Une seule entrée par cible : la dernière intention l'emporte. */
export function writePending(storage: VoteStorage | null, entry: PendingVote) {
  if (!storage) return;
  const rest = readPending(storage).filter(
    (p) => voteKey(p.type, p.id) !== voteKey(entry.type, entry.id),
  );
  writeAll(storage, [...rest, { type: entry.type, id: entry.id, next: entry.next }]);
}

export function clearPending(storage: VoteStorage | null, type: VoteTarget, id: string) {
  if (!storage) return;
  const list = readPending(storage);
  const rest = list.filter((p) => voteKey(p.type, p.id) !== voteKey(type, id));
  if (rest.length !== list.length) writeAll(storage, rest);
}

export function pendingFor(
  storage: VoteStorage | null,
  type: VoteTarget,
  id: string,
): PendingVote | undefined {
  return readPending(storage).find((p) => p.type === type && p.id === id);
}

/* ------------------------------------------------------------------ */
/* Envoi                                                               */

export type VoteOutcome =
  | { kind: "ok"; state: VoteState | null }
  | { kind: "signin" }
  | { kind: "error"; status: number }
  /** Requête coupée sans réponse (départ de la page) : filet conservé. */
  | { kind: "interrupted" };

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

/** Erreur due à l'abandon de la page plutôt qu'à une panne réseau. */
function isInterruption(err: unknown) {
  if (err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError")
    return true;
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** PUT (voter) / DELETE (retirer) — idempotents côté serveur. Écrit le
 *  filet AVANT la requête et le purge à toute réponse (succès ou erreur
 *  définitive) ; `keepalive` pour survivre à une navigation. */
export async function sendVote(
  type: VoteTarget,
  id: string,
  next: boolean,
  {
    storage = defaultStorage(),
    fetcher = (input, init) => fetch(input, init),
  }: { storage?: VoteStorage | null; fetcher?: Fetcher } = {},
): Promise<VoteOutcome> {
  writePending(storage, { type, id, next });
  let r: Response;
  try {
    r = await fetcher(`/api/votes/${type}/${encodeURIComponent(id)}`, {
      method: next ? "PUT" : "DELETE",
      keepalive: true,
    });
  } catch (err) {
    if (isInterruption(err)) return { kind: "interrupted" };
    clearPending(storage, type, id);
    return { kind: "error", status: 0 };
  }
  clearPending(storage, type, id);
  if (r.status === 401) return { kind: "signin" };
  if (!r.ok) return { kind: "error", status: r.status };
  const d = (await r.json().catch(() => ({}))) as { voted?: unknown; count?: unknown };
  const state =
    typeof d.voted === "boolean" && typeof d.count === "number"
      ? { voted: d.voted, count: d.count }
      : null;
  if (state) rememberVote(type, id, state);
  return { kind: "ok", state };
}

/* ------------------------------------------------------------------ */
/* Réconciliation au montage                                           */

const replays = new Map<string, Promise<VoteOutcome | null>>();

/** Rejoue une intention restée en attente (page quittée avant la réponse).
 *  Silencieux : jamais de message ; une seule requête même si plusieurs
 *  boutons de la même cible montent ensemble. Si le rendu serveur reflète
 *  déjà l'intention, purge sans requête. Renvoie null si rien à faire. */
export function reconcilePending(
  type: VoteTarget,
  id: string,
  serverVoted: boolean,
  opts: { storage?: VoteStorage | null; fetcher?: Fetcher } = {},
): Promise<VoteOutcome | null> {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const key = voteKey(type, id);
  const inflight = replays.get(key);
  if (inflight) return inflight;
  const p = pendingFor(storage, type, id);
  if (!p) return Promise.resolve(null);
  if (p.next === serverVoted) {
    clearPending(storage, type, id);
    return Promise.resolve(null);
  }
  const run = sendVote(type, id, p.next, { ...opts, storage }).finally(() => replays.delete(key));
  replays.set(key, run);
  return run;
}

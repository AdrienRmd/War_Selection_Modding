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
 *  Correctif post-revue R1 (12/12/2026) : chaque entrée du filet est LIÉE
 *  au compte (`uid` = empreinte du lecteur, émise par AtlasHeader dans
 *  `data-atlas-viewer`) et DATÉE (`at`) ; une entrée d'un autre compte est
 *  ignorée, une entrée de plus de PENDING_TTL_MS est purgée sans rejeu —
 *  navigateur partagé : jamais de vote au nom d'un autre ; vote retiré
 *  ailleurs : pas de résurrection passé le délai. Sans lecteur identifié,
 *  pas de filet du tout. R2 : purge en compare-and-clear (jeton `at`).
 *
 *  Module pur (aucun React) : testé dans tests/vote-sync.test.ts. */
import type { VoteTarget } from "@/lib/votes";

export const PENDING_KEY = "atlas.votes.pending";
/** Durée de vie d'une intention en attente : le filet ne couvre que la
 *  page suivante, jamais un retour tardif. */
export const PENDING_TTL_MS = 10 * 60 * 1000;
/** Attribut porteur de l'empreinte du lecteur (components/atlas-shell.tsx). */
export const VIEWER_ATTR = "data-atlas-viewer";

export interface VoteState {
  voted: boolean;
  count: number;
}

export interface PendingVote {
  type: VoteTarget;
  id: string;
  next: boolean;
  /** Empreinte du compte qui a voté (viewerTag). */
  uid: string;
  /** Date d'écriture (ms epoch) — TTL et jeton du compare-and-clear. */
  at: number;
}

/** Empreinte non réversible d'un user id (FNV-1a 32 bits, hex) : sert
 *  uniquement à comparer « même compte ? » côté client — l'id brut n'est
 *  jamais servi dans le HTML. */
export function viewerTag(userId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return "v" + (h >>> 0).toString(16).padStart(8, "0");
}

/** Lecteur courant (empreinte posée par le header), null si anonyme. */
export function currentViewer(): string | null {
  if (typeof document === "undefined") return null;
  return document.querySelector(`[${VIEWER_ATTR}]`)?.getAttribute(VIEWER_ATTR) || null;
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
    typeof p.next === "boolean" &&
    typeof p.uid === "string" &&
    p.uid.length > 0 &&
    p.uid.length <= 64 &&
    typeof p.at === "number" &&
    Number.isFinite(p.at)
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
  const { type, id, next, uid, at } = entry;
  writeAll(storage, [...rest, { type, id, next, uid, at }]);
}

/** Purge l'entrée d'une cible. Avec `token` (R2, compare-and-clear) : ne
 *  purge que si l'entrée est encore celle écrite par cette requête — une
 *  intention plus récente (autre onglet, autre bouton) est préservée. */
export function clearPending(
  storage: VoteStorage | null,
  type: VoteTarget,
  id: string,
  token?: number,
) {
  if (!storage) return;
  const list = readPending(storage);
  const rest = list.filter(
    (p) => voteKey(p.type, p.id) !== voteKey(type, id) || (token !== undefined && p.at !== token),
  );
  if (rest.length !== list.length) writeAll(storage, rest);
}

/** Retire les entrées périmées (TTL, tous comptes) et les formats invalides
 *  (ex. ancien format sans uid). */
export function prunePending(storage: VoteStorage | null, now = Date.now()) {
  if (!storage) return;
  let raw: unknown;
  try {
    raw = JSON.parse(storage.getItem(PENDING_KEY) ?? "[]");
  } catch {
    raw = null;
  }
  const all = Array.isArray(raw) ? raw : [];
  const keep = readPending(storage).filter((p) => now - p.at <= PENDING_TTL_MS && p.at <= now + 60_000);
  if (!Array.isArray(raw) || keep.length !== all.length) writeAll(storage, keep);
}

/** Entrée de CE lecteur pour une cible, non périmée (sinon undefined). */
export function pendingFor(
  storage: VoteStorage | null,
  type: VoteTarget,
  id: string,
  viewer: string | null,
  now = Date.now(),
): PendingVote | undefined {
  if (!viewer) return undefined;
  return readPending(storage).find(
    (p) =>
      p.type === type &&
      p.id === id &&
      p.uid === viewer &&
      now - p.at <= PENDING_TTL_MS &&
      p.at <= now + 60_000,
  );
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

/** Erreur due à l'abandon de la page (AbortError) plutôt qu'à une panne
 *  réseau — revue R3 : une panne onglet masqué n'est plus « interrompue »,
 *  elle annule l'optimiste comme toute erreur. */
function isInterruption(err: unknown) {
  return !!err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError";
}

interface SyncOpts {
  storage?: VoteStorage | null;
  fetcher?: Fetcher;
  /** Empreinte du lecteur ; défaut : currentViewer(). null = pas de filet. */
  viewer?: string | null;
  now?: () => number;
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
    viewer = currentViewer(),
    now = Date.now,
  }: SyncOpts = {},
): Promise<VoteOutcome> {
  // Filet seulement pour un lecteur identifié (lié à son compte).
  const filet = viewer ? storage : null;
  const at = now();
  if (viewer) writePending(filet, { type, id, next, uid: viewer, at });
  let r: Response;
  try {
    r = await fetcher(`/api/votes/${type}/${encodeURIComponent(id)}`, {
      method: next ? "PUT" : "DELETE",
      keepalive: true,
    });
  } catch (err) {
    if (isInterruption(err)) return { kind: "interrupted" };
    clearPending(filet, type, id, at);
    return { kind: "error", status: 0 };
  }
  clearPending(filet, type, id, at);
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

/** Rejeu en cours pour une cible (le bouton attend au lieu de croiser
 *  sa requête avec le rejeu — revue R4). */
export function replayInFlight(type: VoteTarget, id: string) {
  return replays.get(voteKey(type, id));
}

/** Rejoue une intention restée en attente (page quittée avant la réponse).
 *  Silencieux : jamais de message ; une seule requête même si plusieurs
 *  boutons de la même cible montent ensemble. N'est rejouée que l'entrée
 *  du lecteur COURANT et de moins de PENDING_TTL_MS ; les entrées périmées
 *  sont purgées sans requête, celles d'un autre compte ignorées. Si le
 *  rendu serveur reflète déjà l'intention, purge sans requête. Renvoie
 *  null si rien à faire. */
export function reconcilePending(
  type: VoteTarget,
  id: string,
  serverVoted: boolean,
  opts: SyncOpts = {},
): Promise<VoteOutcome | null> {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const viewer = opts.viewer === undefined ? currentViewer() : opts.viewer;
  const now = (opts.now ?? Date.now)();
  const key = voteKey(type, id);
  const inflight = replays.get(key);
  if (inflight) return inflight;
  prunePending(storage, now);
  const p = pendingFor(storage, type, id, viewer, now);
  if (!p) return Promise.resolve(null);
  if (p.next === serverVoted) {
    clearPending(storage, type, id, p.at);
    return Promise.resolve(null);
  }
  const run = sendVote(type, id, p.next, { ...opts, storage, viewer }).finally(() =>
    replays.delete(key),
  );
  replays.set(key, run);
  return run;
}

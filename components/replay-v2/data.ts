"use client";
/** Accès données de replay-v2 (mission M3).
 *  - Replay : API officielle games-api.warselect.io, depuis le navigateur
 *    uniquement (même contrat que le portail historique), parse + analyse
 *    locales, cache mémoire des SUCCÈS seulement (un échec réseau se
 *    retente).
 *  - Benchmarks : GET /api/replay/benchmarks?mode=&season= (contrat M1 ↔ M3,
 *    BenchmarksResponse). Absent (404, route pas encore livrée) ⇒ null :
 *    l'UI reste en comparaison intra-partie.
 *  - Flux vivant : GET /api/replay/recent, rafraîchi périodiquement tant que
 *    l'onglet est visible. */
import { useCallback, useEffect, useState } from "react";
import {
  getGameContext,
  loadLegacyUnitIds,
  normalizeReplayCode,
  REPLAY_API_BASE,
} from "@/lib/replay";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { ReplayInfoParser, type ReplayApiResponse } from "@/lib/replay/parser";
import { isReplaySuccess } from "@/lib/replay/structure";
import type { BenchmarksResponse } from "@/lib/replay/rating";
import type { CatalogKey, CatalogVars } from "@/lib/i18n/catalog";
import { buildMatchSheet, seasonOf, type MatchSheet, type ModeBucket } from "./model";
import { sheetHref } from "./format";
import { replayCodeFromLocation } from "@/lib/replay-url";

export interface ReplayError {
  key: CatalogKey;
  vars?: CatalogVars;
}

export type ReplayState =
  | { status: "idle" }
  | { status: "loading"; code: string }
  | { status: "error"; code: string | null; error: ReplayError }
  | { status: "ready"; code: string; sheet: MatchSheet };

const cache = new Map<string, MatchSheet>();
const CACHE_MAX = 12;

/** Normalise un code saisi (préfixe rep-, badge de mode collé « 6v6 »). */
export const normalizeCode = normalizeReplayCode;

type ApiJson = ReplayApiResponse & { error?: number; description?: string };
/** Échec transport d'un préchargement inline (cf. app/replay/page.tsx). */
type PrefetchFailure = { __http?: number; __net?: 1 };

export const replayApiUrl = (code: string) => `${REPLAY_API_BASE}${encodeURIComponent(code)}`;

/** Préchargement posé par le script inline de la page (revue M8 P2) : le
 *  fetch API part pendant le parse HTML, avant même le téléchargement du
 *  JS. Consommé une seule fois, pour le code qu'il porte. */
declare global {
  interface Window {
    __wsrp?: { c: string; p: Promise<ApiJson | PrefetchFailure> };
  }
}
function takeInlinePrefetch(code: string): Promise<ApiJson | PrefetchFailure> | null {
  if (typeof window === "undefined") return null;
  const pre = window.__wsrp;
  if (!pre || pre.c !== code) return null;
  window.__wsrp = undefined;
  return pre.p;
}

async function fetchReplayJson(
  code: string,
  fetchImpl: typeof fetch,
): Promise<ApiJson | ReplayError> {
  const pre = takeInlinePrefetch(code);
  if (pre) {
    const out = await pre;
    if ("__net" in out) return { key: "replay.ui.errors.network" };
    if ("__http" in out) return { key: "replay.ui.errors.http", vars: { status: out.__http ?? 0 } };
    return out as ApiJson;
  }
  try {
    const res = await fetchImpl(replayApiUrl(code));
    if (!res.ok) return { key: "replay.ui.errors.http", vars: { status: res.status } };
    return (await res.json()) as ApiJson;
  } catch {
    return { key: "replay.ui.errors.network" };
  }
}

/** Mode/saison devinés depuis le JSON brut, AVANT le parse (revue M8 P4) :
 *  permet de lancer les benchmarks en parallèle du parse. Heuristique —
 *  la clé réelle (sheet.mode/season) est revérifiée après le parse. */
export function guessBenchKey(json: ApiJson): { mode: ModeBucket; season: string } {
  const init = json.data?.initData;
  const bitsets = Array.isArray(init?.players) ? init.players : [];
  // Même règle que le parser (getFactionPlayer) puis l'analyse (teamSize) :
  // équipes ayant des joueurs ; duel à 2 équipes, taille = la plus grande.
  const sizes = (init?.teams ?? [])
    .map((t) =>
      Array.isArray(t) ? t.filter((f) => bitsets.some((b) => (b & (1 << f)) !== 0)).length : 0,
    )
    .filter((n) => n > 0);
  const big = sizes.length === 2 && Math.max(...sizes) > 1;
  const start = json.data?.start;
  return { mode: big ? "big" : "solo", season: seasonOf(typeof start === "number" ? start : null) };
}

export async function loadMatchSheet(
  code: string,
  fetchImpl: typeof fetch = fetch,
  onApi?: (json: ApiJson) => void,
): Promise<MatchSheet | ReplayError> {
  const hit = cache.get(code);
  if (hit) return hit;
  // P3 : le contexte de jeu ne dépend pas de la réponse API → lancé en
  // parallèle (une fois par session ; un échec n'est pas mis en cache).
  const contextP = getGameContext(fetchImpl);
  contextP.catch(() => {});
  // legacy-ids (14 Ko gz, préchargé par la page) : lancé aussi en parallèle,
  // attendu seulement si le replay est ancien (sans extraData['7']).
  const legacyP = loadLegacyUnitIds(fetchImpl);
  legacyP.catch(() => {});
  const json = await fetchReplayJson(code, fetchImpl);
  if ("key" in json) return json;
  if (json.error === 2) return { key: "replay.ui.errors.notFound" };
  if (json.error === 5) return { key: "replay.ui.errors.badCode" };
  if (json.error === 6) return { key: "replay.ui.errors.maintenance" };
  if (json.error !== 0)
    return { key: "replay.ui.errors.api", vars: { code: String(json.error ?? "?") } };
  try {
    onApi?.(json);
  } catch {
    /* préchargement facultatif */
  }
  try {
    const isLegacy = json.data?.extraData?.["7"] == null;
    const [context, legacy] = await Promise.all([
      contextP,
      isLegacy ? legacyP : Promise.resolve(undefined),
    ]);
    const result = new ReplayInfoParser(context, code, legacy).parse(json);
    if (!isReplaySuccess(result)) return { key: "replay.ui.errors.parse" };
    const sheet = buildMatchSheet(result, buildReplayAnalysis(result));
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(code, sheet);
    return sheet;
  } catch {
    return { key: "replay.ui.errors.parse" };
  }
}

const isError = (x: MatchSheet | ReplayError): x is ReplayError => "key" in x;

/* ------------------------------------------------------------------ */
/* Benchmarks                                                          */
/* ------------------------------------------------------------------ */

const benchCache = new Map<string, BenchmarksResponse | null>();
const benchPending = new Map<string, Promise<BenchmarksResponse | null>>();

const benchKey = (mode: ModeBucket, season: string) => `${mode}|${season}`;

/** Lance (une fois par clé) GET /api/replay/benchmarks ; la réponse est
 *  mise en cache module (null = indisponible, 404 / démarrage à froid). */
export function prefetchBenchmarks(
  mode: ModeBucket,
  season: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BenchmarksResponse | null> {
  const key = benchKey(mode, season);
  if (benchCache.has(key)) return Promise.resolve(benchCache.get(key) ?? null);
  let p = benchPending.get(key);
  if (!p) {
    p = fetchImpl(`/api/replay/benchmarks?mode=${mode}&season=${encodeURIComponent(season)}`)
      .then((r) => (r.ok ? (r.json() as Promise<BenchmarksResponse>) : null))
      .catch(() => null)
      .then((d) => {
        const valid =
          d && typeof d === "object" && d.metrics && typeof d.metrics === "object" ? d : null;
        benchCache.set(key, valid);
        benchPending.delete(key);
        return valid;
      });
    benchPending.set(key, p);
  }
  return p;
}

/** Benchmarks déjà connus pour la clé (undefined = pas encore reçus). */
export function peekBenchmarks(mode: ModeBucket, season: string) {
  const key = benchKey(mode, season);
  return benchCache.has(key) ? (benchCache.get(key) ?? null) : undefined;
}

/** Attente bornée des benchmarks avant le premier rendu de la fiche. */
export const BENCH_WAIT_MS = 300;

/** Fiche + benchmarks en UN rendu (revue M8 P4) : les benchmarks partent
 *  dès la réponse API (clé devinée), la fiche attend au plus `waitMs` après
 *  son parse ; au-delà, elle s'affiche et useBenchmarks complète ensuite. */
export async function loadReplayView(
  code: string,
  fetchImpl: typeof fetch = fetch,
  waitMs = BENCH_WAIT_MS,
): Promise<MatchSheet | ReplayError> {
  const out = await loadMatchSheet(code, fetchImpl, (json) => {
    const g = guessBenchKey(json);
    void prefetchBenchmarks(g.mode, g.season, fetchImpl);
  });
  if (isError(out) || peekBenchmarks(out.mode, out.season) !== undefined) return out;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    prefetchBenchmarks(out.mode, out.season, fetchImpl),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, waitMs);
    }),
  ]);
  clearTimeout(timer);
  return out;
}

/* ------------------------------------------------------------------ */
/* Préchargement + hook                                                */
/* ------------------------------------------------------------------ */

const inflight = new Map<string, Promise<MatchSheet | ReplayError>>();

/** Chargement dédoublonné par code : le préchargement du module (avant
 *  hydratation) et useReplay partagent la même promesse. Retiré à la fin :
 *  un échec se retente (les succès restent dans `cache`). */
export function requestReplay(code: string): Promise<MatchSheet | ReplayError> {
  let p = inflight.get(code);
  if (!p) {
    p = loadReplayView(code).finally(() => inflight.delete(code));
    inflight.set(code, p);
  }
  return p;
}

/** Lance le chargement du code présent dans l'URL dès l'évaluation du
 *  module client (avant l'hydratation, revue M8 P2). */
export function prefetchFromLocation(): void {
  if (typeof window === "undefined") return;
  const raw = replayCodeFromLocation(window.location.pathname, window.location.search);
  const code = raw ? normalizeCode(raw) : null;
  if (code) void requestReplay(code);
}

export interface ReplayResult {
  code: string;
  attempt: number;
  out: MatchSheet | ReplayError;
}

/** État affiché, DÉRIVÉ du code demandé (revue M8 C1) : un résultat qui
 *  ne porte pas le code courant (ou une tentative antérieure) vaut « en
 *  chargement » — jamais l'ancienne fiche sous l'URL d'un autre code. */
export function deriveReplayState(
  code: string | null,
  result: ReplayResult | null,
  attempt: number,
): ReplayState {
  if (!code) return { status: "idle" };
  const normalized = normalizeCode(code);
  if (!normalized)
    return { status: "error", code: null, error: { key: "replay.ui.errors.invalidCode" } };
  if (!result || result.code !== normalized || result.attempt !== attempt)
    return { status: "loading", code: normalized };
  return isError(result.out)
    ? { status: "error", code: normalized, error: result.out }
    : { status: "ready", code: normalized, sheet: result.out };
}

/** URL canonique à reporter (préfixe rep-, badge de mode retirés), ou null.
 *  Uniquement si l'état porte le code de la route (revue M8 C1). */
export function canonicalReplayHref(
  state: ReplayState,
  route: { code: string | null; player: string | null },
): string | null {
  if (state.status !== "ready" || !route.code) return null;
  if (state.code === route.code || state.code !== normalizeCode(route.code)) return null;
  return sheetHref(state.code, route.player);
}

/** État de chargement d'un replay par code. Pas de setTimeout ni de
 *  setState synchrone dans l'effet : l'état « loading » est dérivé, le
 *  résultat arrive par la promesse partagée (préchargée au module). */
export function useReplay(code: string | null) {
  const [result, setResult] = useState<ReplayResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const normalized = code ? normalizeCode(code) : null;
  useEffect(() => {
    if (!normalized) return;
    let live = true;
    void requestReplay(normalized).then((out) => {
      if (live) setResult({ code: normalized, attempt, out });
    });
    return () => {
      live = false;
    };
  }, [normalized, attempt]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { state: deriveReplayState(code, result, attempt), retry };
}

/** Benchmarks du mode/saison ; null tant qu'indisponibles (démarrage à froid). */
export function useBenchmarks(
  mode: ModeBucket | null,
  season: string | null,
): BenchmarksResponse | null {
  const key = mode && season ? benchKey(mode, season) : null;
  // Réponse reçue (clé + données) ; le cache module sert les clés déjà vues
  // (cas nominal : remplies par loadReplayView avant le premier rendu).
  const [store, setStore] = useState<{ key: string; data: BenchmarksResponse | null } | null>(null);
  useEffect(() => {
    if (!key || !mode || !season || benchCache.has(key)) return;
    let cancelled = false;
    void prefetchBenchmarks(mode, season).then((data) => {
      if (!cancelled) setStore({ key, data });
    });
    return () => {
      cancelled = true;
    };
  }, [key, mode, season]);
  if (!key) return null;
  if (benchCache.has(key)) return benchCache.get(key) ?? null;
  return store?.key === key ? store.data : null;
}

export interface LiveReplay {
  code: string;
  teamSize: number;
  mvpName: string | null;
  modeKey: string;
  source?: "user" | "auto";
}

/** Derniers replays récoltés, rafraîchis toutes les `intervalMs` quand la
 *  page est visible (« les données sont vivantes »). */
export function useLiveReplays(limit = 9, intervalMs = 60_000) {
  const [items, setItems] = useState<LiveReplay[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetch(`/api/replay/recent?limit=${limit}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("unavailable"))))
        .then((raw: unknown) => {
          const d = (raw ?? {}) as { items?: LiveReplay[] };
          if (cancelled) return;
          setItems(
            Array.isArray(d.items) ? d.items.filter((i) => typeof i?.code === "string") : [],
          );
          setUpdatedAt(Date.now());
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    };
    load();
    const id = setInterval(load, intervalMs);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [limit, intervalMs]);
  return { items, updatedAt, failed };
}

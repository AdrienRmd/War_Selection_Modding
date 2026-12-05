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
import { useCallback, useEffect, useRef, useState } from "react";
import { getGameContext, loadLegacyUnitIds, parseReplayCode } from "@/lib/replay";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { ReplayInfoParser, type ReplayApiResponse } from "@/lib/replay/parser";
import { isReplaySuccess } from "@/lib/replay/structure";
import type { BenchmarksResponse } from "@/lib/replay/rating";
import type { CatalogKey, CatalogVars } from "@/lib/i18n/catalog";
import { buildMatchSheet, type MatchSheet, type ModeBucket } from "./model";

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
export function normalizeCode(input: string): string | null {
  const trimmed = input.trim();
  const direct = parseReplayCode(trimmed);
  if (direct) return direct;
  // Badge de mode recopié collé au code (« rep-XXXXXXXXXXX6v6 ») : on ne
  // retire le suffixe que si le reste forme un code complet.
  const m = /^(.*?)(\d{1,2}v\d{1,2})$/.exec(trimmed.replace(/\s+/g, ""));
  return m ? parseReplayCode(m[1]) : null;
}

export async function loadMatchSheet(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MatchSheet | ReplayError> {
  const hit = cache.get(code);
  if (hit) return hit;
  let json: ReplayApiResponse & { error?: number; description?: string };
  try {
    const res = await fetchImpl(
      `https://games-api.warselect.io/getByReplay?code=${encodeURIComponent(code)}`,
    );
    if (!res.ok) return { key: "replay.ui.errors.http", vars: { status: res.status } };
    json = (await res.json()) as typeof json;
  } catch {
    return { key: "replay.ui.errors.network" };
  }
  if (json.error === 2) return { key: "replay.ui.errors.notFound" };
  if (json.error === 5) return { key: "replay.ui.errors.badCode" };
  if (json.error === 6) return { key: "replay.ui.errors.maintenance" };
  if (json.error !== 0)
    return { key: "replay.ui.errors.api", vars: { code: String(json.error ?? "?") } };
  try {
    const isLegacy = json.data?.extraData?.["7"] == null;
    const [context, legacy] = await Promise.all([
      getGameContext(fetchImpl),
      isLegacy ? loadLegacyUnitIds(fetchImpl) : Promise.resolve(undefined),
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

/** État de chargement d'un replay par code (annulation des réponses
 *  périmées si le code change en cours de route). */
export function useReplay(code: string | null) {
  const [state, setState] = useState<ReplayState>({ status: "idle" });
  const seq = useRef(0);
  const run = useCallback(async (c: string | null) => {
    const id = ++seq.current;
    if (!c) {
      setState({ status: "idle" });
      return;
    }
    const normalized = normalizeCode(c);
    if (!normalized) {
      setState({ status: "error", code: null, error: { key: "replay.ui.errors.invalidCode" } });
      return;
    }
    setState({ status: "loading", code: normalized });
    const out = await loadMatchSheet(normalized);
    if (id !== seq.current) return;
    setState(
      isError(out)
        ? { status: "error", code: normalized, error: out }
        : { status: "ready", code: normalized, sheet: out },
    );
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void run(code), 0);
    return () => clearTimeout(t);
  }, [code, run]);
  return { state, retry: () => void run(code) };
}

const benchCache = new Map<string, BenchmarksResponse | null>();

/** Benchmarks du mode/saison ; null tant qu'indisponibles (démarrage à froid). */
export function useBenchmarks(
  mode: ModeBucket | null,
  season: string | null,
): BenchmarksResponse | null {
  const key = mode && season ? `${mode}|${season}` : null;
  // Réponse reçue (clé + données) ; le cache module sert les clés déjà vues.
  const [store, setStore] = useState<{ key: string; data: BenchmarksResponse | null } | null>(null);
  useEffect(() => {
    if (!key || !mode || !season || benchCache.has(key)) return;
    let cancelled = false;
    fetch(`/api/replay/benchmarks?mode=${mode}&season=${encodeURIComponent(season)}`)
      .then((r) => (r.ok ? (r.json() as Promise<BenchmarksResponse>) : null))
      .catch(() => null)
      .then((d) => {
        const valid =
          d && typeof d === "object" && d.metrics && typeof d.metrics === "object" ? d : null;
        benchCache.set(key, valid);
        if (!cancelled) setStore({ key, data: valid });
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

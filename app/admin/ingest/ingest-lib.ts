/** Supervision de la récolte (refonte M6, 05/12/2026) — fonctions PURES,
 *  partagées par la route /admin/ingest/api, la page /admin/ingest et les
 *  tests. Aucun accès D1/R2 ici (cf. ingest-server.ts).
 *
 *  Source des chiffres :
 *  - volumes (dernier ingest, 24 h, histogrammes) : D1, `replays` où
 *    source = 'auto' (vérité serveur, indépendante du crawler) ;
 *  - 409 / 4xx / 5xx / codes en attente : résumés de runs que le crawler
 *    (replay-nightly.mjs) et le backfill POSTent après chaque exécution,
 *    conservés dans UN objet R2 roulant (RUNS_KEY, 120 entrées max). */

export const RUNS_KEY = "ops/ingest/runs.json";
export const BACKFILL_REQUEST_KEY = "ops/ingest/backfill-request.json";
export const MAX_RUNS = 120;
export const RUN_KINDS = ["nightly", "backfill"] as const;
export type RunKind = (typeof RUN_KINDS)[number];

/** Résumé normalisé d'une exécution (crawler nocturne ou backfill v4). */
export type RunSummary = {
  kind: RunKind;
  /** Début du run, ISO 8601 UTC. */
  runId: string;
  durationMs: number;
  dryRun: boolean;
  fetches: number;
  /** Ingest 201 (nocturne) ou digests rafraîchis (backfill). */
  created: number;
  conflict: number;
  http4xx: number;
  http5xx: number;
  transient: number;
  parseFailed: number;
  skippedInvalid: number;
  /** Codes laissés en file après le run (pending nocturne / restants v4). */
  pending: number;
  /** Erreurs fatales du run (disjoncteur, index…). */
  errors: number;
};

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const COUNT_MAX = 10_000_000;

function count(value: unknown): number {
  const n = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), COUNT_MAX) : 0;
}

/** Valide un résumé reçu du crawler : champs numériques bornés, runId ISO
 *  obligatoire, kind connu. Tout le reste est ignoré (rien de libre n'est
 *  stocké : ni message d'erreur, ni code de replay). null si invalide. */
export function sanitizeRunSummary(raw: unknown): RunSummary | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind;
  if (typeof kind !== "string" || !(RUN_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof r.runId !== "string" || !ISO_RE.test(r.runId)) return null;
  if (Number.isNaN(Date.parse(r.runId))) return null;
  return {
    kind: kind as RunKind,
    runId: r.runId,
    durationMs: count(r.durationMs),
    dryRun: r.dryRun === true,
    fetches: count(r.fetches),
    created: count(r.created),
    conflict: count(r.conflict),
    http4xx: count(r.http4xx),
    http5xx: count(r.http5xx),
    transient: count(r.transient),
    parseFailed: count(r.parseFailed),
    skippedInvalid: count(r.skippedInvalid),
    pending: count(r.pending),
    errors: count(r.errors),
  };
}

/** Lit l'objet R2 roulant (tableau JSON) — entrées invalides écartées. */
export function parseRuns(text: string | null): RunSummary[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeRunSummary).filter((r): r is RunSummary => r !== null);
  } catch {
    return [];
  }
}

/** Ajoute un run (dédoublonné par kind+runId), trie chronologiquement et
 *  garde les MAX_RUNS plus récents. */
export function appendRun(runs: RunSummary[], run: RunSummary, max = MAX_RUNS): RunSummary[] {
  const next = runs.filter((r) => !(r.kind === run.kind && r.runId === run.runId));
  next.push(run);
  next.sort((a, b) => (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0));
  return next.slice(-max);
}

export type RunWindowTotals = {
  runs: number;
  created: number;
  conflict: number;
  http4xx: number;
  http5xx: number;
  transient: number;
  parseFailed: number;
  errors: number;
};

/** Totaux des runs NON dry-run d'un type commencés dans la fenêtre. */
export function totalsSince(runs: RunSummary[], kind: RunKind, sinceMs: number): RunWindowTotals {
  const acc: RunWindowTotals = {
    runs: 0,
    created: 0,
    conflict: 0,
    http4xx: 0,
    http5xx: 0,
    transient: 0,
    parseFailed: 0,
    errors: 0,
  };
  for (const r of runs) {
    if (r.kind !== kind || r.dryRun || Date.parse(r.runId) < sinceMs) continue;
    acc.runs += 1;
    acc.created += r.created;
    acc.conflict += r.conflict;
    acc.http4xx += r.http4xx;
    acc.http5xx += r.http5xx;
    acc.transient += r.transient;
    acc.parseFailed += r.parseFailed;
    acc.errors += r.errors;
  }
  return acc;
}

/** Dernier run réel (non dry-run) d'un type, ou null. */
export function latestRun(runs: RunSummary[], kind: RunKind): RunSummary | null {
  for (let i = runs.length - 1; i >= 0; i -= 1) {
    if (runs[i].kind === kind && !runs[i].dryRun) return runs[i];
  }
  return null;
}

/** Série régulière de `slots` cases terminant à la case courante.
 *  `unit` = « hour » (clé AAAA-MM-JJTHH) ou « day » (clé AAAA-MM-JJ) ;
 *  `counts` = comptages par clé renvoyés par D1 (substr(created_at, …)). */
export function bucketSeries(
  counts: Record<string, number>,
  nowMs: number,
  slots: number,
  unit: "hour" | "day",
): Array<{ key: string; count: number }> {
  const step = unit === "hour" ? 3_600_000 : 86_400_000;
  const len = unit === "hour" ? 13 : 10;
  const out: Array<{ key: string; count: number }> = [];
  for (let i = slots - 1; i >= 0; i -= 1) {
    const key = new Date(nowMs - i * step).toISOString().slice(0, len);
    out.push({ key, count: count(counts[key]) });
  }
  return out;
}

/** Version d'un digest stocké (replay_results.data) : 4 si `v` ≥ 4, 3 sinon
 *  (v3 n'a pas de champ `v`). JSON invalide → 0. */
export function storedDigestVersion(data: string | null | undefined): number {
  if (!data) return 0;
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed !== "object" || parsed === null) return 0;
    const v = (parsed as Record<string, unknown>).v;
    return typeof v === "number" && Number.isFinite(v) && v >= 4 ? Math.floor(v) : 3;
  } catch {
    return 0;
  }
}

/** Le backfill peut-il remplacer un digest stocké (version `stored`, cf.
 *  storedDigestVersion) par un digest de version `incoming` ? Seulement si
 *  l'entrant est STRICTEMENT plus récent (v4 → v5 : parseur corrigé,
 *  10/12/2026) ; sinon 409 (idempotence). Pure, testée. */
export function digestRefreshAllowed(stored: number, incoming: number): boolean {
  return Number.isFinite(incoming) && Math.floor(incoming) > stored;
}

/** Ensemble des joueurs (pseudos triés) d'un digest — garde anti-mélange :
 *  un rafraîchissement v4 doit porter EXACTEMENT les mêmes joueurs. */
export function sameRoster(
  a: ReadonlyArray<{ n: string }>,
  b: ReadonlyArray<{ n: string }>,
): boolean {
  if (a.length !== b.length) return false;
  const x = a.map((p) => p.n).sort();
  const y = b.map((p) => p.n).sort();
  return x.every((n, i) => n === y[i]);
}

export type BackfillRequest = { requestedAt: string } | null;

export function parseBackfillRequest(text: string | null): BackfillRequest {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return typeof parsed.requestedAt === "string" && ISO_RE.test(parsed.requestedAt)
      ? { requestedAt: parsed.requestedAt }
      : null;
  } catch {
    return null;
  }
}

/** Vue complète de la page /admin/ingest (sérialisable serveur → client). */
export type IngestOverview = {
  generatedAt: string;
  lastIngestAt: string | null;
  /** Volume de la dernière exécution nocturne réelle (201), sinon null. */
  lastRun: RunSummary | null;
  volume24h: number;
  totalAuto: number;
  hourly: Array<{ key: string; count: number }>;
  daily: Array<{ key: string; count: number }>;
  nightly24h: RunWindowTotals;
  pending: number | null;
  digest: { total: number; v4: number };
  backfill: { request: BackfillRequest; lastRun: RunSummary | null };
  /** Résumés de runs indisponibles (R2 vide ou illisible). */
  runsAvailable: boolean;
};

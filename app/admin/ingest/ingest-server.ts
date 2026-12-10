/** Supervision de la récolte (refonte M6) — accès D1 / R2.
 *
 *  - Lecture D1 : volumes de `replays` (source = 'auto') et couverture v4
 *    de `replay_results` ;
 *  - R2 (objets d'exploitation, aucun schéma D1 nouveau) : résumés de runs
 *    roulants (RUNS_KEY) et demande de backfill (BACKFILL_REQUEST_KEY) ;
 *  - rafraîchissement digest v4 d'un replay DÉJÀ stocké (backfill) : l'ingest
 *    historique répond 409 sur tout code connu (idempotence stricte, contrat
 *    07/11 inchangé) — le backfill passe donc par refreshStoredDigest. */
import { bindings, HttpError } from "@/lib/atlas-server";
import {
  applyReplayStats,
  cleanDigest,
  removeReplayStats,
  upsertReplayResult,
} from "@/lib/replay-stats";
import { parseReplayCode } from "@/lib/replay";
import {
  appendRun,
  BACKFILL_REQUEST_KEY,
  bucketSeries,
  digestRefreshAllowed,
  latestRun,
  parseBackfillRequest,
  parseRuns,
  RUNS_KEY,
  sameRoster,
  storedDigestVersion,
  totalsSince,
  type BackfillRequest,
  type IngestOverview,
  type RunSummary,
} from "./ingest-lib";

type Row = Record<string, unknown>;

async function readText(key: string): Promise<string | null> {
  const object = await bindings().BUCKET.get(key);
  return object ? await object.text() : null;
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await bindings().BUCKET.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json" },
  });
}

export async function loadRuns(): Promise<RunSummary[]> {
  return parseRuns(await readText(RUNS_KEY));
}

/** Enregistre un résumé de run (écrivain unique en pratique : le crawler et
 *  le backfill tournent sous le même flock de replay-nightly.sh). Si le run
 *  est un backfill qui a vidé sa file ou n'a plus progressé, la demande
 *  de backfill est consommée. */
export async function recordRun(run: RunSummary): Promise<{ stored: number; requestCleared: boolean }> {
  const runs = appendRun(await loadRuns(), run);
  await writeJson(RUNS_KEY, runs);
  let requestCleared = false;
  if (run.kind === "backfill" && !run.dryRun && (run.pending === 0 || run.created === 0)) {
    if (await getBackfillRequest()) {
      await bindings().BUCKET.delete(BACKFILL_REQUEST_KEY);
      requestCleared = true;
    }
  }
  return { stored: runs.length, requestCleared };
}

export async function getBackfillRequest(): Promise<BackfillRequest> {
  return parseBackfillRequest(await readText(BACKFILL_REQUEST_KEY));
}

/** Pose (ou renouvelle) la demande de backfill — exécutée par le prochain
 *  cycle de replay-nightly.sh (cron :30 toutes les 2 h). Aucune donnée
 *  personnelle n'est stockée (ni compte, ni e-mail). */
export async function requestBackfill(now = new Date()): Promise<{ requestedAt: string }> {
  const existing = await getBackfillRequest();
  if (existing) return existing;
  const request = { requestedAt: now.toISOString() };
  await writeJson(BACKFILL_REQUEST_KEY, request);
  return request;
}

export async function loadIngestOverview(nowMs = Date.now()): Promise<IngestOverview> {
  const db = bindings().DB;
  const since24h = new Date(nowMs - 86_400_000).toISOString();
  const since14d = new Date(nowMs - 13 * 86_400_000).toISOString().slice(0, 10);
  const [head, hourly, daily, digest] = await db.batch<Row>([
    db
      .prepare(
        "SELECT MAX(created_at) AS last, COUNT(*) AS total, SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS day FROM replays WHERE source = 'auto'",
      )
      .bind(since24h),
    db
      .prepare(
        "SELECT substr(created_at, 1, 13) AS k, COUNT(*) AS n FROM replays WHERE source = 'auto' AND created_at >= ? GROUP BY k",
      )
      .bind(new Date(nowMs - 24 * 3_600_000).toISOString().slice(0, 13)),
    db
      .prepare(
        "SELECT substr(created_at, 1, 10) AS k, COUNT(*) AS n FROM replays WHERE source = 'auto' AND created_at >= ? GROUP BY k",
      )
      .bind(since14d),
    db.prepare(
      "SELECT COUNT(*) AS total, SUM(CASE WHEN json_extract(data, '$.v') >= 4 THEN 1 ELSE 0 END) AS v4 FROM replay_results",
    ),
  ]);
  const toCounts = (rows: Row[] | undefined) =>
    Object.fromEntries((rows ?? []).map((r) => [String(r.k), Number(r.n) || 0]));
  const h = head.results?.[0] ?? {};
  const d = digest.results?.[0] ?? {};

  let runs: RunSummary[] = [];
  let runsAvailable = true;
  let request: BackfillRequest = null;
  try {
    [runs, request] = await Promise.all([loadRuns(), getBackfillRequest()]);
    runsAvailable = runs.length > 0;
  } catch {
    runsAvailable = false;
  }
  const lastNightly = latestRun(runs, "nightly");
  return {
    generatedAt: new Date(nowMs).toISOString(),
    lastIngestAt: typeof h.last === "string" ? h.last : null,
    lastRun: lastNightly,
    volume24h: Number(h.day) || 0,
    totalAuto: Number(h.total) || 0,
    hourly: bucketSeries(toCounts(hourly.results), nowMs, 24, "hour"),
    daily: bucketSeries(toCounts(daily.results), nowMs, 14, "day"),
    nightly24h: totalsSince(runs, "nightly", nowMs - 86_400_000),
    pending: lastNightly ? lastNightly.pending : null,
    digest: { total: Number(d.total) || 0, v4: Number(d.v4) || 0 },
    backfill: { request, lastRun: latestRun(runs, "backfill") },
    runsAvailable,
  };
}

export type RefreshResult = {
  code: string;
  status: "refreshed";
  reaggregated: boolean;
  warning?: "stats-pending";
};

/** Remplace le digest stocké d'un replay EXISTANT par sa version v4
 *  recalculée (backfill). Garde-fous :
 *  - 400 corps/digest invalide ou digest non v4 ;
 *  - 404 code inconnu de replay_results (rien n'est créé ici) ;
 *  - 409 version stockée ≥ version entrante (idempotence : un second
 *    passage ne réécrit rien ; v4 → v5 autorisé, cf. DIGEST_VERSION) ;
 *  - 422 joueurs différents du digest stocké (jamais de mélange de parties).
 *  Statut, team_size et mode_key existants sont CONSERVÉS. Les stats sont
 *  retirées puis réappliquées (replays publiés uniquement) : les totaux
 *  joueurs restent exacts même si un champ v3 bouge au re-parse. */
export async function refreshStoredDigest(body: unknown): Promise<RefreshResult> {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const code = parseReplayCode(typeof b.code === "string" ? b.code : null);
  if (!code) throw new HttpError(400, "Invalid replay code.");
  const digest = cleanDigest(b.digest);
  if (!digest || typeof digest.v !== "number" || digest.v < 4)
    throw new HttpError(400, "A valid v4 digest is required.");
  const db = bindings().DB;
  const row = await db
    .prepare(
      "SELECT r.team_size AS team_size, r.mode_key AS mode_key, r.started_at AS started_at, r.data AS data, p.status AS status FROM replay_results r JOIN replays p ON p.code = r.code WHERE r.code = ?",
    )
    .bind(code)
    .first<{ team_size: number; mode_key: string; started_at: string; data: string; status: string }>();
  if (!row) throw new HttpError(404, "Unknown replay.");
  // Idempotence relative à la version ENTRANTE (v5, 10/12/2026 : un digest
  // v4 cassé par le parseur d'alors est remplaçable par un v5 ; un second
  // passage v5 → 409).
  if (!digestRefreshAllowed(storedDigestVersion(row.data), digest.v))
    throw new HttpError(409, "Digest already up to date.");
  const stored = cleanDigest(JSON.parse(row.data));
  if (!stored || !sameRoster(stored.players, digest.players))
    throw new HttpError(422, "Player roster differs from the stored digest.");

  await removeReplayStats(code);
  await upsertReplayResult(code, row.team_size, row.mode_key, digest, row.started_at);
  if (row.status !== "published") return { code, status: "refreshed", reaggregated: false };
  try {
    await applyReplayStats(code);
    return { code, status: "refreshed", reaggregated: true };
  } catch (e) {
    console.error(
      `[ingest-backfill] ${code}: réagrégation échouée (aggregated_at=NULL, rattrapée au prochain rebuild) :`,
      e instanceof Error ? e.message : String(e),
    );
    return { code, status: "refreshed", reaggregated: false, warning: "stats-pending" };
  }
}

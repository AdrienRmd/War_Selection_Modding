/** API de supervision de la récolte (refonte M6, 05/12/2026).
 *
 *  Secret X-Ingest-Secret (même INGEST_SECRET que /api/replay/ingest —
 *  crawler et backfill sur 127.0.0.1) :
 *   POST /admin/ingest/api/report            — résumé d'un run (nocturne ou
 *        backfill), champs numériques uniquement → objet R2 roulant ;
 *   GET  /admin/ingest/api/backfill-request  — demande de backfill en cours ?
 *   POST /admin/ingest/api/digest            — rafraîchit le digest v4 d'un
 *        replay déjà stocké (200 / 400 / 404 / 409 déjà v4 / 422 joueurs).
 *  Session admin (même origine) :
 *   GET  /admin/ingest/api/overview          — vue de la page ;
 *   POST /admin/ingest/api/backfill          — « relancer le backfill » :
 *        pose la demande, exécutée au prochain cycle cron de la récolte
 *        (le runtime worker ne lance aucun processus). */
import {
  HttpError,
  identity,
  ingestSecret,
  discardUnusedBody,
  json,
  limitedBody,
  sameOrigin,
  timingSafeEqualSecrets,
} from "@/lib/atlas-server";
import { sanitizeRunSummary } from "../../ingest-lib";
import {
  getBackfillRequest,
  loadIngestOverview,
  recordRun,
  refreshStoredDigest,
  requestBackfill,
} from "../../ingest-server";

export const dynamic = "force-dynamic";

const SECRET_ACTIONS = new Set(["report", "backfill-request", "digest"]);

/** 503 si la récolte est éteinte (secret absent = kill-switch), 403 si le
 *  secret fourni est faux. Comparaison en temps constant. */
async function requireSecret(req: Request): Promise<void> {
  const secret = ingestSecret();
  if (!secret) throw new HttpError(503, "Ingest disabled: INGEST_SECRET missing.");
  const provided = req.headers.get("X-Ingest-Secret");
  if (typeof provided !== "string" || !(await timingSafeEqualSecrets(provided, secret))) {
    console.warn("[admin-ingest] refus : secret invalide (403)");
    throw new HttpError(403, "Invalid ingest secret.");
  }
}

/** Secret vérifié AVANT de bufferiser le corps (revue M8 C2 : un anonyme
 *  faisait lire jusqu'à 512 Ko avant le 403) ; au refus, le corps est
 *  drainé sans être conservé (connexion propre), puis l'erreur renvoyée. */
async function secretThenBody(req: Request, cap: number): Promise<Uint8Array> {
  try {
    await requireSecret(req);
  } catch (e) {
    await discardUnusedBody(req, cap);
    throw e;
  }
  return limitedBody(req, cap);
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, "Body is not valid JSON.");
  }
}

async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await ctx.params).path ?? [];
    const action = path.length === 1 ? path[0] : "";

    if (SECRET_ACTIONS.has(action)) {
      if (req.method === "POST" && action === "report") {
        const bytes = await secretThenBody(req, 8 * 1024);
        const run = sanitizeRunSummary(parseJson(bytes));
        if (!run) throw new HttpError(400, "Invalid run summary.");
        return json({ ok: true, ...(await recordRun(run)) }, 201);
      }
      if (req.method === "GET" && action === "backfill-request") {
        await requireSecret(req);
        const request = await getBackfillRequest();
        return json({ requested: request !== null, requestedAt: request?.requestedAt ?? null });
      }
      if (req.method === "POST" && action === "digest") {
        // Digest v4 complet ~11 Ko sur un 8v8 (borne de /api/replay/submit
        // : 32 Ko) — même borne large que l'ingest.
        const bytes = await secretThenBody(req, 512 * 1024);
        return json(await refreshStoredDigest(parseJson(bytes)));
      }
      throw new HttpError(405, "Method not allowed.");
    }

    if (action === "overview" || action === "backfill") {
      if (req.method === "POST") sameOrigin(req);
      const { user, admin } = await identity();
      if (!user) throw new HttpError(401, "Please sign in.");
      if (!admin) throw new HttpError(403, "Admin access required.");
      if (req.method === "GET" && action === "overview") return json(await loadIngestOverview());
      if (req.method === "POST" && action === "backfill")
        return json({ requested: true, ...(await requestBackfill()) }, 202);
      throw new HttpError(405, "Method not allowed.");
    }

    throw new HttpError(404, "Unknown endpoint.");
  } catch (e) {
    if (!(e instanceof HttpError))
      console.error("[admin-ingest]", e instanceof Error ? e.message : String(e));
    return json(
      { error: e instanceof HttpError ? e.message : "Temporary failure." },
      e instanceof HttpError ? e.status : 503,
    );
  }
}

export const GET = route;
export const POST = route;

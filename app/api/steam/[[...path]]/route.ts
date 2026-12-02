import {
  ingestSecret,
  json,
  limitedBody,
  HttpError,
  timingSafeEqualSecrets,
} from "@/lib/atlas-server";
import { validateSteamIngest } from "@/lib/steam";
import { ingestSteam, readSteamLive } from "@/lib/steam-server";
export const dynamic = "force-dynamic";

/** API Steam Charts (mission 02/12/2026) :
 *  POST /api/steam/ingest — écriture des échantillons/mois/méta par le
 *  collecteur localhost (scripts/steam-collect.ts). Même authentification
 *  que la récolte replay : secret X-Ingest-Secret (INGEST_SECRET du runtime,
 *  comparaison en temps constant) ; secret absent → 503 (kill-switch).
 *  La lecture publique se fait côté serveur par la page /steam.
 *  GET /api/steam/live — compteur live public (lecture seule, agrégats),
 *  interrogé ~1×/min par la page tant qu'elle est visible. */
async function route(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  try {
    const action = (await ctx.params).path?.[0] ?? "";
    if (req.method === "GET" && action === "live") {
      const live = await readSteamLive();
      if (!live) return json({ error: "Steam data unavailable." }, 503);
      return json(live, 200, { "Cache-Control": "public, max-age=30" });
    }
    if (req.method === "POST" && action === "ingest") {
      const bytes = await limitedBody(req, 256 * 1024);
      const secret = ingestSecret();
      if (!secret) return json({ error: "Steam ingest disabled: INGEST_SECRET missing." }, 503);
      const provided = req.headers.get("X-Ingest-Secret");
      if (typeof provided !== "string" || !(await timingSafeEqualSecrets(provided, secret)))
        return json({ error: "Invalid ingest secret." }, 403);
      let body: unknown;
      try {
        body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        return json({ error: "Body is not valid JSON." }, 400);
      }
      let input;
      try {
        input = validateSteamIngest(body);
      } catch (e) {
        return json({ error: `Invalid payload: ${(e as Error).message}` }, 400);
      }
      return json(await ingestSteam(input), 201);
    }
    throw new HttpError(404, "接口不存在。 / Unknown endpoint.");
  } catch (e) {
    return json(
      { error: e instanceof HttpError ? e.message : "暂时无法处理请求。 / Temporary failure." },
      e instanceof HttpError ? e.status : 503,
    );
  }
}

export const GET = route;
export const POST = route;

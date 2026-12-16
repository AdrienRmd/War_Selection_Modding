import { HttpError, json } from "@/lib/atlas-server";
import { importFavorites } from "@/lib/player-favorites-server";
import { FAVORITES_MAX } from "@/lib/player-favorites";
import { errorResponse, mutationContext } from "@/lib/player-favorites-route";

// POST /api/favorites/import { players: string[] } — migration douce des
// favoris localStorage (visiteur anonyme) vers le compte, à la connexion :
// noms validés, existants au registre, sans doublon, serveur prioritaire
// (rien n'est retiré), plafond 200. Retourne la liste finale du compte.

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { userId, body } = await mutationContext(req);
    const players =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).players
        : undefined;
    if (!Array.isArray(players) || players.length > FAVORITES_MAX)
      throw new HttpError(400, "请求格式有误。", "bad_request");
    return json({ ok: true, ...(await importFavorites(userId, players)) });
  } catch (e) {
    return errorResponse(e, "Favorites import");
  }
}

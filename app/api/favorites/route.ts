import { HttpError, json } from "@/lib/atlas-server";
import {
  addFavorite,
  findPlayer,
  listFavorites,
  removeFavorite,
} from "@/lib/player-favorites-server";
import { validPlayerName } from "@/lib/player-favorites";
import {
  errorResponse,
  mutationContext,
  playerField,
  sessionUserOf,
} from "@/lib/player-favorites-route";

// /api/favorites — favoris joueurs PRIVÉS du compte connecté (0033).
//   GET    → { items: PlayerRef[] }          (ses favoris uniquement)
//   POST   { player } → ajoute (joueur existant, sans doublon, ≤ 200)
//   DELETE { player } → retire
// Aucune liste publique, aucun paramètre d'utilisateur : la session fait foi.

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await sessionUserOf(req);
    return json({ items: await listFavorites(user.userId) });
  } catch (e) {
    return errorResponse(e, "Favorites read");
  }
}

export async function POST(req: Request) {
  try {
    const { userId, body } = await mutationContext(req);
    const name = validPlayerName(playerField(body));
    if (!name) throw new HttpError(400, "玩家名称无效。", "invalid_player");
    const player = await findPlayer(name);
    if (!player) throw new HttpError(404, "未找到该玩家。", "unknown_player");
    const result = await addFavorite(userId, player.name);
    if (result === "full") throw new HttpError(409, "收藏已满。", "favorites_full");
    return json({ ok: true, result, player });
  } catch (e) {
    return errorResponse(e, "Favorite add");
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId, body } = await mutationContext(req);
    const name = validPlayerName(playerField(body));
    if (!name) throw new HttpError(400, "玩家名称无效。", "invalid_player");
    const removed = await removeFavorite(userId, name);
    return json({ ok: true, removed });
  } catch (e) {
    return errorResponse(e, "Favorite remove");
  }
}

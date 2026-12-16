import { HttpError, json } from "@/lib/atlas-server";
import {
  findPlayer,
  linkedPlayer,
  setLinkedPlayer,
  unlinkPlayer,
} from "@/lib/player-favorites-server";
import { validPlayerName } from "@/lib/player-favorites";
import {
  errorResponse,
  mutationContext,
  playerField,
  sessionUserOf,
} from "@/lib/player-favorites-route";

// /api/me/link — liaison du compte connecté à SON joueur (0033).
//   GET    → { player: PlayerRef | null }
//   PUT    { player } → lie / remplace (le joueur doit exister au registre)
//   DELETE → délie
// L'identité vient TOUJOURS de la session : aucun userId lu côté client, la
// liaison d'un autre compte n'est jamais lisible ni modifiable.

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await sessionUserOf(req);
    return json({ player: await linkedPlayer(user.userId) });
  } catch (e) {
    return errorResponse(e, "Player link read");
  }
}

export async function PUT(req: Request) {
  try {
    const { userId, body } = await mutationContext(req);
    const name = validPlayerName(playerField(body));
    if (!name) throw new HttpError(400, "玩家名称无效。", "invalid_player");
    const player = await findPlayer(name);
    if (!player) throw new HttpError(404, "未找到该玩家。", "unknown_player");
    await setLinkedPlayer(userId, player.name);
    return json({ ok: true, player });
  } catch (e) {
    return errorResponse(e, "Player link write");
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId } = await mutationContext(req);
    await unlinkPlayer(userId);
    return json({ ok: true, player: null });
  } catch (e) {
    return errorResponse(e, "Player unlink");
  }
}

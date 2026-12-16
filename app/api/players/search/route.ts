import { json } from "@/lib/atlas-server";
import { searchPlayers } from "@/lib/player-favorites-server";
import { normalizeSearchQuery } from "@/lib/player-favorites";

// GET /api/players/search?q= — recherche de joueurs par nom (registre
// public player_career : noms + parties + XP, déjà publics sur /player/*).
// Sert la liaison de compte et l'ajout de favoris. Lecture seule, bornée
// (12 résultats, requête ≤ 40 caractères), aucune donnée de compte.

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = normalizeSearchQuery(new URL(req.url).searchParams.get("q"));
  if (!q) return json({ items: [] });
  try {
    return json({ items: await searchPlayers(q) }, 200, {
      "Cache-Control": "public, max-age=60",
    });
  } catch (e) {
    console.error("Player search failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "搜索暂不可用。", items: [] }, 503);
  }
}

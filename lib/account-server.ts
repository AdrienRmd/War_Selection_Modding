import { bindings, type MapRecord } from "@/lib/atlas-server";
import { listMods } from "@/lib/mod-server";
import { visibilityOf } from "@/lib/visibility";

// Hub « mes créations » de /account (SB3). Les compteurs affichés DOIVENT
// rester égaux au contenu exact de GET /api/atlas/submissions et
// GET /api/mods/submissions (scope propriétaire) : on réutilise donc les
// mêmes requêtes que ces endpoints (même SQL côté cartes, même listMods
// côté mods) plutôt qu'un GROUP BY parallèle qui pourrait dériver. Le cap
// à 100 cartes / 200 lignes de mods est identique aux API — un utilisateur
// au-delà voit les mêmes compteurs que la liste réellement retournée.

/** Cartes du compte, exactement comme GET /api/atlas/submissions (scope owner). */
export async function ownMaps(userId: string): Promise<MapRecord[]> {
  const r = await bindings()
    .DB.prepare(
      "SELECT * FROM maps WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100",
    )
    .bind(userId)
    .all<MapRecord>();
  return r.results;
}

/** Mods du compte, exactement comme GET /api/mods/submissions (scope owner) :
 *  STRICTEMENT les mods dont le compte est propriétaire, quel que soit le
 *  rôle (10/12/2026 — un admin y voyait auparavant les entrées éditoriales,
 *  et « Mes créations » tout le site ; la vue globale reste sur /admin). */
export async function ownMods(
  userId: string,
): Promise<{ status: string; origin: string; visibility?: string }[]> {
  return listMods(userId, false, true);
}

export type CreationCounts = {
  maps: Record<string, number>;
  mods: Record<string, number>;
  /** 0024 — créations approuvées rendues privées par l'auteur (sous-ensemble
   *  de `approved`, affiché à part dans le hub). */
  private: { maps: number; mods: number };
};

type Counted = { status: string; visibility?: string };

const tally = (statuses: string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const status of statuses) counts[status] = (counts[status] || 0) + 1;
  return counts;
};

const privateCount = (items: Counted[]) =>
  items.filter((m) => m.status === "approved" && visibilityOf(m) === "private").length;

/** Agrège les statuts des deux listes sources en compteurs par type. */
export function countCreations(maps: Counted[], mods: Counted[]): CreationCounts {
  return {
    maps: tally(maps.map((m) => m.status)),
    mods: tally(mods.map((m) => m.status)),
    private: { maps: privateCount(maps), mods: privateCount(mods) },
  };
}

/** Compteurs du hub : deux requêtes bornées (cartes + mods), jamais de N+1. */
export async function creationCounts(userId: string): Promise<CreationCounts> {
  const [maps, mods] = await Promise.all([ownMaps(userId), ownMods(userId)]);
  return countCreations(maps, mods);
}

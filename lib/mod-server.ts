import { bindings, identity } from "@/lib/atlas-server";
import { seedMods as allSeedMods } from "@/lib/mod-seeds";
import { SEED_MODS_PUBLIC } from "@/lib/catalog-exposure";
import { voteSummary, withVotes } from "@/lib/votes";
import { emptyMod, type ModBody, type ModEntry, type ModRecord } from "@/lib/mod-types";
import { modSuggestions } from "@/lib/map-mods";
import { isPublicCreation, visibilityOf } from "@/lib/visibility";

/** Mods éditoriaux du code EXPOSÉS : aucun depuis le nettoyage du 16/12/2026
 *  (lib/catalog-exposure.ts) — /mods, /mods/<slug>, vitrine, créateurs,
 *  votes et suggestions ne voient plus que les mods communautaires (D1). */
const seedMods = SEED_MODS_PUBLIC ? allSeedMods : [];

const bodyKeys = Object.keys(emptyMod) as (keyof ModBody)[];

// Whitelist the public body fields: arbitrary JSON must not inject owner IDs,
// storage keys, review tokens, or override trusted record metadata.
function cleanBody(value: unknown): ModBody {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const body = { ...emptyMod };
  for (const key of bodyKeys) {
    if (typeof source[key] === "string") body[key] = source[key];
  }
  return body;
}

export function seedRecord(id: string): ModRecord | null {
  const seed = seedMods.find((entry) => entry.id === id);
  if (!seed) return null;
  return {
    id: seed.id,
    owner_id: null,
    origin: seed.origin,
    body: JSON.stringify(cleanBody(seed)),
    status: seed.status,
    revision: seed.revision,
    created_at: seed.created_at,
    updated_at: seed.updated_at,
    feedback: "",
    file_key: null,
    file_name: "",
    file_size: 0,
    sha256: "",
    review_token: null,
    visibility: "public",
  };
}

/** Internal lookup. Callers must enforce visibility before returning a record. */
export async function rawMod(id: string): Promise<ModRecord | null> {
  const row = await bindings()
    .DB.prepare("SELECT * FROM community_mods WHERE id = ?")
    .bind(id)
    .first<ModRecord>();
  // A pending, rejected, or withdrawn row still masks its approved seed.
  // Database errors propagate instead of exposing possibly withdrawn content.
  return row ?? seedRecord(id);
}

export function publicMod(record: ModRecord, editable = false): ModEntry {
  const body = cleanBody(JSON.parse(record.body));
  return {
    ...body,
    id: record.id,
    origin: record.origin,
    status: record.status,
    revision: record.revision,
    created_at: record.created_at,
    updated_at: record.updated_at,
    file_name: record.file_name,
    file_size: record.file_size,
    sha256: record.sha256,
    has_file: !!record.file_key,
    // 0035 — couverture (obligatoire pour les nouvelles soumissions).
    has_cover: !!record.cover_key,
    // 0024 — visibilité choisie par l'auteur (public dans les listes publiques).
    visibility: visibilityOf(record),
    // 0028 — type libre (texte d'auteur, non traduit) ; "" avant migration.
    kind_custom: body.kind === "other" ? (record.kind_custom ?? "") : "",
    editable,
    ...(editable ? { feedback: record.feedback } : {}),
  };
}

export async function listMods(
  userId?: string,
  admin?: boolean,
  manage = false,
): Promise<ModEntry[]> {
  if (userId === undefined && admin === undefined) {
    const viewer = await identity();
    userId = viewer.user?.userId;
    admin = viewer.admin;
  }
  // Bounded listing: keep the existing display order (newest updates first,
  // deterministic id tiebreak) and cap at 200 rows. The 23 curated seeds are
  // merged separately below, so the cap only bounds community submissions —
  // years of headroom — and older overflow rows stay reachable one-by-one
  // through rawMod().
  const result = await bindings()
    .DB.prepare("SELECT * FROM community_mods ORDER BY updated_at DESC, id ASC LIMIT 200")
    .all<ModRecord>();
  const rows = result.results;
  const overridden = new Set(rows.map((row) => row.id));
  const records = [
    ...seedMods.filter((seed) => !overridden.has(seed.id)).map((seed) => seedRecord(seed.id)!),
    ...rows,
  ];
  const canEdit = (record: ModRecord) => !!admin || (!!userId && record.owner_id === userId);
  const visible = records.filter((record) =>
    // 0024 — public = approuvé ET public ; un mod privé n'apparaît que
    // dans les vues de gestion (propriétaire / admin).
    manage ? canEdit(record) : isPublicCreation(record),
  );
  const entries = visible.map((record) => publicMod(record, canEdit(record)));
  if (manage) return entries;
  const mine = new Set(
    visible.filter((r) => !!userId && r.owner_id === userId).map((r) => r.id),
  );
  // 0022 — listing public : votes + état du lecteur, UN agrégat (2 requêtes)
  // pour toute la liste ; l'ordre par défaut est INCHANGÉ (le tri « Top
  // votes » est optionnel et côté client).
  // 0026 — « À la une » : mods mis en avant par l'admin en tête (rang
  // croissant), le reste dans l'ordre par défaut inchangé.
  const { featuredItemRankMap, orderFeaturedFirst, withFeaturedRank } = await import(
    "@/lib/featured-items"
  );
  const ranks = await featuredItemRankMap("mod");
  return orderFeaturedFirst(
    withFeaturedRank(withVotes(entries, await voteSummary("mod", userId ?? null)), ranks),
    ranks,
  ).map((entry) => ({
    ...entry,
    mine: mine.has(entry.id),
  }));
}

/** Suggestions de l'éditeur « Mods requis » des cartes : noms (zh + en) des
 *  mods PUBLIÉS du site (listing public, mêmes règles de visibilité que
 *  /mods). Calculé côté page serveur, passé en prop — aucun fetch client.
 *  Une base indisponible ne bloque jamais le formulaire (liste vide → saisie
 *  libre seule). */
export async function siteModNames(): Promise<string[]> {
  try {
    const entries = await listMods("", false);
    return modSuggestions(entries.flatMap((m) => [m.title, m.title_en]));
  } catch {
    return [];
  }
}

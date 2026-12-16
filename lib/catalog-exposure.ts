/* Exposition publique du catalogue cartes/mods (demande utilisateur
 * 16/12/2026 : « enlève tous les mods et toutes les maps sauf Europe Map »).
 *
 * Interrupteurs CENTRAUX, lus côté serveur uniquement. Les données restent
 * en place (aucune suppression) ; elles ne sont simplement plus lues par le
 * site public :
 *   - COLLECTED_MAPS_PUBLIC : archive crawlée Discord (lib/collection-seeds.json
 *     + lib/discord-map-seeds.json + lib/collection-image-seeds.json, ids
 *     « map-… ») — listing /maps, fiches /maps/map-…, édition, captures,
 *     votes, sitemap.
 *   - SEED_MODS_PUBLIC : mods éditoriaux codés en dur (lib/mod-seeds.ts ←
 *     lib/mod-library.ts ← lib/stalingrad.ts) — /mods, /mods/<slug>, vitrine,
 *     suggestions « Mods requis », créateurs, votes, sitemap. Les mods
 *     communautaires (D1 community_mods) restent servis normalement.
 *   - STALINGRAD_FEATURE_PUBLIC : ancienne fiche éditoriale /maps/stalingrad
 *     (+ /api/featured, zip « stalingrad.zip », édition).
 *
 * Seules les cartes communautaires approuvées et publiques (D1 `maps`,
 * aujourd'hui « Europe Map ») restent exposées. Repasser une constante à
 * true rétablit l'ancien comportement à l'identique. */
export const COLLECTED_MAPS_PUBLIC = false;
export const SEED_MODS_PUBLIC = false;
export const STALINGRAD_FEATURE_PUBLIC = false;

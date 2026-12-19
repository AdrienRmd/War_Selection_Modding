// Drizzle schema for WS ATLAS. Defines the D1 tables — maps, reviews,
// featured_maps, community_mods, mod_reviews, users, sessions, auth_attempts,
// creators — plus their indexes. Drizzle is only used to generate the SQL
// migrations in drizzle/; the runtime reads and writes through hand-written,
// parameterized D1 SQL, not the query builder.
import { sql } from "drizzle-orm";
import {
  sqliteTable,
  sqliteView,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/sqlite-core";
export const maps = sqliteTable(
  "maps",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    author: text("author").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    gameVersion: text("game_version").notNull(),
    players: integer("players").notNull(),
    category: text("category").notNull(),
    mods: text("mods").notNull(),
    mapCode: text("map_code").notNull().default(""),
    status: text("status").notNull().default("pending"),
    fileName: text("file_name").notNull(),
    fileKey: text("file_key").notNull(),
    fileSize: integer("file_size").notNull(),
    sha256: text("sha256").notNull(),
    coverKey: text("cover_key"),
    coverType: text("cover_type"),
    createdAt: text("created_at").notNull(),
    reviewedAt: text("reviewed_at"),
    feedback: text("feedback").notNull().default(""),
    revision: integer("revision").notNull().default(0),
    reviewToken: text("review_token"),
    // V2-P2 (migration 0008, additive) : SB5 rend le ZIP optionnel — une
    // carte peut vivre avec un code de partage seul. Les colonnes fichiers
    // historiques restent NOT NULL (SQLite ne peut pas relâcher la contrainte
    // sans reconstruction de table, interdite par la politique « additif
    // uniquement ») : une soumission sans ZIP écrit les défautes ""/0 et le
    // code vérifie `file_key != ""` partout. Rollback : revert du code,
    // colonnes ignorées par les requêtes existantes à colonnes explicites.
    // SB6 : statut de test déclaré par l'auteur après publication — mêmes
    // valeurs que lib/collection.ts collectionTestStates ; test_updated_at /
    // test_set_by forment l'historique simple (date + dernier rédacteur), la
    // révision D1 s'incrémente à chaque changement.
    testStatus: text("test_status").notNull().default("untested"),
    testUpdatedAt: text("test_updated_at"),
    testSetBy: text("test_set_by"),
    testNotes: text("test_notes").notNull().default(""),
    // SB7 : badge « créateur vérifié » — instantané pris à l'écriture de la
    // ligne (auteur affiché = displayName du compte propriétaire, match
    // exact). JAMAIS réécrit rétroactivement : les lignes existantes gardent 0.
    authorVerified: integer("author_verified").notNull().default(0),
    // 0024 : visibilité choisie par l'auteur ('public' | 'private'),
    // indépendante du statut de modération (lib/visibility.ts).
    visibility: text("visibility").notNull().default("public"),
    // 0034 (m14-mapformat) : format des équipes « XvsX » ou multi-équipes « XvsXvsX… » (m21, lib/team-format.ts),
    // NULL = non renseigné. Additif, aucune réécriture des lignes existantes.
    teamFormat: text("team_format"),
    // 0036 (m25-population) : population libre courte (« 185% », « default »,
    // 1–20 car., lib/map-population.ts), NULL = non renseignée. Additif.
    population: text("population"),
  },
  (t) => [
    index("idx_maps_status_created").on(t.status, t.createdAt),
    index("idx_maps_owner_created").on(t.ownerId, t.createdAt),
  ],
);
export const reviews = sqliteTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    mapId: text("map_id")
      .notNull()
      .references(() => maps.id),
    reviewerId: text("reviewer_id").notNull(),
    action: text("action").notNull(),
    feedback: text("feedback").notNull(),
    checklist: text("checklist").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_reviews_map").on(t.mapId, t.createdAt)],
);
export const featuredMaps = sqliteTable("featured_maps", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by").notNull(),
  fileKey: text("file_key"),
  fileName: text("file_name").notNull().default(""),
  fileSize: integer("file_size").notNull().default(0),
  sha256: text("sha256").notNull().default(""),
  coverKey: text("cover_key"),
  coverType: text("cover_type"),
});
export const communityMods = sqliteTable(
  "community_mods",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id"),
    origin: text("origin").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("pending"),
    revision: integer("revision").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    feedback: text("feedback").notNull().default(""),
    fileKey: text("file_key"),
    fileName: text("file_name").notNull().default(""),
    fileSize: integer("file_size").notNull().default(0),
    sha256: text("sha256").notNull().default(""),
    reviewToken: text("review_token"),
    // 0024 : visibilité choisie par l'auteur (cf. maps.visibility).
    visibility: text("visibility").notNull().default("public"),
    // 0028 : type libre saisi par l'auteur quand body.kind = "other".
    kindCustom: text("kind_custom").notNull().default(""),
    // 0035 : couverture du mod (PNG/JPEG purgé des métadonnées, R2).
    coverKey: text("cover_key"),
    coverType: text("cover_type"),
  },
  (t) => [
    index("idx_mods_owner_status").on(t.ownerId, t.status),
    index("idx_mods_status_created").on(t.status, t.createdAt),
  ],
);
export const modReviews = sqliteTable(
  "mod_reviews",
  {
    id: text("id").primaryKey(),
    modId: text("mod_id")
      .notNull()
      .references(() => communityMods.id),
    reviewerId: text("reviewer_id").notNull(),
    action: text("action").notNull(),
    feedback: text("feedback").notNull(),
    checklist: text("checklist").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_mod_reviews_mod").on(t.modId, t.createdAt)],
);
export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    // SB1 (migration 0006, additive) : avatar optionnel du compte. Clé R2
    // dérivée de l'userId (avatars/<id>/avatar) ; NULL = repli initiales.
    // Rollback : revert du code — colonnes nullable, toutes les requêtes
    // existantes listent leurs colonnes explicitement.
    avatarKey: text("avatar_key"),
    avatarType: text("avatar_type"),
    // SB2 (migration 0007, additive) : préférence de langue du compte
    // (zh/en/fr/ru, NULL = aucun choix). Le cookie device atlas_locale reste
    // prioritaire sur l'appareil courant ; cette colonne s'applique sur un
    // nouvel appareil sans cookie. Rollback : revert code (nullable, jamais
    // lue par les requêtes existantes à colonnes explicites).
    locale: text("locale"),
    createdAt: integer("created_at").notNull(),
    // Connexion Discord (migration 0020, additive) : identité unifiée avec la
    // ligue via son gotrue (PKCE). discord_id = identifiant Discord (sub de
    // l'identité discord), gotrue_id = UUID du user gotrue de la ligue,
    // discord_username = pseudo Discord courant (rafraîchi à chaque login,
    // distinct du display_name local qui reste éditable). NULL = compte
    // email+mot de passe non lié.
    discordId: text("discord_id"),
    gotrueId: text("gotrue_id"),
    discordUsername: text("discord_username"),
    // 1 = mot de passe réel (tous les comptes existants, défaut) ; 0 = compte
    // créé par Discord (hash aléatoire jamais vérifiable). Exposé par
    // /api/auth/me (has_password) pour masquer « changer le mot de passe ».
    hasPassword: integer("has_password").notNull().default(1),
    // 0031 (additif) : rôle du compte — member | moderator | admin | founder
    // (lib/roles.ts). ADMIN_EMAILS prime toujours (rang fondateur non
    // retirable) ; valeur inconnue ⇒ member.
    role: text("role").notNull().default("member"),
    // 0038 (additif) : « Dernière connexion » de /admin/joueurs, epoch ms
    // comme created_at. last_login_at = posé à chaque création de session ;
    // last_seen_at = validation de session, au plus toutes les 10 min
    // (LAST_SEEN_THROTTLE_MS). NULL = inconnu. Backfill : MAX(sessions.
    // created_at). Rollback : revert code (nullable, requêtes à colonnes
    // explicites ; lectures/écritures tolèrent l'absence des colonnes).
    lastLoginAt: integer("last_login_at"),
    lastSeenAt: integer("last_seen_at"),
  },
  (t) => [
    uniqueIndex("idx_users_email_nocase").on(sql`${t.email} COLLATE NOCASE`),
    uniqueIndex("idx_users_discord_id")
      .on(t.discordId)
      .where(sql`discord_id IS NOT NULL`),
    // V2-P4 (audit dev-secu MAJEUR #1, migration 0009 additive) : unicité du
    // pseudo COLLATE NOCASE — le badge « créateur vérifié » (match exact
    // auteur ↔ displayName du compte) n'est plus forgeable en copiant le
    // pseudo d'un auteur connu. Un compte ne peut reprendre le pseudo d'un
    // autre, même en changeant la casse ASCII.
    uniqueIndex("idx_users_display_name_nocase").on(sql`${t.displayName} COLLATE NOCASE`),
  ],
);
export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("idx_sessions_user").on(t.userId), index("idx_sessions_expires").on(t.expiresAt)],
);
// Persisted brute-force counters for the auth endpoints, one row per live
// window, keyed by attempt identity ("email:<lower(email)>" or "ip:<ip>").
// Rows are deleted when their window resets, when the attempt succeeds, or
// opportunistically GC'd alongside other writes.
export const authAttempts = sqliteTable(
  "auth_attempts",
  {
    attemptKey: text("attempt_key").primaryKey(),
    windowStart: integer("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [index("idx_auth_attempts_window").on(t.windowStart)],
);
// État PKCE éphémère du login Discord (migration 0020) : une ligne par flux
// démarré, clé = SHA-256 du jeton opaque posé en cookie httpOnly atlas_oauth
// (le navigateur ne voit jamais le code_verifier). Usage unique (supprimée au
// callback), TTL 10 min, GC opportuniste à chaque démarrage de flux.
export const oauthStates = sqliteTable(
  "oauth_states",
  {
    stateHash: text("state_hash").primaryKey(),
    verifier: text("verifier").notNull(),
    returnTo: text("return_to").notNull(),
    // "login" (connexion/inscription) ou "link" (liaison explicite depuis
    // /account, session requise au callback) — R1 post-revue 09/12.
    mode: text("mode").notNull().default("login"),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("idx_oauth_states_expires").on(t.expiresAt)],
);
// Site creators shown in the homepage banner. Photos live in R2. Historically
// admin-managed only; the « Créateurs de contenu » feature (07/11/2026,
// migration 0015 additive) extends the same table with user applications
// (user_id + status pending/published/rejected/withdrawn — legacy rows keep
// the 'published' default so the banner is unchanged), a short bio and
// moderation metadata.
export const creators = sqliteTable(
  "creators",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    role: text("role").notNull().default(""),
    photoKey: text("photo_key"),
    photoType: text("photo_type"),
    position: integer("position").notNull().default(0),
    createdAt: text("created_at").notNull(),
    // 0015 (additif) : candidature utilisateur — NULL = ligne bannière
    // historique créée par un admin.
    userId: text("user_id"),
    bio: text("bio").notNull().default(""),
    status: text("status").notNull().default("published"),
    moderatedAt: text("moderated_at"),
    note: text("note"),
    updatedAt: text("updated_at"),
    // 0022 (additif) : mise en avant « À la une » de /createurs. NULL = pas à
    // la une ; la valeur = ordre dans le bloc (croissant). Drapeau + ordre en
    // UNE colonne, indépendante de `position` (bannière d'accueil).
    featuredRank: integer("featured_rank"),
  },
  (t) => [
    index("idx_creators_position").on(t.position, t.createdAt),
    index("idx_creators_status_position").on(t.status, t.position, t.createdAt),
    index("idx_creators_user_status").on(t.userId, t.status),
    // Unicité du nom public, hors candidatures retirées (COLLATE NOCASE) :
    // l'index porte l'unicité de bout en bout — la course concurrente entre
    // la vérification applicative et l'INSERT tombe sur la contrainte
    // (gérée en 409 clair côté serveur, cf. lib/creators-server.ts).
    uniqueIndex("idx_creators_name_nocase")
      .on(sql`${t.name} COLLATE NOCASE`)
      .where(sql`status != 'withdrawn'`),
  ],
);
// 0015 — réseaux sociaux d'un créateur : plateforme en whitelist
// (lib/creators-server.ts CREATOR_PLATFORMS), URL https stricte validée à
// l'écriture. Une ligne par lien, ordre d'affichage `position`.
export const creatorLinks = sqliteTable(
  "creator_links",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id").notNull(),
    platform: text("platform").notNull(),
    url: text("url").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_creator_links_creator").on(t.creatorId, t.position)],
);
// 0015 — association MANUELLE de mods/cartes à un créateur (mise en avant) :
// complément du rapprochement AUTOMATIQUE par compte propriétaire
// (maps.owner_id / community_mods.owner_id = creators.user_id, fiable).
// kind ∈ {'map','mod'} ; item_id référence maps.id ou community_mods.id —
// l'existence et le statut publié sont revérifiés au rendu du profil.
export const creatorItems = sqliteTable(
  "creator_items",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id").notNull(),
    kind: text("kind").notNull(),
    itemId: text("item_id").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_creator_items_creator").on(t.creatorId, t.kind, t.position),
    uniqueIndex("idx_creator_items_unique").on(t.creatorId, t.kind, t.itemId),
  ],
);
// 0022 (09/12/2026) — votes communautaires : un vote par (cible, compte).
// target_type ∈ {'creator','map','mod'} ; target_id = creators.id / maps.id /
// id de mod (seed du code OU community_mods.id). Aucune FK : les votes
// orphelins sont tolérés, les lectures filtrent toujours sur des cibles
// visibles. UNIQUE(target_type,target_id,user_id) porte l'idempotence ET
// couvre le comptage par cible (préfixe) ; (user_id,target_type) sert l'état
// « déjà voté » du lecteur et la purge RGPD à la suppression de compte.
export const votes = sqliteTable(
  "votes",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("idx_votes_unique").on(t.targetType, t.targetId, t.userId),
    index("idx_votes_user").on(t.userId, t.targetType),
  ],
);
// Chantier B (31/10/2026) — replays « récemment soumis » : un ligne par code
// de replay soumis après analyse. Le code est nu (11 caractères, sans le
// préfixe « rep- », cf. parseReplayCode) ; team_size/mvp_name/mode_key sont
// fournis par le client depuis le résultat d'analyse (aucun appel serveur
// vers games-api). Modération par le socle existant (pending → published /
// rejected ; retrait possible par l'auteur → withdrawn). created_at en ISO
// text comme maps (tri lexicographique = chronologique).
export const replays = sqliteTable(
  "replays",
  {
    code: text("code").primaryKey(),
    teamSize: integer("team_size").notNull(),
    mvpName: text("mvp_name"),
    modeKey: text("mode_key").notNull(),
    ownerId: text("owner_id").notNull(),
    status: text("status").notNull().default("pending"),
    // Récolte automatique (0016, additive) : 'user' = soumission manuelle
    // (défaut historique), 'auto' = ingéré par le crawler nocturne via
    // POST /api/replay/ingest (données officielles games-api → publié
    // d'office, badge « auto » dans la liste récente).
    source: text("source").notNull().default("user"),
    createdAt: text("created_at").notNull(),
    moderatedAt: text("moderated_at"),
    note: text("note"),
  },
  (t) => [
    index("idx_replays_status_created").on(t.status, t.createdAt),
    index("idx_replays_owner_created").on(t.ownerId, t.createdAt),
    index("idx_replays_source_created").on(t.source, t.createdAt),
  ],
);

// Finitions (01/11/2026, migration 0014 additive) — captures EN JEU soumises
// par les testeurs pour les fiches de la collection : une ligne par capture
// (image R2 `map-captures/<mapId>/<id>`), modérée comme les soumissions
// replay (pending → published / rejected ; retrait auteur → withdrawn).
// Aucune stat de jeu n'est inventée : la valeur vient des testeurs réels.
export const mapCaptures = sqliteTable(
  "map_captures",
  {
    id: text("id").primaryKey(),
    mapId: text("map_id").notNull(),
    ownerId: text("owner_id").notNull(),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    caption: text("caption"),
    status: text("status").notNull().default("pending"),
    createdAt: text("created_at").notNull(),
    moderatedAt: text("moderated_at"),
  },
  (t) => [
    index("idx_map_captures_map_status").on(t.mapId, t.status),
    index("idx_map_captures_owner_created").on(t.ownerId, t.createdAt),
    index("idx_map_captures_status_created").on(t.status, t.createdAt),
  ],
);

// Replay phase 2 (31/10/2026, migration 0011 additive) — digest public par
// replay soumis : saison (calendaire mensuelle UTC, fallback documenté : pas
// de champ saison dans les données games-api), catégorie big/solo, horodatage
// de début, durée, région, top unités produites et joueurs (pseudo, victoire,
// MVP, unités tuées/perdues). Écrit à la soumission (client qui a parsé le
// replay), consommé à la publication pour l'agrégation incrémentale.
// aggregated_at = garde-fou d'idempotence (contribution actuellement appliquée
// dans player_stats).
export const replayResults = sqliteTable(
  "replay_results",
  {
    code: text("code").primaryKey(),
    season: text("season").notNull(),
    category: text("category").notNull(),
    startedAt: text("started_at").notNull(),
    durationS: integer("duration_s").notNull(),
    modeKey: text("mode_key").notNull(),
    teamSize: integer("team_size").notNull(),
    region: text("region"),
    mapCode: text("map_code"),
    data: text("data").notNull(),
    updatedAt: text("updated_at").notNull(),
    aggregatedAt: text("aggregated_at"),
  },
  (t) => [index("idx_replay_results_season").on(t.season)],
);

// Classement joueurs par saison/catégorie (agrégation incrémentale à la
// publication d'un replay ; formule de points documentée dans
// lib/replay-stats.ts : participation×1 + victoire×2 + MVP×2 + ⌊tués/100⌋).
// Rebuildable intégralement depuis replays × replay_results.
export const playerStats = sqliteTable(
  "player_stats",
  {
    season: text("season").notNull(),
    category: text("category").notNull(),
    playerName: text("player_name").notNull(),
    games: integer("games").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    mvps: integer("mvps").notNull().default(0),
    kills: integer("kills").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    points: integer("points").notNull().default(0),
    lastPlayed: text("last_played").notNull(),
  },
  (t) => [uniqueIndex("pk_player_stats").on(t.season, t.category, t.playerName)],
);

// Profil joueur wsva (V3, 01/11/2026, migration 0013 additive) — REGISTRE
// « une ligne par joueur et par replay publié » : courbe de points, parties
// récentes, médailles, unités favorites par âge, records de vitesse, nations.
// Écrit à la publication (et au rebuild) depuis le digest v2 (borné) ; le
// retrait d'un replay supprime ses lignes. Colonnes JSON = texte sérialisé
// validé côté serveur (cleanDigest), jamais lu en SQL autrement que par le
// serveur applicatif. Rebuildable intégralement depuis replays ×
// replay_results (champs v2 absents des anciens digests → NULL, profil
// dégradé documenté).
export const replayPlayerGames = sqliteTable(
  "replay_player_games",
  {
    code: text("code").notNull(),
    season: text("season").notNull(),
    category: text("category").notNull(),
    playerName: text("player_name").notNull(),
    won: integer("won").notNull().default(0),
    mvp: integer("mvp").notNull().default(0),
    /** Part d'impact de l'équipe, 0-100. */
    impactPct: integer("impact_pct").notNull().default(0),
    /** MMR (rating du replay) — NULL si absent des données. */
    mmr: integer("mmr"),
    kills: integer("kills").notNull().default(0),
    unitsLost: integer("units_lost").notNull().default(0),
    points: integer("points").notNull().default(0),
    region: text("region"),
    /** Nation de l'âge du bronze (2=Europe, 3=Asie) — NULL si inconnue. */
    bronzeNation: integer("bronze_nation"),
    /** Dernière nation/branche atteinte (id nation du dataset). */
    lastNation: integer("last_nation"),
    /** Dernière recherche d'âge atteinte (id, pour libellé + icône). */
    lastAgeResearch: integer("last_age_research"),
    /** Clés de médailles gagnées, JSON ["deserter",…]. */
    medals: text("medals").notNull().default("[]"),
    /** Top unités par bucket d'âge, JSON [["stone","WarSelection/1/x",12],…]. */
    unitsByAge: text("units_by_age").notNull().default("[]"),
    /** Records d'âge (id recherche → temps ms du PREMIER passage), JSON. */
    ageReach: text("age_reach").notNull().default("[]"),
    startedAt: text("started_at").notNull(),
    durationS: integer("duration_s").notNull().default(0),
    teamSize: integer("team_size").notNull().default(0),
    modeKey: text("mode_key").notNull().default(""),
    /* Totaux de carrière (migration 0023, 09/12/2026) — NULL = non mesuré
     *  par le replay (digest v3, données tués/perdus absentes) ; jamais 0
     *  par défaut (un 0 fausserait la couverture affichée). */
    /** Ressources récoltées (digest rf/rw/ri). */
    resFood: integer("res_food"),
    resWood: integer("res_wood"),
    resIron: integer("res_iron"),
    /** Recherches effectuées (digest rs). */
    researches: integer("researches"),
    /** Troupes créées, bâtiments exclus (digest c). */
    unitsBuilt: integer("units_built"),
    /** Bâtiments construits (digest b). */
    buildingsBuilt: integer("buildings_built"),
    /** Troupes ennemies tuées, hors bâtiments/faune/alliés (digest ke). */
    enemyUnitsKilled: integer("enemy_units_killed"),
    /** Bâtiments ennemis détruits (digest kb). */
    buildingsDestroyed: integer("buildings_destroyed"),
    /** Crédits d'élimination ×100 (digest el). */
    eliminationsX100: integer("eliminations_x100"),
    /** Départ volontaire avant la fin (digest lg, mission B 11/12) :
     *  1 = départ (médailles Deserter/The Ghost), 0 = mesuré sans départ ;
     *  NULL = non mesuré (timeline de survie absente) — jamais 0 par défaut. */
    leftGame: integer("left_game"),
    /* XP de carrière (migration 0025, 10/12/2026) — lib/replay/xp.ts.
     *  NULL = pas encore calculée (backfill scripts/backfill-xp.mjs). */
    /** XP gagnées dans cette partie (0–100, formule xp_v). */
    xp: integer("xp"),
    /** Version de formule ayant produit `xp` (XP_VERSION). */
    xpV: integer("xp_v"),
    /** Format de units_by_age (migration 0032, 12/12/2026) : version du
     *  digest (≥ 6) quand le top-3 est tenu PAR âge sur les 7 âges du jeu ;
     *  NULL = format historique (top-3 commun bronze+fer et Moyen Âge +
     *  tardif — reclassé unité par unité à la lecture, cf.
     *  lib/units-by-age-communities.ts). */
    unitsByAgeV: integer("units_by_age_v"),
  },
  (t) => [
    uniqueIndex("pk_replay_player_games").on(t.code, t.playerName),
    index("idx_replay_player_games_name").on(t.playerName, t.startedAt),
    index("idx_replay_player_games_season").on(t.playerName, t.season),
    // 0037 (m35-latence) : couvrant pour le classement toutes périodes.
    index("idx_replay_player_games_name_points").on(t.playerName, t.points),
  ],
);

// XP de carrière (migration 0025, 10/12/2026) — table DÉRIVÉE de
// replay_player_games (SUM(xp) par pseudo), recalculée à l'ingestion pour
// les joueurs de la partie, reconstruite par rebuildPlayerStats / backfill.
// `shared` : pseudo porté simultanément par plusieurs personnes (garde de
// chevauchement, scripts/career-shared.mjs) ⇒ aucun grade attribué.
export const playerCareer = sqliteTable(
  "player_career",
  {
    playerName: text("player_name").primaryKey(),
    xp: integer("xp").notNull().default(0),
    games: integer("games").notNull().default(0),
    shared: integer("shared").notNull().default(0),
    /** Plus petite version de formule des lignes sommées (0 = incomplet). */
    xpV: integer("xp_v").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_player_career_xp").on(t.xp)],
);

// « À la une » des cartes et mods (migration 0026, 10/12/2026) — même
// sémantique que creators.featured_rank (0022) mais dans une table dédiée :
// les mods de base vivent dans le code (seedMods, sans ligne en base) et
// maps / community_mods restent intactes. Absence de ligne = pas à la une.
// target_type ∈ {map, mod} ; rank 1..n (renuméroté à chaque permutation).
export const featuredItems = sqliteTable(
  "featured_items",
  {
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    rank: integer("rank").notNull(),
    featuredAt: text("featured_at").notNull(),
    featuredBy: text("featured_by"),
  },
  (t) => [
    primaryKey({ columns: [t.targetType, t.targetId] }),
    index("idx_featured_items_rank").on(t.targetType, t.rank),
  ],
);

// Refonte M0 (05/12/2026, migration 0019 additive) — benchmarks globaux de
// la « fiche de combat » : quantiles d'une métrique par catégorie de mode
// (big/solo) × saison (AAAA-MM, ou "all" = toutes saisons). Table DÉRIVÉE,
// intégralement recalculable depuis replay_results (digests) : M1 la
// remplit dans applyReplayStats et l'expose via GET /api/replay/benchmarks.
// Quantiles en REAL (taux/minute, ratios) — exception assumée à la règle
// « entiers ×10 » car aucune valeur n'est saisie par un humain.
// Démarrage à froid : n < 30 ⇒ l'UI n'affiche pas de percentile global.
export const replayBenchmarks = sqliteTable(
  "replay_benchmarks",
  {
    /** Catégorie de mode : "big" (≥ 3 par équipe) | "solo" (categoryOf). */
    mode: text("mode").notNull(),
    /** Saison AAAA-MM (seasonOf) ou "all". */
    season: text("season").notNull(),
    /** Clé de métrique (BenchmarkMetric, lib/replay/rating.ts). */
    metric: text("metric").notNull(),
    /** Taille d'échantillon (joueurs-parties). */
    n: integer("n").notNull().default(0),
    p10: real("p10").notNull().default(0),
    p25: real("p25").notNull().default(0),
    p50: real("p50").notNull().default(0),
    p75: real("p75").notNull().default(0),
    p90: real("p90").notNull().default(0),
    p95: real("p95").notNull().default(0),
    p99: real("p99").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [uniqueIndex("pk_replay_benchmarks").on(t.mode, t.season, t.metric)],
);

// Replay phase 2 (B4, migration 0012 additive) — retours « ces données
// sont-elles exactes ? » sur la page résultat : un vote par (replay,
// compte), modifiable, quotas miroir de la couche soumissions.
export const replayFeedback = sqliteTable(
  "replay_feedback",
  {
    code: text("code").notNull(),
    userId: text("user_id").notNull(),
    vote: text("vote").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("pk_replay_feedback").on(t.code, t.userId),
    index("idx_replay_feedback_user").on(t.userId, t.updatedAt),
    index("idx_replay_feedback_code").on(t.code),
  ],
);

/* Steam Charts (mission 02/12/2026) — joueurs simultanés Steam, appid 1022450.
 * Sources : API Steam officielle GetNumberOfCurrentPlayers (collecte
 * scripts/steam-collect.ts, cron toutes les 2 h) + seed mensuel fourni par
 * l'utilisateur (historique 2019-10 → 2026-11). Aucun scraping de tiers. */
export const steamSamples = sqliteTable(
  "steam_samples",
  {
    /** Horodatage de l'échantillon (secondes Unix, UTC). */
    ts: integer("ts").primaryKey(),
    players: integer("players").notNull(),
    /** 'api' (collecte officielle) ou 'seed' (en-tête live fourni par l'utilisateur). */
    source: text("source").notNull().default("api"),
  },
  (t) => [index("idx_steam_samples_source_ts").on(t.source, t.ts)],
);

export const steamMonthly = sqliteTable("steam_monthly", {
  /** Mois AAAA-MM (UTC). */
  month: text("month").primaryKey(),
  /** Moyennes et gains stockés en entiers (×10, % ×100) — pas de flottant en base. */
  avgPlayersX10: integer("avg_players_x10").notNull(),
  gainX10: integer("gain_x10"),
  gainPctX100: integer("gain_pct_x100"),
  peak: integer("peak").notNull(),
  source: text("source").notNull().default("seed"),
});

export const steamMeta = sqliteTable("steam_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/* Feedback visiteurs (migration 0027, 10/12/2026) — suggestion/question
 * anonyme (nom libre, pas de compte) avec captures PNG/JPEG dans R2
 * (feedback/<id>/<n>.<ext>), réponse admin visible sur /feedback/<id>
 * (l'ID court non devinable = capability de suivi).
 * ip_hash = SHA-256 de l'IP (anti-abus uniquement, jamais affichée). */
export const feedback = sqliteTable(
  "feedback",
  {
    /** ID court public (12 car. hex) — référence de suivi du visiteur. */
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    ipHash: text("ip_hash").notNull(),
    authorName: text("author_name").notNull(),
    /** 'suggestion' | 'question'. */
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    /** Locale de soumission (fr | en | zh | ru) — pour contextualiser la réponse. */
    locale: text("locale").notNull().default("fr"),
    imageCount: integer("image_count").notNull().default(0),
    /** 'new' | 'read' | 'answered'. */
    status: text("status").notNull().default("new"),
    adminReply: text("admin_reply"),
    adminRepliedAt: text("admin_replied_at"),
  },
  (t) => [
    index("idx_feedback_created").on(t.createdAt),
    index("idx_feedback_ip").on(t.ipHash, t.createdAt),
  ],
);

export const feedbackImages = sqliteTable(
  "feedback_images",
  {
    feedbackId: text("feedback_id").notNull(),
    /** Rang de l'image (1..N, ordre de soumission). */
    n: integer("n").notNull(),
    storageKey: text("storage_key").notNull(),
    /** 'image/png' | 'image/jpeg' (validé par magie à l'upload). */
    contentType: text("content_type").notNull(),
  },
  (t) => [primaryKey({ columns: [t.feedbackId, t.n] })],
);

/* Annonces du site (migration 0029, 11/12/2026) — rédigées par l'admin
 * depuis /admin, affichées sur l'accueil à la place du bloc REPLAY quand au
 * moins une est publiée. Texte brut (rendu comme TEXTE, jamais en HTML). */
export const announcements = sqliteTable(
  "announcements",
  {
    /** ID court (12 hex). */
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** 'info' | 'important'. */
    level: text("level").notNull().default("info"),
    /** 0 = brouillon, 1 = publiée sur l'accueil. */
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    /** users.id de l'admin auteur (pas de FK : l'annonce survit au compte). */
    authorId: text("author_id").notNull(),
  },
  (t) => [index("idx_announcements_published").on(t.published, t.createdAt)],
);
// 0031 — journal d'audit des changements de rôle (page /admin/joueurs). Pas
// de FK : l'historique survit à la suppression d'un compte.
export const userRoleEvents = sqliteTable(
  "user_role_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    actorId: text("actor_id").notNull(),
    oldRole: text("old_role").notNull(),
    newRole: text("new_role").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_user_role_events_user").on(t.userId, t.createdAt)],
);

/* Vues de lecture Steam Charts (migration 0018, mission ws-data 02/12/2026) :
 * contrat « lisible » au-dessus des tables ci-dessus — horodatage ISO 8601 UTC,
 * unités réelles (pas de ×10/×100). AUCUN stockage dupliqué : le collecteur
 * écrit steam_samples (via /api/steam/ingest), la page /steam et ces vues
 * lisent les mêmes lignes de la même D1. */
export const steamPlayerSamples = sqliteView("steam_player_samples", {
  capturedAt: text("captured_at").notNull(),
  playerCount: integer("player_count").notNull(),
  source: text("source").notNull(),
}).as(
  sql`SELECT strftime('%Y-%m-%dT%H:%M:%SZ', ts, 'unixepoch') AS captured_at, players AS player_count, source FROM steam_samples`,
);

export const steamMonthlyStats = sqliteView("steam_monthly_stats", {
  month: text("month").notNull(),
  avgPlayers: real("avg_players").notNull(),
  gain: real("gain"),
  gainPct: real("gain_pct"),
  peakPlayers: integer("peak_players").notNull(),
  source: text("source").notNull(),
}).as(
  sql`SELECT month, avg_players_x10 / 10.0 AS avg_players, gain_x10 / 10.0 AS gain, gain_pct_x100 / 100.0 AS gain_pct, peak AS peak_players, source FROM steam_monthly`,
);

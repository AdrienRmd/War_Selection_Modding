import { env } from "cloudflare:workers";
import { getChatGPTUser, type ChatGPTUser } from "@/app/chatgpt-auth";
import { PUBLIC_SQL, visibilityOf } from "@/lib/visibility";
import { displayTeamFormat } from "@/lib/team-format";
import { displayPopulation } from "@/lib/map-population";
import {
  effectiveRole,
  isAdminRole,
  isFounderRole,
  isModeratorRole,
  parseAdminEmails,
  type Role,
} from "@/lib/roles";
export type MapRecord = {
  id: string;
  owner_id: string;
  author: string;
  title: string;
  summary: string;
  description: string;
  game_version: string;
  players: number;
  category: string;
  mods: string;
  map_code: string;
  status: string;
  file_name: string;
  file_key: string;
  file_size: number;
  sha256: string;
  cover_key: string | null;
  cover_type: string | null;
  created_at: string;
  reviewed_at: string | null;
  feedback: string;
  revision: number;
  // V2-P2 (migration 0008, additive) — SB5/SB6/SB7. Ces colonnes manquent
  // sur les lignes antérieures à 0008 uniquement en cas de rollback code,
  // jamais en base (DEFAULT posés par la migration).
  test_status: string;
  test_updated_at: string | null;
  test_set_by: string | null;
  test_notes: string;
  author_verified: number;
  // 0024 — 'public' | 'private' (lib/visibility.ts), indépendant du statut.
  // Toujours présent en base (DEFAULT 'public') ; optionnel côté type pour
  // les fixtures antérieures — absent ⇒ public (visibilityOf).
  visibility?: string;
  // 0034 — format des équipes canonique « XvsX » / « XvsXvsX… » ou NULL (lib/team-format.ts).
  // Optionnel côté type : absent avant apply-0034 et dans les fixtures.
  team_format?: string | null;
  // 0036 — population libre courte (« 185% ») ou NULL (lib/map-population.ts).
  // Optionnel côté type : absent avant apply-0036 et dans les fixtures.
  population?: string | null;
};
type Bindings = {
  DB: D1Database;
  BUCKET: R2Bucket;
  ADMIN_EMAILS?: string;
  INGEST_SECRET?: string;
  // Connexion Discord via le gotrue de la ligue (lib/discord-auth.ts) :
  // GOTRUE_INTERNAL_URL absente → fonction éteinte (oauth_disabled).
  GOTRUE_INTERNAL_URL?: string;
  GOTRUE_PUBLIC_URL?: string;
  AUTH_DISCORD_CALLBACK_URL?: string;
};
export function bindings() {
  const e = env as unknown as Bindings;
  if (!e.DB || !e.BUCKET) throw new Error("Storage bindings unavailable");
  return e;
}
/** Secret d'ingestion de la récolte automatique (POST /api/replay/ingest) —
 *  posé via la variable d'environnement INGEST_SECRET du runtime. VPS : la
 *  valeur vit dans ~/war_selecion/.dev.vars (canal fonctionnel — le build
 *  la copie vers dist/server/.dev.vars, cf. deploy/vps/README.md), JAMAIS
 *  de valeur en dur ni de repli. Absent → l'endpoint répond 503
 *  (fonctionnalité éteinte : retirer la variable sert de kill-switch). */
export function ingestSecret(): string | null {
  const value = (env as unknown as Bindings).INGEST_SECRET;
  return typeof value === "string" && value.length >= 16 ? value : null;
}

/** Comparaison de secrets EN TEMPS CONSTANT (revue 07/11) : les deux côtés
 *  sont hachés en SHA-256 (digests de LONGUEUR FIXE — la longueur du secret
 *  fourni ne fuit plus, le préavis `length < 16` sur l'entrée brute est
 *  retiré de la route) puis comparés par XOR accumulé sans branchement
 *  précoce. WebCrypto n'expose pas timingSafeEqual : cette boucle sur 32
 *  octets fixes en est l'équivalent sûr. */
export async function timingSafeEqualSecrets(
  provided: string,
  secret: string,
): Promise<boolean> {
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(provided), digest(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Emails fondateurs (ADMIN_EMAILS, minuscules). */
export function adminEmails(): string[] {
  return parseAdminEmails((env as unknown as Bindings).ADMIN_EMAILS);
}
/** Rôle effectif du compte (lib/roles.ts) : ADMIN_EMAILS ⇒ founder, sinon
 *  users.role chargé par la session (absent/inconnu ⇒ member). null = anonyme. */
export function roleOf(u: ChatGPTUser | null): Role | null {
  return effectiveRole(u, adminEmails());
}
/** Administration (admin OU fondateur, ADMIN_EMAILS compris — comportement
 *  historique préservé). */
export function isAdmin(u: ChatGPTUser | null) {
  return isAdminRole(roleOf(u));
}
/** Modération des cartes et mods UNIQUEMENT (moderator, admin, founder). */
export function isModerator(u: ChatGPTUser | null) {
  return isModeratorRole(roleOf(u));
}
export function isFounder(u: ChatGPTUser | null) {
  return isFounderRole(roleOf(u));
}
/** `admin` garde sa sémantique historique (toutes les routes admin) ;
 *  `moderator` n'est consulté QUE par les flux de revue cartes/mods. */
export async function identity() {
  const user = await getChatGPTUser();
  const role = roleOf(user);
  return { user, role, admin: isAdminRole(role), moderator: isModeratorRole(role) };
}
export function publicMap(m: MapRecord) {
  return {
    id: m.id,
    author: m.author,
    title: m.title,
    summary: m.summary,
    description: m.description,
    game_version: m.game_version,
    players: m.players,
    category: m.category,
    mods: m.mods,
    map_code: m.map_code,
    created_at: m.created_at,
    reviewed_at: m.reviewed_at,
    file_name: m.file_name,
    file_size: m.file_size,
    sha256: m.sha256,
    has_cover: !!m.cover_key,
    // SB5 : une carte peut être publiée avec un code de partage seul —
    // les colonnes fichiers portent alors les défautes ""/0 (NOT NULL
    // historiques, cf. db/schema.ts). Tout ce qui dépend d'un fichier
    // téléchargeable se branchera sur has_file, jamais sur file_name.
    has_file: !!m.file_key,
    // SB6 : statut de test déclaré par l'auteur (+ date et dernier
    // rédacteur « author »/« admin »). SB7 : badge créateur vérifié
    // (instantané pris à l'écriture, jamais recalculé rétroactivement).
    test_status: m.test_status,
    test_updated_at: m.test_updated_at,
    test_set_by: m.test_set_by,
    test_notes: m.test_notes,
    author_verified: !!m.author_verified,
    // 0024 — visibilité choisie par l'auteur (toujours « public » dans les
    // listes publiques, qui filtrent sur PUBLIC_SQL).
    visibility: visibilityOf(m),
    // 0034 — null si absent, vide ou incohérent avec players (assaini).
    team_format: displayTeamFormat(m.team_format, m.players),
    // 0036 — null si absent (avant apply-0036), vide ou invalide (assaini).
    population: displayPopulation(m.population),
  };
}
export async function approvedMaps(offset = 0, viewerId: string | null = null) {
  // 0026 — « À la une » d'abord (rang croissant), puis l'ordre historique
  // reviewed_at : tri SQL pour que la pagination OFFSET reste cohérente.
  // Repli sans jointure si la table n'existe pas encore (build déployé avant
  // apply-0026) : la liste publique ne casse jamais pour la une.
  const { featuredItemRankMap, withFeaturedRank } = await import("@/lib/featured-items");
  const DB = bindings().DB;
  const r = await DB.prepare(
    `SELECT maps.* FROM maps LEFT JOIN featured_items fi ON fi.target_type = 'map' AND fi.target_id = maps.id WHERE ${PUBLIC_SQL} ORDER BY (fi.rank IS NULL) ASC, fi.rank ASC, maps.reviewed_at DESC, maps.id DESC LIMIT 25 OFFSET ?`,
  )
    .bind(offset)
    .all<MapRecord>()
    .catch(() =>
      DB.prepare(
        `SELECT * FROM maps WHERE ${PUBLIC_SQL} ORDER BY reviewed_at DESC, id DESC LIMIT 25 OFFSET ?`,
      )
        .bind(offset)
        .all<MapRecord>(),
    );
  const ranks = await featuredItemRankMap("map");
  const items = withFeaturedRank(r.results.slice(0, 24).map(publicMap), ranks);
  // 0022 — votes de la PAGE (compteurs restreints aux ids affichés + état du
  // lecteur) : 2 requêtes, ordre serveur inchangé (pas de tri par votes en
  // v1 : la pagination OFFSET suit reviewed_at).
  const { voteSummary, withVotes } = await import("@/lib/votes");
  const summary = await voteSummary(
    "map",
    viewerId,
    items.map((m) => m.id),
  );
  // `mine` (lecteur = auteur) calculé ici : owner_id n'est jamais exposé.
  const owned = new Set(
    r.results.filter((m) => !!viewerId && m.owner_id === viewerId).map((m) => m.id),
  );
  return {
    items: withVotes(items, summary).map((m) => ({ ...m, mine: owned.has(m.id) })),
    hasMore: r.results.length > 24,
  };
}
export class HttpError extends Error {
  /** `code` (optionnel) : identifiant stable renvoyé au client pour un
   *  message localisé par le catalogue (ex. own_submission, 0031). */
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  // Behind the trusted reverse proxy the worker is reached over plain HTTP,
  // so req.url carries the origin-internal scheme; the browser-facing one
  // only arrives via X-Forwarded-Proto (first hop of the chain, set by the
  // proxy). Without that header (local dev, direct loopback traffic) req.url
  // stays authoritative.
  const url = new URL(req.url);
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const expectedOrigin = forwardedProto ? `${forwardedProto}://${url.host}` : url.origin;
  if (!origin || origin !== expectedOrigin)
    throw new HttpError(403, "请求来源校验失败，请刷新页面后重试。");
}
// Drain rejected, bounded uploads without retaining bytes. Returning with an
// unread/cancelled small body can reset a reused local HTTP/1.1 connection.
// `cap` mirrors the calling route's limitedBody bound (mods 11 MB, atlas and
// editor 13 MB). Early 401/403/409 rejections return before the body is ever
// read, so the routes' finally blocks drain it. (Refacto 02/12 : 3 copies.)
export async function discardUnusedBody(req: Request, cap: number) {
  if (!req.body || req.bodyUsed || req.body.locked) return;
  const reader = req.body.getReader();
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > cap) {
        await reader.cancel();
        break;
      }
    }
  } catch {
    /* Client disconnected; preserve the original response. */
  } finally {
    reader.releaseLock();
  }
}

// Secure flag: trust X-Forwarded-Proto from the Apache proxy first (req.url
// is plain http at the origin), then fall back to the request URL scheme.
// Partagé par app/api/auth et app/api/account (refacto 02/12).
export function isSecure(req: Request): boolean {
  if (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https") return true;
  return new URL(req.url).protocol === "https:";
}
export async function limitedBody(req: Request, limit: number) {
  const n = Number(req.headers.get("content-length"));
  if (n > limit) throw new HttpError(413, "文件过大，请按页面限制压缩后重试。");
  if (!req.body) throw new HttpError(400, "没有收到请求内容。");
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        throw new HttpError(413, "文件过大，请压缩后重试。");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let p = 0;
  for (const v of parts) {
    result.set(v, p);
    p += v.length;
  }
  return result;
}
/** Réponse JSON bornée : no-store par défaut ; `headers` permet d’en
 *  surcharger (ex. cache public court pour un listing public). */
export const json = (data: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });

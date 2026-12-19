/** /admin/joueurs — comptes enregistrés et attribution des rôles (0031).
 *  Accès : ADMINISTRATION (admin/founder) uniquement ; modérateur/membre ⇒
 *  refus. Liste, recherche et tri sont rendus serveur (formulaire GET, sans
 *  JS) ; seul le changement de rôle passe par PATCH /api/admin/users/<id>/role
 *  qui REVÉRIFIE toutes les gardes (lib/roles.ts). noindex ; /admin est déjà
 *  exclu par robots.txt. */
import type { Metadata } from "next";
import { requireChatGPTUser } from "@/app/chatgpt-auth";
import { AtlasFooter, AtlasHeader } from "@/components/atlas-shell";
import { DeskEmpty, DeskHeader } from "@/components/admin/desk";
import { Tk } from "@/components/i18n-catalog";
import Link from "@/components/site-link";
import { roleOf } from "@/lib/atlas-server";
import { makeT } from "@/lib/i18n/catalog";
import { initialsOf } from "@/lib/profile";
import { requestLocale } from "@/lib/page-metadata";
import {
  isAdminRole,
  lastConnectionAt,
  normalizePlayerQuery,
  parsePlayerSort,
  type PlayerSort,
} from "@/lib/roles";
import { listPlayers, RolesUnavailableError, type PlayerRow } from "@/lib/roles-server";
import { PlayersSearch, RoleControl } from "./players-client";
import "../admin.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await requestLocale());
  return {
    title: `${t("admin.desk.players.title")} · WS ATLAS`,
    robots: { index: false, follow: false },
  };
}

type Search = { q?: string | string[]; sort?: string | string[] };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function sortHref(q: string, sort: PlayerSort) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (sort !== "name_asc") p.set("sort", sort);
  const s = p.toString();
  return "/admin/joueurs" + (s ? "?" + s : "");
}

/** Date affichée (AAAA-MM-JJ UTC, <time> ISO complet) : même rendu pour
 *  « Inscription » et « Dernière connexion » ; null ⇒ cellule vide. */
function IsoDate({ ms }: { ms: number | null }) {
  if (ms == null || !Number.isFinite(ms)) return null;
  const iso = new Date(ms).toISOString();
  return <time dateTime={iso}>{iso.slice(0, 10)}</time>;
}

export default async function AdminPlayersPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const user = await requireChatGPTUser("/admin/joueurs");
  const role = roleOf(user);
  const admin = isAdminRole(role);
  const params = await searchParams;
  const q = normalizePlayerQuery(first(params.q));
  const sort = parsePlayerSort(first(params.sort));
  let data: { items: PlayerRow[]; limit: number; truncated: boolean } | null = null;
  let unavailable = false;
  if (admin && role) {
    try {
      data = await listPlayers({ userId: user.userId, role }, { q, sort });
    } catch (e) {
      unavailable = true;
      if (!(e instanceof RolesUnavailableError))
        console.error(
          "[admin-players] liste indisponible :",
          e instanceof Error ? e.message : String(e),
        );
    }
  }
  const byName = sort === "name_asc" || sort === "name_desc";
  const nextNameSort: PlayerSort = sort === "name_asc" ? "name_desc" : "name_asc";
  const nextSeenSort: PlayerSort = sort === "seen_desc" ? "seen_asc" : "seen_desc";
  return (
    <>
      <AtlasHeader />
      <main className="shell adm-desk adm-players">
        <DeskHeader variant="players" />
        {!admin ? (
          <DeskEmpty kind="creator" title={<Tk k="admin.desk.players.denied" />} />
        ) : unavailable || !data ? (
          <DeskEmpty kind="creator" title={<Tk k="admin.desk.players.unavailable" />} />
        ) : (
          <section className="adm-section adm-players-panel" aria-labelledby="adm-players-title">
            <h2 id="adm-players-title" className="ds-sr-only">
              <Tk k="admin.desk.players.title" />
            </h2>
            <PlayersSearch q={q} sort={sort} />
            <p className="adm-players-count" role="status">
              <span className="adm-count-chip" data-count="0">
                {data.items.length === 1 ? (
                  <Tk k="admin.desk.players.countOne" />
                ) : (
                  <Tk k="admin.desk.players.count" vars={{ n: data.items.length }} />
                )}
              </span>
              {data.truncated && (
                <span className="adm-players-note">
                  <Tk k="admin.desk.players.truncated" vars={{ n: data.limit }} />
                </span>
              )}
            </p>
            {data.items.length ? (
              <table className="adm-players-table">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      aria-sort={
                        byName ? (sort === "name_asc" ? "ascending" : "descending") : undefined
                      }
                    >
                      <Link
                        href={sortHref(q, nextNameSort)}
                        className="adm-players-sort"
                        data-sort={sort}
                      >
                        <Tk k="admin.desk.players.colName" />
                        {byName && (
                          <span aria-hidden="true">{sort === "name_asc" ? " ↑" : " ↓"}</span>
                        )}
                      </Link>
                    </th>
                    <th scope="col">
                      <Tk k="admin.desk.players.colEmail" />
                    </th>
                    <th scope="col">
                      <Tk k="admin.desk.players.colJoined" />
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        byName ? undefined : sort === "seen_asc" ? "ascending" : "descending"
                      }
                    >
                      <Link
                        href={sortHref(q, nextSeenSort)}
                        className="adm-players-sort"
                        data-sort={sort}
                      >
                        <Tk k="admin.desk.players.colLastSeen" />
                        {!byName && (
                          <span aria-hidden="true">{sort === "seen_asc" ? " ↑" : " ↓"}</span>
                        )}
                      </Link>
                    </th>
                    <th scope="col">
                      <Tk k="admin.desk.players.colRole" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id} data-role={p.role} data-player-id={p.id}>
                      <td className="adm-players-name">
                        {p.hasAvatar ? (
                          <img
                            className="adm-players-avatar"
                            src={`/api/admin/users/${encodeURIComponent(p.id)}/avatar`}
                            alt=""
                            width={28}
                            height={28}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span className="adm-players-avatar" aria-hidden="true">
                            {initialsOf(p.displayName)}
                          </span>
                        )}
                        <span>{p.displayName}</span>
                        {p.id === user.userId && (
                          <span className="adm-players-you">
                            <Tk k="admin.desk.players.you" />
                          </span>
                        )}
                      </td>
                      <td className="adm-players-email">{p.email}</td>
                      <td className="adm-players-date">
                        <IsoDate ms={p.createdAt} />
                      </td>
                      <td className="adm-players-date adm-players-seen">
                        {lastConnectionAt(p) != null && (
                          <span className="adm-players-seen-label" aria-hidden="true">
                            <Tk k="admin.desk.players.colLastSeen" />
                          </span>
                        )}
                        <IsoDate ms={lastConnectionAt(p)} />
                      </td>
                      <td className="adm-players-role">
                        <RoleControl
                          key={`${p.id}-${p.role}`}
                          userId={p.id}
                          name={p.displayName}
                          role={p.role}
                          assignable={p.assignable}
                          envFounder={p.envFounder}
                          self={p.id === user.userId}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <DeskEmpty kind="creator" title={<Tk k="admin.desk.players.empty" />} />
            )}
          </section>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}

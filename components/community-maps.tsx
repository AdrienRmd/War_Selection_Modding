"use client";
import { T, useI18n } from "@/components/i18n";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/site-link";
import {
  Map,
  ArrowUpRight,
  Users,
  Search,
  BadgeCheck,
  Star,
  Link2,
  RotateCcw,
  Plus,
} from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { mapTestStates, mapTestLabels, type MapTestState } from "@/lib/map-code";
import { VoteButton } from "@/components/vote-button";
import { TeamFormatBadge } from "@/components/team-format-badge";
import { mapCategoryToneClass } from "@/lib/map-category-tone";
import {
  applyCommunityView,
  communityOrders,
  communityStats,
  defaultCommunityFilters,
  isDefaultView,
  writeCommunityFilters,
  type CommunityFilters,
  type CommunityOrder,
  type PlayerBucket,
} from "@/lib/community-maps-view";
export type PublicMap = {
  id: string;
  author: string;
  title: string;
  summary: string;
  description: string;
  game_version: string;
  players: number;
  category: string;
  mods: string;
  map_code: string;
  file_name: string;
  file_size: number;
  sha256: string;
  has_cover: boolean;
  created_at: string;
  reviewed_at: string | null;
  status?: string;
  feedback?: string;
  revision?: number;
  // V2-P2 — SB5/SB6/SB7 (cf. publicMap dans lib/atlas-server.ts).
  has_file?: boolean;
  test_status?: string;
  test_updated_at?: string | null;
  test_set_by?: string | null;
  test_notes?: string;
  author_verified?: boolean;
  // 0024 — « public » | « private » (choix de l'auteur, lib/visibility.ts).
  visibility?: string;
  code_duplicate?: boolean;
  code_implausible?: boolean;
  // 0022 — votes communautaires (listing public).
  votes?: number;
  voted?: boolean;
  mine?: boolean;
  // 0026 — rang « À la une » (null = pas à la une).
  featured_rank?: number | null;
  // 0034 — format des équipes « XvsX » (null = non renseigné).
  team_format?: string | null;
};
export type CommunityMapsPage = { items: PublicMap[]; hasMore: boolean };
const orderKeys: Record<CommunityOrder, string> = {
  featured: "sortFeatured",
  votes: "sortVotes",
  recent: "sortRecent",
  name: "sortName",
  players: "sortPlayers",
};
const bucketKeys: Record<PlayerBucket, string> = {
  all: "playersAll",
  small: "playersSmall",
  medium: "playersMedium",
  large: "playersLarge",
};
/**
 * Soumissions des joueurs — section de TÊTE de /maps (mission 12/12/2026).
 * Première page servie dans le HTML (SSR via `initial`, crawlable, aucun
 * décalage) ; les pages suivantes restent chargées à la demande. Filtres
 * instantanés (recherche sans accents, catégorie, statut de test, taille),
 * tri, et URL partageable (q/cat/test/players/order, replaceState) : le
 * serveur lit les mêmes paramètres, le premier rendu EST la vue partagée.
 */
export function CommunityMaps({
  signedIn = false,
  initial = null,
  initialFilters = defaultCommunityFilters,
}: {
  signedIn?: boolean;
  /** Première page lue côté serveur ; null = repli chargement client. */
  initial?: CommunityMapsPage | null;
  initialFilters?: CommunityFilters;
}) {
  const { t } = useI18n();
  const tk = useT();
  const ck = (k: string, vars?: Record<string, string | number>) =>
    tk(`pages.archives.community.${k}` as Parameters<typeof tk>[0], vars);
  const [items, setItems] = useState<PublicMap[]>(initial?.items ?? []),
    [loading, setLoading] = useState(!initial),
    [error, setError] = useState(""),
    [more, setMore] = useState(initial?.hasMore ?? false),
    [filters, setFilters] = useState<CommunityFilters>(initialFilters),
    [shared, setShared] = useState(false);
  const set = <K extends keyof CommunityFilters>(k: K, v: CommunityFilters[K]) =>
    setFilters((f) => ({ ...f, [k]: v }));
  const loadMaps = useCallback(async (offset = 0): Promise<CommunityMapsPage> => {
    const r = await fetch(`/api/atlas/maps?offset=${offset}`);
    const d = (await r.json()) as { error?: string; items: PublicMap[]; hasMore: boolean };
    if (!r.ok) throw new Error(d.error);
    return { items: d.items, hasMore: d.hasMore };
  }, []);
  async function fetchMaps(offset = 0) {
    setLoading(true);
    setError("");
    try {
      const d = await loadMaps(offset);
      setItems((a) => (offset ? [...a, ...d.items] : d.items));
      setMore(d.hasMore);
    } catch {
      // Raw browser/network messages (e.message) are never user-facing; show
      // the i18n key instead so every locale gets a real translation.
      setError("网络错误，请重试。");
    } finally {
      setLoading(false);
    }
  }
  // Repli : la page serveur n'a pas pu lire la liste → chargement client.
  const needsFetch = !initial;
  useEffect(() => {
    if (!needsFetch) return;
    loadMaps()
      .then((d) => {
        setItems(d.items);
        setMore(d.hasMore);
      })
      .catch(() => {
        setError("网络错误，请重试。");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [loadMaps, needsFetch]);
  // URL partageable : replaceState différé (frappe rapide = une écriture),
  // les autres paramètres (dont `sort` de la collection) sont conservés.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = writeCommunityFilters(new URL(window.location.href), filters);
      if (next.href !== window.location.href) window.history.replaceState(null, "", next);
    }, 250);
    return () => window.clearTimeout(id);
  }, [filters]);
  const visible = useMemo(
    () =>
      applyCommunityView(
        items,
        filters,
        (m) =>
          [m.title, m.author, m.summary, m.category, t(m.title), t(m.summary), t(m.category)].join(
            " ",
          ),
        (m) => t(m.title),
      ),
    [items, filters, t],
  );
  const stats = useMemo(() => communityStats(items), [items]);
  // SB6-d : compteur par statut sur les données réellement chargées — même
  // source que la liste affichée (aucun compteur parallèle qui dériverait).
  const perStatus = Object.fromEntries(
    mapTestStates.map((s) => [s, items.filter((m) => m.test_status === s).length]),
  );
  const categories =
    filters.cat !== "all" && !stats.categories.some((c) => c.category === filters.cat)
      ? [...stats.categories, { category: filters.cat, count: 0 }]
      : stats.categories;
  async function copyView() {
    const url = writeCommunityFilters(new URL(window.location.href), filters);
    url.hash = "soumissions";
    try {
      await navigator.clipboard.writeText(url.href);
      setShared(true);
      window.setTimeout(() => setShared(false), 2200);
    } catch {
      window.history.replaceState(null, "", url);
    }
  }
  return (
    <section
      id="soumissions"
      className="community-section pg-community"
      aria-labelledby="pg-community-title"
    >
      <div className="pg-community-head">
        <div className="pg-community-intro">
          <p className="eyebrow">{ck("eyebrow")}</p>
          <h2 id="pg-community-title">{ck("title")}</h2>
          <p className="pg-community-lead">{ck("lead")}</p>
        </div>
        <Link className="button pg-community-submit" href="/submit">
          <Plus size={16} aria-hidden="true" /> {ck("submitCta")}
        </Link>
      </div>
      {stats.total > 0 && (
        <div className="pg-community-panel">
          <div>
            <dl className="pg-community-stats">
              <div>
                <dt>{ck("statMaps")}</dt>
                <dd>
                  {stats.total}
                  {more ? "+" : ""}
                </dd>
              </div>
              <div>
                <dt>{ck("statAuthors")}</dt>
                <dd>{stats.authors}</dd>
              </div>
              <div>
                <dt>{ck("statWorking")}</dt>
                <dd>{stats.working}</dd>
              </div>
              <div>
                <dt>{ck("statFeatured")}</dt>
                <dd>{stats.featured}</dd>
              </div>
            </dl>
            {more && <p className="pg-community-scope">{ck("statsScope", { n: stats.total })}</p>}
          </div>
          <div className="pg-community-mix">
            <p className="pg-community-mix-label">{ck("mixLabel")}</p>
            {/* Barre empilée : décorative (les effectifs sont dans les
                facettes ci-dessous, en texte). Tonalités = lib/map-category-tone. */}
            <div className="pg-community-bar" aria-hidden="true">
              {stats.categories.map((c) => (
                <span
                  key={c.category}
                  className={`pg-cat ${mapCategoryToneClass(c.category)}`}
                  style={{ flexGrow: c.count }}
                />
              ))}
            </div>
            <div className="pg-community-facets" role="group" aria-label={ck("facetCategory")}>
              <button
                type="button"
                className="pg-facet"
                aria-pressed={filters.cat === "all"}
                onClick={() => set("cat", "all")}
              >
                {ck("allCategories")} <span className="pg-facet-n">{stats.total}</span>
              </button>
              {categories.map((c) => (
                <button
                  type="button"
                  key={c.category}
                  className={`pg-facet pg-cat ${mapCategoryToneClass(c.category)}`}
                  aria-pressed={filters.cat === c.category}
                  onClick={() => set("cat", filters.cat === c.category ? "all" : c.category)}
                >
                  <span className="pg-cat-dot" aria-hidden="true" />
                  {t(c.category)} <span className="pg-facet-n">{c.count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="community-filters pg-community-toolbar">
        <div className="search-input">
          <Search size={18} aria-hidden="true" />
          <Input
            type="search"
            aria-label={t("搜索已加载的玩家地图")}
            placeholder={t("搜索已加载地图、作者…")}
            value={filters.q}
            maxLength={80}
            onChange={(e) => set("q", e.target.value)}
          />
        </div>
        <label className="test-filter">
          <span className="sr-only">
            <T text={"按测试状态筛选"} />
          </span>
          <select
            value={filters.test}
            data-active={filters.test !== "all" || undefined}
            onChange={(e) => set("test", e.target.value as CommunityFilters["test"])}
            aria-label={t("按测试状态筛选")}
          >
            <option value="all">{t("全部状态")}</option>
            {mapTestStates.map((s) => (
              <option key={s} value={s}>
                {`${t(mapTestLabels[s][0])} · ${perStatus[s]}`}
              </option>
            ))}
          </select>
        </label>
        <label className="test-filter">
          <span className="sr-only">{ck("facetPlayers")}</span>
          <select
            value={filters.players}
            data-active={filters.players !== "all" || undefined}
            onChange={(e) => set("players", e.target.value as PlayerBucket)}
            aria-label={ck("facetPlayers")}
          >
            {(Object.keys(bucketKeys) as PlayerBucket[]).map((b) => (
              <option key={b} value={b}>
                {ck(bucketKeys[b])}
              </option>
            ))}
          </select>
        </label>
        <label className="test-filter">
          <span className="sr-only">{ck("sortLabel")}</span>
          <select
            value={filters.order}
            onChange={(e) => set("order", e.target.value as CommunityOrder)}
            aria-label={ck("sortLabel")}
          >
            {communityOrders.map((o) => (
              <option key={o} value={o}>
                {ck(orderKeys[o])}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pg-community-resultbar">
        <p aria-live="polite" className="pg-community-results">
          {ck("results", { shown: visible.length, total: items.length })}
        </p>
        <div className="pg-community-actions">
          {!isDefaultView(filters) && (
            <button
              type="button"
              className="pg-linkbtn"
              onClick={() => setFilters(defaultCommunityFilters)}
            >
              <RotateCcw size={14} aria-hidden="true" /> {ck("reset")}
            </button>
          )}
          <button type="button" className="pg-linkbtn" onClick={copyView}>
            <Link2 size={14} aria-hidden="true" /> {shared ? ck("shareDone") : ck("share")}
          </button>
        </div>
      </div>
      {error ? (
        <div className="notice error" role="alert">
          <T text={error} />{" "}
          <Button onClick={() => fetchMaps()}>
            <T text={"重试"} />
          </Button>
        </div>
      ) : (
        <>
          <div className="community-grid" aria-busy={loading || undefined}>
            {visible.map((m) => (
              // 0022 — le vote vit HORS du <Link> (pas d'interactif imbriqué).
              <div
                className={
                  `map-card-shell pg-cat ${mapCategoryToneClass(m.category)}` +
                  (m.featured_rank != null ? " is-featured" : "")
                }
                key={m.id}
                data-featured={m.featured_rank ?? undefined}
              >
                <Link href={`/maps/${m.id}`} className="map-card">
                  <div className="map-card-cover">
                    {m.has_cover ? (
                      <img
                        src={`/api/atlas/files/${m.id}?type=cover`}
                        alt={t(`${m.title} 的投稿封面`)}
                        loading="lazy"
                        width={640}
                        height={400}
                      />
                    ) : (
                      <Map size={45} aria-hidden="true" />
                    )}
                    <span className="tag">
                      <T text={"已审核"} />
                    </span>
                  </div>
                  <div className="map-card-body">
                    <small>
                      <span className="pg-cat-dot" aria-hidden="true" />
                      <T text={m.category} />
                      {m.game_version.trim() && (
                        <>
                          {" / "}
                          <T text={m.game_version} />
                        </>
                      )}
                    </small>
                    <h3>
                      <T text={m.title} />
                      <ArrowUpRight size={20} aria-hidden="true" />
                    </h3>
                    <p>
                      <T text={m.summary} />
                    </p>
                    <div>
                      <span>
                        <Users size={15} aria-hidden="true" /> {ck("playersMax", { n: m.players })}
                        <TeamFormatBadge
                          format={m.team_format}
                          title={tk("submit.teamFormat.badgeTitle")}
                        />
                      </span>
                      <span className="map-card-author">
                        <T text={m.author} />
                        {m.author_verified && (
                          <em className="verified-chip" title={t("创作者已验证：署名与账号一致。")}>
                            <BadgeCheck size={13} /> <T text={"创作者已验证"} />
                          </em>
                        )}
                      </span>
                    </div>
                    <small className="map-test-chip" data-test={m.test_status || "untested"}>
                      <T
                        text={
                          mapTestLabels[(m.test_status || "untested") as MapTestState]?.[0] ||
                          "待实测"
                        }
                      />
                      {" · "}
                      <T text={m.test_set_by === "admin" ? "管理员已更新" : "由作者申报"} />
                    </small>
                  </div>
                </Link>
                <div className="map-card-votes">
                  {/* 0026 — mise en avant admin (ordre serveur : à la une d'abord). */}
                  {m.featured_rank != null && (
                    <span className="featured-badge">
                      <Star size={12} aria-hidden="true" /> {tk("votes.featuredBadge")}
                    </span>
                  )}
                  <VoteButton
                    type="map"
                    id={m.id}
                    count={m.votes ?? 0}
                    voted={!!m.voted}
                    signedIn={signedIn}
                    own={!!m.mine}
                    name={t(m.title)}
                    returnTo="/maps"
                  />
                </div>
              </div>
            ))}
            {loading &&
              [0, 1, 2].map((i) => (
                <div className="pg-card-skeleton" key={`sk-${i}`} aria-hidden="true">
                  <Skeleton className="pg-card-skeleton-cover rounded-none" />
                  <Skeleton className="pg-card-skeleton-line" />
                  <Skeleton className="pg-card-skeleton-line is-short" />
                </div>
              ))}
          </div>
          {loading && (
            <p className="sr-only" role="status">
              {ck("loading")}
            </p>
          )}
          {!loading && items.length > 0 && (
            <p className="community-count" data-testid="community-count">
              <T text={`已加载 ${items.length} 张：`} />{" "}
              {mapTestStates.map((s, i) => (
                <span key={s}>
                  {i > 0 && " · "}
                  {t(mapTestLabels[s][0])} {perStatus[s]}
                </span>
              ))}
            </p>
          )}
          {!loading && !items.length && (
            <div className="community-empty">
              <Map size={30} />
              <div>
                <h3>
                  <T text={"这里，为玩家的新战场留一个位置。"} />
                </h3>
                <p>
                  <T text={"尚无已审核的玩家投稿。斯大林格勒是编辑整理档案，不是玩家上传样例。"} />
                </p>
              </div>
              <Link className="button" href="/submit">
                <T text={"提交地图"} /> <ArrowUpRight size={16} />
              </Link>
            </div>
          )}
          {!loading && items.length > 0 && !visible.length && (
            <p className="notice">
              <T text={"当前已加载地图中没有匹配结果。"} />
            </p>
          )}
          {more && (
            <Button
              className="mt-5"
              variant="outline"
              disabled={loading}
              onClick={() => fetchMaps(items.length)}
            >
              <T text={"加载更多地图"} />
            </Button>
          )}
        </>
      )}
    </section>
  );
}

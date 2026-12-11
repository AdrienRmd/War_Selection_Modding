"use client";
/** Collection de mods — refonte lisibilité (mission D, dictée 11/12 :
 * « beaucoup de mods = illisible, on n'arrive pas à choisir quel mod sert
 *  à quoi, les données ne sont pas triées »).
 *  Structure en 3 niveaux : À la une (mis en avant admin, carte large) →
 *  Mods utilisables en partie (statut Conservé/En test/Optionnel) →
 *  Archives & diagnostics (En pause/Retiré/Vérification/Référence) en
 *  liste compacte repliable — 69 cartes denses deviennent ~30 cartes + une
 *  liste discrète. Descriptions : 1 phrase « à quoi sert ce mod » (résumé
 *  FR curé pour les 23 graines, repli EN), clampée à 2 lignes.
 *  Tri : curation (défaut : à la une puis mises à jour), Top votes, A→Z. */
import { useState } from "react";
import { Search, ArrowUpRight, Plus, Layers3, Star, Archive } from "lucide-react";
import Link from "@/components/site-link";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { ContentText, T, useBilingual, useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { pickContent } from "@/lib/bilingual";
import { VoteButton } from "@/components/vote-button";
import { usageLabels, modKindLabel, type ModEntry } from "@/lib/mod-types";

export function UsageBadge({ value }: { value: string }) {
  const { locale, t } = useI18n();
  const pair = usageLabels[value];
  return (
    <span
      className={
        "status " +
        (value === "active"
          ? "retained"
          : ["paused", "retired"].includes(value)
            ? "paused"
            : value === "repair"
              ? "repair"
              : "testing")
      }
    >
      {pair ? (locale === "zh" ? pair[0] : t(pair[1])) : value}
    </span>
  );
}

/** Intentions de lecture (consult Claude 11/12) : 8 statuts bruts → 3
 *  groupes compréhensibles d'un coup d'œil — la plainte était « illisible,
 *  on n'arrive pas à choisir ». Recommandé = conservé + référence (solide) ;
 *  À l'essai = en test + vérification + optionnel (à essayer prudemment) ;
 *  Archives = en pause + retiré (liste compacte repliée). */
type ModIntent = "recommended" | "trial" | "archived";
const INTENT_STATUSES: Record<ModIntent, string[]> = {
  recommended: ["active", "reference"],
  trial: ["testing", "repair", "optional"],
  archived: ["paused", "retired"],
};
function intentOf(status: string): ModIntent {
  for (const [intent, statuses] of Object.entries(INTENT_STATUSES))
    if (statuses.includes(status)) return intent as ModIntent;
  return "trial"; // statut inconnu : prudent, côté essai
}
function tierOf(m: ModEntry): "featured" | ModIntent {
  if (m.featured_rank != null) return "featured";
  return intentOf(m.usage_status);
}

/** Titre localisé (recherche/tri A→Z partage cette lecture). */
function localizedTitle(m: ModEntry, locale: string): string {
  return (
    (locale === "fr" && m.title_fr) ||
    pickContent(m.title, m.title_en, locale as "fr" | "en" | "zh") ||
    m.title
  );
}

export function ModLibrary({
  entries,
  signedIn = false,
}: {
  entries: ModEntry[];
  /** Lecteur connecté (vote direct) ; sinon lien de connexion. */
  signedIn?: boolean;
}) {
  const { locale, t } = useI18n(),
    l = useBilingual(),
    tk = useT();
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [source, setSource] = useState("all"),
    // 0022 — tri optionnel CÔTÉ CLIENT ; l'ordre par défaut reste celui du
    // serveur (pas d'enterrement des nouveautés). 11/12 : + A→Z (dictée
    // « les données ne sont pas triées »).
    [sort, setSort] = useState<"default" | "top" | "az">("default");
  const filtered = entries.filter(
    (m) =>
      (status === "all" || intentOf(m.usage_status) === status) &&
      (source === "all" || m.origin === source) &&
      [m.title, m.title_en, m.title_fr, m.author, m.summary, m.summary_en, m.summary_fr, m.mod_code]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const sorted =
    sort === "top"
      ? filtered
          .map((m, index) => ({ m, index }))
          .sort((a, b) => (b.m.votes ?? 0) - (a.m.votes ?? 0) || a.index - b.index)
          .map(({ m }) => m)
      : sort === "az"
        ? filtered
            .map((m, index) => ({ m, index }))
            .sort((a, b) =>
              localizedTitle(a.m, locale).localeCompare(localizedTitle(b.m, locale), "fr") ||
              a.index - b.index,
            )
            .map(({ m }) => m)
        : filtered;
  const featured = sorted.filter((m) => tierOf(m) === "featured");
  const recommended = sorted.filter((m) => tierOf(m) === "recommended");
  const trial = sorted.filter((m) => tierOf(m) === "trial");
  const archive = sorted.filter((m) => tierOf(m) === "archived");

  /** Carte d'un mod « utilisable » : à la une = large (2 colonnes). */
  const ModCard = ({ m, wide }: { m: ModEntry; wide: boolean }) => (
    <article
      className={"mod-card" + (wide ? " is-featured" : "")}
      key={m.id}
      data-featured={m.featured_rank ?? undefined}
    >
      <div className="mod-card-head">
        <span className="mod-index">
          {modKindLabel(m.kind, m.kind_custom, (p) => (locale === "zh" ? p[0] : t(p[1])))}
        </span>
        {/* 0026 — mise en avant admin (listMods : à la une d'abord). */}
        {m.featured_rank != null && (
          <span className="featured-badge">
            <Star size={12} aria-hidden="true" /> {tk("votes.featuredBadge")}
          </span>
        )}
        <UsageBadge value={m.usage_status} />
      </div>
      <h3>
        <Link href={"/mods/" + m.id}>
          <ContentText zh={m.title} en={m.title_en} fr={m.title_fr} />
        </Link>
      </h3>
      {/* Mission D : « à quoi sert ce mod » — une phrase, clampée. */}
      <p className="mod-purpose">
        <ContentText zh={m.summary} en={m.summary_en} fr={m.summary_fr} />
      </p>
      <p className="mod-source">{m.author}</p>
      <div className="mod-card-footer">
        <span className="source-pill">
          {m.origin === "github"
            ? "GitHub"
            : m.origin === "stalingrad"
              ? "Stalingrad"
              : l("社区", "Community")}
        </span>
        <VoteButton
          type="mod"
          id={m.id}
          count={m.votes ?? 0}
          voted={!!m.voted}
          signedIn={signedIn}
          own={!!m.mine}
          name={pickContent(m.title, m.title_en, locale) ?? m.title}
          returnTo="/mods"
        />
        <Link href={"/mods/" + m.id} className="text-link">
          {l("查看资料", "Explore")}
          <ArrowUpRight size={16} />
        </Link>
      </div>
      {m.editable && (
        <div className="mod-manage-actions">
          <Link className="text-link" href={"/mods/" + m.id + "/edit"}>
            {l("编辑资料与 Mod 码", "Edit details & Mod codes")}
          </Link>
        </div>
      )}
    </article>
  );

  return (
    <>
      <div className="mod-controls mod-catalog-notice">
        <Link className="button primary" href="/submit/mod">
          <Plus size={17} />
          {l("提交 Mod", "Submit a mod")}
        </Link>
        <Link className="button" href="/submissions">
          {l("管理我的作品", "Manage my creations")}
        </Link>
        <p className="bilingual-note">
          {l(
            "资料收录 ≠ 当前版本实测。请查看状态、依赖与来源。",
            "A catalog entry is not a current-version test certification. Check its status, dependencies and source.",
          )}
        </p>
      </div>
      <div className="library-layout">
        <aside className="library-sidebar">
          <p className="eyebrow">
            <T text="FILTER / DISCOVER" />
          </p>
          <h2>{l("Mod 状态", "Usage status")}</h2>
          {(
            [
              ["all", l("全部", "All")],
              ["recommended", l("推荐", "Recommended")],
              ["trial", l("试用中", "Worth trying")],
              ["archived", l("已归档", "Archived")],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              className={status === value ? "active" : ""}
              key={value}
              onClick={() => setStatus(value)}
              aria-pressed={status === value}
            >
              {label}
              <span>
                {entries.filter((m) => value === "all" || intentOf(m.usage_status) === value).length}
              </span>
            </button>
          ))}
          {/* Les 8 statuts bruts restent lisibles par carte (badge) — le
              groupe répond à « lequel choisir », le badge à « pourquoi ». */}
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger aria-label={l("资料来源", "Catalog source")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                [
                  ["all", l("全部来源", "All sources")],
                  ["stalingrad", l("斯大林格勒", "Stalingrad")],
                  ["github", l("GitHub 项目", "GitHub projects")],
                  ["community", l("社区投稿", "Community")],
                ] as const
              ).map(([v, label]) => (
                <SelectItem key={v} value={v}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p>
            {l(
              "暂停、弃用项目保留为历史档案；GitHub 项目独立收录，不代表已加入斯大林格勒。",
              "Paused and retired entries remain as history. GitHub projects are independent, not automatically enabled in Stalingrad.",
            )}
          </p>
        </aside>
        <section className="library-main">
          <div className="library-top">
            <div className="search-input">
              <Search size={18} />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={l("搜索 Mod", "Search mods")}
                placeholder={l(
                  "搜索名称、功能、作者或 Mod 码…",
                  "Search titles, features, authors or Mod codes…",
                )}
              />
            </div>
            <label className="mod-sort">
              {tk("votes.sortLabel")}
              <select
                value={sort}
                onChange={(e) =>
                  setSort(e.target.value === "top" ? "top" : e.target.value === "az" ? "az" : "default")
                }
              >
                <option value="default">{tk("votes.sortDefault")}</option>
                <option value="top">{tk("votes.sortTop")}</option>
                <option value="az">{l("名称 A→Z", "Name A→Z")}</option>
              </select>
            </label>
            <span>
              {sorted.length} {l("项资料", "entries")}
            </span>
          </div>

          {featured.length > 0 && (
            <section className="mod-section" aria-labelledby="mod-section-featured">
              <header className="mod-section-head">
                <h2 id="mod-section-featured">
                  <Star size={16} aria-hidden="true" /> {tk("votes.featuredBadge")}
                </h2>
              </header>
              <div className="mod-grid mod-grid-featured">
                {featured.map((m) => (
                  <ModCard key={m.id} m={m} wide />
                ))}
              </div>
            </section>
          )}

          {recommended.length > 0 && (
            <section className="mod-section" aria-labelledby="mod-section-recommended">
              <header className="mod-section-head">
                <h2 id="mod-section-recommended">{l("推荐 Mod", "Recommended mods")}</h2>
                <p>
                  {l(
                    "保留方案与参考资料：可直接加入对局。",
                    "Retained and reference entries: ready to add to a match.",
                  )}
                </p>
              </header>
              <div className="mod-grid">
                {recommended.map((m) => (
                  <ModCard key={m.id} m={m} wide={false} />
                ))}
              </div>
            </section>
          )}

          {trial.length > 0 && (
            <section className="mod-section" aria-labelledby="mod-section-trial">
              <header className="mod-section-head">
                <h2 id="mod-section-trial">{l("试用中的 Mod", "Worth trying")}</h2>
                <p>
                  {l(
                    "待测试或待修复验收：先在私人测试局验证。",
                    "In testing or awaiting verification: try in a private match first.",
                  )}
                </p>
              </header>
              <div className="mod-grid">
                {trial.map((m) => (
                  <ModCard key={m.id} m={m} wide={false} />
                ))}
              </div>
            </section>
          )}

          {archive.length > 0 && (
            <details className="mod-archive" open={status !== "all" || query.trim() !== ""}>
              <summary>
                <Archive size={15} aria-hidden="true" />
                {l("档案与诊断", "Archive & diagnostics")}
                <span className="mod-archive-count">
                  {archive.length} {l("项", "entries")}
                </span>
              </summary>
              <p className="mod-archive-note">
                {l(
                  "已暂停、弃用或诊断用途的 Mod，保留作历史档案。",
                  "Paused, retired or diagnostic mods, kept as a historical archive.",
                )}
              </p>
              <ul className="mod-archive-list">
                {archive.map((m) => (
                  <li key={m.id} className="mod-archive-row">
                    <UsageBadge value={m.usage_status} />
                    <Link href={"/mods/" + m.id} className="mod-archive-title">
                      <ContentText zh={m.title} en={m.title_en} fr={m.title_fr} />
                      <span className="mod-archive-purpose">
                        <ContentText zh={m.summary} en={m.summary_en} fr={m.summary_fr} />
                      </span>
                    </Link>
                    <span className="mod-archive-votes">
                      {m.votes ?? 0} <Star size={11} aria-hidden="true" />
                    </span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {!sorted.length && (
            <div className="empty-surface">
              <Layers3 size={30} />
              <h2>{l("没有匹配的 Mod", "No matching mods")}</h2>
              <button
                className="button"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                  setSource("all");
                  setSort("default");
                }}
              >
                {l("清除筛选", "Clear filters")}
              </button>
            </div>
          )}
          <div className="workbench-footnote">
            <p>
              {l("想调整基础单位？", "Want to rebalance units?")}{" "}
              <Link className="text-link" href="/workbench">
                {l("打开 Mod 工作台 →", "Open the Mod workbench →")}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}


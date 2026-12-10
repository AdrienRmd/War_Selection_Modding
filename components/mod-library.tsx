"use client";
import { useState } from "react";
import { Search, ArrowUpRight, Plus, Layers3, Star } from "lucide-react";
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
import { usageLabels, kindLabels, type ModEntry } from "@/lib/mod-types";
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
    // serveur (pas d'enterrement des nouveautés).
    [sort, setSort] = useState<"default" | "top">("default");
  const filtered = entries.filter(
    (m) =>
      (status === "all" || m.usage_status === status) &&
      (source === "all" || m.origin === source) &&
      [m.title, m.title_en, m.author, m.summary, m.summary_en, m.mod_code]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const items =
    sort === "top"
      ? filtered
          .map((m, index) => ({ m, index }))
          .sort((a, b) => (b.m.votes ?? 0) - (a.m.votes ?? 0) || a.index - b.index)
          .map(({ m }) => m)
      : filtered;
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
          {["all", ...new Set(entries.map((m) => m.usage_status))].map((s) => (
            <button
              type="button"
              className={s === status ? "active" : ""}
              key={s}
              onClick={() => setStatus(s)}
              aria-pressed={s === status}
            >
              {s === "all"
                ? l("全部", "All")
                : usageLabels[s]
                  ? locale === "zh"
                    ? usageLabels[s][0]
                    : t(usageLabels[s][1])
                  : s}
              <span>{entries.filter((m) => s === "all" || m.usage_status === s).length}</span>
            </button>
          ))}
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
                onChange={(e) => setSort(e.target.value === "top" ? "top" : "default")}
              >
                <option value="default">{tk("votes.sortDefault")}</option>
                <option value="top">{tk("votes.sortTop")}</option>
              </select>
            </label>
            <span>
              {items.length} {l("项资料", "entries")}
            </span>
          </div>
          <div className="mod-grid">
            {items.map((m) => (
              <article
                className={"mod-card" + (m.featured_rank != null ? " is-featured" : "")}
                key={m.id}
                data-featured={m.featured_rank ?? undefined}
              >
                <div className="mod-card-head">
                  <span className="mod-index">
                    {kindLabels[m.kind]
                      ? locale === "zh"
                        ? kindLabels[m.kind][0]
                        : t(kindLabels[m.kind][1])
                      : m.kind}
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
                    <ContentText zh={m.title} en={m.title_en} />
                  </Link>
                </h3>
                <p>
                  <ContentText zh={m.summary} en={m.summary_en} />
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
            ))}
          </div>
          {!items.length && (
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

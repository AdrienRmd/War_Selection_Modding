"use client";
import { T, useI18n } from "@/components/i18n";

import { useCallback, useEffect, useState } from "react";
import Link from "@/components/site-link";
import { Download, RefreshCw, ShieldCheck, ClipboardList, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Status } from "@/components/dossier";
import { DeleteCreation } from "@/components/delete-creation";
import type { PublicMap } from "@/components/community-maps";
import { TeamFormatBadge } from "@/components/team-format-badge";
import { DeskEmpty, DeskThumb } from "@/components/admin/desk";
import { MapModsList } from "@/components/map-mods-list";
import { Tk, useT } from "@/components/i18n-catalog";
import {
  FeaturedControl,
  useFeaturedItemRanks,
  type FeaturedRanks,
} from "@/components/featured-control";
const checklist = [
  ["ownership", "已核对分享授权与署名"],
  ["files", "已人工检查地图包与文件内容"],
  ["gameplay", "已在标注版本中完成开局和玩法测试"],
  ["description", "说明、封面与实际内容一致"],
];
/** `reviewOnly` (0031, rôle modérateur) : file de revue (?scope=admin) et
 *  contrôles publier/refuser UNIQUEMENT — ni édition, ni « À la une », ni
 *  suppression (routes admin, 403 côté serveur de toute façon). */
export function SubmissionDashboard({
  admin = false,
  reviewOnly = false,
}: {
  admin?: boolean;
  reviewOnly?: boolean;
}) {
  const { t } = useI18n();
  const [items, setItems] = useState<PublicMap[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [filter, setFilter] = useState(admin ? "pending" : "all");
  // 0026 — rangs « À la une » des cartes (desk admin seulement).
  const [featured, setFeatured] = useFeaturedItemRanks("map", admin && !reviewOnly);
  const loadSubmissions = useCallback(async (): Promise<PublicMap[]> => {
    const r = await fetch(`/api/atlas/submissions${admin ? "?scope=admin" : ""}`);
    const d = (await r.json()) as { error?: string; items: PublicMap[] };
    if (!r.ok) throw new Error(d.error);
    return d.items;
  }, [admin]);
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setItems(await loadSubmissions());
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法加载稿件");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    loadSubmissions()
      .then((loaded) => setItems(loaded))
      .catch((e) => {
        setError(e instanceof Error ? e.message : "无法加载稿件");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [loadSubmissions]);
  const shown = items.filter((m) => filter === "all" || m.status === filter);
  return (
    <>
      <div className="dashboard-summary">
        {[
          ["pending", "待审核"],
          ["approved", "已发布"],
          ["rejected", "需修改 / 下架"],
        ].map(([s, label]) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={filter === s ? "selected" : ""}
            data-status={s}
            data-count={items.filter((m) => m.status === s).length}
          >
            <strong>
              <T
                text={items
                  .filter((m) => m.status === s)
                  .length.toString()
                  .padStart(2, "0")}
              />
            </strong>
            <span>
              <T text={label} />
            </span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger aria-label={t("稿件状态")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[
              ["all", "全部稿件"],
              ["pending", "待审核"],
              ["approved", "已发布"],
              ["rejected", "需修改 / 下架"],
              ...(!admin ? [["withdrawn", "已撤回"]] : []),
            ].map(([v, t]) => (
              <SelectItem value={v} key={v}>
                <T text={t} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={refresh} disabled={loading}>
          <RefreshCw size={16} /> <T text={"刷新"} />
        </Button>
        <span className="meta muted">
          <T text={"最近最多 100 份稿件"} />
        </span>
      </div>
      {error && (
        <p role="alert" className="notice error">
          <T text={error} />
        </p>
      )}
      {loading ? (
        <Skeleton className="h-64 w-full rounded-none" />
      ) : shown.length ? (
        <div className="submission-list">
          {shown.map((m) => (
            <SubmissionCard
              key={`${m.id}-${m.revision}`}
              map={m}
              admin={admin}
              reviewOnly={reviewOnly}
              refresh={refresh}
              featuredRank={featured.get(m.id) ?? null}
              onFeatured={reviewOnly ? undefined : setFeatured}
            />
          ))}
        </div>
      ) : (
        !error &&
        (admin ? (
          <DeskEmpty
            kind="map"
            title={<T text={"这一栏暂时没有稿件。"} />}
            text={<T text={"玩家提交后会出现在待审核列表，不会自动发布。"} />}
          />
        ) : (
          <div className="empty-surface">
            <ClipboardList size={36} />
            <h2>
              <T text={admin ? "这一栏暂时没有稿件。" : "这里还没有你的地图档案。"} />
            </h2>
            <p>
              <T
                text={
                  admin
                    ? "玩家提交后会出现在待审核列表，不会自动发布。"
                    : "提交一张地图，或切换状态查看已有投稿。"
                }
              />
            </p>
            {!admin && (
              <Link href="/submit" className="button primary">
                <T text={"提交地图"} />
              </Link>
            )}
          </div>
        ))
      )}
    </>
  );
}
export function SubmissionCard({
  map: m,
  admin,
  reviewOnly = false,
  refresh,
  featuredRank = null,
  onFeatured,
}: {
  map: PublicMap;
  admin: boolean;
  reviewOnly?: boolean;
  refresh: () => Promise<void>;
  featuredRank?: number | null;
  onFeatured?: (ranks: FeaturedRanks) => void;
}) {
  const { t, locale } = useI18n();
  const tk = useT();
  const [checks, setChecks] = useState<string[]>([]),
    [feedback, setFeedback] = useState(m.feedback || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // SB5-c/D6 — la publication exige les 4 vérifications + un avis tracé.
  // Garde inchangée ; on expose simplement ce qui manque (indice vivant).
  const feedbackLength = feedback.trim().length;
  const checksDone = checks.length >= checklist.length;
  const feedbackDone = feedbackLength >= 5;
  const publishReady = checksDone && feedbackDone;
  const hintId = `review-hint-${m.id}`;
  async function act(status: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const withdraw = status === "withdrawn";
      const r = await fetch(`/api/atlas/${withdraw ? "withdraw" : "review"}/${m.id}`, {
        method: withdraw ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, feedback, checks, revision: m.revision }),
      });
      const d = (await r.json()) as { error?: string; code?: string };
      // R1 (0031) : auto-validation refusée au modérateur ⇒ message du catalogue.
      if (!r.ok)
        throw new Error(d.code === "own_submission" ? tk("moderation.ownSubmission") : d.error);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作未完成，请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="submission-card panel adm-card" data-status={m.status || "pending"}>
      <div className="section-head">
        {admin && (
          <DeskThumb
            kind="map"
            src={m.has_cover ? `/api/atlas/files/${m.id}?type=cover` : null}
            alt={t(`${m.title} 的投稿封面`)}
          />
        )}
        <div className="adm-card-id">
          <p className="eyebrow">
            {/* Sur-titre en flex space-between : tout le libellé + badge 0034
                dans un même élément, pour rester côte à côte. */}
            <span>
              <T text={m.category} /> /{" "}
              {m.game_version.trim() && (
                <>
                  <T text={m.game_version} /> /{" "}
                </>
              )}
              <T text={m.players} /> <T text={"人"} />
              {m.team_format && <TeamFormatBadge format={m.team_format} />}
            </span>
          </p>
          <h2>
            <T text={m.title} />
          </h2>
          <p className="meta muted adm-card-who">
            <T text={m.author} /> ·{" "}
            <T
              text={new Date(m.created_at).toLocaleDateString(locale !== "zh" ? "en-GB" : "zh-CN", {
                timeZone: "UTC",
              })}
            />
          </p>
        </div>
        <div className="adm-card-side">
          <Status value={m.status || "pending"} />
          {/* 0024 — création approuvée rendue privée par son auteur. */}
          {m.status === "approved" && m.visibility === "private" && (
            <span className="adm-status" data-status="private">
              <Tk k="creations.visibility.private" />
            </span>
          )}
          {admin && (
            <div className="adm-card-quick">
              {reviewOnly ? (
                m.has_file && (
                  <a href={`/api/atlas/files/${m.id}`} className="button primary">
                    <Tk k="admin.desk.players.downloadForReview" />
                  </a>
                )
              ) : (
                <Link href={`/maps/${m.id}/edit`} className="button primary">
                  <T text={"编辑资料与文件"} />
                </Link>
              )}
              {m.status === "approved" && (
                <Link href={`/maps/${m.id}`} className="button">
                  <T text={"查看发布页面"} /> <ExternalLink size={16} />
                </Link>
              )}
              {/* 0026 — « À la une » : cartes publiques seulement (le
                  retrait reste possible si la carte a été repassée privée). */}
              {onFeatured &&
                m.status === "approved" &&
                (m.visibility !== "private" || featuredRank !== null) && (
                  <FeaturedControl
                    itemType="map"
                    id={m.id}
                    rank={featuredRank}
                    onRanks={onFeatured}
                  />
                )}
            </div>
          )}
        </div>
      </div>
      <p>
        <T text={m.summary} />
      </p>
      <details className="submission-details">
        <summary>
          <T text={"查看地图说明、Mod 与文件"} />
        </summary>
        {m.has_cover && (
          <img
            className="submission-cover"
            alt={t(`${m.title} 的投稿封面`)}
            src={`/api/atlas/files/${m.id}?type=cover`}
            loading="lazy"
          />
        )}
        <h3>
          <T text={"玩法与使用说明"} />
        </h3>
        <p className="preserve-text">
          <T text={m.description} />
        </p>
        <h3>
          <T text={"Mod 配置"} />
        </h3>
        <MapModsList text={m.mods} empty="作者未填写额外 Mod" />
        {m.map_code && (
          <p>
            <T text={"分享码："} />
            <code>
              <T text={m.map_code} />
            </code>
            {/* SB5-c/D6 — avertissements modérateur, jamais blocage. */}
            {m.code_implausible && (
              <small className="code-warning" role="status">
                <T text={"⚠ 分享码格式不像游戏导出的 map-XXXXXXXX，请核对。"} />
              </small>
            )}
            {m.code_duplicate && (
              <small className="code-warning" role="status">
                <T text={"⚠ 该分享码已用于另一张已发布地图（可能是变体，请人工判断）。"} />
              </small>
            )}
          </p>
        )}
        {m.has_file ? (
          <div className="file-row">
            <Download size={20} />
            <span>
              <T text={m.file_name} />
              <small>
                <T text={(m.file_size / 1024 / 1024).toFixed(2)} /> <T text="MB · ZIP" />
              </small>
            </span>
            <a className="button" href={`/api/atlas/files/${m.id}`}>
              <T text={"下载检查"} />
            </a>
          </div>
        ) : (
          <p className="caption">
            <T text={"该投稿仅含分享码，未上传 ZIP 包。"} />
          </p>
        )}
        {m.has_file && (
          <p className="checksum">
            <T text="SHA-256:" /> <T text={m.sha256} />
          </p>
        )}
      </details>
      {m.feedback && (
        <div className="review-feedback">
          <strong>
            <T text={"管理员意见"} />
          </strong>
          <p className="preserve-text">
            <T text={m.feedback} />
          </p>
        </div>
      )}
      {!admin && m.status === "approved" && (
        <Link href={`/maps/${m.id}`} className="text-link">
          <T text={"查看发布页面"} /> <ExternalLink size={16} />
        </Link>
      )}
      {!admin && (
        <div className="review-buttons">
          <Link href={`/maps/${m.id}/edit`} className="button primary">
            <T text={"编辑资料与文件"} />
          </Link>
        </div>
      )}
      {admin && (
        <div className="review-controls">
          <h3>
            <ShieldCheck size={18} /> <T text={"人工审核记录"} />
          </h3>
          <div className="checklist">
            {checklist.map(([key, label]) => (
              <label className="check-line" key={key}>
                <Checkbox
                  checked={checks.includes(key)}
                  onCheckedChange={(v) =>
                    setChecks((a) => (v === true ? [...a, key] : a.filter((x) => x !== key)))
                  }
                />
                <T text={label} />
              </label>
            ))}
          </div>
          <label>
            <T text={"审核意见（必填，至少 5 字）"} />
            <Textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              minLength={5}
              maxLength={2000}
              placeholder={t("记录测试版本、检查结果，或具体修改要求。")}
            />
          </label>
          <p
            id={hintId}
            className={`review-hint${publishReady ? " ready" : ""}`}
            role="status"
            aria-live="polite"
            data-ready={publishReady ? "true" : "false"}
          >
            {publishReady ? (
              <T text={"检查项与审核意见已齐全，可以发布。"} />
            ) : (
              <>
                <T text={"发布前还需："} />{" "}
                <span data-hint="checks" data-done={checksDone ? "true" : "false"}>
                  <T text={`检查项 ${checks.length}/${checklist.length}`} />
                </span>
                {" · "}
                <span data-hint="feedback" data-done={feedbackDone ? "true" : "false"}>
                  {feedbackDone ? (
                    <T text={"审核意见已填写"} />
                  ) : (
                    <T text={`审核意见待填写（至少 5 字，当前 ${feedbackLength} 字）`} />
                  )}
                </span>
              </>
            )}
          </p>
          <div className="review-buttons">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  className="button primary"
                  disabled={busy || !publishReady}
                  aria-describedby={hintId}
                >
                  <T text={"审核通过并发布"} />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogTitle>
                  <T text={"发布「"} />
                  <T text={m.title} />
                  <T text={"」？"} />
                </AlertDialogTitle>
                <AlertDialogDescription>
                  <T
                    text={
                      "确认已完成全部人工检查。地图说明、公开作者名、封面与 ZIP 包将对有权访问本站的玩家开放。"
                    }
                  />
                </AlertDialogDescription>
                <AlertDialogFooter>
                  <AlertDialogCancel>
                    <T text={"再检查一下"} />
                  </AlertDialogCancel>
                  <AlertDialogAction onClick={() => act("approved")}>
                    <T text={"确认发布"} />
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button
              variant="outline"
              className="adm-act-warn"
              disabled={busy || feedback.trim().length < 5}
              onClick={() => act("rejected")}
            >
              <T text={m.status === "approved" ? "下架并退回修改" : "退回修改"} />
            </Button>
          </div>
        </div>
      )}
      {!admin && m.status !== "withdrawn" && (
        <div className="review-buttons">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={busy}>
                <T text={"撤回稿件"} />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogTitle>
                <T text={"撤回「"} />
                <T text={m.title} />
                <T text={"」？"} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                <T
                  text={
                    "稿件将停止公开展示和下载，保留原文件与审核记录。若要恢复，编辑保存后重新提交审核。"
                  }
                />
              </AlertDialogDescription>
              <AlertDialogFooter>
                <AlertDialogCancel>
                  <T text={"取消"} />
                </AlertDialogCancel>
                <AlertDialogAction onClick={() => act("withdrawn")}>
                  <T text={"确认撤回"} />
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
      {/*
        SB4 — suppression définitive : visible pour l'auteur ET pour l'admin
        (même capacité de modération que la file /admin). Le serveur revérifie
        la propriété de toute façon (tiers → 403).
      */}
      {!reviewOnly && (
        <div className="review-buttons adm-danger">
          <DeleteCreation
            kind="map"
            id={m.id}
            title={m.title}
            revision={m.revision ?? 0}
            onDone={refresh}
          />
        </div>
      )}
      {busy && (
        <p role="status">
          <T text={"正在保存…"} />
        </p>
      )}
      {error && (
        <p role="alert" className="notice error">
          <T text={error} />
        </p>
      )}
    </article>
  );
}

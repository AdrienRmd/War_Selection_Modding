"use client";
/** File de modération des candidatures « créateur » (mission 07/11) —
 *  patron des soumissions replays : chaque candidature en attente est
 *  présentée avec la photo, la bio, les réseaux, le compte demandeur et
 *  les revendications de cartes/mods (avec leur auteur réel, pour repérer
 *  une revendication douteuse). Actions admin : publier / rejeter (+note) /
 *  retirer ; décocher une revendication AVANT publication la retire
 *  (itemIds remplace la sélection). Les profils publiés restent listés
 *  dans le gestionnaire de bannière existant (creators-manager).
 *  m12-ui (17/12/2026) : historique des candidatures traitées rendu en
 *  liste (statut, date de traitement, note de rejet) au lieu d'un compteur
 *  replié ; libellés de l'historique via le catalogue admin.desk.history. */
import { useEffect, useState } from "react";
import { useBilingual, useI18n } from "@/components/i18n";
import SiteLink from "@/components/site-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, X, LogOut } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { DeskEmpty, DeskThumb } from "@/components/admin/desk";
import { FeaturedControl, type FeaturedRanks } from "@/components/featured-control";

interface ApplicationView {
  id: string;
  name: string;
  bio: string;
  has_photo: boolean;
  status: string;
  createdAt: string;
  moderatedAt: string | null;
  note: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  links: Array<{ platform: string; url: string }>;
  items: Array<{ kind: "map" | "mod"; id: string; title: string | null; ownerName: string | null }>;
  /** 0022 — rang « À la une » (null = hors bloc). */
  featuredRank?: number | null;
}

const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  "youtube-gaming": "YouTube Gaming",
  twitch: "Twitch",
  discord: "Discord",
  x: "X",
  tiktok: "TikTok",
  instagram: "Instagram",
};

const STATUS_KEYS: Record<string, { zh: string; en: string }> = {
  pending: { zh: "等待审核", en: "Pending" },
  published: { zh: "已公开", en: "Published" },
  rejected: { zh: "已拒绝", en: "Rejected" },
  withdrawn: { zh: "已撤回", en: "Withdrawn" },
};

type HistoryStatus = "published" | "rejected" | "withdrawn";
const HISTORY_STATUSES: HistoryStatus[] = ["published", "rejected", "withdrawn"];

/** Date courte de traitement (UTC, comme la page auteur). */
function formatDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CreatorsModeration() {
  const l = useBilingual();
  const tk = useT();
  const { locale } = useI18n();
  const [items, setItems] = useState<ApplicationView[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [kept, setKept] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);

  useEffect(() => {
    fetch("/api/creators/applications?scope=admin")
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: ApplicationView[] }>) : { items: [] }))
      .then((d) => setItems(d.items ?? []))
      .catch(() => setItems([]));
  }, []);

  async function moderate(id: string, action: "publish" | "reject" | "withdraw") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setOk(false);
    try {
      const body: Record<string, unknown> = { id, action };
      const note = (notes[id] ?? "").trim();
      if (note) body.note = note;
      if (action === "publish" && kept[id]) body.itemIds = [...kept[id]!];
      const r = await fetch("/api/creators/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = (await r.json()) as { error?: string; item?: ApplicationView };
      if (!r.ok) throw new Error(d.error || l("操作未完成", "Action failed"));
      setItems((prev) => (prev ?? []).map((x) => (x.id === id ? { ...x, ...d.item, ownerName: x.ownerName, ownerEmail: x.ownerEmail } : x)));
      setOk(true);
      setMessage(
        action === "publish"
          ? l("创作者档案已公开。", "Creator profile published.")
          : action === "reject"
            ? l("申请已拒绝。", "Application rejected.")
            : l("创作者档案已撤回。", "Creator profile withdrawn."),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : l("操作未完成", "Action failed"));
    } finally {
      setBusy(false);
    }
  }

  // 0022 — rangs « À la une » renvoyés par l'API (bloc entier).
  function applyRanks(ranks: FeaturedRanks) {
    setItems((prev) =>
      (prev ?? []).map((x) => ({ ...x, featuredRank: ranks.get(x.id) ?? null })),
    );
  }

  if (items === null)
    return (
      <p role="status" className="notice">
        {l("正在读取创作者申请…", "Loading creator applications…")}
      </p>
    );

  const pending = items.filter((x) => x.status === "pending");
  // Historique : le plus récemment traité d'abord (repli : date de dépôt).
  const rest = items
    .filter((x) => x.status !== "pending")
    .sort((a, b) => (b.moderatedAt ?? b.createdAt).localeCompare(a.moderatedAt ?? a.createdAt));

  return (
    /* Présentation /admin (09/12/2026) : titre porté par DeskSection ;
       cartes uniformes (photo cadrée, identité, actions à droite). */
    <section className="creators-moderation adm-queue">
      <div className="adm-toolbar">
        <span className="adm-count-chip" data-count={pending.length}>
          {tk("admin.desk.pending", { n: pending.length })}
        </span>
      </div>
      {pending.length === 0 ? (
        <DeskEmpty kind="creator" title={tk("admin.desk.empty.creators")} />
      ) : (
        <ul className="creators-queue">
          {pending.map((app) => {
            const keptSet = kept[app.id] ?? new Set(app.items.map((i) => i.id));
            return (
              <li key={app.id} className="creators-queue-item panel adm-card" data-status={app.status}>
                <div className="creators-queue-head section-head">
                  <DeskThumb
                    kind="creator"
                    shape="square"
                    src={app.has_photo ? `/api/creators/${app.id}` : null}
                    label={app.name.slice(0, 2).toUpperCase()}
                  />
                  <div className="adm-card-id">
                    <h3 className="adm-card-title">{app.name}</h3>
                    <p className="label-text adm-card-who">
                      {l("申请人：", "Applicant: ")}
                      {app.ownerName ?? "?"}
                      {app.ownerEmail ? ` (${app.ownerEmail})` : ""}
                    </p>
                    <p className="adm-card-meta">
                      <time dateTime={app.createdAt}>
                        {tk("admin.desk.history.submittedOn", { date: formatDate(app.createdAt, locale) })}
                      </time>
                    </p>
                  </div>
                  <div className="adm-card-side">
                    <span className="adm-status" data-status={app.status}>
                      {l(STATUS_KEYS[app.status]?.zh ?? app.status, STATUS_KEYS[app.status]?.en ?? app.status)}
                    </span>
                  </div>
                </div>
                {app.bio ? <p className="creators-queue-bio">{app.bio}</p> : null}
                {app.links.length ? (
                  <ul className="creators-links">
                    {app.links.map((link) => (
                      <li key={link.platform}>
                        <a className="creators-link-chip" href={link.url} target="_blank" rel="noopener noreferrer nofollow">
                          {PLATFORM_LABELS[link.platform] ?? link.platform}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {app.items.length ? (
                  <div className="creators-queue-claims">
                    <span className="label-text">{l("关联内容（取消勾选即从档案移除）：", "Associated content (uncheck to exclude):")}</span>
                    <ul>
                      {app.items.map((item) => (
                        <li key={`${item.kind}-${item.id}`}>
                          <label>
                            <input
                              type="checkbox"
                              checked={keptSet.has(item.id)}
                              onChange={() => {
                                const next = new Set(kept[app.id] ?? app.items.map((i) => i.id));
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                setKept((prev) => ({ ...prev, [app.id]: next }));
                              }}
                            />
                            <span>
                              {item.kind === "map" ? l("地图", "Map") : l("Mod", "Mod")} · {item.title ?? item.id}
                              {item.ownerName ? <small className="label-text"> — {item.ownerName}</small> : null}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="creators-queue-actions">
                  <Input
                    placeholder={l("审核备注（可选）", "Moderation note (optional)")}
                    value={notes[app.id] ?? ""}
                    maxLength={300}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [app.id]: e.target.value }))}
                    aria-label={l("审核备注", "Moderation note")}
                  />
                  <Button type="button" disabled={busy} onClick={() => moderate(app.id, "publish")}>
                    <Check size={15} aria-hidden="true" /> {l("公开档案", "Publish")}
                  </Button>
                  <Button type="button" variant="outline" className="adm-act-warn" disabled={busy} onClick={() => moderate(app.id, "reject")}>
                    <X size={15} aria-hidden="true" /> {l("拒绝", "Reject")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {rest.length ? (
        /* m12-ui (17/12/2026) : l'historique n'est plus un simple compteur
           replié mais une LISTE lisible — statut (puce libellée), date de
           traitement (moderatedAt, repli date de dépôt), note de rejet,
           puis actions (profil, À la une, retrait) pour les publiées. */
        <section className="creators-history" aria-labelledby="creators-history-title">
          <header className="creators-history-head">
            <h3 id="creators-history-title" className="creators-history-title">
              {tk("admin.desk.history.title")}
            </h3>
            <span className="creators-history-count">
              {tk("admin.desk.history.count", { n: rest.length })}
            </span>
          </header>
          <ol className="creators-history-list" aria-label={tk("admin.desk.history.listLabel")}>
            {rest.map((app) => {
              const status = HISTORY_STATUSES.includes(app.status as HistoryStatus)
                ? (app.status as HistoryStatus)
                : null;
              const processed = app.moderatedAt ?? null;
              return (
                <li key={app.id} className="creators-history-item" data-status={app.status}>
                  <DeskThumb
                    kind="creator"
                    shape="square"
                    src={app.has_photo ? `/api/creators/${app.id}` : null}
                    label={app.name.slice(0, 2).toUpperCase()}
                  />
                  <div className="creators-history-id">
                    <p className="creators-history-name">{app.name}</p>
                    <p className="creators-history-meta">
                      {processed ? (
                        <time dateTime={processed}>
                          {tk("admin.desk.history.processedOn", { date: formatDate(processed, locale) })}
                        </time>
                      ) : (
                        <time dateTime={app.createdAt}>
                          {tk("admin.desk.history.submittedOn", { date: formatDate(app.createdAt, locale) })}
                        </time>
                      )}
                      {app.ownerName ? <span> · {app.ownerName}</span> : null}
                    </p>
                  </div>
                  <span className="adm-status creators-history-status" data-status={app.status}>
                    {status ? tk(`admin.desk.history.status.${status}`) : app.status}
                  </span>
                  {app.status === "rejected" ? (
                    <div className="creators-history-note" data-empty={app.note ? undefined : ""}>
                      <strong>{tk("admin.desk.history.note")}</strong>
                      <p className="preserve-text">{app.note || tk("admin.desk.history.noNote")}</p>
                    </div>
                  ) : app.note ? (
                    <div className="creators-history-note">
                      <p className="preserve-text">{app.note}</p>
                    </div>
                  ) : null}
                  {app.status !== "withdrawn" ? (
                    <div className="creators-history-actions">
                      {app.status === "published" ? (
                        <>
                          <SiteLink className="name-link" href={`/createurs/${app.id}`}>
                            {tk("admin.desk.history.viewProfile")}
                          </SiteLink>
                          <FeaturedControl id={app.id} rank={app.featuredRank ?? null} onRanks={applyRanks} />
                        </>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        className="adm-act-warn"
                        disabled={busy}
                        onClick={() => moderate(app.id, "withdraw")}
                      >
                        <LogOut size={14} aria-hidden="true" /> {tk("admin.desk.history.withdraw")}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
      {message ? (
        <p role={ok ? "status" : "alert"} className={ok ? "notice success" : "notice error"}>
          {message}
        </p>
      ) : null}
    </section>
  );
}

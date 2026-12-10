"use client";
/** Modération du feedback visiteur (0027) — file admin du desk : liste
 *  (en attente d'abord, puis récentes), lecture du texte + captures,
 *  réponse visible par le visiteur sur /feedback/<id>, marquage lu,
 *  suppression hard (D1 + R2, confirmation en 2 temps). Patron
 *  map-captures-moderation : liste rafraîchie après chaque action. */
import { useCallback, useEffect, useState } from "react";
import { CheckCheck, Loader2, RefreshCw, Send, Trash2 } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { Button } from "@/components/ui/button";
import { DeskEmpty } from "@/components/admin/desk";
import type { CatalogKey } from "@/lib/i18n/catalog";

interface FeedbackView {
  id: string;
  createdAt: string;
  authorName: string;
  kind: string;
  body: string;
  locale: string;
  imageCount: number;
  status: string;
  adminReply: string | null;
  adminRepliedAt: string | null;
}

export function FeedbackModeration() {
  const t = useT();
  const [items, setItems] = useState<FeedbackView[] | null>(null);
  const [error, setError] = useState("");
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/feedback/queue");
      const d = (await r.json()) as { items?: FeedbackView[]; error?: string };
      if (!r.ok) throw Error(d.error);
      setItems(d.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "unavailable");
      setItems([]);
    }
  }, []);

  useEffect(() => {
    // Récupération initiale inline (pattern replay-moderation) : le setState
    // vit dans la promesse, jamais dans le corps synchrone de l'effet.
    let cancelled = false;
    fetch("/api/feedback/queue")
      .then((r): Promise<{ items?: FeedbackView[]; error?: string }> => r.json())
      .then((d) => {
        if (!cancelled) setItems(d.items ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setError("unavailable");
          setItems([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function act(id: string, tag: string, run: () => Promise<Response>) {
    if (busy[id]) return;
    setBusy((b) => ({ ...b, [id]: tag }));
    setNotice("");
    try {
      const r = await run();
      if (!r.ok) {
        const d = (await r.json()) as { error?: string };
        throw Error(d.error || String(r.status));
      }
      if (tag === "reply") {
        setReplyDraft((d) => ({ ...d, [id]: "" }));
        setNotice(t("feedback.admin.replySent"));
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("feedback.admin.error"));
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[id];
        return next;
      });
    }
  }

  // En attente d'abord, puis récentes (la file API est déjà tri par date).
  const sorted = (items ?? [])
    .slice()
    .sort((a, b) => Number(b.status === "new") - Number(a.status === "new"));
  const pendingCount = sorted.filter((f) => f.status === "new").length;

  return (
    <section className="feedback-moderation adm-queue" aria-label={t("feedback.admin.queueLabel")}>
      <div className="adm-toolbar">
        <span className="adm-count-chip" data-count={pendingCount}>
          {t("admin.desk.pending", { n: pendingCount })}
        </span>
        <Button size="sm" variant="ghost" onClick={() => void refresh()}>
          <RefreshCw size={14} />
          {t("feedback.admin.refresh")}
        </Button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {items === null ? (
        <p className="caption" role="status">
          {t("feedback.admin.loading")}
        </p>
      ) : sorted.length === 0 ? (
        <DeskEmpty kind="feedback" title={t("admin.desk.empty.feedback")} />
      ) : (
        <ul className="feedback-moderation-list adm-grid">
          {sorted.map((f) => (
            <li key={f.id} className="feedback-moderation-item" data-status={f.status}>
              <div className="feedback-moderation-head">
                <span className="feedback-moderation-name">{f.authorName}</span>
                <span className="feedback-status" data-status={f.status}>
                  {t(`feedback.status.${f.status}` as CatalogKey)}
                </span>
                <span>{t(`feedback.kind.${f.kind}` as CatalogKey)}</span>
                <span className="muted">
                  {new Date(f.createdAt).toISOString().slice(0, 16).replace("T", " ")} · {f.locale} ·{" "}
                  {t("feedback.admin.imagesCount", { n: f.imageCount })} · <code>{f.id}</code>
                </span>
              </div>
              <p className="feedback-moderation-body">{f.body}</p>
              {f.imageCount > 0 && (
                <ul className="feedback-moderation-thumbs">
                  {Array.from({ length: f.imageCount }, (_, i) => i + 1).map((n) => (
                    <li key={n}>
                      <a
                        href={`/api/feedback/${f.id}/image/${n}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("feedback.detail.openImage")}
                      >
                        <img src={`/api/feedback/${f.id}/image/${n}`} alt="" loading="lazy" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {f.adminReply && (
                <p className="feedback-moderation-body feedback-reply-quote">
                  <strong>{t("feedback.admin.currentReply")}:</strong> {f.adminReply}
                </p>
              )}
              <div className="feedback-reply-form">
                <label className="ds-sr-only" htmlFor={`reply-${f.id}`}>
                  {t("feedback.admin.replySectionTitle")}
                </label>
                <textarea
                  id={`reply-${f.id}`}
                  value={replyDraft[f.id] ?? ""}
                  onChange={(e) => setReplyDraft((d) => ({ ...d, [f.id]: e.target.value }))}
                  placeholder={t("feedback.admin.replyPlaceholder")}
                  maxLength={5000}
                />
                <div className="feedback-reply-actions">
                  <Button
                    size="sm"
                    className="button"
                    disabled={!!busy[f.id] || !(replyDraft[f.id] ?? "").trim()}
                    onClick={() =>
                      void act(f.id, "reply", () =>
                        fetch(`/api/feedback/${f.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ reply: replyDraft[f.id] ?? "" }),
                        }),
                      )
                    }
                  >
                    {busy[f.id] === "reply" ? <Loader2 size={14} className="feedback-spin" /> : <Send size={14} />}{" "}
                    {busy[f.id] === "reply" ? t("feedback.admin.sending") : t("feedback.admin.send")}
                  </Button>
                  {f.status === "new" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!busy[f.id]}
                      onClick={() =>
                        void act(f.id, "read", () =>
                          fetch(`/api/feedback/${f.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "read" }),
                          }),
                        )
                      }
                    >
                      <CheckCheck size={14} /> {t("feedback.admin.markRead")}
                    </Button>
                  )}
                  {confirmDelete === f.id ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="adm-act-warn"
                      disabled={!!busy[f.id]}
                      onClick={() => {
                        setConfirmDelete(null);
                        void act(f.id, "delete", () => fetch(`/api/feedback/${f.id}`, { method: "DELETE" }));
                      }}
                    >
                      <Trash2 size={14} /> {t("feedback.admin.confirmDelete")}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="adm-act-warn"
                      disabled={!!busy[f.id]}
                      onClick={() => setConfirmDelete(f.id)}
                    >
                      <Trash2 size={14} /> {t("feedback.admin.delete")}
                    </Button>
                  )}
                  <span className="feedback-reply-hint">{t("feedback.admin.trackHint", { id: f.id })}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

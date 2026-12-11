"use client";
/** Annonces du site (0029) — onglet du desk /admin : liste (brouillons
 *  compris), création, édition, publier/dépublier, suppression (confirmation
 *  en 2 temps). Patron feedback-moderation : liste rafraîchie après chaque
 *  action, garde admin revérifiée par /api/announcements. Le texte est
 *  affiché comme TEXTE (React échappe ; aucun HTML interprété). */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Button } from "@/components/ui/button";
import { DeskEmpty } from "@/components/admin/desk";
import { LOCALE_TAG } from "@/components/home/format";
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_LEVELS,
  type AnnouncementLevel,
  type AnnouncementView,
} from "@/lib/announcements";

interface Draft {
  title: string;
  body: string;
  level: AnnouncementLevel;
  published: boolean;
}
const EMPTY: Draft = { title: "", body: "", level: "info", published: false };

async function call(url: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(url, init);
  const d = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw Error(d.error || String(r.status));
  return d;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function AnnouncementsAdmin() {
  const t = useT();
  const { locale } = useI18n();
  const [items, setItems] = useState<AnnouncementView[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  /** null = création ; sinon ID de l'annonce en cours d'édition. */
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const fmt = new Intl.DateTimeFormat(LOCALE_TAG[locale], { dateStyle: "medium", timeStyle: "short" });

  const refresh = useCallback(async () => {
    try {
      const d = (await call("/api/announcements")) as { items?: AnnouncementView[] };
      setItems(d.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("announcements.admin.error"));
      setItems([]);
    }
  }, [t]);

  useEffect(() => {
    // Récupération initiale inline (pattern feedback-moderation) : setState
    // dans la promesse uniquement.
    let cancelled = false;
    fetch("/api/announcements")
      .then((r): Promise<{ items?: AnnouncementView[]; error?: string }> => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) setError(d.error);
        setItems(d.items ?? []);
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

  async function act(tag: string, run: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(tag);
    setError("");
    setNotice("");
    try {
      await run();
      setNotice(done);
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("announcements.admin.error"));
      return false;
    } finally {
      setBusy(null);
    }
  }

  function resetForm() {
    setEditing(null);
    setDraft(EMPTY);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = editing
      ? await act("form", () => call(`/api/announcements/${editing}`, jsonInit("PATCH", draft)), t("announcements.admin.saved"))
      : await act("form", () => call("/api/announcements", jsonInit("POST", draft)), t("announcements.admin.created"));
    if (ok) resetForm();
  }

  function startEdit(a: AnnouncementView) {
    setEditing(a.id);
    setDraft({ title: a.title, body: a.body, level: a.level, published: a.published });
    setConfirmDelete(null);
    document.getElementById("ann-form")?.scrollIntoView({ block: "nearest" });
  }

  const publishedCount = (items ?? []).filter((a) => a.published).length;
  const canSubmit = draft.title.trim() !== "" && draft.body.trim() !== "" && !busy;

  return (
    <section className="ann-admin adm-queue" aria-label={t("announcements.admin.listLabel")}>
      <div className="adm-toolbar">
        <span className="adm-count-chip" data-count={publishedCount}>
          {t("announcements.admin.publishedCount", { n: publishedCount })}
        </span>
        <Button size="sm" variant="ghost" onClick={() => void refresh()}>
          <RefreshCw size={14} />
          {t("announcements.admin.refresh")}
        </Button>
      </div>
      <p className="ann-admin-intro">{t("announcements.admin.intro")}</p>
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

      <form id="ann-form" className="ann-form" onSubmit={(e) => void submit(e)}>
        <h3 className="ann-form-title">
          {editing ? t("announcements.admin.editTitle") : t("announcements.admin.newTitle")}
        </h3>
        <label className="ann-field">
          <span>{t("announcements.admin.titleLabel")}</span>
          <input
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder={t("announcements.admin.titlePlaceholder")}
            maxLength={ANNOUNCEMENT_TITLE_MAX}
            required
          />
        </label>
        <label className="ann-field">
          <span>{t("announcements.admin.bodyLabel")}</span>
          <textarea
            value={draft.body}
            onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
            placeholder={t("announcements.admin.bodyPlaceholder")}
            maxLength={ANNOUNCEMENT_BODY_MAX}
            rows={5}
            required
          />
        </label>
        <div className="ann-form-row">
          <label className="ann-field ann-field--inline">
            <span>{t("announcements.admin.levelLabel")}</span>
            <select
              value={draft.level}
              onChange={(e) => setDraft((d) => ({ ...d, level: e.target.value as AnnouncementLevel }))}
            >
              {ANNOUNCEMENT_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {t(`announcements.levels.${l}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="ann-check">
            <input
              type="checkbox"
              checked={draft.published}
              onChange={(e) => setDraft((d) => ({ ...d, published: e.target.checked }))}
            />
            {t("announcements.admin.publishNow")}
          </label>
        </div>
        <div className="ann-actions">
          <Button type="submit" size="sm" className="button" disabled={!canSubmit}>
            {busy === "form" ? <Loader2 size={14} className="feedback-spin" /> : editing ? <Pencil size={14} /> : <Plus size={14} />}{" "}
            {editing ? t("announcements.admin.save") : t("announcements.admin.create")}
          </Button>
          {editing && (
            <Button type="button" size="sm" variant="ghost" onClick={resetForm}>
              <X size={14} /> {t("announcements.admin.cancel")}
            </Button>
          )}
        </div>
      </form>

      {items === null ? (
        <p className="caption" role="status">
          {t("announcements.admin.loading")}
        </p>
      ) : items.length === 0 ? (
        <DeskEmpty kind="feedback" title={t("admin.desk.empty.announcements")} />
      ) : (
        <ul className="ann-list">
          {items.map((a) => (
            <li key={a.id} className="ann-item" data-published={a.published} data-editing={editing === a.id || undefined}>
              <div className="ann-item-head">
                <span className="ann-level" data-level={a.level}>
                  {t(`announcements.levels.${a.level}`)}
                </span>
                <span className="ann-status" data-published={a.published}>
                  {a.published ? t("announcements.admin.statusPublished") : t("announcements.admin.statusDraft")}
                </span>
                <span className="muted">
                  {t("announcements.admin.updatedOn", { date: fmt.format(new Date(a.updatedAt)) })}
                </span>
              </div>
              <strong className="ann-item-title">{a.title}</strong>
              <p className="ann-item-body">{a.body}</p>
              <div className="ann-actions">
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => startEdit(a)}>
                  <Pencil size={14} /> {t("announcements.admin.edit")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    void act(
                      a.id,
                      () => call(`/api/announcements/${a.id}`, jsonInit("PATCH", { published: !a.published })),
                      t("announcements.admin.saved"),
                    )
                  }
                >
                  {a.published ? <EyeOff size={14} /> : <Eye size={14} />}{" "}
                  {a.published ? t("announcements.admin.unpublish") : t("announcements.admin.publish")}
                </Button>
                {confirmDelete === a.id ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="adm-act-warn"
                    disabled={!!busy}
                    onClick={() => {
                      setConfirmDelete(null);
                      if (editing === a.id) resetForm();
                      void act(
                        a.id,
                        () => call(`/api/announcements/${a.id}`, { method: "DELETE" }),
                        t("announcements.admin.deleted"),
                      );
                    }}
                  >
                    <Trash2 size={14} /> {t("announcements.admin.confirmDelete")}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="adm-act-warn"
                    disabled={!!busy}
                    onClick={() => setConfirmDelete(a.id)}
                  >
                    <Trash2 size={14} /> {t("announcements.admin.delete")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

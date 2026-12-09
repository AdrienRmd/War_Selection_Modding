"use client";
/** Modération des captures en jeu (finitions 01/11, chantier 7) — file admin
 *  (pending d'abord), publier / refuser, aperçu réel de l'image. Même esprit
 *  que replay-moderation : liste rafraîchie après chaque action. */
import { useCallback, useEffect, useState } from "react";
import { useBilingual } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { DeskEmpty, DeskThumb } from "@/components/admin/desk";

interface MapCaptureView {
  id: string;
  mapId: string;
  caption: string | null;
  status: string;
  createdAt: string;
}

const STATUS_LABELS: Record<string, { zh: string; en: string }> = {
  pending: { zh: "待审核", en: "Pending" },
  published: { zh: "已公开", en: "Published" },
  rejected: { zh: "已拒绝", en: "Rejected" },
  withdrawn: { zh: "已撤回", en: "Withdrawn" },
};

export function MapCapturesModeration() {
  const l = useBilingual();
  const tk = useT();
  const [items, setItems] = useState<MapCaptureView[] | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/map-captures/queue");
      const d = (await r.json()) as { items?: MapCaptureView[]; error?: string };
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
    fetch("/api/map-captures/queue")
      .then((r): Promise<{ items?: MapCaptureView[]; error?: string }> => r.json())
      .then((d) => {
        if (!cancelled) setItems(d.items ?? []);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "unavailable");
          setItems([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function moderate(id: string, status: "published" | "rejected") {
    try {
      const r = await fetch(`/api/map-captures/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!r.ok) {
        const d = (await r.json()) as { error?: string };
        throw Error(d.error);
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "unavailable");
    }
  }

  const pendingFirst = (items ?? []).slice().sort(
    (a, b) => Number(b.status === "pending") - Number(a.status === "pending"),
  );

  const pendingCount = pendingFirst.filter((c) => c.status === "pending").length;

  /* Présentation /admin (09/12/2026) : le titre vient de l'en-tête de
     section (DeskSection) ; ici, compteur + rafraîchir, puis cartes
     uniformes (miniature 16:9 cadrée, méta, actions à droite). */
  return (
    <section className="captures-moderation adm-queue" aria-label={l("截图审核", "Capture moderation")}>
      <div className="adm-toolbar">
        <span className="adm-count-chip" data-count={pendingCount}>
          {tk("admin.desk.pending", { n: pendingCount })}
        </span>
        <Button size="sm" variant="ghost" onClick={() => void refresh()}>
          <RefreshCw size={14} />
          {l("刷新", "Refresh")}
        </Button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {items === null ? (
        <p className="caption" role="status">
          {l("正在读取审核队列…", "Loading the moderation queue…")}
        </p>
      ) : pendingFirst.length === 0 ? (
        <DeskEmpty kind="map" title={tk("admin.desk.empty.captures")} />
      ) : (
        <ul className="captures-moderation-list adm-grid">
          {pendingFirst.map((c) => (
            <li key={c.id} className="adm-card adm-card--tile" data-status={c.status}>
              <DeskThumb
                kind="map"
                src={`/api/map-captures/file/${c.id}`}
                alt={c.caption || c.mapId}
                href={`/api/map-captures/file/${c.id}`}
              />
              <div className="captures-moderation-meta adm-card-id">
                <span className="adm-card-eyebrow">
                  {l("地图", "Map")}: <code>{c.mapId}</code>
                </span>
                {c.caption ? <span className="adm-card-text">{c.caption}</span> : null}
                <span className="muted adm-card-meta">
                  {new Date(c.createdAt).toISOString().slice(0, 16).replace("T", " ")} ·{" "}
                  <span className="adm-status" data-status={c.status}>
                    {STATUS_LABELS[c.status] ? l(STATUS_LABELS[c.status].zh, STATUS_LABELS[c.status].en) : c.status}
                  </span>
                </span>
              </div>
              {c.status === "pending" ? (
                <span className="captures-moderation-actions adm-card-actions">
                  <Button size="sm" className="button" onClick={() => moderate(c.id, "published")}>
                    <CheckCircle2 size={14} /> {l("公开", "Publish")}
                  </Button>
                  <Button size="sm" variant="outline" className="adm-act-warn" onClick={() => moderate(c.id, "rejected")}>
                    <XCircle size={14} /> {l("拒绝", "Reject")}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

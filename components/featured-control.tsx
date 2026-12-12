"use client";
/** Contrôle admin « À la une » de /createurs (migration 0022) — utilisé par
 *  la file de modération (profils publiés issus de candidatures) ET par le
 *  gestionnaire de bannière (lignes historiques user_id NULL). PATCH
 *  /api/creators/featured ; la réponse porte les rangs à jour de TOUT le
 *  bloc, que le parent réapplique à sa liste (onRanks).
 *  0026 — réutilisé pour les cartes et mods du desk admin : `itemType`
 *  bascule sur PATCH /api/featured-items { type, id, action }. */
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Star, StarOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/i18n-catalog";
import type { FeaturedAction } from "@/lib/creators-server";

export type FeaturedRanks = Map<string, number>;

/** Rangs « À la une » d'un type (desk admin, 0026) : un GET au montage,
 *  puis resynchronisés par chaque réponse PATCH (onRanks = setRanks). */
export function useFeaturedItemRanks(
  itemType: "map" | "mod",
  enabled: boolean,
): [FeaturedRanks, (ranks: FeaturedRanks) => void] {
  const [ranks, setRanks] = useState<FeaturedRanks>(() => new Map());
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    fetch(`/api/featured-items?type=${itemType}`, { signal: c.signal })
      .then(
        (r) =>
          (r.ok ? r.json() : null) as Promise<{
            featured?: Array<{ id: string; rank: number }>;
          } | null>,
      )
      .then((d) => {
        if (!c.signal.aborted && Array.isArray(d?.featured))
          setRanks(new Map(d.featured.map((f) => [f.id, f.rank])));
      })
      .catch(() => undefined);
    return () => c.abort();
  }, [itemType, enabled]);
  return [ranks, setRanks];
}

export function FeaturedControl({
  id,
  rank,
  onRanks,
  itemType,
}: {
  id: string;
  rank: number | null;
  onRanks: (ranks: FeaturedRanks) => void;
  /** Absent = créateur (/api/creators/featured) ; sinon carte ou mod. */
  itemType?: "map" | "mod";
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function act(action: FeaturedAction) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(itemType ? "/api/featured-items" : "/api/creators/featured", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(itemType ? { type: itemType, id, action } : { id, action }),
        // Survit à une navigation immédiate (même parade que les votes).
        keepalive: true,
      });
      const d = (await r.json().catch(() => ({}))) as {
        featured?: Array<{ id: string; rank: number }>;
      };
      if (!r.ok || !Array.isArray(d.featured)) throw new Error("featured");
      onRanks(new Map(d.featured.map((f) => [f.id, f.rank])));
      setMessage(t("votes.featuredSaved"));
    } catch {
      setMessage(t("votes.featuredError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="featured-control">
      {rank !== null ? (
        <>
          <span className="featured-rank">{t("votes.featuredRank", { rank })}</span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={busy}
            onClick={() => act("up")}
            aria-label={t("votes.featuredUp")}
            title={t("votes.featuredUp")}
          >
            <ArrowUp size={14} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={busy}
            onClick={() => act("down")}
            aria-label={t("votes.featuredDown")}
            title={t("votes.featuredDown")}
          >
            <ArrowDown size={14} aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => act("unfeature")}>
            <StarOff size={14} aria-hidden="true" /> {t("votes.featuredRemove")}
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" disabled={busy} onClick={() => act("feature")}>
          <Star size={14} aria-hidden="true" /> {t("votes.featuredAdd")}
        </Button>
      )}
      {message ? (
        <small className="label-text" role="status">
          {message}
        </small>
      ) : null}
    </span>
  );
}

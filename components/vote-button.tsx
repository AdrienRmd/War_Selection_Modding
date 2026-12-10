"use client";
/** Bouton de vote communautaire (migration 0022) — créateurs, mods, cartes.
 *  PUT/DELETE /api/votes/{type}/{id} (idempotents) : mise à jour optimiste,
 *  puis l'état serveur { voted, count } fait foi. Anonyme → lien
 *  /signin?return_to=… (jamais de requête). Messages d'erreur localisés
 *  depuis le catalogue (403 = son propre contenu, 429 = trop rapide). */
import { useState } from "react";
import { ArrowBigUp } from "lucide-react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import { useI18n } from "@/components/i18n";
import { compactCount } from "@/lib/career-totals";
import type { VoteTarget } from "@/lib/votes";

export interface VoteButtonProps {
  type: VoteTarget;
  id: string;
  count: number;
  voted: boolean;
  signedIn: boolean;
  /** Nom de la cible pour l'étiquette accessible. */
  name: string;
  /** Page de retour après connexion (chemin interne). */
  returnTo: string;
  /** Contenu dont le lecteur est l'auteur : compteur seul, pas de vote. */
  own?: boolean;
  className?: string;
  /** Libellé texte visible (« Voter » / « Voté ») à côté de l'icône — bloc
   *  « code de partage + vote » de la fiche carte. */
  showLabel?: boolean;
}

export function VoteButton({
  type,
  id,
  count: initialCount,
  voted: initialVoted,
  signedIn,
  name,
  returnTo,
  own = false,
  className,
  showLabel = false,
}: VoteButtonProps) {
  const t = useT();
  const { locale } = useI18n();
  const [count, setCount] = useState(initialCount);
  const [voted, setVoted] = useState(initialVoted);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Compteur lisible (Intl, cohérent avec le reste du site — cf.
  // lib/career-totals.ts) : groupé/compact selon la locale ; la valeur
  // exacte reste dans le libellé lecteur d'écran (countLabel ci-dessous).
  const countText = compactCount(count, locale);
  const countLabel = count === 1 ? t("votes.countOne") : t("votes.countMany", { n: count });
  const classes = [
    "vote-btn",
    voted ? "is-voted" : "",
    showLabel ? "has-label" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  const icon = <ArrowBigUp size={18} aria-hidden="true" fill={voted ? "currentColor" : "none"} />;
  const label = showLabel ? (
    <span className="vote-label" aria-hidden="true">
      {own ? t("votes.ownLabel") : voted ? t("votes.voted") : t("votes.vote")}
    </span>
  ) : null;

  if (!signedIn)
    return (
      <span className="vote-wrap">
        <Link
          className={classes}
          href={`/signin?return_to=${encodeURIComponent(returnTo)}`}
          aria-label={t("votes.signInAria", { name })}
          title={t("votes.signIn")}
        >
          {icon}
          {label}
          <span className="vote-count">{countText}</span>
        </Link>
      </span>
    );

  if (own)
    return (
      <span className="vote-wrap">
        <span className={classes + " is-static"} title={t("votes.ownHint")}>
          {icon}
          {label}
          <span className="vote-count">{countText}</span>
          <span className="sr-only">{countLabel}</span>
        </span>
      </span>
    );

  async function toggle() {
    if (busy) return;
    const next = !voted;
    setBusy(true);
    setMessage("");
    setVoted(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      const r = await fetch(`/api/votes/${type}/${encodeURIComponent(id)}`, {
        method: next ? "PUT" : "DELETE",
      });
      if (r.status === 401) {
        window.location.assign(`/signin?return_to=${encodeURIComponent(returnTo)}`);
        return;
      }
      const d = (await r.json().catch(() => ({}))) as { voted?: boolean; count?: number };
      if (!r.ok) {
        setVoted(!next);
        setCount((c) => Math.max(0, c + (next ? -1 : 1)));
        setMessage(
          r.status === 403
            ? t("votes.self")
            : r.status === 429
              ? t("votes.rateLimited")
              : t("votes.error"),
        );
        return;
      }
      if (typeof d.voted === "boolean") setVoted(d.voted);
      if (typeof d.count === "number") setCount(d.count);
    } catch {
      setVoted(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      setMessage(t("votes.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="vote-wrap">
      <button
        type="button"
        className={classes}
        aria-pressed={voted}
        aria-label={voted ? t("votes.unvoteAria", { name }) : t("votes.voteAria", { name })}
        title={voted ? t("votes.unvote") : t("votes.vote")}
        disabled={busy}
        onClick={toggle}
      >
        {icon}
        {label}
        <span className="vote-count" aria-hidden="true">
          {countText}
        </span>
      </button>
      <span className="sr-only" aria-live="polite">
        {countLabel}
      </span>
      {message ? (
        <span className="vote-msg" role="alert">
          {message}
        </span>
      ) : null}
    </span>
  );
}

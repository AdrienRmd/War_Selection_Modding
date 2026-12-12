"use client";
/** Bouton de vote communautaire (migration 0022) — créateurs, mods, cartes.
 *  PUT/DELETE /api/votes/{type}/{id} (idempotents) : mise à jour optimiste,
 *  puis l'état serveur { voted, count } fait foi. Anonyme → lien
 *  /signin?return_to=… (jamais de requête). Messages d'erreur localisés
 *  depuis le catalogue (403 = son propre contenu, 429 = trop rapide).
 *  Persistance (12/12/2026, lib/vote-sync.ts) : état partagé entre
 *  instances (un filtre qui démonte/remonte la carte ne ramène plus les
 *  props SSR périmées), requête keepalive, filet localStorage rejoué au
 *  montage si la page a été quittée avant la réponse. */
import { useEffect, useState } from "react";
import { ArrowBigUp } from "lucide-react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import { useI18n } from "@/components/i18n";
import { compactCount } from "@/lib/career-totals";
import type { VoteTarget } from "@/lib/votes";
import {
  knownVote,
  reconcilePending,
  rememberVote,
  replayInFlight,
  sendVote,
  subscribeVote,
} from "@/lib/vote-sync";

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
  // Remontage (filtre de catégorie, tri…) : le dernier état connu de la
  // page prime sur les props SSR. À l'hydratation la mémoire est vide
  // (elle n'est remplie qu'après un clic) : aucun écart.
  const [count, setCount] = useState(() => knownVote(type, id)?.count ?? initialCount);
  const [voted, setVoted] = useState(() => knownVote(type, id)?.voted ?? initialVoted);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Autres instances de la même cible (vitrine + liste) : même état.
  useEffect(
    () =>
      subscribeVote(type, id, (st) => {
        setVoted(st.voted);
        setCount(st.count);
      }),
    [type, id],
  );
  // Filet : intention restée en attente (page quittée avant la réponse) →
  // rejouée silencieusement ; l'état serveur renvoyé fait foi.
  useEffect(() => {
    if (!signedIn || own) return;
    let live = true;
    void reconcilePending(type, id, initialVoted).then((out) => {
      if (!live || out?.kind !== "ok" || !out.state) return;
      setVoted(out.state.voted);
      setCount(out.state.count);
    });
    return () => {
      live = false;
    };
  }, [type, id, initialVoted, signedIn, own]);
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
    // Rejeu silencieux en cours pour cette cible (revue R4) : on l'attend
    // (son état serveur s'affiche) au lieu de croiser deux requêtes ; le
    // clic n'est pas rejoué, l'utilisateur voit l'état réel et rejoue.
    const replay = replayInFlight(type, id);
    if (replay) {
      setBusy(true);
      await replay.catch(() => null);
      setBusy(false);
      return;
    }
    const next = !voted;
    const before = { voted, count };
    setBusy(true);
    setMessage("");
    // Optimiste, et mémorisé tout de suite : un remontage pendant la
    // requête (changement de catégorie) garde le vote affiché.
    rememberVote(type, id, { voted: next, count: Math.max(0, count + (next ? 1 : -1)) });
    const out = await sendVote(type, id, next);
    if (out.kind === "signin") {
      window.location.assign(`/signin?return_to=${encodeURIComponent(returnTo)}`);
      return;
    }
    if (out.kind === "error") {
      setVoted(before.voted);
      setCount(before.count);
      rememberVote(type, id, before);
      setMessage(
        out.status === 403
          ? t("votes.self")
          : out.status === 429
            ? t("votes.rateLimited")
            : t("votes.error"),
      );
    }
    // "ok" : l'état serveur a été diffusé par rememberVote (sendVote) ;
    // "interrupted" : page en cours de départ, le filet rejouera.
    setBusy(false);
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

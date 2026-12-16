"use client";
/** Section « Mon joueur » de /account (0033) : liaison du compte à SON
 *  joueur (recherche du pseudo → sélection → liaison), remplaçable et
 *  déliable. Notifie le menu compte (« Mes stats ») via MY_PLAYER_EVENT. */
import { useState } from "react";
import { ArrowRight, Link2, Unlink, UserRound } from "lucide-react";
import Link from "@/components/site-link";
import { useT } from "@/components/i18n-catalog";
import { playerHref, type PlayerRef } from "@/lib/player-favorites";
import { errorOf, type FavoritesError } from "./favorites-store";
import { publishMyPlayer } from "./my-player";
import { PlayerSearch } from "./player-search";

export function PlayerLinkPanel({ initial }: { initial: PlayerRef | null }) {
  const t = useT();
  const [player, setPlayer] = useState<PlayerRef | null>(initial);
  const [editing, setEditing] = useState(initial === null);
  const [picked, setPicked] = useState<PlayerRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(method: "PUT" | "DELETE", name?: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/me/link", {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify({ player: name }) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as {
        player?: PlayerRef | null;
        code?: string;
      };
      if (!res.ok) {
        const err: FavoritesError = errorOf(res.status, data.code);
        setNotice({ ok: false, text: t(`playerFav.errors.${err}`) });
        return;
      }
      const next = data.player ?? null;
      setPlayer(next);
      publishMyPlayer(next ? next.name : null);
      setPicked(null);
      setEditing(next === null);
      setNotice({
        ok: true,
        text: next ? t("playerFav.link.saved", { name: next.name }) : t("playerFav.link.removed"),
      });
    } catch {
      setNotice({ ok: false, text: t("playerFav.errors.generic") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel account-section pf pf-link" aria-labelledby="pf-link-title">
      <header className="account-head">
        <span className="account-head-icon" aria-hidden="true">
          <UserRound size={18} />
        </span>
        <div className="account-head-text">
          <h2 id="pf-link-title">{t("playerFav.link.title")}</h2>
          <p>{t("playerFav.link.text")}</p>
        </div>
      </header>

      {player ? (
        <div className="pf-linked">
          <p className="pf-label">{t("playerFav.link.current")}</p>
          <p className="pf-linked-name" translate="no">
            {player.name}
            {player.games !== null ? (
              <span className="pf-meta ds-num">
                {t("playerFav.page.games", { n: player.games })}
              </span>
            ) : null}
          </p>
          <div className="pf-actions">
            <Link className="button pf-primary" href={playerHref(player.name)}>
              {t("playerFav.link.open")}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            {!editing ? (
              <button
                type="button"
                className="button"
                onClick={() => setEditing(true)}
                disabled={busy}
              >
                {t("playerFav.link.replace")}
              </button>
            ) : null}
            <button
              type="button"
              className="button pf-quiet"
              disabled={busy}
              onClick={() => {
                if (window.confirm(t("playerFav.link.unlinkConfirm", { name: player.name })))
                  void send("DELETE");
              }}
            >
              <Unlink size={16} aria-hidden="true" />
              {t("playerFav.link.unlink")}
            </button>
          </div>
        </div>
      ) : (
        <p className="pf-hint">{t("playerFav.link.none")}</p>
      )}

      {editing ? (
        <div className="pf-link-edit">
          <PlayerSearch selected={picked?.name ?? null} onSelect={setPicked} />
          {picked ? (
            <div className="pf-actions">
              <p className="pf-selected" translate="no">
                {t("playerFav.link.selected", { name: picked.name })}
              </p>
              <button
                type="button"
                className="button pf-primary"
                disabled={busy}
                onClick={() => void send("PUT", picked.name)}
              >
                <Link2 size={16} aria-hidden="true" />
                {t("playerFav.link.choose")}
              </button>
              {player ? (
                <button
                  type="button"
                  className="button pf-quiet"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setPicked(null);
                  }}
                >
                  {t("playerFav.link.cancel")}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <p className={`notice${notice.ok ? "" : " error"}`} role="status">
          {notice.text}
        </p>
      ) : null}
      <p className="pf-hint">{t("playerFav.link.privacy")}</p>
    </section>
  );
}

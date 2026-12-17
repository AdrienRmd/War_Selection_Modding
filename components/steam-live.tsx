"use client";
/** Cartes KPI de /steam (joueurs actuels · pic 24 h · record absolu) avec
 *  rafraîchissement léger : GET /api/steam/live toutes les 60 s UNIQUEMENT
 *  quand l'onglet est visible, + une relecture au retour de focus (au plus
 *  1 requête / 30 s). Aucune requête en arrière-plan, aucun spam. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import Link from "@/components/site-link";
import { useI18n } from "@/components/i18n";
import type { SteamSummary } from "@/lib/steam";

const POLL_MS = 60_000;
const MIN_GAP_MS = 30_000;

/** Rafraîchissement live partagé (/steam et accueil) : GET /api/steam/live
 *  toutes les 60 s si l'onglet est visible, au plus 1 requête / 30 s.
 *  Réponse non-OK (503…) : on garde la dernière valeur, sans erreur. */
export function useSteamLive(initial: SteamSummary | null, enabled = true) {
  const [summary, setSummary] = useState<SteamSummary | null>(initial);
  const [pulse, setPulse] = useState(false);
  const lastFetch = useRef(0);
  const lastTs = useRef(initial?.current?.ts ?? 0);

  useEffect(() => {
    // Instance « esclave » d'un SteamLiveProvider : aucun polling propre.
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFetch.current < MIN_GAP_MS) return;
      lastFetch.current = now;
      try {
        const res = await fetch("/api/steam/live", { headers: { Accept: "application/json" } });
        if (!res.ok) return;
        const next = (await res.json()) as SteamSummary;
        if (!alive || !next || typeof next !== "object") return;
        if (next.current && next.current.ts !== lastTs.current) {
          lastTs.current = next.current.ts;
          setPulse(true);
          setTimeout(() => alive && setPulse(false), 1200);
        }
        setSummary(next);
      } catch {
        /* réseau indisponible : on garde la dernière valeur affichée */
      }
    };
    lastFetch.current = Date.now(); // les données SSR sont fraîches
    const start = () => {
      if (!timer) timer = setInterval(() => void refresh(), POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);
    return () => {
      alive = false;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
    };
  }, [enabled]);

  return { summary, pulse };
}

/** Un seul polling par page : le provider porte l'unique useSteamLive et
 *  ses consommateurs (pastille hero + pastille Explorer de l'accueil) lisent
 *  le même état. Hors provider, chaque consommateur garde son propre hook. */
type SteamLiveState = ReturnType<typeof useSteamLive>;
const SteamLiveContext = createContext<SteamLiveState | null>(null);

export function SteamLiveProvider({
  initial,
  children,
}: {
  initial: SteamSummary | null;
  children: ReactNode;
}) {
  const state = useSteamLive(initial);
  return <SteamLiveContext.Provider value={state}>{children}</SteamLiveContext.Provider>;
}

/** État partagé si un SteamLiveProvider englobe le composant, sinon hook
 *  local (polling désactivé dès qu'un provider est présent). */
function useSharedSteamLive(initial: SteamSummary | null): SteamLiveState {
  const shared = useContext(SteamLiveContext);
  const own = useSteamLive(initial, shared === null);
  return shared ?? own;
}

function playersFormat(locale: string) {
  const intl = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "fr-FR";
  return new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
}

export function SteamLiveStats({ initial }: { initial: SteamSummary | null }) {
  const { t, locale } = useI18n();
  const { summary, pulse } = useSteamLive(initial);

  const intl = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "fr-FR";
  const n0 = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const stampFmt = new Intl.DateTimeFormat(intl, {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const dash = "—";
  const current = summary?.current ?? null;
  const share =
    current && summary?.record ? Math.round((current.players / summary.record) * 100) : null;

  return (
    <dl className="steam-stats" aria-live="polite">
      <div className={"steam-stat live" + (pulse ? " pulse" : "")}>
        <dt>
          <span className="steam-live-dot" aria-hidden="true" />
          {t("当前在线")}
        </dt>
        <dd>{current ? n0.format(current.players) : dash}</dd>
        {current ? (
          <p className="steam-stat-note">
            {t("最近采样")} · {stampFmt.format(new Date(current.ts * 1000))}
            <span className="steam-stat-sub">{t("每 10 分钟采样，页面每分钟自动刷新")}</span>
          </p>
        ) : null}
      </div>
      <div className="steam-stat">
        <dt>{t("24 小时峰值")}</dt>
        <dd>{summary?.peak24h != null ? n0.format(summary.peak24h) : dash}</dd>
        <p className="steam-stat-note">{t("过去 24 小时的最高同时在线")}</p>
      </div>
      <div className="steam-stat">
        <dt>{t("历史最高")}</dt>
        <dd>{summary?.record != null ? n0.format(summary.record) : dash}</dd>
        {share !== null ? (
          <p className="steam-stat-note">
            {t("当前为纪录的 ${pct}%").replace("${pct}", String(share))}
          </p>
        ) : null}
      </div>
    </dl>
  );
}

/** Pastille « joueurs Steam en ligne » de l'accueil (section Explorer), à côté
 *  des compteurs d'archives. Valeur SSR initiale + même rafraîchissement que
 *  /steam ; aucune donnée (503 / null) → rien n'est rendu. */
export function SteamLiveBadge({ initial = null }: { initial?: SteamSummary | null }) {
  const { t, locale } = useI18n();
  const { summary, pulse } = useSharedSteamLive(initial);
  const current = summary?.current ?? null;
  if (!current) return null;
  const n0 = playersFormat(locale);
  return (
    <Link
      href="/steam"
      className={"units-badge explore-steam-badge" + (pulse ? " pulse" : "")}
      data-badge="steam-live"
      aria-live="polite"
    >
      <span className="explore-steam-dot" aria-hidden="true" />
      <strong>{n0.format(current.players)}</strong>
      <span>{t("当前 Steam 在线玩家")}</span>
    </Link>
  );
}

/** Compteur live du hero de l'accueil — ÉLÉMENT DE PREMIER PLAN : cartouche
 *  dédié (pastille verte pulsante, libellé, nombre en grand format ambre),
 *  placé à droite du titre sur desktop, juste sous l'eyebrow en mobile.
 *  Tout le cartouche est un lien vers /steam. Lit l'état du SteamLiveProvider
 *  (aucun polling en plus) ; aucune donnée → rien n'est rendu. */
export function SteamLiveHeroCounter({ initial = null }: { initial?: SteamSummary | null }) {
  const { t, locale } = useI18n();
  const { summary, pulse } = useSharedSteamLive(initial);
  const current = summary?.current ?? null;
  if (!current) return null;
  const n0 = playersFormat(locale);
  const label = t("当前 Steam 在线玩家");
  const value = n0.format(current.players);
  return (
    <Link
      href="/steam"
      className={"hero-home-live" + (pulse ? " pulse" : "")}
      data-badge="hero-steam-live"
      aria-label={`${label} : ${value}`}
    >
      <span className="hero-home-live-label">
        <span className="hero-home-live-dot" aria-hidden="true" />
        {label}
        <ArrowUpRight size={16} aria-hidden="true" />
      </span>
      <span className="hero-home-live-value">{value}</span>
    </Link>
  );
}

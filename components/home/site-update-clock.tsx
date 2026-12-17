"use client";
/** Carte « Dernière mise à jour du site » (FAQ de l'accueil, m16a 17/12/2026).
 *  Source : /version.json (no-store ; buildId, commit, version, builtAt) —
 *  même endpoint que le bandeau de mise à jour (components/update-banner.tsx).
 *  Chronomètre en direct = now − builtAt, incrémenté chaque seconde ; sous
 *  mouvement réduit (useMotionOK), rafraîchi à la minute, sans secondes.
 *  Re-lecture ≈ 60 s (onglet visible) + au retour de visibilité : un nouveau
 *  build servi apporte un nouveau builtAt → le chronomètre repart de 0.
 *  Rendu client uniquement (rien d'horodaté au SSR → pas d'écart
 *  d'hydratation). Échec réseau : on garde le dernier relevé valide. */
import { useCallback, useEffect, useRef, useState } from "react";
import { History } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { useMotionOK } from "@/components/motion";
import { VERSION_ENDPOINT, shouldCheckNow } from "@/lib/version-check";
import {
  CLOCK_REFRESH_MS,
  formatElapsed,
  isoDuration,
  readBuildInfo,
  versionLabel,
  type ClockLocale,
  type SiteBuildInfo,
} from "@/lib/site-update-clock";
import { LOCALE_TAG } from "./format";

type Status = "loading" | "ok" | "error";

export function SiteUpdateClock() {
  const t = useT();
  const { locale } = useI18n();
  const motionOK = useMotionOK();
  const [info, setInfo] = useState<SiteBuildInfo | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [now, setNow] = useState(0);
  const inFlight = useRef(false);
  const hasInfo = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current || !shouldCheckNow(document.visibilityState)) return;
    inFlight.current = true;
    try {
      const res = await fetch(VERSION_ENDPOINT, { cache: "no-store" });
      const next = res.ok ? readBuildInfo(await res.json()) : null;
      if (next) {
        hasInfo.current = true;
        // Même build → même objet conservé (pas de rendu inutile).
        setInfo((prev) =>
          prev && prev.buildId === next.buildId && prev.builtAt === next.builtAt ? prev : next,
        );
        setStatus("ok");
      } else if (!hasInfo.current) {
        setStatus("error");
      }
    } catch {
      if (!hasInfo.current) setStatus("error");
    } finally {
      setNow(Date.now());
      inFlight.current = false;
    }
  }, []);

  // Relevés /version.json : montage (macrotâche, cf. update-banner), ≈ 60 s,
  // retour de visibilité.
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), CLOCK_REFRESH_MS);
    const onVisibility = () => void load();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  // Battement du chronomètre : 1 s, ou 60 s sous mouvement réduit.
  useEffect(() => {
    if (!info) return;
    const timer = setInterval(() => setNow(Date.now()), motionOK ? 1000 : 60 * 1000);
    return () => clearInterval(timer);
  }, [info, motionOK]);

  const loc = (locale in LOCALE_TAG ? locale : "fr") as ClockLocale;
  const elapsedMs = info ? Math.max(0, now - info.builtAt) : 0;
  const label = info ? versionLabel(info) : null;
  const deployed = info
    ? new Intl.DateTimeFormat(LOCALE_TAG[loc], { dateStyle: "long", timeStyle: "short" }).format(
        new Date(info.builtAt),
      )
    : "";

  return (
    <aside
      className="home-uptime ds-card"
      aria-labelledby="home-uptime-title"
      data-status={status}
      data-build={info?.buildId}
    >
      <div className="home-uptime-id">
        <span className="home-uptime-ico" aria-hidden="true">
          <History size={20} />
        </span>
        <div className="home-uptime-heading">
          <h3 id="home-uptime-title" className="home-uptime-title">
            {t("home.about.siteUpdate.title")}
          </h3>
          <p className="home-uptime-sub">
            {info ? (
              <time dateTime={info.builtAtIso}>
                {t("home.about.siteUpdate.deployedOn", { date: deployed })}
              </time>
            ) : status === "error" ? (
              t("home.about.siteUpdate.unavailable")
            ) : (
              t("home.about.siteUpdate.loading")
            )}
          </p>
        </div>
      </div>
      <dl className="home-uptime-figs">
        <div className="home-uptime-fig home-uptime-fig--clock">
          <dt>{t("home.about.siteUpdate.elapsed")}</dt>
          <dd>
            {info ? (
              <time role="timer" className="home-uptime-clock" dateTime={isoDuration(elapsedMs)}>
                <span className="home-uptime-live" aria-hidden="true" />
                {formatElapsed(elapsedMs, loc, motionOK)}
              </time>
            ) : (
              <span className="home-uptime-clock home-uptime-clock--empty">—</span>
            )}
          </dd>
        </div>
        <div className="home-uptime-fig">
          <dt>{t("home.about.siteUpdate.version")}</dt>
          <dd>
            <span className="home-uptime-version">{label ?? "—"}</span>
          </dd>
        </div>
      </dl>
    </aside>
  );
}

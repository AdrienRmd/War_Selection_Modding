"use client";
import Link from "@/components/site-link";
import { ArrowUpRight } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { SITE_VERSION } from "@/lib/site-version";

/** Pied de page WS ATLAS (refonte M0, 05/12/2026) — catalogue typé,
 *  styles app/ds/ds.css (.atlas-footer). */
export function SiteFooter() {
  const t = useT();
  const year = new Date().getFullYear();
  const ext = (href: string, label: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {label} <ArrowUpRight size={13} aria-hidden="true" />
    </a>
  );
  return (
    <footer className="site-footer atlas-footer">
      <div className="atlas-footer-grid">
        <div className="atlas-footer-brand">
          <p className="atlas-footer-wordmark">
            <img src="/atlas-emblem-96.png" alt="" width={30} height={30} loading="lazy" />
            WS <b>ATLAS</b>
          </p>
          <p className="atlas-footer-tagline">{t("footer.tagline")}</p>
          <p className="atlas-footer-how">
            <Link href="/methodologie">{t("methodology.footer.title")}</Link>{" "}
            <span>{t("methodology.footer.hint")}</span>
          </p>
          <Link href="/replay" className="atlas-replay-pill atlas-replay-pill--small">
            <span className="atlas-replay-pill-full">{t("nav.replayPill")}</span>
          </Link>
        </div>
        <nav className="atlas-footer-col" aria-label={t("footer.explore")}>
          <p className="atlas-footer-title">{t("footer.explore")}</p>
          <ul>
            <li><Link href="/players">{t("nav.leaderboard")}</Link></li>
            <li><Link href="/maps">{t("nav.maps")}</Link></li>
            <li><Link href="/mods">{t("nav.modLibrary")}</Link></li>
            <li><Link href="/createurs">{t("nav.creators")}</Link></li>
            <li><Link href="/steam">{t("nav.live")}</Link></li>
            <li><Link href="/submit">{t("nav.submit")}</Link></li>
          </ul>
        </nav>
        <nav className="atlas-footer-col" aria-label={t("footer.legal")}>
          <p className="atlas-footer-title">{t("footer.legal")}</p>
          <ul>
            <li><Link href="/legal">{t("footer.legalNotice")}</Link></li>
            <li><Link href="/privacy">{t("footer.privacy")}</Link></li>
            <li><Link href="/terms">{t("footer.terms")}</Link></li>
            <li><Link href="/methodologie">{t("footer.methodology")}</Link></li>
          </ul>
        </nav>
        <nav className="atlas-footer-col" aria-label={t("footer.community")}>
          <p className="atlas-footer-title">{t("footer.community")}</p>
          <ul>
            <li>{ext("https://warselection.fr/league", t("footer.league"))}</li>
            <li>{ext("https://github.com/AustinLiu5567/ws-lab", t("footer.source"))}</li>
            <li>{ext("https://store.steampowered.com/app/1022450", t("footer.steam"))}</li>
            <li>{ext("https://discord.gg/6u4fnNB", t("footer.discord"))}</li>
            <li><Link href="/contact">{t("footer.contact")}</Link></li>
            <li>
              <Link href="/feedback">{t("footer.feedback")}</Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="atlas-footer-bottom">
        <span className="ds-num">
          © {year} WS <b>ATLAS</b> · {t("footer.version", { version: SITE_VERSION })}
        </span>
        <p>{t("footer.disclaimer")}</p>
      </div>
    </footer>
  );
}

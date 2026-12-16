"use client";
/** Hero de l'accueil (refonte M4) : atlas 3D en fond (HeroCanvas), titre,
 *  deux appels à l'action (REPLAY en premier), pastille « récolte en
 *  direct » portant le dernier replay récolté. */
import { ArrowRight, Trophy } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { HeroCanvas, type HeroArcInput } from "@/components/hero3d/hero-canvas";
import { relativeTime } from "./format";
import { replayHref } from "@/lib/replay-url";

export function HomeHero({
  matches,
  now,
  last,
}: {
  matches: HeroArcInput[];
  /** Horodatage serveur (ms) : temps relatif identique SSR/hydratation. */
  now: number;
  last: { code: string; createdAt: string } | null;
}) {
  const t = useT();
  const { locale } = useI18n();
  return (
    <section className="home-hero" aria-labelledby="home-hero-title">
      <HeroCanvas matches={matches} label={t("home.hero.canvasLabel")} />
      <div className="home-hero-scrim" aria-hidden="true" />
      <div className="home-hero-inner">
        {/* SEO 12/12 : l'eyebrow (« War Selection stats · … ») fait partie
            du <h1> — la requête cible est dans le titre de page sans
            changer le rendu (même ligne mono au-dessus du titre). */}
        <h1 id="home-hero-title" className="home-hero-title">
          <span className="ds-eyebrow home-hero-eyebrow">{t("home.hero.eyebrow")}</span>{" "}
          <span>{t("home.hero.title1")}</span> <em>{t("home.hero.title2")}</em>
        </h1>
        <p className="home-hero-sub">{t("home.hero.sub")}</p>
        <div className="home-hero-actions">
          <a href="/replay" className="home-btn home-btn--primary">
            {t("home.hero.ctaReplay")} <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a href="/players" className="home-btn">
            <Trophy size={17} aria-hidden="true" /> {t("home.hero.ctaLeaderboard")}
          </a>
        </div>
        {last && (
          <p className="home-live-chip ds-glass">
            <span className="home-live-dot" aria-hidden="true" />
            <span className="home-live-label">{t("home.hero.live")}</span>
            <span className="home-live-sep" aria-hidden="true">·</span>
            <span>
              {t("home.hero.lastHarvest")}{" "}
              <a href={replayHref(last.code)} className="ds-mono home-live-code">
                {last.code}
              </a>{" "}
              <time dateTime={last.createdAt} className="home-live-ago">
                {relativeTime(last.createdAt, now, locale)}
              </time>
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

"use client";
/** Sections de l'accueil (refonte M4). Composants clients pour suivre le
 *  changement de langue sans rechargement (useT). Les données arrivent du
 *  serveur (lib/home-live.ts) en props sérialisables ; null = indisponible.
 *  Mouvement exclusivement via components/motion (Reveal, Tilt, Spotlight,
 *  Counter, SurveyField) : reduced-motion géré à la source. */
import { ArrowRight, ArrowUpRight, BarChart3, Boxes, Clock3, Crown, FlaskConical, Layers3, Megaphone, SlidersHorizontal, Users } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { MethodLink } from "@/components/method-link";
import { Counter, Reveal, Spotlight, Tilt } from "@/components/motion";
import { SurveyField } from "@/components/motion/survey-field";
import type { HomeLeaders, HomeMatch, HomeStats } from "@/lib/home-live";
import type { AnnouncementView } from "@/lib/announcements";
import { parseAnnouncementBody } from "@/lib/announcement-body";
import { layoutAnnouncement } from "@/lib/announcement-layout";
import { formatDuration, LOCALE_TAG, regionKey, relativeTime } from "./format";
import { replayHref } from "@/lib/replay-url";

function SectionHead({ id, eyebrow, title, action }: { id: string; eyebrow: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="home-head">
      <div>
        <p className="ds-eyebrow">{eyebrow}</p>
        <h2 id={id} className="home-h2">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Compteurs vivants                                                   */
/* ------------------------------------------------------------------ */

const STAT_KEYS = ["replays", "players", "playerGames", "leftGames"] as const;

/** Micro-légende de chaque compteur (clés littérales → typage CatalogKey). */
const STAT_HINT_KEYS = {
  replays: "home.stats.hintReplays",
  players: "home.stats.hintPlayers",
  playerGames: "home.stats.hintPlayerGames",
  leftGames: "home.stats.hintLeftGames",
} as const;

export function HomeStatsSection({ stats }: { stats: HomeStats | null }) {
  const t = useT();
  const { locale } = useI18n();
  return (
    <section className="home-section" aria-labelledby="home-stats-title">
      <SectionHead id="home-stats-title" eyebrow={t("home.stats.eyebrow")} title={t("home.stats.title")} />
      {stats === null ? (
        <p className="home-notice" role="status">
          {t("home.stats.unavailable")}
        </p>
      ) : (
        <dl className="home-stats">
          {STAT_KEYS.map((key, i) => (
            <Reveal key={key} index={i} className="home-stat ds-card">
              <dt className="home-stat-label">{t(`home.stats.${key}`)}</dt>
              <dd className="home-stat-value">
                <Counter value={stats[key]} />
              </dd>
              <dd className="home-stat-hint">{t(STAT_HINT_KEYS[key])}</dd>
              {key === "replays" && stats.last24h > 0 && (
                <dd className="home-stat-delta ds-num">
                  {t("home.stats.last24h", { n: new Intl.NumberFormat(LOCALE_TAG[locale]).format(stats.last24h) })}
                </dd>
              )}
              {key === "players" && stats.playersLast24h > 0 && (
                <dd className="home-stat-delta ds-num">
                  {t("home.stats.playersLast24h", {
                    n: new Intl.NumberFormat(LOCALE_TAG[locale]).format(stats.playersLast24h),
                  })}
                </dd>
              )}
              {/* Départs avant la fin (mission 15/12, 4e carte) : même
                  gabarit et même libellé de delta « +N ces dernières 24 h » que
                  les replays — fenêtre bornée au 1er janvier côté serveur. */}
              {key === "leftGames" && stats.leftGamesLast24h > 0 && (
                <dd className="home-stat-delta ds-num">
                  {t("home.stats.last24h", {
                    n: new Intl.NumberFormat(LOCALE_TAG[locale]).format(stats.leftGamesLast24h),
                  })}
                </dd>
              )}
            </Reveal>
          ))}
        </dl>
      )}
    </section>
  );
}

export function HomeStatsSkeleton() {
  return (
    <section className="home-section" aria-busy="true">
      <div className="home-head">
        <div>
          <span className="ds-skeleton" style={{ display: "block", width: 120, height: 14 }} />
          <span className="ds-skeleton home-sk-h2" style={{ display: "block", width: 340, maxWidth: "80%", height: 34 }} />
        </div>
      </div>
      <div className="home-stats">
        {STAT_KEYS.map((key) => (
          <div key={key} className="home-stat ds-card">
            <span className="ds-skeleton" style={{ display: "block", width: "60%", height: 14 }} />
            <span className="ds-skeleton" style={{ display: "block", width: "75%", height: 44, marginTop: 14 }} />
            <span className="ds-skeleton" style={{ display: "block", width: "90%", height: 34, marginTop: 8 }} />
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Derniers replays (cartes inclinables)                               */
/* ------------------------------------------------------------------ */

export function HomeRecentSection({ matches, now }: { matches: HomeMatch[] | null; now: number }) {
  const t = useT();
  const { locale } = useI18n();
  const shown = (matches ?? []).slice(0, 6);
  return (
    <section className="home-section" aria-labelledby="home-recent-title">
      <SectionHead
        id="home-recent-title"
        eyebrow={t("home.recent.eyebrow")}
        title={t("home.recent.title")}
        action={
          <a className="home-link" href="/replay">
            {t("home.hero.ctaReplay")} <ArrowRight size={16} aria-hidden="true" />
          </a>
        }
      />
      {matches === null ? (
        <p className="home-notice" role="status">
          {t("home.recent.unavailable")}
        </p>
      ) : shown.length === 0 ? (
        <p className="home-notice">{t("home.recent.empty")}</p>
      ) : (
        <ul className="home-matches" role="list">
          {shown.map((m, i) => (
            <Reveal as="li" key={m.code} index={i}>
              <Tilt as="article" max={5} className="home-match ds-card">
                <header className="home-match-top">
                  <span className="home-match-mode">{t(`home.modes.${m.mode}`)}</span>
                  <time className="home-match-ago" dateTime={m.createdAt}>
                    {relativeTime(m.createdAt, now, locale)}
                  </time>
                </header>
                <p className="home-match-code ds-mono">{m.code}</p>
                <ul className="home-match-facts" role="list">
                  <li>
                    <Users size={14} aria-hidden="true" />
                    <span className="ds-num">{t("home.recent.players", { n: m.players || m.teamSize })}</span>
                  </li>
                  <li>
                    <Clock3 size={14} aria-hidden="true" />
                    <span className="ds-sr-only">{t("home.recent.duration")}</span>
                    <span className="ds-num">{formatDuration(m.durationS)}</span>
                  </li>
                  <li>{t(regionKey(m.region))}</li>
                </ul>
                {m.mvp && (
                  <p className="home-match-mvp">
                    <Crown size={14} aria-hidden="true" />
                    <span className="home-match-mvp-label">{t("home.recent.mvp")}</span>
                    <span className="home-match-mvp-name">{m.mvp}</span>
                  </p>
                )}
                {m.topMmr !== null && (
                  <p className="home-match-mmr">
                    {t("home.recent.topMmr")} <span className="ds-num">{m.topMmr}</span>
                  </p>
                )}
                <a
                  className="home-match-link"
                  href={replayHref(m.code)}
                  aria-label={t("home.recent.analyseMatch", { code: m.code })}
                >
                  {t("home.recent.analyse")} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </Tilt>
            </Reveal>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Entrée REPLAY (formulaire GET natif : fonctionne sans JS)           */
/* ------------------------------------------------------------------ */

export function HomeReplayEntry() {
  const t = useT();
  return (
    <section className="home-section" aria-labelledby="home-replay-title">
      {/* m16b-visuals (17/12/2026) : halo statique de droite remplacé par le
          décor « relevé cartographique » (famille unique, réf. /createurs). */}
      <Spotlight className="home-replay home-replay--survey ds-card ds-card--raised">
        <SurveyField className="home-replay-survey" />
        <div className="home-replay-copy">
          <p className="home-pill">{t("home.replay.eyebrow")}</p>
          <h2 id="home-replay-title" className="home-h2 home-replay-title">
            {t("home.replay.title")}
          </h2>
          <p className="home-replay-body">{t("home.replay.body")}</p>
          <ul className="home-replay-points" role="list">
            <li>
              <span className="ds-grade" data-grade="S" aria-hidden="true">
                S
              </span>
              {t("home.replay.rating")}
            </li>
            <li>
              <span className="home-replay-ico" aria-hidden="true">
                <Boxes size={16} />
              </span>
              {t("home.replay.dna")}
            </li>
            <li>
              <span className="home-replay-ico" aria-hidden="true">
                <Crown size={16} />
              </span>
              {t("home.replay.feats")}
            </li>
          </ul>
          <MethodLink anchor="rating" labelKey="methodology.link.rating" className="home-replay-method" />
        </div>
        <form className="home-replay-form" action="/replay" method="get" role="search">
          <label htmlFor="home-replay-code" className="home-replay-label">
            {t("home.replay.inputLabel")}
          </label>
          <div className="home-replay-row">
            <input
              id="home-replay-code"
              name="code"
              className="home-input ds-mono"
              placeholder={t("home.replay.placeholder")}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={64}
              required
            />
            <button type="submit" className="home-btn home-btn--primary">
              {t("home.replay.submit")} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </form>
      </Spotlight>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Annonces (0029) — remplacent HomeReplayEntry quand au moins une      */
/* annonce est publiée (sélection : lib/announcements). Texte rendu     */
/* comme TEXTE (React échappe) ; le lien renvoie vers /replay où vit    */
/* l'analyseur complet.                                                 */
/* ------------------------------------------------------------------ */

export function HomeAnnouncements({ items }: { items: AnnouncementView[] }) {
  const t = useT();
  const { locale } = useI18n();
  // Fuseau UTC figé : rendu serveur et hydratation identiques.
  const dateFmt = new Intl.DateTimeFormat(LOCALE_TAG[locale], { dateStyle: "long", timeZone: "UTC" });
  return (
    <section className="home-section" aria-labelledby="home-ann-title">
      <Spotlight className="home-replay home-ann ds-card ds-card--raised">
        <div className="home-ann-copy">
          <p className="home-pill">
            <Megaphone size={12} aria-hidden="true" /> {t("announcements.home.eyebrow")}
          </p>
          <h2 id="home-ann-title" className="ds-sr-only">
            {t("announcements.home.regionLabel")}
          </h2>
          <ul className="home-ann-list" role="list">
            {items.map((a) => (
              <li key={a.id} className="home-ann-item" data-level={a.level}>
                <article aria-labelledby={`home-ann-${a.id}`}>
                  <header className="home-ann-head">
                    <div className="home-ann-meta">
                      <span className="ann-level" data-level={a.level}>
                        {t(`announcements.levels.${a.level}`)}
                      </span>
                      <span className="home-ann-dot" aria-hidden="true" />
                      <time className="home-ann-date" dateTime={a.createdAt}>
                        {t("announcements.home.postedOn", { date: dateFmt.format(new Date(a.createdAt)) })}
                      </time>
                    </div>
                    <h3 id={`home-ann-${a.id}`} className="home-h2 home-ann-title">
                      {a.title}
                    </h3>
                  </header>
                  <AnnouncementBody body={a.body} />
                </article>
              </li>
            ))}
          </ul>
        </div>
      </Spotlight>
    </section>
  );
}

/** Corps d'annonce (m23-annonce, 17/12/2026) : blocs du parseur
 *  (lib/announcement-body) + rôle visuel par paragraphe
 *  (lib/announcement-layout). Accroche centrée → fonctionnalités en
 *  tuiles numérotées (entrée décalée, Reveal) → objectif en encadré à
 *  liseré → note bêta discrète → ligne signature → phrase de clôture mise
 *  en valeur → PS en pied. Texte brut inchangé, échappé par React. */
function AnnouncementBody({ body }: { body: string }) {
  const blocks = layoutAnnouncement(parseAnnouncementBody(body));
  return (
    <div className="home-ann-body">
      {blocks.map((b, i) => {
        if (b.kind === "list") {
          return (
            <ul key={i} className="home-ann-features" role="list">
              {b.items.map((item, j) => (
                <Reveal as="li" key={j} index={j + 1} className="home-ann-feature">
                  <span className="home-ann-feature-mark" aria-hidden="true">
                    {String(j + 1).padStart(2, "0")}
                  </span>
                  <span className="home-ann-feature-text">{item}</span>
                </Reveal>
              ))}
            </ul>
          );
        }
        if (b.kind === "ps") {
          return (
            <Reveal as="p" key={i} className="home-ann-ps">
              <span className="home-ann-ps-tag">PS</span> {b.text}
            </Reveal>
          );
        }
        if (b.role === "note") {
          return (
            <Reveal as="p" key={i} className="home-ann-p home-ann-note">
              <FlaskConical size={16} aria-hidden="true" className="home-ann-note-icon" />
              <span>{b.text}</span>
            </Reveal>
          );
        }
        return (
          <Reveal as="p" key={i} className={`home-ann-p home-ann-${b.role}`}>
            {b.role === "closer" ? <span className="home-ann-closer-text">{b.text}</span> : b.text}
          </Reveal>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Teaser classement                                                   */
/* ------------------------------------------------------------------ */

export function HomeLeadersSection({ leaders }: { leaders: HomeLeaders | null }) {
  const t = useT();
  const { locale } = useI18n();
  const fmt = new Intl.NumberFormat(LOCALE_TAG[locale]);
  return (
    <section className="home-section home-half" aria-labelledby="home-leaders-title">
      <SectionHead
        id="home-leaders-title"
        eyebrow={t("home.leaders.eyebrow", { season: leaders?.season || "—" })}
        title={t("home.leaders.title")}
        action={
          <a className="home-link" href="/players">
            {t("home.leaders.cta")} <ArrowRight size={16} aria-hidden="true" />
          </a>
        }
      />
      {leaders === null ? (
        <p className="home-notice" role="status">
          {t("home.leaders.unavailable")}
        </p>
      ) : leaders.rows.length === 0 ? (
        <p className="home-notice">{t("home.leaders.empty")}</p>
      ) : (
        <ol className="home-leaders ds-card">
          {leaders.rows.map((r, i) => (
            <Reveal as="li" key={r.name} index={i} className="home-leader">
              <span className="home-leader-rank ds-num" aria-label={t("home.leaders.rank", { n: i + 1 })}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <a className="home-leader-name" href={`/player/${encodeURIComponent(r.name)}`}>
                {r.name}
              </a>
              <span className="home-leader-record ds-num">
                {t("home.leaders.record", { wins: fmt.format(r.wins), games: fmt.format(r.games) })}
              </span>
              <span className="home-leader-pts">
                <span className="ds-num">{fmt.format(r.points)}</span> {t("home.leaders.points")}
              </span>
            </Reveal>
          ))}
        </ol>
      )}
    </section>
  );
}

export function HomeLeadersSkeleton() {
  return (
    <section className="home-section home-half" aria-busy="true">
      <div className="home-head">
        <div>
          <span className="ds-skeleton" style={{ display: "block", width: 180, height: 14 }} />
          <span className="ds-skeleton home-sk-h2" style={{ display: "block", width: 260, maxWidth: "80%", height: 34 }} />
        </div>
      </div>
      <div className="home-leaders ds-card">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="home-leader">
            <span className="ds-skeleton" style={{ width: 22, height: 16 }} />
            <span className="ds-skeleton" style={{ width: "70%", height: 16 }} />
            <span className="ds-skeleton home-leader-record" style={{ width: 90, height: 14 }} />
            <span className="ds-skeleton" style={{ width: 52, height: 16 }} />
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mods et archives                                                    */
/* ------------------------------------------------------------------ */

export function HomeModsSection() {
  const t = useT();
  const items = [
    { href: "/mods", icon: Layers3, title: t("home.mods.libraryTitle"), body: t("home.mods.libraryBody") },
    { href: "/workbench", icon: SlidersHorizontal, title: t("home.mods.workbenchTitle"), body: t("home.mods.workbenchBody") },
    { href: "/units", icon: Boxes, title: t("home.mods.archivesTitle"), body: t("home.mods.archivesBody") },
    { href: "/stats", icon: BarChart3, title: t("home.mods.statsTitle"), body: t("home.mods.statsBody") },
  ];
  return (
    <section className="home-section home-half home-mods-section" aria-labelledby="home-mods-title">
      <SectionHead id="home-mods-title" eyebrow={t("home.mods.eyebrow")} title={t("home.mods.title")} />
      <ul className="home-mods" role="list">
        {items.map(({ href, icon: Icon, title, body }, i) => (
          <Reveal as="li" key={href} index={i}>
            <Spotlight className="home-mod ds-card">
              <span className="home-mod-ico" aria-hidden="true">
                <Icon size={20} />
              </span>
              <div>
                <h3 className="home-mod-title">
                  <a href={href} className="home-mod-link">
                    {title}
                  </a>
                </h3>
                <p className="home-mod-body">{body}</p>
              </div>
              <ArrowUpRight className="home-mod-arrow" size={18} aria-hidden="true" />
            </Spotlight>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}

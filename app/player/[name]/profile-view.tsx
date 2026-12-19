"use client";
/** Vue du profil joueur (refonte M5a). Données sérialisées par la page
 *  serveur ; libellés via le catalogue typé (suivent le changement de
 *  langue sans rechargement). */
import type { ReactNode } from "react";
import { Counter, Reveal, Spotlight, Tilt } from "@/components/motion";
import { useT } from "@/components/i18n-catalog";
import { MethodLink } from "@/components/method-link";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { SeasonStanding } from "../../players/_ranking/data";
import type {
  CareerMetric,
  GameRating,
  PersonalRecord,
  RatingForm,
} from "../../players/_ranking/ratings";
import { RankInsignia, RankProgress, useCareerLines } from "../../players/_ranking/insignia";
import type { CareerStanding } from "../../players/_ranking/tiers";
import { GradeChip, Sparkline, useFormatters } from "../../players/_ranking/form";
import type { PrefChoice, ProfilePreferences } from "@/lib/player-preferences";
import { prefNoteKey } from "@/lib/preferences-basis";
import { useI18n } from "@/components/i18n";
import { MedalButton } from "./medal-popover";
import { FavoriteStar } from "@/components/player-fav/favorite-star";
import {
  CAREER_COVERAGE_MIN,
  careerCoverageState,
  careerTotalShown,
  compactCount,
  eliminationsLabel,
  resourceShares,
  type CareerCoverageState,
  type CareerMetricTotal,
  type CareerTotals,
} from "@/lib/career-totals";
import { replayHref } from "@/lib/replay-url";

export type ProfileData =
  | { name: string; found: false }
  | {
      name: string;
      found: true;
      current: SeasonStanding | null;
      /** Grade de carrière (XP) — null : aucune XP enregistrée. */
      career: CareerStanding | null;
      history: SeasonStanding[];
      rankAllTime: number | null;
      stats: {
        games: number;
        wins: number;
        losses: number;
        winRate: number;
        points: number;
        medianImpactPct: number | null;
        mvps: number;
        bestStreak: number;
      };
      form: RatingForm;
      detailed: { v4Games: number; averages: Partial<Record<CareerMetric, number>> };
      records: PersonalRecord[];
      window: number;
      preferences: ProfilePreferences;
      /** Totaux de carrière (null : lecture indisponible). */
      totals: CareerTotals | null;
      recent: Array<{
        code: string;
        at: string;
        category: string;
        won: boolean;
        mvp: boolean;
        impactPct: number;
        durationS: number;
        /** Joueurs par équipe (1 = solo, 2 = duo, ≥ 3 = grandes équipes). */
        teamSize: number;
        nation: string;
        rating: GameRating | null;
        /** XP gagnées (null : pas encore calculées). */
        xp: number | null;
      }>;
    };

/** Sections rendues côté SERVEUR (P0, 19/12/2026) insérées dans la vue :
 *  courbe de la saison, coéquipiers, meilleurs temps. */
export interface ProfileInsightSlots {
  curve: ReactNode;
  teammates: ReactNode;
  fastest: ReactNode;
}

export function ProfileView({
  data,
  signedIn = false,
  insights,
}: {
  data: ProfileData;
  signedIn?: boolean;
  insights?: ProfileInsightSlots;
}) {
  const t = useT();
  if (!data.found) {
    return (
      <div className="pl-profile">
        <a className="pl-back" href="/players">
          <span aria-hidden="true">←</span> {t("players.profile.back")}
        </a>
        <div className="pl-empty ds-card">
          <h1 className="pl-empty-title">
            {t("players.profile.notFound.title", { name: data.name })}
          </h1>
          <p>{t("players.profile.notFound.body")}</p>
          <a className="pl-cta" href="/players">
            {t("players.profile.back")}
          </a>
        </div>
      </div>
    );
  }
  return <FoundProfile data={data} signedIn={signedIn} insights={insights} />;
}

function FoundProfile({
  data,
  signedIn,
  insights,
}: {
  data: Extract<ProfileData, { found: true }>;
  signedIn: boolean;
  insights?: ProfileInsightSlots;
}) {
  const t = useT();
  const f = useFormatters();
  const { current, stats: career, form } = data;
  const mode = (current?.category ?? "big") as "big" | "solo";
  const hasEstimated = form.estimated || data.recent.some((g) => g.rating?.estimated);

  return (
    <div className="pl-profile">
      <a
        className="pl-back"
        href={current ? `/players?season=${current.season}&cat=${current.category}` : "/players"}
      >
        <span aria-hidden="true">←</span> {t("players.profile.back")}
      </a>

      <Tilt max={3} className="pl-id ds-card" as="section">
        <div className="pl-id-main">
          <p className="ds-eyebrow">{t("players.profile.eyebrow")}</p>
          <h1 className="pl-id-name">{data.name}</h1>
          {/* 0033 — favori (compte si connecté, appareil sinon). */}
          <FavoriteStar name={data.name} signedIn={signedIn} />
          <ul className="pl-id-facts">
            {current ? (
              <li>
                <span className="pl-id-fact-label">{t("players.profile.seasonRank")}</span>
                <span className="ds-num pl-id-fact-value">
                  {current.standing.rank !== null
                    ? t("players.profile.rankOf", {
                        rank: f.int(current.standing.rank),
                        total: f.int(current.standing.total),
                      })
                    : "—"}
                </span>
                <span className="pl-id-fact-sub">
                  {t("players.profile.inMode", {
                    mode: t(`players.modes.${mode}` as CatalogKey),
                    season: current.season,
                  })}
                </span>
              </li>
            ) : null}
            {data.rankAllTime !== null ? (
              <li>
                <span className="pl-id-fact-label">{t("players.profile.allTime")}</span>
                <span className="ds-num pl-id-fact-value">#{f.int(data.rankAllTime)}</span>
              </li>
            ) : null}
            {form.average !== null && form.grade !== null ? (
              <li>
                <span className="pl-id-fact-label">{t("players.profile.stats.rating")}</span>
                <span className="pl-id-fact-value pl-id-rating">
                  <GradeChip grade={form.grade} score={f.one(form.average)} />
                  <Sparkline values={form.spark} width={88} height={24} />
                </span>
                <span className="pl-id-fact-sub">
                  {t("players.profile.records.window", { n: data.window })}
                </span>
              </li>
            ) : null}
          </ul>
        </div>
        <IdentityRank career={data.career} />
      </Tilt>

      <section className="pl-section" aria-labelledby="pl-career-title">
        <div className="pl-section-head">
          <h2 id="pl-career-title">{t("players.profile.career")}</h2>
          <p>{t("players.profile.careerNote")}</p>
          <MethodLink anchor="ladder" labelKey="methodology.link.profile" />
        </div>
        <dl className="pl-tiles">
          <Tile index={0} label={t("players.profile.stats.games")}>
            <Counter value={career.games} />
          </Tile>
          <Tile index={1} label={t("players.profile.stats.wins")}>
            <Counter value={career.wins} />
          </Tile>
          <Tile index={2} label={t("players.profile.stats.winrate")}>
            <Counter value={Math.round(career.winRate * 100)} format={(n) => `${Math.round(n)}%`} />
          </Tile>
          <Tile index={3} label={t("players.profile.stats.points")}>
            <Counter value={career.points} />
          </Tile>
          <Tile index={4} label={t("players.profile.stats.impact")}>
            {career.medianImpactPct !== null ? (
              <span className="ds-num">{career.medianImpactPct}%</span>
            ) : (
              "—"
            )}
          </Tile>
          <Tile index={5} label={t("players.profile.stats.mvps")}>
            <Counter value={career.mvps} />
          </Tile>
          <Tile index={6} label={t("players.profile.stats.streak")}>
            <Counter value={career.bestStreak} />
          </Tile>
        </dl>
      </section>

      {insights?.curve}

      <CareerTotalsSection totals={data.totals} />

      <section className="pl-section" aria-labelledby="pl-detail-title">
        <div className="pl-section-head">
          <h2 id="pl-detail-title">{t("players.profile.v4.title")}</h2>
          {data.detailed.v4Games > 0 ? (
            <p>{t("players.profile.v4.based", { n: data.detailed.v4Games })}</p>
          ) : null}
        </div>
        {data.detailed.v4Games > 0 ? (
          <dl className="pl-tiles">
            {(Object.entries(data.detailed.averages) as Array<[CareerMetric, number]>).map(
              ([metric, value], i) => (
                <Tile
                  key={metric}
                  index={i}
                  label={t(`players.profile.metric.${metric}` as CatalogKey)}
                >
                  <span className="ds-num">
                    {metric === "res_per_min" ? f.one(value) : f.int(value)}
                  </span>
                </Tile>
              ),
            )}
          </dl>
        ) : (
          <p className="pl-notice">{t("players.profile.v4.none")}</p>
        )}
      </section>

      <Preferences prefs={data.preferences} />

      <div className="pl-split">
        <section className="pl-section" aria-labelledby="pl-recent-title">
          <div className="pl-section-head">
            <h2 id="pl-recent-title">{t("players.profile.recent.title")}</h2>
            <MethodLink anchor="rating" labelKey="methodology.link.rating" />
          </div>
          {data.recent.length === 0 ? (
            <p className="pl-notice">{t("players.profile.recent.empty")}</p>
          ) : (
            <ol className="pl-games">
              {data.recent.map((g, i) => (
                <Reveal key={g.code} as="li" index={i} className="pl-game-item">
                  <Spotlight className="pl-game ds-card">
                    <a
                      className="pl-game-link"
                      href={replayHref(g.code, data.name)}
                      title={t("players.profile.recent.open")}
                    >
                      <span className="pl-game-result" data-won={g.won ? "" : undefined}>
                        {g.won ? t("players.profile.recent.win") : t("players.profile.recent.loss")}
                      </span>
                      <span className="ds-sr-only">
                        {" "}
                        {f.day(g.at)} — {t("players.profile.recent.open")}
                      </span>
                    </a>
                    <span className="pl-game-meta">
                      <time dateTime={g.at} className="ds-num">
                        {f.day(g.at)}
                      </time>
                      <span>
                        {t(
                          `players.ladderModes.${g.category !== "solo" ? "big" : g.teamSize === 2 ? "duo" : "solo"}` as CatalogKey,
                        )}
                      </span>
                      {g.nation ? <span>{g.nation}</span> : null}
                      <span className="ds-num">{f.duration(g.durationS * 1000)}</span>
                    </span>
                    <span className="pl-game-stats">
                      {g.mvp ? (
                        <span className="pl-game-mvp">{t("players.profile.recent.mvp")}</span>
                      ) : null}
                      {g.xp !== null ? (
                        <span className="ds-num pl-game-xp">{t("xp.gained", { xp: g.xp })}</span>
                      ) : null}
                      <span className="ds-num pl-game-impact">
                        {t("players.profile.recent.impact", { pct: g.impactPct })}
                      </span>
                      {g.rating ? (
                        <span className="pl-game-rating">
                          <GradeChip grade={g.rating.grade} score={f.one(g.rating.score)} />
                          {g.rating.estimated ? (
                            <abbr className="pl-est" title={t("players.rating.estimated")}>
                              {t("players.profile.recent.estimated")}
                            </abbr>
                          ) : null}
                        </span>
                      ) : (
                        <span className="pl-game-norating">
                          {t("players.profile.recent.noRating")}
                        </span>
                      )}
                    </span>
                  </Spotlight>
                </Reveal>
              ))}
            </ol>
          )}
        </section>

        <section className="pl-section" aria-labelledby="pl-records-title">
          <div className="pl-section-head">
            <h2 id="pl-records-title">{t("players.profile.records.title")}</h2>
            <p>{t("players.profile.records.window", { n: data.window })}</p>
          </div>
          {data.records.length === 0 ? (
            <p className="pl-notice">{t("players.profile.records.none")}</p>
          ) : (
            <ul className="pl-records">
              {data.records.map((r, i) => (
                <Reveal key={r.metric} as="li" index={i}>
                  <Spotlight className="pl-record ds-card">
                    <span className="pl-record-label">
                      {t(`players.profile.metric.${r.metric}` as CatalogKey)}
                    </span>
                    <span className="pl-record-value ds-num">
                      {r.metric === "rating"
                        ? f.one(r.value)
                        : r.metric === "bronze_ms"
                          ? f.duration(r.value)
                          : f.int(r.value)}
                    </span>
                    <a className="pl-record-link" href={replayHref(r.code, data.name)}>
                      {t("players.profile.records.set", { date: f.day(r.at) })}
                    </a>
                  </Spotlight>
                </Reveal>
              ))}
            </ul>
          )}
        </section>
      </div>

      {insights?.teammates}
      {insights?.fastest}

      {data.history.length > 0 ? (
        <section className="pl-section" aria-labelledby="pl-history-title">
          <div className="pl-section-head">
            <h2 id="pl-history-title">{t("players.profile.history.title")}</h2>
          </div>
          <ol className="pl-history">
            {data.history.map((s) => (
              <li key={`${s.season}-${s.category}`} className="pl-history-item ds-card">
                <span className="pl-history-text">
                  <a
                    className="pl-history-season"
                    href={`/players?season=${s.season}&cat=${s.category}`}
                  >
                    <span className="ds-num">{f.season(s.season)}</span> ·{" "}
                    {t(`players.modes.${s.category}` as CatalogKey)}
                  </a>
                  <span className="pl-history-tier">
                    {s.standing.topPercent !== null && s.standing.percentile !== null ? (
                      <span className="ds-num">
                        {t("rank.top", {
                          pct: s.standing.topPercent,
                          mode: t(`players.modeNoun.${s.category}` as CatalogKey),
                          season: f.season(s.season),
                        })}
                      </span>
                    ) : (
                      t("rank.unranked")
                    )}
                  </span>
                </span>
                <span className="pl-history-nums ds-num">
                  <span>{t("players.profile.history.points", { n: f.int(s.points) })}</span>
                  <span>{t("players.profile.history.games", { n: f.int(s.games) })}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {hasEstimated ? <p className="pl-note">{t("players.profile.estimatedNote")}</p> : null}
    </div>
  );
}

function IdentityRank({ career }: { career: CareerStanding | null }) {
  const t = useT();
  const { tierName, lines } = useCareerLines(career);
  const generals = career !== null && career.group === "generals";
  return (
    <div
      className="pl-id-rank"
      data-tier={career ? career.tier : "none"}
      data-metal={career?.metal}
      data-shared={career?.shared ? "" : undefined}
    >
      <RankInsignia career={career} size={92} interactive className="pl-id-insignia" />
      <div className="pl-id-rank-text">
        <p className="pl-id-tier">{tierName}</p>
        {lines.slice(0, 2).map((line) => (
          <p key={line} className="pl-id-rank-line">
            {line}
          </p>
        ))}
        {generals ? <p className="pl-id-rank-line">{t("rank.generalsNote")}</p> : null}
        {career?.tier === "marshal" ? <p className="pl-id-rank-line">{t("rank.marshalNote")}</p> : null}
        {career?.shared ? <p className="pl-id-rank-line">{t("rank.shared")}</p> : null}
        <RankProgress career={career} />
        <p className="pl-id-rank-note">
          {t("xp.observed")}{" "}
          <a href="/players/xp" className="pl-id-rank-link">
            {t("xp.how")}
          </a>
        </p>
      </div>
    </div>
  );
}

function Tile({
  label,
  index,
  children,
}: {
  label: string;
  index: number;
  children: React.ReactNode;
}) {
  return (
    <Reveal index={index} className="pl-tile ds-card">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </Reveal>
  );
}

/* ─── Préférences de jeu (09/12/2026) ─── */

function Preferences({ prefs }: { prefs: ProfilePreferences }) {
  const t = useT();
  const empty =
    prefs.countries.length === 0 &&
    prefs.bronzeNations.length === 0 &&
    prefs.ages.length === 0 &&
    prefs.medals.length === 0;
  return (
    <section className="pl-section pl-pref" aria-labelledby="pl-pref-title">
      <div className="pl-section-head">
        <h2 id="pl-pref-title">{t("players.profile.pref.title")}</h2>
        <p>{t(prefNoteKey(prefs.basis), { n: prefs.games })}</p>
      </div>
      {empty ? (
        <p className="pl-notice">{t("players.profile.pref.empty")}</p>
      ) : (
        <>
          <div className="pl-pref-grid">
            <ChoiceCard
              index={0}
              id="pl-pref-countries"
              title={t("players.profile.pref.countries.title")}
              hint={t("players.profile.pref.countries.hint")}
              choices={prefs.countries}
            />
            <ChoiceCard
              index={1}
              id="pl-pref-nations"
              title={t("players.profile.pref.nations.title")}
              hint={t("players.profile.pref.nations.hint")}
              choices={prefs.bronzeNations}
            />
            <MedalCard index={2} prefs={prefs} />
          </div>
          <UnitsCard prefs={prefs} />
        </>
      )}
    </section>
  );
}

function ChoiceCard({
  index,
  id,
  title,
  hint,
  choices,
}: {
  index: number;
  id: string;
  title: string;
  hint: string;
  choices: PrefChoice[];
}) {
  const t = useT();
  return (
    <Reveal index={index} className="pl-pref-card ds-card">
      <h3 id={id} className="pl-pref-card-title">
        {title}
      </h3>
      <p className="pl-pref-hint">{hint}</p>
      {choices.length === 0 ? (
        <p className="pl-pref-none">{t("players.profile.pref.noData")}</p>
      ) : (
        <ol className="pl-pref-bars" aria-labelledby={id}>
          {choices.map((c, i) => (
            <li key={c.id} className="pl-pref-bar" data-first={i === 0 ? "" : undefined}>
              <span className="pl-pref-bar-label">{c.label}</span>
              <span className="pl-pref-bar-value ds-num">
                {t("players.profile.pref.gamesShare", { n: c.count, pct: c.sharePct })}
              </span>
              <span className="pl-pref-track" aria-hidden="true">
                <span className="pl-pref-fill" style={{ width: `${c.barPct}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </Reveal>
  );
}

function MedalCard({ index, prefs }: { index: number; prefs: ProfilePreferences }) {
  const t = useT();
  return (
    <Reveal index={index} className="pl-pref-card ds-card">
      <h3 id="pl-pref-medals" className="pl-pref-card-title">
        {t("players.profile.pref.medals.title")}
      </h3>
      <p className="pl-pref-hint">
        {t("players.profile.pref.medals.hint", { n: prefs.totalMedals })}
      </p>
      {prefs.medals.length === 0 ? (
        <p className="pl-pref-none">{t("players.profile.pref.noData")}</p>
      ) : (
        <ul className="pl-pref-medals" aria-labelledby="pl-pref-medals">
          {prefs.medals.map((m) => (
            <li key={m.key} className="pl-pref-medal" data-tier={m.tier}>
              <MedalButton medal={m} basis={prefs.basis} />
            </li>
          ))}
        </ul>
      )}
    </Reveal>
  );
}

function UnitsCard({ prefs }: { prefs: ProfilePreferences }) {
  const t = useT();
  const f = useFormatters();
  /** Quantité moyenne produite : 1 décimale sous 100 (12,4), entier
   *  au-delà — cohérent avec averageLabel de /stats. */
  const formatAvg = (n: number) => (Math.abs(n) < 100 ? f.one(n) : f.int(Math.round(n)));
  return (
    <Reveal index={3} className="pl-pref-card pl-pref-units ds-card">
      <h3 id="pl-pref-units" className="pl-pref-card-title">
        {t("players.profile.pref.units.title")}
      </h3>
      <p className="pl-pref-hint">{t("players.profile.pref.units.hint")}</p>
      {prefs.ages.length === 0 ? (
        <p className="pl-pref-none">{t("players.profile.pref.units.none")}</p>
      ) : (
        <ul className="pl-pref-ages" aria-labelledby="pl-pref-units">
          {prefs.ages.map((age) => {
            const ageName = t(`replay.ui.units.ages.${age.bucket}` as CatalogKey);
            return (
              <li key={age.bucket} className="pl-pref-age">
                <h4 className="pl-pref-age-title" id={`pl-pref-age-${age.bucket}`}>
                  <img src={age.icon} alt="" width={20} height={20} loading="lazy" decoding="async" />
                  {ageName}
                </h4>
                <ol className="pl-pref-unit-list" aria-labelledby={`pl-pref-age-${age.bucket}`}>
                  {age.units.map((u) => (
                    <li key={u.gameId} className="pl-pref-unit">
                      <img
                        className="pl-pref-unit-icon"
                        src={u.icon}
                        alt=""
                        width={36}
                        height={36}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className="pl-pref-unit-name">{u.name}</span>
                      {/* Mission C (11/12) : quantité moyenne produite par
                          partie = métrique PRINCIPALE ; nombre de parties
                          où l'unité est top-3 de son ère = sous-info. */}
                      <span className="pl-pref-unit-metric">
                        <span className="pl-pref-unit-avg ds-num">
                          {t("players.profile.pref.units.avg", {
                            n: formatAvg(u.avg),
                          })}
                        </span>
                        <span className="pl-pref-unit-games">
                          {t("players.profile.pref.units.games", { n: u.games })}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              </li>
            );
          })}
        </ul>
      )}
    </Reveal>
  );
}

/* ─── Totaux de carrière (09/12/2026) ─── */

export function CareerTotalsSection({ totals }: { totals: CareerTotals | null }) {
  const t = useT();
  const { locale } = useI18n();
  const f = useFormatters();
  if (!totals || totals.games === 0) {
    return (
      <section className="pl-section pl-tot" aria-labelledby="pl-tot-title">
        <div className="pl-section-head">
          <h2 id="pl-tot-title">{t("players.profile.totals.title")}</h2>
        </div>
        <p className="pl-notice">{t("players.profile.totals.empty")}</p>
      </section>
    );
  }
  const big = (n: number) => compactCount(n, locale);
  const exact = (n: number) => f.int(n);
  /** État de couverture (seuil CAREER_COVERAGE_MIN) : total affiché
   *  seulement au-dessus du seuil ; « sur N parties » si partiel ; en
   *  dessous, état « donnée trop rare » (N/M), jamais un total trompeur. */
  const stateOf = (m: CareerMetricTotal) => careerCoverageState(m, totals.games);
  const coverage = (m: CareerMetricTotal) =>
    stateOf(m) === "partial"
      ? t("players.profile.totals.coverage", { n: f.int(m.games), total: f.int(totals.games) })
      : null;
  const rare = (m: CareerMetricTotal) =>
    t("players.profile.totals.rare", {
      n: f.int(m.games),
      total: f.int(totals.games),
      pct: Math.round(CAREER_COVERAGE_MIN * 100),
    });
  const card = (m: CareerMetricTotal) => ({ state: stateOf(m), coverage: coverage(m), rare: rare(m) });
  const [food, wood, iron] = resourceShares(
    totals.resources.food,
    totals.resources.wood,
    totals.resources.iron,
  );
  const res = totals.resources;
  return (
    <section className="pl-section pl-tot" aria-labelledby="pl-tot-title">
      <div className="pl-section-head">
        <h2 id="pl-tot-title">{t("players.profile.totals.title")}</h2>
        <p>{t("players.profile.totals.note", { n: f.int(totals.games) })}</p>
      </div>
      <dl className="pl-tot-grid">
        <TotalCard
          index={0}
          wide
          label={t("players.profile.totals.resources.label")}
          display={big(res.value)}
          exact={exact(res.value)}
          {...card(res)}
        >
          {careerTotalShown(stateOf(res)) && res.value > 0 ? (
            <>
              <span className="pl-tot-stack" aria-hidden="true">
                <span className="pl-tot-seg" data-res="food" style={{ width: `${food}%` }} />
                <span className="pl-tot-seg" data-res="wood" style={{ width: `${wood}%` }} />
                <span className="pl-tot-seg" data-res="iron" style={{ width: `${iron}%` }} />
              </span>
              <ul className="pl-tot-legend">
                {(
                  [
                    ["food", res.food, food],
                    ["wood", res.wood, wood],
                    ["iron", res.iron, iron],
                  ] as const
                ).map(([key, value, pct]) => (
                  <li key={key} data-res={key}>
                    <span className="pl-tot-swatch" aria-hidden="true" />
                    <span className="pl-tot-legend-name">
                      {t(`players.profile.totals.resources.${key}` as CatalogKey)}
                    </span>
                    <span className="pl-tot-legend-value ds-num" title={exact(value)}>
                      {big(value)} · {pct} %
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </TotalCard>
        <TotalCard
          index={1}
          label={t("players.profile.totals.researches.label")}
          display={big(totals.researches.value)}
          exact={exact(totals.researches.value)}
          {...card(totals.researches)}
        />
        <TotalCard
          index={2}
          label={t("players.profile.totals.unitsBuilt.label")}
          display={big(totals.unitsBuilt.value)}
          exact={exact(totals.unitsBuilt.value)}
          {...card(totals.unitsBuilt)}
          notMeasured={t("players.profile.totals.unitsBuilt.notMeasured")}
          sub={
            careerTotalShown(stateOf(totals.unitsBuilt))
              ? t("players.profile.totals.unitsBuilt.buildings", {
                  n: big(totals.unitsBuilt.buildings),
                })
              : null
          }
        />
        <TotalCard
          index={3}
          label={t("players.profile.totals.unitsKilled.label")}
          display={big(totals.unitsKilled.value)}
          exact={exact(totals.unitsKilled.value)}
          {...card(totals.unitsKilled)}
          notMeasured={t("players.profile.totals.unitsKilled.notMeasured")}
          sub={
            careerTotalShown(stateOf(totals.enemyUnitsKilled))
              ? t("players.profile.totals.unitsKilled.enemy", {
                  n: big(totals.enemyUnitsKilled.value),
                  games: f.int(totals.enemyUnitsKilled.games),
                })
              : t("players.profile.totals.unitsKilled.hint")
          }
        />
        <TotalCard
          index={4}
          label={t("players.profile.totals.buildingsDestroyed.label")}
          display={big(totals.buildingsDestroyed.value)}
          exact={exact(totals.buildingsDestroyed.value)}
          {...card(totals.buildingsDestroyed)}
        />
        <TotalCard
          index={5}
          label={t("players.profile.totals.eliminations.label")}
          display={eliminationsLabel(totals.eliminations.value, locale)}
          exact={eliminationsLabel(totals.eliminations.value, locale)}
          {...card(totals.eliminations)}
          sub={t("players.profile.totals.eliminations.hint")}
        />
      </dl>
      <p className="pl-note">{t("players.profile.totals.method")}</p>
    </section>
  );
}

function TotalCard({
  index,
  label,
  display,
  exact,
  state,
  coverage,
  rare,
  sub,
  notMeasured,
  wide,
  children,
}: {
  index: number;
  label: string;
  display: string;
  exact: string;
  state: CareerCoverageState;
  coverage: string | null;
  /** Message « donnée trop rare : N/M parties » (état rare). */
  rare: string;
  sub?: string | null;
  /** Message « non mesuré » propre à la métrique (défaut : date de début). */
  notMeasured?: string;
  wide?: boolean;
  children?: React.ReactNode;
}) {
  const t = useT();
  const measured = careerTotalShown(state);
  return (
    <Reveal index={index} className={`pl-tot-card ds-card${wide ? " pl-tot-card--wide" : ""}`}>
      <dt className="pl-tot-label">{label}</dt>
      <dd className="pl-tot-body" data-coverage={state}>
        {measured ? (
          <span className="pl-tot-value ds-num" title={display !== exact ? exact : undefined}>
            <span aria-hidden={display !== exact ? true : undefined}>{display}</span>
            {display !== exact ? <span className="ds-sr-only">{exact}</span> : null}
          </span>
        ) : (
          <>
            <span className="pl-tot-value pl-tot-value--none" aria-hidden="true">
              —
            </span>
            <span className="pl-tot-sub">
              {state === "rare" ? rare : (notMeasured ?? t("players.profile.totals.notMeasured"))}
            </span>
          </>
        )}
        {measured && sub ? <span className="pl-tot-sub">{sub}</span> : null}
        {measured && coverage ? <span className="pl-tot-cov">{coverage}</span> : null}
        {measured ? children : null}
      </dd>
    </Reveal>
  );
}

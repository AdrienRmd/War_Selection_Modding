"use client";
/** Vue du profil joueur (refonte M5a). Données sérialisées par la page
 *  serveur ; libellés via le catalogue typé (suivent le changement de
 *  langue sans rechargement). */
import { Counter, Reveal, Spotlight, Tilt } from "@/components/motion";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { SeasonStanding } from "../../players/_ranking/data";
import type {
  CareerMetric,
  GameRating,
  PersonalRecord,
  RatingForm,
} from "../../players/_ranking/ratings";
import { RankInsignia, RankProgress, useStandingLines } from "../../players/_ranking/insignia";
import { GradeChip, Sparkline, useFormatters } from "../../players/_ranking/form";
import type { PrefChoice, ProfilePreferences } from "@/lib/player-preferences";

export type ProfileData =
  | { name: string; found: false }
  | {
      name: string;
      found: true;
      current: SeasonStanding | null;
      history: SeasonStanding[];
      rankAllTime: number | null;
      career: {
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
      recent: Array<{
        code: string;
        at: string;
        category: string;
        won: boolean;
        mvp: boolean;
        impactPct: number;
        durationS: number;
        nation: string;
        rating: GameRating | null;
      }>;
    };

const replayHref = (code: string, name: string) =>
  `/replay?code=${encodeURIComponent(code)}&p=${encodeURIComponent(name)}`;

export function ProfileView({ data }: { data: ProfileData }) {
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
  return <FoundProfile data={data} />;
}

function FoundProfile({ data }: { data: Extract<ProfileData, { found: true }> }) {
  const t = useT();
  const f = useFormatters();
  const { current, career, form } = data;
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
        {current ? <IdentityRank standing={current} mode={mode} /> : null}
      </Tilt>

      <section className="pl-section" aria-labelledby="pl-career-title">
        <div className="pl-section-head">
          <h2 id="pl-career-title">{t("players.profile.career")}</h2>
          <p>{t("players.profile.careerNote")}</p>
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
                        {t(`players.modes.${g.category === "solo" ? "solo" : "big"}` as CatalogKey)}
                      </span>
                      {g.nation ? <span>{g.nation}</span> : null}
                      <span className="ds-num">{f.duration(g.durationS * 1000)}</span>
                    </span>
                    <span className="pl-game-stats">
                      {g.mvp ? (
                        <span className="pl-game-mvp">{t("players.profile.recent.mvp")}</span>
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

      {data.history.length > 0 ? (
        <section className="pl-section" aria-labelledby="pl-history-title">
          <div className="pl-section-head">
            <h2 id="pl-history-title">{t("players.profile.history.title")}</h2>
          </div>
          <ol className="pl-history">
            {data.history.map((s) => (
              <li key={`${s.season}-${s.category}`} className="pl-history-item ds-card">
                <RankInsignia
                  standing={s.standing}
                  mode={s.category}
                  season={s.season}
                  size={34}
                  interactive
                />
                <span className="pl-history-text">
                  <a
                    className="pl-history-season"
                    href={`/players?season=${s.season}&cat=${s.category}`}
                  >
                    <span className="ds-num">{f.season(s.season)}</span> ·{" "}
                    {t(`players.modes.${s.category}` as CatalogKey)}
                  </a>
                  <span className="pl-history-tier">
                    {s.standing.percentile === null
                      ? t("rank.unranked")
                      : t(`rank.tiers.${s.standing.tier}` as CatalogKey)}
                    {s.standing.topPercent !== null ? (
                      <span className="ds-num">{t("rank.topShort", { pct: s.standing.topPercent })}</span>
                    ) : null}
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

function IdentityRank({ standing, mode }: { standing: SeasonStanding; mode: "big" | "solo" }) {
  const { tierName, lines } = useStandingLines(standing.standing, mode, standing.season);
  return (
    <div className="pl-id-rank" data-tier={standing.standing.tier}>
      <RankInsignia
        standing={standing.standing}
        mode={mode}
        season={standing.season}
        size={92}
        interactive
        className="pl-id-insignia"
      />
      <div className="pl-id-rank-text">
        <p className="pl-id-tier">{tierName}</p>
        {lines.slice(0, 2).map((line) => (
          <p key={line} className="pl-id-rank-line">
            {line}
          </p>
        ))}
        <RankProgress standing={standing.standing} />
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
        <p>{t("players.profile.pref.note", { n: prefs.games })}</p>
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
              <img src={m.icon} alt="" width={32} height={32} loading="lazy" decoding="async" />
              <span className="pl-pref-medal-name">
                {t(`players.profile.pref.medalNames.${m.key}` as CatalogKey)}
              </span>
              <span className="pl-pref-medal-count ds-num">
                {t("players.profile.pref.times", { n: m.count })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Reveal>
  );
}

function UnitsCard({ prefs }: { prefs: ProfilePreferences }) {
  const t = useT();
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
                      <span className="pl-pref-unit-games ds-num">
                        {t("players.profile.pref.units.games", { n: u.games })}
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

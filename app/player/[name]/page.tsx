import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { playerProfile } from "@/lib/player-profile";
import { profilePreferences } from "@/lib/player-preferences";
import { playerCareerTotals } from "@/lib/player-career-totals";
import {
  PROFILE_GAMES_WINDOW,
  careerStanding,
  currentStanding,
  playerStandings,
  profileGames,
  withFacts,
} from "../../players/_ranking/data";
import { careerAverages, personalRecords, ratingForm } from "../../players/_ranking/ratings";
import { ProfileView, type ProfileData } from "./profile-view";
import { identity } from "@/lib/atlas-server";
import { playerInsights } from "@/lib/insights-server";
import { FastestSection, PointsCurveSection, TeammatesSection } from "./insights-sections";
import "../../insights.css";
import "../../players/_ranking/ranking.css";
import "./preferences.css";
import "./totals.css";
import "../../player-fav.css";

export const dynamic = "force-dynamic";

/** vinext livre les params de PAGE sous forme ENCODÉE (canonicalisée) :
 *  seuls les route handlers reçoivent des params décodés (vinext
 *  routing/utils normalizeMatchedParamsForRoute → canonicalizeAppPageParams
 *  pour les pages, decodeMatchedParams pour les handlers). Un seul
 *  décodage ici — et robuste : une séquence « % » mal formée (préservée
 *  telle quelle par le repli de canonicalizeAppPageParam) replie sur le
 *  segment brut au lieu de lever URIError → jamais de 500, état vide.
 *  Vérifié empiriquement : /player/100%2525Man → profil « 100%25Man »,
 *  /player/Caf%C3%A9 → « Café » (un seul décodage, pas de double). */
function playerNameFromSegment(segment: string): string {
  try {
    return decodeURIComponent(segment).slice(0, 40);
  } catch {
    return segment.slice(0, 40);
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ name: string }>;
}): Promise<Metadata> {
  const { name } = await params;
  const locale = await requestLocale();
  const trimmed = playerNameFromSegment(name);
  const base = await pageMetadata("players", `/player/${encodeURIComponent(trimmed)}`);
  // OG riche quand le profil existe (points/parties), discret sinon — et
  // indexation réservée aux profils avec données (V4).
  const profile = await playerProfile(trimmed, locale);
  if (!profile.found) {
    return {
      ...base,
      title: `${trimmed} | WS ATLAS`,
      robots: { index: false, follow: true },
    };
  }
  const view = profile.views.find((v) => v.key === "all") ?? profile.views[0];
  return {
    ...base,
    title: `${trimmed} · ${view.points} pts | WS ATLAS`,
    description: `${trimmed} — ${view.games} games, ${view.winRatePct}% win rate, ${view.points} points, median impact ${view.medianImpactPct ?? "–"}%.`,
    openGraph: {
      ...base.openGraph,
      title: `${trimmed} · Player profile | WS ATLAS`,
      description: `${view.games} games · ${view.winRatePct}% wins · ${view.points} points`,
    },
    robots: { index: true, follow: true },
  };
}

/** /player/[name] — profil joueur (refonte M5a) : identité, grade de
 *  carrière XP (22 grades, 10/12) + progression, percentile de saison en
 *  secondaire, carrière (registre replay_player_games), performance
 *  détaillée v4 quand disponible (repli v3 propre), dernières parties
 *  notées, records personnels, préférences de jeu (pays, nations, unités
 *  par âge, médailles — 09/12), totaux de carrière (ressources, recherches,
 *  troupes, destructions, éliminations — 09/12), historique des saisons. Joueur inconnu →
 *  état vide gracieux. */
export default async function PlayerPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const locale = await requestLocale();
  const playerName = playerNameFromSegment(name);
  const [profile, { user }] = await Promise.all([playerProfile(playerName, locale), identity()]);
  let data: ProfileData = { name: profile.name, found: false };
  let insightSlots: Parameters<typeof ProfileView>[0]["insights"];
  if (profile.found) {
    const [standings, games, totals, career, ins] = await Promise.all([
      playerStandings(profile.name),
      profileGames(profile.name),
      playerCareerTotals(profile.name),
      careerStanding(profile.name),
      playerInsights(profile.name, profile.currentSeason),
    ]);
    // P0-2/3/4 (19/12/2026) : sections rendues SERVEUR, passées en slots.
    // Courbe = pointsCurve de la vue « current » (mois ATLAS courant).
    const seasonView = profile.views.find((v) => v.key === "current");
    insightSlots = {
      curve: (
        <PointsCurveSection
          name={profile.name}
          season={profile.currentSeason}
          steps={seasonView?.pointsCurve ?? []}
          locale={locale}
        />
      ),
      teammates: <TeammatesSection data={ins.teammates} locale={locale} />,
      fastest: <FastestSection name={profile.name} data={ins.fastest} locale={locale} />,
    };
    const current = await currentStanding(profile.name, standings);
    const all = profile.views.find((v) => v.key === "all") ?? profile.views[0];
    const nations = new Map(all.recentGames.map((g) => [g.code, g.nationLabel]));
    const factual = withFacts(games);
    const form = ratingForm([...factual].reverse().map((g) => g.facts.rating));
    data = {
      name: profile.name,
      found: true,
      current,
      career,
      history: standings,
      rankAllTime: profile.rankAllTime,
      stats: {
        games: all.games,
        wins: all.wins,
        losses: all.losses,
        winRate: all.games > 0 ? all.wins / all.games : 0,
        points: all.points,
        medianImpactPct: all.medianImpactPct,
        mvps: all.topTeamCount,
        bestStreak: all.bestStreak,
      },
      form,
      detailed: careerAverages(factual),
      records: personalRecords(factual),
      window: Math.min(PROFILE_GAMES_WINDOW, all.games),
      // Préférences de jeu : base annuelle (depuis le 1ᵉʳ janvier) si le
      // joueur a joué cette année, repli sur toutes les parties sinon.
      preferences: profilePreferences(
        profile.views.find((v) => v.key === "year") ?? all,
        locale,
      ),
      totals,
      recent: games.slice(0, 10).map((g) => ({
        code: g.code,
        at: g.at,
        category: g.category,
        won: g.won === 1,
        mvp: g.mvp === 1,
        impactPct: g.impactPct,
        durationS: g.durationS,
        teamSize: g.teamSize,
        nation: nations.get(g.code) ?? "",
        rating: g.facts?.rating ?? null,
        xp: g.xp,
      })),
    };
  }
  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page pl-page--profile">
        <ProfileView data={data} signedIn={!!user} insights={insightSlots} />
      </main>
      <AtlasFooter />
    </>
  );
}

import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { listSeasons, seasonOf } from "@/lib/replay-stats";
import { isStatsCategory, pickSeason, type StatsCategory } from "@/lib/season-averages";
import { seasonAverages } from "@/lib/season-averages-server";
import { unitsByAgeCommunities } from "@/lib/units-by-age-communities-server";
import { StatsView } from "./stats-view";
import "../pages-ds.css";
import "../players/_ranking/ranking.css";
import "./stats.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("stats");
}

/** Saisons connues — panne D1 → mois courant seul (la vue affiche alors le
 *  repli « indisponible » via seasonAverages = null). */
async function safeSeasons(): Promise<string[]> {
  try {
    return await listSeasons();
  } catch {
    return [seasonOf(Date.now())];
  }
}

/** /stats — « Statistique » : ce que font les joueurs en moyenne dans une
 *  partie (par joueur et par partie), filtrable par mois et par mode.
 *  Paramètres GET : season (AAAA-MM, validé contre les saisons connues),
 *  cat (all|big|solo, défaut all). Rendu 100 % serveur, liens natifs. */
export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; cat?: string }>;
}) {
  const params = await searchParams;
  const seasons = await safeSeasons();
  const season = pickSeason(seasons, params.season);
  const category: StatsCategory = isStatsCategory(params.cat) ? params.cat : "all";
  const [averages, communities] = await Promise.all([
    seasonAverages(season, category),
    unitsByAgeCommunities(season, category),
  ]);

  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page st-page">
        <StatsView
          seasons={seasons}
          season={season}
          category={category}
          averages={averages}
          communities={communities}
        />
      </main>
      <AtlasFooter />
    </>
  );
}

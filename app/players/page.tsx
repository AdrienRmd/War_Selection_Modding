import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { listSeasons, type ReplayCategory } from "@/lib/replay-stats";
import { careerStandings, categoryCounts, formsFor, seasonLadder } from "./_ranking/data";
import { isLadderSort, normalizeQuery, pageOf, type LadderSort } from "./_ranking/ladder";
import { FORM_WINDOW } from "./_ranking/ratings";
import { PlayersView } from "./players-view";
import "./_ranking/ranking.css";
import "../player-fav.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("players");
}

const isCategory = (value: string | undefined): value is ReplayCategory =>
  value === "big" || value === "solo";

/** /players — classement saisonnier (refonte M5a).
 *  Paramètres GET : season, cat (big|solo), sort, q, page. Tout est rendu
 *  serveur (liens natifs, fonctionne sans JS) ; seule la note de forme des
 *  joueurs affichés est diffusée en streaming (Suspense → squelettes).
 *  Mode par défaut : big, bascule sur l'autre s'il est seul à avoir des
 *  lignes (choix explicite toujours respecté). */
export default async function Players({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    cat?: string;
    sort?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const seasons = await listSeasons();
  const season = seasons.includes(params.season ?? "") ? params.season! : seasons[0];
  const counts = await categoryCounts(season);
  const explicit = isCategory(params.cat);
  let mode: ReplayCategory = explicit ? (params.cat as ReplayCategory) : "big";
  if (!explicit && counts[mode] === 0 && counts[mode === "big" ? "solo" : "big"] > 0)
    mode = mode === "big" ? "solo" : "big";
  const sort: LadderSort = isLadderSort(params.sort) ? params.sort : "points";
  const query = normalizeQuery(params.q);
  const requestedPage = Number.parseInt(params.page ?? "1", 10);

  const { rows } = await seasonLadder(season, mode);
  const page = pageOf(rows, {
    query,
    sort,
    page: Number.isFinite(requestedPage) ? requestedPage : 1,
  });
  const showPodium = page.page === 1 && !query && sort === "points" && rows.length >= 3;
  const podium = showPodium ? rows.slice(0, 3) : [];
  const lastGame = rows.reduce((max, r) => (r.lastPlayed > max ? r.lastPlayed : max), "");
  // Grades de carrière (XP) des seuls joueurs affichés (≤ 28 lectures PK).
  const careers = await careerStandings([...podium, ...page.rows].map((r) => r.name));
  // Promesse NON attendue : diffusée vers le client (Suspense par cellule).
  const forms = formsFor(
    season,
    mode,
    [...podium, ...page.rows].map((r) => r.name),
  ).catch(() => ({}));

  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page">
        <PlayersView
          seasons={seasons}
          season={season}
          mode={mode}
          sort={sort}
          query={query}
          counts={counts}
          lastGame={lastGame}
          page={page}
          podium={podium}
          careers={careers}
          forms={forms}
          formWindow={FORM_WINDOW}
        />
      </main>
      <AtlasFooter />
    </>
  );
}

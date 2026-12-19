import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { listSeasons } from "@/lib/replay-stats";
import {
  LADDER_MODES,
  careerStandings,
  categoryCounts,
  formsFor,
  isLadderMode,
  ladderMetrics,
  modeLadder,
  type LadderMode,
} from "./_ranking/data";
import { isLadderSort, normalizeQuery, pageOf, type LadderSort } from "./_ranking/ladder";
import { FORM_WINDOW } from "./_ranking/ratings";
import { PlayersView } from "./players-view";
import "./_ranking/ranking.css";
import "../player-fav.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("players");
}

/** /players — classement saisonnier (refonte M5a).
 *  Paramètres GET : season, cat (big|solo|duo — solo et duo séparés depuis
 *  le 16/12/2026), sort, q, page. Tout est rendu
 *  serveur (liens natifs, fonctionne sans JS) ; seule la note de forme des
 *  joueurs affichés est diffusée en streaming (Suspense → squelettes).
 *  Mode par défaut : big ; s'il est vide, premier mode non vide (choix
 *  explicite toujours respecté). */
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
  const explicit = isLadderMode(params.cat);
  let mode: LadderMode = explicit ? (params.cat as LadderMode) : "big";
  if (!explicit && counts[mode] === 0) mode = LADDER_MODES.find((m) => counts[m] > 0) ?? mode;
  const sort: LadderSort = isLadderSort(params.sort) ? params.sort : "points";
  const query = normalizeQuery(params.q);
  const requestedPage = Number.parseInt(params.page ?? "1", 10);

  const { rows } = await modeLadder(season, mode);
  const page = pageOf(rows, {
    query,
    sort,
    page: Number.isFinite(requestedPage) ? requestedPage : 1,
  });
  const showPodium = page.page === 1 && !query && sort === "points" && rows.length >= 3;
  const podium = showPodium ? rows.slice(0, 3) : [];
  const lastGame = rows.reduce((max, r) => (r.lastPlayed > max ? r.lastPlayed : max), "");
  // Grades de carrière (XP) des seuls joueurs affichés (≤ 28 lectures PK).
  // Grades + impact moyen / MMR (P0-1) des seuls joueurs affichés : deux
  // lots bornés en parallèle (≤ 28 pseudos, aucun N+1).
  const shown = [...podium, ...page.rows].map((r) => r.name);
  const [careers, metrics] = await Promise.all([
    careerStandings(shown),
    ladderMetrics(season, mode, page.rows.map((r) => r.name)),
  ]);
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
          metrics={metrics}
          forms={forms}
          formWindow={FORM_WINDOW}
        />
      </main>
      <AtlasFooter />
    </>
  );
}

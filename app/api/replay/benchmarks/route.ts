import { HttpError, json } from "@/lib/atlas-server";
import { ALL_SEASONS, getBenchmarks, isBenchmarkMode, isBenchmarkSeason } from "@/lib/replay-benchmarks";
export const dynamic = "force-dynamic";

/** GET /api/replay/benchmarks?mode=big|solo&season=AAAA-MM|all (refonte M1)
 *  — quantiles globaux (p10…p99, n) par métrique de la tranche demandée,
 *  contrat `BenchmarksResponse` (lib/replay/rating.ts). Public, lecture
 *  seule ; seules les métriques avec n ≥ BENCHMARK_MIN_N sont présentes (le
 *  client calcule le percentile par interpolation, repli intra-partie
 *  sinon). Saison absente ⇒ « all ». Cache court navigateur/CDN (5 min) :
 *  la table est recalculée au plus toutes les 10 min par tranche. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const mode = url.searchParams.get("mode");
    const season = url.searchParams.get("season") || ALL_SEASONS;
    if (!isBenchmarkMode(mode)) throw new HttpError(400, "模式无效（big / solo）。 / Invalid mode (big / solo).");
    if (!isBenchmarkSeason(season))
      throw new HttpError(400, "赛季无效（YYYY-MM / all）。 / Invalid season (YYYY-MM / all).");
    return json(await getBenchmarks(mode, season), 200, { "Cache-Control": "public, max-age=300" });
  } catch (e) {
    return json(
      { error: e instanceof HttpError ? e.message : "暂时无法处理请求。 / Temporary failure." },
      e instanceof HttpError ? e.status : 503,
    );
  }
}

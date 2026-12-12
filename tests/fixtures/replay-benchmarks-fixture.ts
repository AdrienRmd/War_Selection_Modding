/** Fixture DÉTERMINISTE des benchmarks replay (crashfix 12/12/2026) : 160
 *  replays variés (2 modes, 4 saisons, digests v3/v4, tailles 2→16, parties
 *  sans kill, statuts publiés/retirés) générés par un PRNG à graine fixe.
 *  Les valeurs de référence (replay-benchmarks-golden.json) ont été
 *  calculées par le code AVANT la pagination (lib/replay-benchmarks-pure.ts
 *  @ 4b8ba23, computeAllBenchmarks) : le test de non-régression vérifie que
 *  les chiffres servis restent identiques. Ne pas modifier sans régénérer. */
import type { DigestPlayer, ReplayDigest } from "@/lib/replay/digest";

export interface FixtureReplay {
  code: string;
  season: string;
  category: "big" | "solo";
  status: "published" | "withdrawn";
  digest: ReplayDigest;
}

/** mulberry32 — PRNG 32 bits à graine fixe. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function benchmarkFixture(count = 160, seed = 20261212): FixtureReplay[] {
  const rnd = prng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const seasons = ["2026-09", "2026-10", "2026-11", "2026-12"];
  const out: FixtureReplay[] = [];
  for (let r = 0; r < count; r++) {
    const category = rnd() < 0.8 ? "big" : "solo";
    const size = category === "solo" ? 2 : 2 * int(2, 8);
    const v4 = rnd() < 0.75;
    const noKills = rnd() < 0.08;
    const durationS = int(300, 3600);
    const players: DigestPlayer[] = Array.from({ length: size }, (_, i) => {
      const k = noKills ? 0 : int(0, 400);
      const l = noKills ? 0 : int(0, 400);
      return {
        n: `fx${r}-${i}`,
        w: (i < size / 2 ? 1 : 0) as 0 | 1,
        m: (i === 0 ? 1 : 0) as 0 | 1,
        k,
        l,
        s: int(0, 50),
        ...(v4
          ? {
              rf: int(0, 60000),
              rw: int(0, 40000),
              ri: int(0, 30000),
              c: int(0, 600),
              b: int(0, 150),
              rs: int(0, 40),
              am: int(0, 8000),
              rt: int(0, 100),
            }
          : {}),
      };
    });
    out.push({
      code: `Fx${String(r).padStart(9, "0")}`,
      season: seasons[int(0, seasons.length - 1)],
      category,
      status: rnd() < 0.9 ? "published" : "withdrawn",
      digest: {
        startedAt: 1_796_000_000 + r,
        durationS,
        region: "europe",
        mapCode: null,
        players,
        units: [],
        unitsByAge: [],
        ageReach: players.map(
          (p) =>
            [
              p.n,
              [
                [1, int(60_000, 900_000)],
                [2, int(900_000, 2_000_000)],
              ],
            ] as [string, Array<[number, number]>],
        ),
        ...(v4 ? { v: 4 } : {}),
      },
    });
  }
  return out;
}

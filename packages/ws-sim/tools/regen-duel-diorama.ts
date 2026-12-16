/** Régénère le log du diorama (diorama/data/duel.json) — v5 « grande
 *  bataille » : âge 3, deux armées mixtes (6 et 7 types, supply 79 / 79,
 *  125 soldats), règles v4 INCHANGÉES, seed 18. Lu par diorama3d/build.mjs.
 *
 *  Compo (choix documenté dans le rapport bataille-v5) :
 *  - A (Europe) : piquiers, arbalétriers, archers longs, cuirassiers,
 *    catapultes, grenadiers ;
 *  - B (Orient) : janissaires, azaps (piques arc-boutées, contre-cavalerie
 *    du dataset), sarbaz, oglans (archers montés : repli en tirant),
 *    mamelouks, éléphants, balistes.
 *  Seed : la compo est un pile-ou-face (≈ 50 % de victoires par camp sur
 *  les seeds 1-40) ; 18 est retenu pour un récit serré et complet (A gagne
 *  avec 3 survivants sur 67 ; choc tenu, repli, siège, contres par tag).
 *  v4.1 (front 12 + bouclier de marche) : même seed, A gagne en 25 rounds
 *  avec 8 survivants sur 67 (log régénéré, composition inchangée).
 *
 *  Usage : npx tsx tools/regen-duel-diorama.ts            → écrit le log
 *          npx tsx tools/regen-duel-diorama.ts --scan 1 40 → tableau des
 *          seeds (vainqueur, rounds, survivants, mécaniques), sans écrire. */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_VERSION_V4, simulateV4 } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const P = "WarSelection/3/";
const SEED = 18;
const armyA = {
  units: [
    { id: P + "ee/pikeman", count: 23 },
    { id: P + "ee/crossbow", count: 14 },
    { id: P + "ew/longbow", count: 10 },
    { id: P + "ee/cuirassier", count: 6 },
    { id: P + "ee/catapult", count: 2 },
    { id: P + "ee/grenadier", count: 12 },
  ],
};
const armyB = {
  units: [
    { id: P + "aw/janissary", count: 21 },
    { id: P + "aw/azap", count: 12 },
    { id: P + "aw/sarbaz", count: 11 },
    { id: P + "aw/oglan", count: 6 },
    { id: P + "aw/mamluk", count: 3 },
    { id: P + "aw/elephant", count: 2 },
    { id: P + "aw/ballista", count: 3 },
  ],
};
const run = (seed: number) => simulateV4({ seed, armyA, armyB, rulesVersion: RULES_VERSION_V4 });
const sh = (s: string) => s.split("/").pop();
const total = (a: typeof armyA) => a.units.reduce((s, u) => s + u.count, 0);

const scan = process.argv.indexOf("--scan");
if (scan >= 0) {
  const lo = Number(process.argv[scan + 1] ?? 1), hi = Number(process.argv[scan + 2] ?? 40);
  for (let seed = lo; seed <= hi; seed++) {
    const log = run(seed);
    const seen = new Set<string>();
    for (const r of log.rounds) {
      for (const a of r.acts) seen.add(a.cause);
      for (const m of r.moves) if (m.kind !== "avance") seen.add(m.kind);
    }
    const leftA = total(armyA) - log.outcome.A.totalLost, leftB = total(armyB) - log.outcome.B.totalLost;
    console.log(
      `seed ${seed} : ${log.result.winner} en ${log.stats.rounds} rounds · A ${leftA}/${total(armyA)} · B ${leftB}/${total(armyB)} · ${[...seen].sort().join(" ")}`,
    );
  }
  process.exit(0);
}

const log = run(SEED);
const out = path.join(ROOT, "diorama", "data", "duel.json");
await writeFile(out, JSON.stringify(log));
console.log(`${out} : v${log.rulesVersion}, seed ${SEED}, ${log.result.winner} en ${log.stats.rounds} rounds`);
for (const r of log.rounds) {
  console.log(
    `r${r.r} ${r.phase} | ` +
      r.moves
        .filter((m) => m.kind !== "avance")
        .map((m) => `${m.side}:${sh(m.id)} ${m.kind}`)
        .join(", ") +
      " | " +
      r.acts
        .map(
          (a) =>
            `${a.side}:${sh(a.src)}→${sh(a.tgt)} ${a.cause} ${Math.round(a.dmg / 1000)}` +
            (a.shots !== undefined ? ` (d ${a.dist! / 1000}, ${a.hits}/${a.shots})` : ""),
        )
        .join(" | ") +
      ` pertes ${JSON.stringify(r.losses).replace(/WarSelection\/3\/\w+\//g, "")}`,
  );
}

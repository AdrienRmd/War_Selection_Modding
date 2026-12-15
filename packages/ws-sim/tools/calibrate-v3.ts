/** Calibrage v3 (T5 — MESURE UNIQUE sur le holdout gelé : jamais de réglage, revue Claude 15/12) :
 *  duels du fichier GELÉ tools/data/calibration-duels-v2.json (commit
 *  909debc, pré-enregistré avant toute mesure), proba de victoire sur
 *  32 seeds par duel, score de Brier, baselines comparées (puissance
 *  brute dps×hp, Elo seul), stratification par âge/archétype, mesure du
 *  biais de causalité (compo de fin de partie = conséquence de la
 *  victoire). Sortie : tools/output/calibration-rules-v2.md.
 *  La FIDÉLITÉ au jeu réel N'EST PAS une gate — l'écart mesuré EST le
 *  livrable.
 *  Usage : npx tsx tools/calibrate-v2.ts [split] (calibration|holdout|all) */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fnv1a32, getUnit, simulate, RULES_VERSION_V3 } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SPLIT = process.argv[2] ?? "all";

interface FrozenDuel {
  code: string;
  winner: string;
  loser: string;
  armyWinner: Array<{ id: string; count: number }>;
  armyLoser: Array<{ id: string; count: number }>;
  age: number;
  archetypeWinner: string;
  archetypeLoser: string;
  supplyWinner: number;
  supplyLoser: number;
  mmrWinner: number | null;
  mmrLoser: number | null;
  budgetDuel: number;
}

interface FrozenFile {
  frozenAt: string;
  rulesVersion: string;
  duelCount: number;
  split: { calibration: string[]; holdout: string[] };
  seeds: { count: number; derivation: string };
  duels: FrozenDuel[];
}

const SEEDS = 32;

/** Proba de victoire du GAGNANT OBSERVÉ sur SEEDS seeds (draws = 0,5). */
function winProbability(duel: FrozenDuel): number {
  let wins = 0;
  for (let k = 0; k < SEEDS; k++) {
    const seed = fnv1a32(`${duel.code}|seed${k}`);
    const log = simulate({
      seed,
      armyA: { units: duel.armyWinner },
      armyB: { units: duel.armyLoser },
      rulesVersion: RULES_VERSION_V3,
      budgetSupply: duel.budgetDuel,
    });
    if (log.result.winner === "A") wins += 1;
    else if (log.result.winner === "draw") wins += 0.5;
  }
  return wins / SEEDS;
}

/** Baseline 1 — puissance brute : Σ count × dps × hp (fixe) par camp. */
function brutePower(army: Array<{ id: string; count: number }>): number {
  return army.reduce((sum, u) => {
    const spec = getUnit(u.id)!;
    return sum + u.count * spec.dps * spec.hp;
  }, 0);
}

function brier(p: number): number {
  return (p - 1) * (p - 1);
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function fmtPct(x: number): string {
  return `${(100 * x).toFixed(1)} %`;
}

async function main() {
  const frozen = JSON.parse(
    await readFile(path.join(ROOT, "tools", "data", "calibration-duels-v2.json"), "utf8"),
  ) as FrozenFile;
  let duels = frozen.duels;
  if (SPLIT === "calibration") {
    duels = duels.filter((d) => frozen.split.calibration.includes(d.code));
  } else if (SPLIT === "holdout") {
    duels = duels.filter((d) => frozen.split.holdout.includes(d.code));
  }

  const rows: Array<{
    duel: FrozenDuel;
    p: number;
    pBrute: number;
    pElo: number | null;
  }> = [];
  for (const duel of duels) {
    const p = winProbability(duel);
    // Baselines BINAIRES (documenté) : 1 si la baseline désigne le gagnant
    // observé, 0 sinon, 0,5 en cas d'égalité.
    const pw = brutePower(duel.armyWinner);
    const pl = brutePower(duel.armyLoser);
    const pBrute = pw === pl ? 0.5 : pw > pl ? 1 : 0;
    let pElo: number | null = null;
    if (duel.mmrWinner != null && duel.mmrLoser != null) {
      pElo = duel.mmrWinner === duel.mmrLoser ? 0.5 : duel.mmrWinner > duel.mmrLoser ? 1 : 0;
    }
    rows.push({ duel, p, pBrute, pElo });
  }

  const brierEngine = mean(rows.map((r) => brier(r.p)));
  const brierBrute = mean(rows.map((r) => brier(r.pBrute)));
  const eloRows = rows.filter((r) => r.pElo !== null);
  const brierElo = mean(eloRows.map((r) => brier(r.pElo as number)));
  const accEngine = mean(rows.map((r) => (r.p >= 0.5 ? 1 : 0)));
  const accBrute = mean(rows.map((r) => (r.pBrute >= 0.5 ? 1 : 0)));
  const accElo = mean(eloRows.map((r) => ((r.pElo as number) >= 0.5 ? 1 : 0)));

  // Biais de causalité : le gagnant observé a-t-il une armée plus chère ?
  const ratios = duels.map((d) => d.supplyWinner / Math.max(1, d.supplyLoser));
  const sortedR = [...ratios].sort((a, b) => a - b);
  const medianR = sortedR[Math.floor(sortedR.length / 2)] ?? 1;
  const costlier = duels.filter((d) => d.supplyWinner > d.supplyLoser).length;
  const cheaper = duels.filter((d) => d.supplyWinner < d.supplyLoser).length;

  // Stratification : par âge, par archétype du gagnant observé.
  const byAge = new Map<number, number[]>();
  const byArch = new Map<string, number[]>();
  for (const r of rows) {
    byAge.set(r.duel.age, [...(byAge.get(r.duel.age) ?? []), r.p]);
    byArch.set(r.duel.archetypeWinner, [
      ...(byArch.get(r.duel.archetypeWinner) ?? []),
      r.p,
    ]);
  }

  const L: string[] = [];
  L.push(`# Calibrage v3 — rules ${RULES_VERSION_V3} (T5, MESURE — pas une gate)`);
  L.push("");
  L.push(`- Protocole GELÉ (commit 909debc) : ${frozen.duelCount} duels, split 50/50, hash 2960117a…`);
  L.push(`- Split mesuré ici : **${SPLIT}** (${duels.length} duels) ; proba sur ${SEEDS} seeds par duel (draws = 0,5) ; Brier = moyenne (P − 1)².`);
  L.push(`- Baselines binaires (documenté) : puissance brute (Σ count·dps·hp) et Elo (mmr le plus élevé).`);
  L.push("");
  L.push("## Verdict global");
  L.push("");
  L.push("| Modèle | Brier ↓ | Précision (P ≥ 0,5) ↑ |");
  L.push("|---|---|---|");
  L.push(`| **Moteur v3** | **${brierEngine.toFixed(3)}** | **${fmtPct(accEngine)}** |`);
  L.push(`| Puissance brute (dps×hp) | ${brierBrute.toFixed(3)} | ${fmtPct(accBrute)} |`);
  L.push(`| Elo seul (n = ${eloRows.length}) | ${brierElo.toFixed(3)} | ${fmtPct(accElo)} |`);
  L.push("");
  L.push(`Lecture : le moteur ${brierEngine < brierBrute ? "BAT" : "ne bat pas"} la baseline puissance brute et ${brierEngine < brierElo ? "bat" : "ne bat pas"} l'Elo seul.`);
  L.push("");
  L.push("## Stratification");
  L.push("");
  L.push("### Par âge du duel (dernier âge produit)");
  L.push("");
  L.push("| Âge | Duels | P moyenne gagnant observé |");
  L.push("|---|---|---|");
  for (const [age, ps] of [...byAge.entries()].sort((a, b) => a[0] - b[0])) {
    L.push(`| ${age} | ${ps.length} | ${fmtPct(mean(ps))} |`);
  }
  L.push("");
  L.push("### Par archétype du gagnant observé");
  L.push("");
  L.push("| Archétype | Duels | P moyenne |");
  L.push("|---|---|---|");
  for (const [arch, ps] of [...byArch.entries()].sort()) {
    L.push(`| ${arch} | ${ps.length} | ${fmtPct(mean(ps))} |`);
  }
  L.push("");
  L.push("## Biais de causalité (documenté — pourquoi la fidélité n'est pas une gate)");
  L.push("");
  L.push(`- Les compositions sont celles de la FIN de partie : l'armée du gagnant est souvent une CONSÉQUENCE de la victoire (avance éco/tech, adversaire déjà affaibli), pas sa cause.`);
  L.push(`- Mesure : ratio de coût supply (gagnant/perdant) — médiane **${medianR.toFixed(2)}** ; le gagnant observé a une armée STRICTEMENT plus chère dans ${costlier}/${duels.length} duels, moins chère dans ${cheaper}.`);
  L.push(`- Le moteur ramène les deux camps au même budget duel (max des deux) : il EFFACE donc une partie de ce qui a fait gagner — l'écart mesuré mélange défauts du moteur ET biais des données.`);
  L.push(`- L'issue réelle dépend aussi du niveau des joueurs (micro, timing) que le moteur ne modélise pas — l'Elo seul explique une part mesurable ci-dessus.`);
  L.push("");
  L.push("## Détail (20 premiers duels du split)");
  L.push("");
  L.push("| # | Code | Âge | Arch. gagnant | P moteur | Brute | Elo |");
  L.push("|---|---|---|---|---|---|---|");
  for (const [i, r] of rows.slice(0, 20).entries()) {
    L.push(
      `| ${i + 1} | ${r.duel.code} | ${r.duel.age} | ${r.duel.archetypeWinner} | ${r.p.toFixed(2)} | ${r.pBrute === 1 ? "✓" : r.pBrute === 0 ? "✗" : "="} | ${r.pElo === null ? "—" : r.pElo === 1 ? "✓" : r.pElo === 0 ? "✗" : "="} |`,
    );
  }

  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const suffix = SPLIT === "all" ? "" : `-${SPLIT}`;
  const outFile = path.join(outDir, `calibration-rules-v${RULES_VERSION_V3}${suffix}.md`);
  await writeFile(outFile, L.join("\n") + "\n");
  console.log(L.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

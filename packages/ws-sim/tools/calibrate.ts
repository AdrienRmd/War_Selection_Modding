/** Calibrage v0 (T5) — confronte le moteur à la télémétrie réelle du site :
 *  duels 1v1 solo classé (replay_player_games, units_by_age) documentés
 *  « composition X vs composition Y → vainqueur observé ».
 *
 *  Méthode (documentée dans le rapport, ~10 cas) :
 *  - duel réel = 2 joueurs d'un même code solo avec won opposé ;
 *  - composition de combat = unités du DERNIER âge produit, filtrées au
 *    roster ws-sim (bâtiments/ouvriers exclus), 12 stacks max (les plus
 *    grosses en unités) ;
 *  - budget duel = max du coût supply des deux armées (les deux passent
 *    la validation) ;
 *  - seed = fnv1a32(code + "|calibrate") — déterministe, documenté ;
 *  - verdict : le moteur prédit-il le vainqueur observé ?
 *
 *  Le moteur v0 est une ABSTRACTION ASSUMÉE tant que non calibré : l'écart
 *  mesuré EST le livrable (T5) — jamais vendre la simulation comme une
 *  prédiction du jeu réel.
 *  Usage : npx tsx tools/calibrate.ts */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fnv1a32, getUnit, RULES_VERSION_V2, simulate } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** DB D1 locale (état miniflare) — retrouvée dynamiquement (fichier > 1 Mo
 *  du dossier miniflare-D1DatabaseObject) pour éviter un hash figé. */
function findD1Database(): string {
  const dir = path.join(
    process.env.HOME!,
    "war_selecion/.wrangler/state/v3/d1/miniflare-D1DatabaseObject",
  );
  const candidates = readdirSync(dir).filter(
    (f) => f.endsWith(".sqlite") && statSync(path.join(dir, f)).size > 1024 * 1024,
  );
  if (candidates.length === 0) {
    throw new Error(`aucune base D1 trouvée dans ${dir}`);
  }
  return path.join(dir, candidates[0]);
}
const DB = findD1Database();
const NB_CASES = 10;

interface PlayerRow {
  code: string;
  player: string;
  won: number;
  unitsByAge: string;
  lastAge: number;
}

function query(sql: string): string {
  // Lecture immuable (-readonly) de la DB locale du site — jamais d'écriture.
  return execFileSync("sqlite3", ["-readonly", "-json", DB, sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Composition de combat : unités du dernier âge produit présentes dans le
 *  roster (bâtiments/éco exclus), 12 stacks max par unités décroissantes. */
function combatArmy(row: PlayerRow): { units: Array<{ id: string; count: number }>; age: number } {
  const byAge: Array<[string, string, number]> = JSON.parse(row.unitsByAge);
  let lastAge = 0;
  for (const [age] of byAge) {
    const n = Number(String(age).replace(/[^0-9]/g, "")) || 0;
    if (n > lastAge) lastAge = n;
  }
  const combat = byAge
    .filter(([age, id]) => {
      const n = Number(String(age).replace(/[^0-9]/g, "")) || 0;
      return n === lastAge && getUnit(id) !== undefined;
    })
    .map(([, id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
  return { units: combat, age: lastAge };
}

function supplyCost(army: Array<{ id: string; count: number }>): number {
  return army.reduce((sum, u) => sum + getUnit(u.id)!.supply * u.count, 0);
}

function summarizeArmy(army: Array<{ id: string; count: number }>): string {
  return army
    .map((u) => {
      const spec = getUnit(u.id)!;
      return `${spec.cls[0].toUpperCase()}×${u.count}`;
    })
    .join(" ");
}

async function main() {
  // Duels solo classé (team_size = taille d'équipe en solo, 2 lignes = 2 joueurs).
  // Codes regroupés en SQL (un duel complet = 2 lignes du même code).
  const sql = `
    SELECT p.code, p.player_name AS player, p.won, p.units_by_age AS unitsByAge,
           COALESCE(p.last_age_research, 0) AS lastAge
    FROM replay_player_games p
    JOIN (
      SELECT code
      FROM replay_player_games
      WHERE category = 'solo'
      GROUP BY code
      HAVING COUNT(*) = 2 AND SUM(won) = 1
      ORDER BY MAX(started_at) DESC
      LIMIT 40
    ) t ON p.code = t.code
    WHERE p.category = 'solo' AND p.units_by_age != '[]'
    ORDER BY p.code, p.won DESC`;
  const rows = JSON.parse(query(sql)) as PlayerRow[];

  // Paire (gagnant, perdant) par code — 10 duels avec assez d'unités de combat.
  const byCode = new Map<string, PlayerRow[]>();
  for (const r of rows) {
    const list = byCode.get(r.code) ?? [];
    list.push(r);
    byCode.set(r.code, list);
  }

  const cases: Array<{
    code: string;
    winner: PlayerRow;
    loser: PlayerRow;
    armyW: ReturnType<typeof combatArmy>;
    armyL: ReturnType<typeof combatArmy>;
  }> = [];
  for (const [code, players] of [...byCode.entries()].reverse()) {
    if (players.length === 2 && players[0].won + players[1].won === 1) {
      const winner = players.find((p) => p.won === 1)!;
      const loser = players.find((p) => p.won === 0)!;
      const armyW = combatArmy(winner);
      const armyL = combatArmy(loser);
      if (armyW.units.length > 0 && armyL.units.length > 0) {
        if (supplyCost(armyW.units) > 0 && supplyCost(armyL.units) > 0) {
          cases.push({ code, winner, loser, armyW, armyL });
        }
      }
    }
    if (cases.length >= NB_CASES) break;
  }

  if (cases.length < NB_CASES) {
    console.warn(`seulement ${cases.length} duels exploitables trouvés`);
  }

  const lines: string[] = [];
  lines.push(`# Calibrage moteur v0 — rules v${RULES_VERSION_V2} (T5)`);
  lines.push("");
  lines.push(`- Source : télémétrie locale replay_player_games (duels solo classé, 2 joueurs, ${cases.length} cas).`);
  lines.push(`- Méthode : composition de combat du dernier âge produit, roster ws-sim, budget = max supply des deux armées, seed = fnv1a32(code).`);
  lines.push(`- Le moteur v0 est une abstraction assumée : l'écart mesuré est le livrable.`);
  lines.push("");
  lines.push("| # | Match | Gagnant observé (compo) | Perdant (compo) | Âge | Prédiction moteur | Verdict |");
  lines.push("|---|---|---|---|---|---|---|");

  let correct = 0;
  const details: string[] = [];
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const budget = Math.max(supplyCost(c.armyW.units), supplyCost(c.armyL.units));
    const seed = fnv1a32(`${c.code}|calibrate`);
    const log = simulate({
      seed,
      armyA: { units: c.armyW.units },
      armyB: { units: c.armyL.units },
      rulesVersion: RULES_VERSION_V2,
      budgetSupply: budget,
    });
    const predictedWinnerIsObserved = log.result.winner === "A";
    if (predictedWinnerIsObserved) correct++;
    const verdict =
      log.result.winner === "draw"
        ? "⚖️ nul (ni ✓ ni ✗)"
        : predictedWinnerIsObserved
          ? "✓"
          : "✗";
    lines.push(
      `| ${i + 1} | ${c.code} | ${c.winner.player} (${summarizeArmy(c.armyW.units)}) | ${c.loser.player} (${summarizeArmy(c.armyL.units)}) | ${c.armyW.age}/${c.armyL.age} | ${log.result.winner === "draw" ? "nul" : log.result.winner === "A" ? c.winner.player : c.loser.player} | ${verdict} |`,
    );
    details.push(
      `- **${c.code}** : moteur ${log.result.winner} en ${log.stats.rounds} rounds (pertes ${log.stats.killsA}/${log.stats.killsB}) — observé : ${c.winner.player} gagnant. Armée gagnante observée : ${c.armyW.units.map((u) => `${u.id}×${u.count}`).join(", ")} ; perdante : ${c.armyL.units.map((u) => `${u.id}×${u.count}`).join(", ")}.`,
    );
  }

  const rate = Math.round((100 * correct) / Math.max(1, cases.length));
  lines.push("");
  lines.push(`## Verdict`);
  lines.push("");
  lines.push(`- **${correct}/${cases.length} prédictions dans la bonne direction (${rate} %)** — seuil gate R1 : ≥ 8/10.`);
  lines.push("");
  lines.push("## Détail des duels");
  lines.push("");
  lines.push(...details);

  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `calibration-rules-v${RULES_VERSION_V2}.md`);
  await writeFile(outFile, lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

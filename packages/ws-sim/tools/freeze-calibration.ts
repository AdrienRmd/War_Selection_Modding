/** GEL du protocole de calibrage v2 (T5, revue Claude) — À EXÉCUTER AVANT
 *  TOUTE mesure et TOUTE retouche des règles v2. Génère
 *  tools/data/calibration-duels-v2.json : la liste FIGÉE des duels réels
 *  (extraction sqlite -readonly de replay_player_games) + le split
 *  calibration/holdout 50/50 + le hash SHA-256 du fichier gelé. Ce fichier
 *  est COMMITÉ avant la mesure : c'est le pré-enregistrement.
 *
 *  Ordre déterministe : duels triés par code ; split par index (pair →
 *  calibration, impair → holdout). Aucun aléa, reproductible bit à bit.
 *  Usage : npx tsx tools/freeze-calibration.ts [N] (défaut 160, max dispo) */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getUnit, roster } from "../src/index";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NB = Number(process.argv[2] ?? 160);

function findD1Database(): string {
  const dir = path.join(
    process.env.HOME!,
    "war_selecion/.wrangler/state/v3/d1/miniflare-D1DatabaseObject",
  );
  const candidates = readdirSync(dir).filter(
    (f) => f.endsWith(".sqlite") && statSync(path.join(dir, f)).size > 1024 * 1024,
  );
  if (candidates.length === 0) throw new Error(`aucune base D1 dans ${dir}`);
  return path.join(dir, candidates[0]);
}

interface PlayerRow {
  code: string;
  player: string;
  won: number;
  mmr: number | null;
  unitsByAge: string;
}

function query(sql: string): PlayerRow[] {
  const out = execFileSync(
    "sqlite3",
    ["-readonly", "-json", findD1Database(), sql],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return out.trim() ? (JSON.parse(out) as PlayerRow[]) : [];
}

/** Labels d'âge de la télémétrie → âges du roster (dossiers 1-5).
 *  (stone→1, bronze→2, iron→3, industrial1→4, industrial2→5 — cf.
 *  lib/replay/wsva-view.ts : FOLDER_BUCKET, dossiers du dataset.) */
const LABEL_AGE: Readonly<Record<string, number>> = {
  stone: 1,
  bronze: 2,
  iron: 3,
  industrial1: 4,
  industrial2: 5,
};

/** Composition de combat : unités du DERNIER âge produit (label exact),
 *  présentes dans le roster (bâtiments/éco exclus), 12 stacks max. */
function combatArmy(row: PlayerRow): { units: Array<{ id: string; count: number }>; age: number } {
  const byAge: Array<[string, string, number]> = JSON.parse(row.unitsByAge);
  let lastAge = 0;
  for (const [age] of byAge) {
    const n = LABEL_AGE[age] ?? 0;
    if (n > lastAge) lastAge = n;
  }
  const lastLabel =
    Object.entries(LABEL_AGE).find(([, n]) => n === lastAge)?.[0] ?? "";
  const combat = byAge
    .filter(([age, id]) => age === lastLabel && getUnit(id) !== undefined)
    .map(([, id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
  return { units: combat, age: lastAge };
}

function supplyCost(army: Array<{ id: string; count: number }>): number {
  return army.reduce((sum, u) => sum + getUnit(u.id)!.supply * u.count, 0);
}

/** Archétype d'une compo : classe dominante en unités (> 60 %) sinon mixed. */
function archetype(army: Array<{ id: string; count: number }>): string {
  const tally = new Map<string, number>();
  let total = 0;
  for (const u of army) {
    const spec = getUnit(u.id)!;
    tally.set(spec.cls, (tally.get(spec.cls) ?? 0) + u.count);
    total += u.count;
  }
  for (const [cls, n] of tally) if (n > (total * 6) / 10) return cls;
  return "mixed";
}

async function main() {
  // Duels solo classé (team_size = taille d'équipe en solo : 2 lignes = 2 joueurs).
  const rows = query(`
    SELECT p.code, p.player_name AS player, p.won, p.mmr, p.units_by_age AS unitsByAge
    FROM replay_player_games p
    JOIN (
      SELECT code FROM replay_player_games
      WHERE category = 'solo'
      GROUP BY code HAVING COUNT(*) = 2 AND SUM(won) = 1
      ORDER BY MAX(started_at) DESC
      LIMIT 1200
    ) t ON p.code = t.code
    WHERE p.category = 'solo' AND p.units_by_age != '[]'
    ORDER BY p.code, p.won DESC`);

  const byCode = new Map<string, PlayerRow[]>();
  for (const r of rows) {
    const list = byCode.get(r.code) ?? [];
    list.push(r);
    byCode.set(r.code, list);
  }

  const duels: unknown[] = [];
  for (const [code, players] of [...byCode.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (duels.length >= NB) break;
    if (players.length !== 2 || players[0].won + players[1].won !== 1) continue;
    const winner = players.find((p) => p.won === 1)!;
    const loser = players.find((p) => p.won === 0)!;
    const armyW = combatArmy(winner);
    const armyL = combatArmy(loser);
    if (armyW.units.length === 0 || armyL.units.length === 0) continue;
    const budgetW = supplyCost(armyW.units);
    const budgetL = supplyCost(armyL.units);
    if (budgetW === 0 || budgetL === 0) continue;
    duels.push({
      code,
      winner: winner.player,
      loser: loser.player,
      armyWinner: armyW.units,
      armyLoser: armyL.units,
      age: Math.max(armyW.age, armyL.age),
      archetypeWinner: archetype(armyW.units),
      archetypeLoser: archetype(armyL.units),
      supplyWinner: budgetW,
      supplyLoser: budgetL,
      mmrWinner: winner.mmr,
      mmrLoser: loser.mmr,
      budgetDuel: Math.max(budgetW, budgetL),
    });
  }

  const calibration = duels.filter((_, i) => i % 2 === 0);
  const holdout = duels.filter((_, i) => i % 1 === 0).filter((_, i) => i % 2 === 1);
  const file: { frozenHash?: string } & Record<string, unknown> = {
    frozenAt: new Date().toISOString(),
    purpose: "calibrage v2 — pré-enregistrement : gel AVANT toute mesure/retouche des règles",
    rulesVersion: "2",
    duelCount: duels.length,
    split: {
      method: "ordre trié par code, index pair → calibration, impair → holdout (50/50)",
      calibration: calibration.map((d) => (d as { code: string }).code),
      holdout: holdout.map((d) => (d as { code: string }).code),
    },
    seeds: { count: 32, derivation: "fnv1a32(`${code}|seed${k}`), k=0..31" },
    duels,
  };
  const json = JSON.stringify(file, null, 2) + "\n";
  const hash = createHash("sha256").update(json).digest("hex");
  file.frozenHash = hash;

  const outDir = path.join(ROOT, "tools", "data");
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "calibration-duels-v2.json"), JSON.stringify(file, null, 2) + "\n");
  console.log(`duels gelés : ${duels.length} (calibration ${calibration.length} / holdout ${holdout.length})`);
  console.log(`hash SHA-256 du gel : ${hash}`);
  const ages = new Map<number, number>();
  for (const d of duels as Array<{ age: number }>) ages.set(d.age, (ages.get(d.age) ?? 0) + 1);
  console.log(`strates d'âge : ${JSON.stringify([...ages.entries()].sort())}`);
  console.log(`roster : ${roster.length} unités`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

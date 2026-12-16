/** Équilibrage v5 « stats exactes » + GATES R1 (figées d'avance —
 *  inchangées depuis v2) :
 *  - Gate 1 : AUCUNE composition du panel ne dépasse 60 % de victoire
 *    contre le reste du panel de son âge.
 *  - Gate 2 : au moins UN cycle pierre-feuille-ciseaux COMPLET par âge.
 *  Panel : tools/panel-v3.ts (même générateur, dédoublonné) — PANEL
 *  SYNTHÉTIQUE UNIQUEMENT (holdout réel consommé par v3 : non mesuré).
 *  v5 n'a AUCUN levier d'équilibrage : ses constantes sont des hypothèses
 *  de modélisation (formules du jeu non publiques) ; un échec de gate est
 *  un RÉSULTAT des stats exactes, pas un signal de retouche. La section
 *  « sensibilité » (--sweep ou rapport) montre l'effet de chaque
 *  hypothèse à titre d'INFORMATION — aucune variante n'est appliquée.
 *  Sortie : tools/output/balance-rules-v5.md.
 *  Usage : npx tsx tools/balance-v5.ts [--sweep] */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_V5, RULES_VERSION_V4_0 as RULES_VERSION_V4, RULES_VERSION_V5, simulate } from "../src/index";
import { simulateV5With } from "../src/v5/combat";
import type { ParamsV5 } from "../src/v5/rules";
import {
  AGES,
  BUDGET,
  evaluateAge,
  GATE_CYCLE_MIN,
  GATE_MAX_WINRATE,
  PANEL_SEED,
  type AgeResult,
  type Engine,
} from "./panel-v3";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SEEDS = 32;

const engineOf =
  (rulesVersion: string): Engine =>
  (input) =>
    simulate({ ...input, rulesVersion }).result.winner;

const engineWith =
  (p: ParamsV5): Engine =>
  (input) =>
    simulateV5With({ ...input, rulesVersion: RULES_VERSION_V5 }, p).result.winner;

const short = (n: string) => n.replace(/^age\d-/, "");

function section(L: string[], r: AgeResult, r3: AgeResult): void {
  L.push(`## Âge ${r.age} — panel de ${r.panel.length} compositions`);
  L.push("");
  for (const c of r.panel) {
    L.push(
      `- ${c.name} : ${c.units.map((u) => `${u.id.replace(/^WarSelection\//, "")}×${u.count}`).join(", ")}`,
    );
  }
  if (r.duplicates.length > 0) {
    L.push(
      `- doublons retirés : ${r.duplicates.map(([d, k]) => `${short(d)} (= ${short(k)})`).join(", ")}`,
    );
  }
  L.push("");
  L.push("| Composition | v5 vs panel | v4 vs panel (même panel) |");
  L.push("|---|---|---|");
  for (const c of r.panel) {
    L.push(
      `| ${c.name} | ${(100 * r.winrate.get(c.name)!).toFixed(1)} % | ${(100 * r3.winrate.get(c.name)!).toFixed(1)} % |`,
    );
  }
  L.push("");
  L.push("Matrice directionnelle v5 (ligne bat colonne, % des seeds) :");
  L.push("");
  L.push(`| | ${r.panel.map((c) => short(c.name)).join(" | ")} |`);
  L.push(`|---|${r.panel.map(() => "---").join("|")}|`);
  for (const a of r.panel) {
    const cells = r.panel.map((b) =>
      a === b ? "—" : String(Math.round(100 * (r.directional.get(`${a.name}|${b.name}`) ?? 0))),
    );
    L.push(`| ${short(a.name)} | ${cells.join(" | ")} |`);
  }
  L.push("");
  L.push(
    `**Gate 1 (âge ${r.age}) : ${r.g1 ? "PASS" : "FAIL"}** — max ${r.maxName} à ${(100 * r.maxRate).toFixed(1)} % (v4 même panel : ${r3.g1 ? "PASS" : "FAIL"}, max ${(100 * r3.maxRate).toFixed(1)} %).`,
  );
  L.push("");
  L.push(
    `**Gate 2 (âge ${r.age}) : ${r.cycle ? "PASS" : "FAIL"}** — ${r.cycle ? `cycle ${r.cycle.map(short).join(" → ")} → ${short(r.cycle[0])}` : "aucun cycle complet"} (v4 même panel : ${r3.cycle ? "PASS" : "FAIL"}).`,
  );
  L.push("");
}

/** Résumé d'une variante : par âge, gate 1 (max) et gate 2. */
function summarize(engine: Engine): string {
  const parts: string[] = [];
  let pass1 = 0;
  let pass2 = 0;
  for (const age of AGES) {
    const r = evaluateAge(age, engine, SEEDS);
    if (r.g1) pass1++;
    if (r.cycle) pass2++;
    parts.push(`a${age} ${r.g1 ? "P" : "F"}${Math.round(100 * r.maxRate)}(${short(r.maxName)})${r.cycle ? "+c" : "-c"}`);
  }
  return `G1 ${pass1}/${AGES.length} G2 ${pass2}/${AGES.length} | ${parts.join(" ")}`;
}

/** Sensibilité des HYPOTHÈSES (information, aucune n'est appliquée). */
export const SWEEP: Array<{ name: string; over: Partial<ParamsV5> }> = [
  { name: "référence RULES_V5", over: {} },
  { name: "H-front FRONT_WIDTH 20 u", over: { FRONT_WIDTH: 20_000 } },
  { name: "H-front FRONT_WIDTH 80 u", over: { FRONT_WIDTH: 80_000 } },
  { name: "H-zone secteur frontal 360°", over: { AOE_FRONTAL_SECTOR_DEG: 360 } },
  { name: "H-zone secteur frontal 90°", over: { AOE_FRONTAL_SECTOR_DEG: 90 } },
  { name: "H-armure plancher 1 PV", over: { MIN_DAMAGE_PER_HIT: 1000 } },
];

async function main() {
  if (process.argv.includes("--sweep")) {
    const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
    for (const v of SWEEP) {
      if (only && !v.name.includes(only)) continue;
      const p = { ...RULES_V5, ...v.over } as ParamsV5;
      console.log(`${v.name.padEnd(24)} ${summarize(engineWith(p))}`);
    }
    return;
  }
  const L: string[] = [];
  L.push(`# Équilibrage v5 « stats exactes » + GATES R1 — rules ${RULES_VERSION_V5}`);
  L.push("");
  L.push(
    `- Panel : 8 archétypes/âge (unité médiane par classe, budget supply ${BUDGET}), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG ${PANEL_SEED} + âge.`,
  );
  L.push(
    `- Duels : chaque paire, ${SEEDS} seeds (alternance des sens). v4 mesurée sur le MÊME panel pour comparaison.`,
  );
  L.push("- **Holdout réel NON mesuré** (consommé par la mesure finale v3).");
  L.push(
    `- **Gate 1 (figée) : aucune compo > ${GATE_MAX_WINRATE * 100} % de victoire contre le reste du panel de son âge.**`,
  );
  L.push(
    `- **Gate 2 (figée) : ≥ 1 cycle complet par âge (winrates directionnels > ${GATE_CYCLE_MIN * 100} %).**`,
  );
  L.push(
    "- **Aucun réglage** : v5 applique les stats du dataset ; un FAIL est un résultat à rapporter, pas un signal de retouche.",
  );
  L.push("");
  L.push("## Hypothèses v5 figées (RULES_V5)");
  L.push("");
  L.push("| Constante | Valeur |");
  L.push("|---|---|");
  for (const [k, v] of Object.entries(RULES_V5)) L.push(`| ${k} | ${v} |`);
  L.push("");

  let g1 = true;
  let g2 = true;
  const summary: string[] = [];
  for (const age of AGES) {
    const r = evaluateAge(age, engineOf(RULES_VERSION_V5), SEEDS);
    const r4 = evaluateAge(age, engineOf(RULES_VERSION_V4), SEEDS);
    g1 = g1 && r.g1;
    g2 = g2 && r.cycle !== null;
    section(L, r, r4);
    summary.push(
      `| ${age} | ${r.panel.length} | ${r.g1 ? "PASS" : "FAIL"} (${(100 * r.maxRate).toFixed(1)} %) | ${r.cycle ? "PASS" : "FAIL"} | ${r4.g1 ? "PASS" : "FAIL"} (${(100 * r4.maxRate).toFixed(1)} %) | ${r4.cycle ? "PASS" : "FAIL"} |`,
    );
  }
  L.push("## Verdict global des gates R1 (figées d'avance)");
  L.push("");
  L.push("| Âge | Compos | v5 Gate 1 (max) | v5 Gate 2 | v4 Gate 1 (max) | v4 Gate 2 |");
  L.push("|---|---|---|---|---|---|");
  L.push(...summary);
  L.push("");
  L.push(`- **Gate 1 v5 : ${g1 ? "PASS" : "FAIL"}**`);
  L.push(`- **Gate 2 v5 : ${g2 ? "PASS" : "FAIL"}**`);
  L.push("");
  L.push("## Sensibilité des hypothèses (INFORMATION — aucune variante appliquée)");
  L.push("");
  L.push("| Variante | Résultat (P/F = gate 1 et max %, +c/−c = cycle) |");
  L.push("|---|---|");
  for (const v of SWEEP) {
    const p = { ...RULES_V5, ...v.over } as ParamsV5;
    L.push(`| ${v.name} | ${summarize(engineWith(p))} |`);
  }
  L.push("");
  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `balance-rules-v${RULES_VERSION_V5}.md`);
  await writeFile(outFile, L.join("\n") + "\n");
  console.log(L.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

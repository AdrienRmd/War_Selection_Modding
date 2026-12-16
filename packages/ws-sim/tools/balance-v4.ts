/** Équilibrage v4 + GATES R1 (figées d'avance — inchangées depuis v2/v3) :
 *  - Gate 1 : AUCUNE composition du panel ne dépasse 60 % de victoire
 *    contre le reste du panel de son âge.
 *  - Gate 2 : au moins UN cycle pierre-feuille-ciseaux COMPLET par âge.
 *  Panel : tools/panel-v3.ts (même générateur, dédoublonné) — PANEL
 *  SYNTHÉTIQUE UNIQUEMENT. Le holdout réel (calibration-duels-v2.json) a
 *  été CONSOMMÉ par la mesure finale v3 : AUCUNE mesure v4 dessus.
 *  Mesure v4 (RULES_V4) ET v3 sur le MÊME panel.
 *  Mode réglage : `--sweep` évalue les leviers (variantes de RULES_V4 via
 *  simulateV4With) et n'écrit rien.
 *  Sortie : tools/output/balance-rules-v4.md.
 *  Usage : npx tsx tools/balance-v4.ts [--sweep] */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_V4, RULES_VERSION_V3, RULES_VERSION_V4, simulate } from "../src/index";
import { simulateV4With } from "../src/v4/combat";
import type { ParamsV4 } from "../src/v4/rules";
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
  (p: ParamsV4): Engine =>
  (input) =>
    simulateV4With({ ...input, rulesVersion: RULES_VERSION_V4 }, p).result.winner;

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
  L.push("| Composition | v4 vs panel | v3 vs panel (même panel) |");
  L.push("|---|---|---|");
  for (const c of r.panel) {
    L.push(
      `| ${c.name} | ${(100 * r.winrate.get(c.name)!).toFixed(1)} % | ${(100 * r3.winrate.get(c.name)!).toFixed(1)} % |`,
    );
  }
  L.push("");
  L.push("Matrice directionnelle v4 (ligne bat colonne, % des seeds) :");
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
    `**Gate 1 (âge ${r.age}) : ${r.g1 ? "PASS" : "FAIL"}** — max ${r.maxName} à ${(100 * r.maxRate).toFixed(1)} % (v3 même panel : ${r3.g1 ? "PASS" : "FAIL"}, max ${(100 * r3.maxRate).toFixed(1)} %).`,
  );
  L.push("");
  L.push(
    `**Gate 2 (âge ${r.age}) : ${r.cycle ? "PASS" : "FAIL"}** — ${r.cycle ? `cycle ${r.cycle.map(short).join(" → ")} → ${short(r.cycle[0])}` : "aucun cycle complet"} (v3 même panel : ${r3.cycle ? "PASS" : "FAIL"}).`,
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

/** Leviers testés (documentés dans le rapport) — variantes de RULES_V4. */
export const SWEEP: Array<{ name: string; over: Partial<ParamsV4> }> = [
  { name: "référence RULES_V4", over: {} },
  { name: "KITE_ACC_PCT 40", over: { KITE_ACC_PCT: 40 } },
  { name: "KITE_ACC_PCT 80", over: { KITE_ACC_PCT: 80 } },
  { name: "KITE_STEP_PCT 50", over: { KITE_STEP_PCT: 50 } },
  { name: "KITE_STEP_PCT 75 (v3)", over: { KITE_STEP_PCT: 75 } },
  { name: "FIELD_DEPTH 400 (v3)", over: { FIELD_DEPTH: 400_000 } },
  { name: "FIELD_DEPTH 200", over: { FIELD_DEPTH: 200_000 } },
  { name: "FIELD_DEPTH 50", over: { FIELD_DEPTH: 50_000 } },
  { name: "REL_PCT 70", over: { REL_PCT: 70 } },
  { name: "EVADE_K 1", over: { EVADE_K: 1 } },
  { name: "MARCH_PCT 20", over: { MARCH_PCT: 20 } },
  // v4.1 (rework mêlée) : décomposition des deux leviers retenus.
  { name: "v4 (FRONT 8, sans bouclier)", over: { FRONT_LIMIT: 8, MARCH_SHIELD_PCT: 100 } },
  { name: "FRONT_LIMIT 12 seul", over: { MARCH_SHIELD_PCT: 100 } },
  { name: "bouclier 65 seul (FRONT 8)", over: { FRONT_LIMIT: 8 } },
];

async function main() {
  if (process.argv.includes("--sweep")) {
    const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
    for (const v of SWEEP) {
      if (only && !v.name.includes(only)) continue;
      const p = { ...RULES_V4, ...v.over } as ParamsV4;
      console.log(`${v.name.padEnd(24)} ${summarize(engineWith(p))}`);
    }
    return;
  }
  const L: string[] = [];
  L.push(`# Équilibrage v4 + GATES R1 — rules ${RULES_VERSION_V4}`);
  L.push("");
  L.push(
    `- Panel : 8 archétypes/âge (unité médiane par classe, budget supply ${BUDGET}), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG ${PANEL_SEED} + âge.`,
  );
  L.push(
    `- Duels : chaque paire, ${SEEDS} seeds (alternance des sens). v3 mesurée sur le MÊME panel pour comparaison.`,
  );
  L.push(
    "- **Holdout réel NON mesuré** : consommé par la mesure finale v3 (rapport 20261216-0700) — tout réglage v4 sur ce panel synthétique uniquement.",
  );
  L.push(
    `- **Gate 1 (figée) : aucune compo > ${GATE_MAX_WINRATE * 100} % de victoire contre le reste du panel de son âge.**`,
  );
  L.push(
    `- **Gate 2 (figée) : ≥ 1 cycle complet par âge (winrates directionnels > ${GATE_CYCLE_MIN * 100} %).**`,
  );
  L.push("");
  L.push("## Règles v4 figées (RULES_V4)");
  L.push("");
  L.push("| Constante | Valeur |");
  L.push("|---|---|");
  for (const [k, v] of Object.entries(RULES_V4)) L.push(`| ${k} | ${v} |`);
  L.push("");

  let g1 = true;
  let g2 = true;
  const summary: string[] = [];
  for (const age of AGES) {
    const r = evaluateAge(age, engineOf(RULES_VERSION_V4), SEEDS);
    const r3 = evaluateAge(age, engineOf(RULES_VERSION_V3), SEEDS);
    g1 = g1 && r.g1;
    g2 = g2 && r.cycle !== null;
    section(L, r, r3);
    summary.push(
      `| ${age} | ${r.panel.length} | ${r.g1 ? "PASS" : "FAIL"} (${(100 * r.maxRate).toFixed(1)} %) | ${r.cycle ? "PASS" : "FAIL"} | ${r3.g1 ? "PASS" : "FAIL"} (${(100 * r3.maxRate).toFixed(1)} %) | ${r3.cycle ? "PASS" : "FAIL"} |`,
    );
  }
  L.push("## Verdict global des gates R1 (figées d'avance)");
  L.push("");
  L.push("| Âge | Compos | v4 Gate 1 (max) | v4 Gate 2 | v3 Gate 1 (max) | v3 Gate 2 |");
  L.push("|---|---|---|---|---|---|");
  L.push(...summary);
  L.push("");
  L.push(`- **Gate 1 v4 : ${g1 ? "PASS" : "FAIL"}**`);
  L.push(`- **Gate 2 v4 : ${g2 ? "PASS" : "FAIL"}**`);
  L.push("");
  L.push("## Leviers testés (variantes, même panel)");
  L.push("");
  L.push("| Variante | Résultat (P/F = gate 1 et max %, +c/−c = cycle) |");
  L.push("|---|---|");
  for (const v of SWEEP) {
    const p = { ...RULES_V4, ...v.over } as ParamsV4;
    L.push(`| ${v.name} | ${summarize(engineWith(p))} |`);
  }
  L.push("");
  L.push(
    "Note de faisabilité (inchangée) : avec 4 compos et des issues quasi déterministes, la gate 1 de l'âge 5 est arithmétiquement hors d'atteinte (≥ 1 compo à 2/3).",
  );
  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `balance-rules-v${RULES_VERSION_V4}.md`);
  await writeFile(outFile, L.join("\n") + "\n");
  console.log(L.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

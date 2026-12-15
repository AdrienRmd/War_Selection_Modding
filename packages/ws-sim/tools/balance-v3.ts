/** Équilibrage v3 + GATES R1 (figées d'avance — arbitrage 15/12, inchangées) :
 *  - Gate 1 : AUCUNE composition du panel ne dépasse 60 % de victoire
 *    contre le reste du panel de son âge.
 *  - Gate 2 : au moins UN cycle pierre-feuille-ciseaux COMPLET par âge
 *    (3 compos X→Y→Z→X avec winrate directionnel > 50 %).
 *  Panel : tools/panel-v3.ts — même générateur que balance-v2 (8
 *  archétypes, unité médiane, budget 100) + DÉDOUBLONNAGE documenté.
 *  Mesure v3 (règle figée RULES_V3) ET v2 sur le MÊME panel (comparaison
 *  à protocole identique). Le réglage v3 s'est fait UNIQUEMENT sur ce
 *  panel synthétique (jamais sur les duels réels — holdout vierge).
 *  Sortie : tools/output/balance-rules-v3.md.
 *  Usage : npx tsx tools/balance-v3.ts */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_V3, RULES_VERSION_V2, RULES_VERSION_V3, simulate } from "../src/index";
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

const short = (n: string) => n.replace(/^age\d-/, "");

function section(L: string[], r: AgeResult, r2: AgeResult): void {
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
  L.push("| Composition | v3 vs panel | v2 vs panel (même panel) |");
  L.push("|---|---|---|");
  for (const c of r.panel) {
    L.push(
      `| ${c.name} | ${(100 * r.winrate.get(c.name)!).toFixed(1)} % | ${(100 * r2.winrate.get(c.name)!).toFixed(1)} % |`,
    );
  }
  L.push("");
  L.push("Matrice directionnelle v3 (ligne bat colonne, % des seeds) :");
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
    `**Gate 1 (âge ${r.age}) : ${r.g1 ? "PASS" : "FAIL"}** — max ${r.maxName} à ${(100 * r.maxRate).toFixed(1)} % (v2 même panel : ${r2.g1 ? "PASS" : "FAIL"}, max ${(100 * r2.maxRate).toFixed(1)} %).`,
  );
  L.push("");
  L.push(
    `**Gate 2 (âge ${r.age}) : ${r.cycle ? "PASS" : "FAIL"}** — ${r.cycle ? `cycle ${r.cycle.map(short).join(" → ")} → ${short(r.cycle[0])}` : "aucun cycle complet"} (v2 même panel : ${r2.cycle ? "PASS" : "FAIL"}).`,
  );
  L.push("");
}

async function main() {
  const L: string[] = [];
  L.push(`# Équilibrage v3 + GATES R1 — rules ${RULES_VERSION_V3}`);
  L.push("");
  L.push(
    `- Panel : 8 archétypes/âge (unité médiane par classe, budget supply ${BUDGET}), DÉDOUBLONNÉ (cf. tools/panel-v3.ts) ; seeds de paire : PRNG ${PANEL_SEED} + âge.`,
  );
  L.push(
    `- Duels : chaque paire, ${SEEDS} seeds (alternance des sens → biais d'ordre annulé). v2 mesurée sur le MÊME panel pour comparaison.`,
  );
  L.push(
    `- **Gate 1 (figée) : aucune compo > ${GATE_MAX_WINRATE * 100} % de victoire contre le reste du panel de son âge.**`,
  );
  L.push(
    `- **Gate 2 (figée) : ≥ 1 cycle pierre-feuille-ciseaux complet par âge (winrates directionnels > ${GATE_CYCLE_MIN * 100} %).**`,
  );
  L.push("");
  L.push("## Règles v3 figées (RULES_V3)");
  L.push("");
  L.push("| Constante | Valeur |");
  L.push("|---|---|");
  for (const [k, v] of Object.entries(RULES_V3)) L.push(`| ${k} | ${v} |`);
  L.push("");

  let g1 = true;
  let g2 = true;
  const summary: string[] = [];
  for (const age of AGES) {
    const r = evaluateAge(age, engineOf(RULES_VERSION_V3), SEEDS);
    const r2 = evaluateAge(age, engineOf(RULES_VERSION_V2), SEEDS);
    g1 = g1 && r.g1;
    g2 = g2 && r.cycle !== null;
    section(L, r, r2);
    summary.push(
      `| ${age} | ${r.panel.length} | ${r.g1 ? "PASS" : "FAIL"} (${(100 * r.maxRate).toFixed(1)} %) | ${r.cycle ? "PASS" : "FAIL"} | ${r2.g1 ? "PASS" : "FAIL"} (${(100 * r2.maxRate).toFixed(1)} %) | ${r2.cycle ? "PASS" : "FAIL"} |`,
    );
  }

  L.push("## Verdict global des gates R1 (figées d'avance)");
  L.push("");
  L.push("| Âge | Compos | v3 Gate 1 (max) | v3 Gate 2 | v2 Gate 1 (max) | v2 Gate 2 |");
  L.push("|---|---|---|---|---|---|");
  L.push(...summary);
  L.push("");
  L.push(`- **Gate 1 v3 : ${g1 ? "PASS" : "FAIL"}**`);
  L.push(`- **Gate 2 v3 : ${g2 ? "PASS" : "FAIL"}**`);
  L.push("");
  L.push(
    "Note de faisabilité : avec des issues quasi déterministes (0/100 %), un panel de N compos totalise N(N−1)/2 victoires ; la gate 1 exige ≤ 60 % × (N−1) victoires par compo. Pour N = 4 (âge 5 dédoublonné) : 6 victoires à répartir avec ≤ 1,8 chacune → au moins une compo à 2/3 = 66,7 % — la gate 1 y est ARITHMÉTIQUEMENT hors d'atteinte tant que les matchs ne sont pas serrés.",
  );

  const outDir = path.join(ROOT, "tools", "output");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `balance-rules-v${RULES_VERSION_V3}.md`);
  await writeFile(outFile, L.join("\n") + "\n");
  console.log(L.join("\n"));
  console.log(`\n→ ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

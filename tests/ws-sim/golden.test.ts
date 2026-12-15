/** Golden tests (T4) — le contrat de déterminisme long terme : un duel
 *  rejoué dans 6 mois avec le même rulesVersion doit produire le même log
 *  (octet près, via hash SHA-256 du JSON). Les hashs vivent dans
 *  packages/ws-sim/src/data/golden.json, régénérés UNIQUEMENT via
 *  `npx tsx packages/ws-sim/tools/regen-golden.ts` (jamais silencieusement,
 *  jamais automatiquement au test : un golden qui casse = divergence de
 *  règles à investiguer, pas à masquer). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dailyChallenge, simulate, type SimulateInput } from "@ws/sim";

const GOLDEN_PATH = path.join(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../packages/ws-sim/src/data/golden.json",
);

interface GoldenCase {
  name: string;
  input?: SimulateInput;
  days?: string[];
  sha256: string;
  summary?: {
    winner: string;
    reason: string;
    rounds: number;
    killsA: number;
    killsB: number;
  };
}

const golden = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as {
  rulesVersion: string;
  generatedAt: string;
  cases: GoldenCase[];
};

describe("golden tests — déterminisme cross-exécution", () => {
  it("la golden porte la rulesVersion active", () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(20);
    expect(golden.rulesVersion).toBe("1");
  });

  for (const c of golden.cases) {
    it(`duel ${c.name} → hash identique`, () => {
      if (c.input) {
        const log = simulate(c.input);
        const hash = createHash("sha256").update(JSON.stringify(log)).digest("hex");
        expect(hash).toBe(c.sha256);
        // Le résumé figé doit aussi coller (double preuve lisible).
        expect(log.result.winner).toBe(c.summary?.winner);
        expect(log.stats.rounds).toBe(c.summary?.rounds);
        expect(log.stats.killsA).toBe(c.summary?.killsA);
        expect(log.stats.killsB).toBe(c.summary?.killsB);
        // Le log porte sa version de règles (T3).
        expect(log.rulesVersion).toBe("1");
      } else if (c.days) {
        const hash = createHash("sha256")
          .update(JSON.stringify(c.days.map((d) => dailyChallenge(d, golden.rulesVersion))))
          .digest("hex");
        expect(hash).toBe(c.sha256);
      } else {
        throw new Error(`cas golden malformé : ${c.name}`);
      }
    });
  }
});

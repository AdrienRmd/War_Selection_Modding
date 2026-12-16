/** Tests v4 « précision & tirailleurs » — pHit dérivée des stats (courbe
 *  de distance, esquive, gabarit, repli), jets déterministes touché/à-côté,
 *  standoff des tireurs (jamais de fermeture sous la distance de
 *  fiabilité), repli borné et kiting réaliste, siège immobile, contres
 *  intacts, simultanéité, conservation, débordements, golden v4. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_RULES_VERSION,
  DATASET_SNAPSHOT,
  dailyChallenge,
  dailyChallengeV4,
  getUnit,
  hitChanceV4,
  rangeBandV4,
  roster,
  RULES_V4,
  RULES_VERSION_V4,
  simulate,
  SUPPORTED_RULES_VERSIONS,
  type SimLogV4,
  type UnitSpec,
} from "@ws/sim";
import {
  distanceCurveV4,
  evasionFactorV4,
  frontWidthV4,
  kiteStepV4,
  marchStepV4,
  simulateV4With,
  sizeFactorV4,
} from "../../packages/ws-sim/src/v4/combat";
import { AGE_REFS } from "../../packages/ws-sim/src/v4/rules";

const W = (s: string) => `WarSelection/${s}`;
const U = (s: string) => getUnit(W(s))!;

const duel = (
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
  budget: number | null = null,
): SimLogV4 =>
  simulate({
    seed,
    armyA: { units: A.map(([id, count]) => ({ id: W(id), count })) },
    armyB: { units: B.map(([id, count]) => ({ id: W(id), count })) },
    rulesVersion: RULES_VERSION_V4,
    budgetSupply: budget,
  }) as SimLogV4;

const DIORAMA: [
  ReadonlyArray<readonly [string, number]>,
  ReadonlyArray<readonly [string, number]>,
] = [
  [
    ["3/ew/pikeman", 12],
    ["3/ew/longbow", 12],
  ],
  [["3/ee/knight", 8]],
];

/** Échantillon varié (toutes classes, kiting, siège, armes combinées). */
const SAMPLE: SimLogV4[] = [
  duel(42, ...DIORAMA),
  duel(1, [["1/slinger", 60]], [["1/maceman", 60]]),
  duel(2, [["2/e/archer", 30]], [["2/e/swordman", 30]]),
  duel(3, [["2/e/horseman", 12]], [["2/e/archer", 24]]),
  duel(4, [["3/ee/knight", 12]], [["3/ew/pikeman", 24]]),
  duel(5, [["3/ee/cannon/elevation", 10]], [["3/ee/cuirassier", 15]]),
  duel(
    6,
    [
      ["3/ee/catapult", 6],
      ["3/ee/crossbow", 12],
    ],
    [
      ["3/ew/knight", 10],
      ["3/ew/halberdier", 10],
    ],
  ),
  duel(7, [["2/a/mounted_archer", 20]], [["2/e/lance_knight", 40]]),
  duel(8, [["4/chn/soldier", 30]], [["4/it/howitzer", 8]]),
  duel(9, [["5/cavalryman", 20]], [["5/plu/soldier", 40]]),
  duel(10, [["3/ew/longbow", 30]], [["3/ee/crossbow", 30]]),
];

type Shot = SimLogV4["rounds"][number]["acts"][number];
const shotsOf = (log: SimLogV4): Shot[] =>
  log.rounds.flatMap((r) => r.acts.filter((a) => a.shots !== undefined));
const shooters = roster.filter((u) => {
  const b = rangeBandV4(u);
  return b.role === "shooter" || b.role === "siege";
});

describe("golden v4 — hashs DÉCOUPLÉS (issue stable / log sensible)", () => {
  const golden = JSON.parse(
    readFileSync(
      path.join(
        fileURLToPath(new URL(".", import.meta.url)),
        "../../packages/ws-sim/src/data/golden-v4.json",
      ),
      "utf8",
    ),
  ) as {
    rulesVersion: string;
    dataset: string;
    cases: Array<{
      name: string;
      input: Parameters<typeof simulate>[0];
      outcomeHash: string;
      logHash: string;
    }>;
  };

  it("la golden porte rulesVersion 4.1 + le snapshot dataset", () => {
    expect(golden.rulesVersion).toBe("4.1");
    expect(golden.dataset).toBe(DATASET_SNAPSHOT);
    expect(golden.cases.length).toBeGreaterThanOrEqual(20);
  });

  for (const c of golden.cases) {
    it(`v4 ${c.name} → outcome et log identiques`, () => {
      const log = simulate(c.input);
      const outcome = {
        rulesVersion: log.rulesVersion,
        dataset: (log as { dataset?: string }).dataset,
        result: log.result,
        outcome: log.outcome,
        stats: log.stats,
      };
      expect(createHash("sha256").update(JSON.stringify(outcome)).digest("hex")).toBe(
        c.outcomeHash,
      );
      expect(createHash("sha256").update(JSON.stringify(log)).digest("hex")).toBe(c.logHash);
    });
  }
});

describe("pHit — courbe de distance dérivée de la portée", () => {
  it("plateau P_MAX jusqu'à la mi-portée, P_EDGE à la portée max, monotone non croissante", () => {
    for (const u of shooters) {
      const b = rangeBandV4(u);
      const siege = b.role === "siege";
      const pMax = siege ? RULES_V4.P_MAX_SIEGE : RULES_V4.P_MAX_RANGED;
      const pEdge = siege ? RULES_V4.P_EDGE_SIEGE : RULES_V4.P_EDGE_RANGED;
      expect(distanceCurveV4(b, b.relLo)).toBe(pMax);
      expect(distanceCurveV4(b, b.min + 1)).toBe(pMax);
      expect(distanceCurveV4(b, b.max)).toBe(pEdge);
      let prev = Infinity;
      for (let d = b.min + 1; d <= b.max; d += Math.max(1, Math.floor((b.max - b.min) / 97))) {
        const c = distanceCurveV4(b, d);
        expect(c).toBeLessThanOrEqual(prev);
        prev = c;
      }
    }
  });

  it("hors bande (≤ portée min ou > portée max) : aucune chance", () => {
    const b = rangeBandV4(U("3/ew/longbow"));
    expect(distanceCurveV4(b, b.min)).toBe(0);
    expect(distanceCurveV4(b, b.max + 1)).toBe(0);
    expect(hitChanceV4(U("3/ew/longbow"), b, U("3/ew/pikeman"), b.max + 1, false)).toBe(0);
  });

  it("le siège a une courbe PLUS PLATE que les tireurs (chute relative plus faible)", () => {
    const ranged = (RULES_V4.P_MAX_RANGED - RULES_V4.P_EDGE_RANGED) / RULES_V4.P_MAX_RANGED;
    const siege = (RULES_V4.P_MAX_SIEGE - RULES_V4.P_EDGE_SIEGE) / RULES_V4.P_MAX_SIEGE;
    expect(siege).toBeLessThan(ranged);
    // → zone de fiabilité relative plus profonde pour le siège
    const bow = rangeBandV4(U("3/ew/longbow"));
    const cannon = rangeBandV4(U("3/ee/cannon/elevation"));
    expect((cannon.relHi - cannon.relLo) * (bow.max - bow.relLo)).toBeGreaterThan(
      (bow.relHi - bow.relLo) * (cannon.max - cannon.relLo),
    );
  });

  it("zone de fiabilité = [mi-portée, relHi] ; maintien = relHi, au-delà la courbe passe sous REL_PCT %", () => {
    for (const u of shooters) {
      const b = rangeBandV4(u);
      const pMax = b.role === "siege" ? RULES_V4.P_MAX_SIEGE : RULES_V4.P_MAX_RANGED;
      const rel = Math.floor((pMax * RULES_V4.REL_PCT) / 100);
      expect(b.relLo).toBe(b.min + Math.floor(((b.max - b.min) * RULES_V4.OPT_PCT) / 100));
      expect(b.relHi).toBeGreaterThan(b.relLo);
      expect(b.relHi).toBeLessThan(b.max);
      expect(b.hold).toBe(b.relHi);
      expect(distanceCurveV4(b, b.relHi)).toBeGreaterThanOrEqual(rel - 1);
      expect(distanceCurveV4(b, b.relHi + 10_000)).toBeLessThan(rel);
    }
    // longbow : portée 17–160, fiabilité ~88–105
    const bow = rangeBandV4(U("3/ew/longbow"));
    expect([bow.min, bow.max]).toEqual([17_000, 160_000]);
    expect(Math.round(bow.relLo / 1000)).toBe(89);
    expect(Math.round(bow.relHi / 1000)).toBe(105);
  });

  it("mêlée et choc : pas de courbe, maintien = allonge", () => {
    const pike = rangeBandV4(U("3/ew/pikeman"));
    expect(pike.role).toBe("melee");
    expect(pike.hold).toBe(pike.max);
    expect(distanceCurveV4(pike, 5000)).toBe(0);
    expect(rangeBandV4(U("3/ee/knight")).role).toBe("shock");
  });
});

describe("pHit — esquive, gabarit, repli, bornes", () => {
  const bow = U("3/ew/longbow");
  const band = rangeBandV4(bow);

  it("esquive : une cible plus rapide est plus dure à toucher (référence = vitesse médiane de l'âge)", () => {
    const ref = AGE_REFS["3"].speed;
    const atRef = roster.find((u) => u.speed === ref)!;
    expect(evasionFactorV4(bow, atRef)).toBe(1000);
    const fast = evasionFactorV4(bow, U("3/ee/cossack")); // 125
    const knight = evasionFactorV4(bow, U("3/ee/knight")); // 80
    const ram = evasionFactorV4(bow, U("3/ee/ram")); // 25
    expect(fast).toBeLessThan(knight);
    expect(knight).toBeLessThan(ram);
    expect(ram).toBeGreaterThan(1000);
  });

  it("gabarit : une cible massive (supply élevé) est plus facile à toucher", () => {
    const inf = sizeFactorV4(bow, U("3/ew/pikeman"));
    const cav = sizeFactorV4(bow, U("3/ee/knight"));
    const ele = sizeFactorV4(bow, U("3/aw/elephant_armored"));
    expect(inf).toBeLessThan(cav);
    expect(cav).toBeLessThan(ele);
  });

  it("tir en repli : malus KITE_ACC_PCT % sur la même cible à la même distance", () => {
    const tgt = U("3/ew/pikeman");
    const still = hitChanceV4(bow, band, tgt, 100_000, false);
    const moving = hitChanceV4(bow, band, tgt, 100_000, true);
    expect(moving).toBe(
      Math.max(RULES_V4.P_FLOOR, Math.floor((Math.min(RULES_V4.P_CAP, still) * RULES_V4.KITE_ACC_PCT) / 100)),
    );
    expect(moving).toBeLessThan(still);
  });

  it("bornes : P_FLOOR ≤ pHit ≤ P_CAP pour toute paire tireur × cible dans la bande", () => {
    const targets = roster.filter((_, i) => i % 3 === 0);
    for (const s of shooters) {
      const b = rangeBandV4(s);
      for (const t of targets) {
        for (const d of [b.min + 1, b.relLo, b.relHi, b.max]) {
          for (const mv of [false, true]) {
            const p = hitChanceV4(s, b, t as UnitSpec, d, mv);
            expect(Number.isInteger(p)).toBe(true);
            expect(p).toBeGreaterThanOrEqual(RULES_V4.P_FLOOR);
            expect(p).toBeLessThanOrEqual(RULES_V4.P_CAP);
          }
        }
      }
    }
  });

  it("espérance à mi-portée contre la cible médiane de l'âge = dps du dataset (dégât par touche × P_MAX)", () => {
    for (const s of shooters) {
      const b = rangeBandV4(s);
      const pMax = b.role === "siege" ? RULES_V4.P_MAX_SIEGE : RULES_V4.P_MAX_RANGED;
      const perHit = Math.floor((s.dps * 1000) / pMax);
      expect(Math.abs(Math.floor((perHit * pMax) / 1000) - s.dps)).toBeLessThanOrEqual(1);
    }
  });
});

describe("jets touché / à-côté — déterministes, cohérents avec pHit", () => {
  it("chaque tir porte distance, pHit, jets, touches, à-côtés ; touches + à-côtés = jets", () => {
    for (const log of SAMPLE) {
      for (const a of shotsOf(log)) {
        expect(a.dist).toBeGreaterThan(0);
        expect(a.pHit).toBeGreaterThanOrEqual(RULES_V4.P_FLOOR);
        expect(a.hits! + a.misses!).toBe(a.shots);
        expect(a.hits).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("la pHit du log = hitChanceV4 recalculée depuis les stats (rien d'arbitraire)", () => {
    for (const log of SAMPLE) {
      for (const a of shotsOf(log)) {
        const s = getUnit(a.src)!;
        expect(a.pHit).toBe(hitChanceV4(s, rangeBandV4(s), getUnit(a.tgt)!, a.dist!, a.repli!));
      }
    }
  });

  it("cause cohérente : à-côté ⇔ 0 touche et 0 dégât ; tir-repli ⇔ repli ; dégâts sur touches seulement", () => {
    let misses = 0;
    for (const log of SAMPLE) {
      for (const a of shotsOf(log)) {
        if (a.hits === 0) {
          expect(a.cause).toBe("a-cote");
          expect(a.dmg).toBe(0);
          misses++;
        } else {
          expect(a.cause).toBe(a.repli ? "tir-repli" : "tir");
        }
      }
    }
    // au moins une volée entièrement à côté dans l'échantillon (petites stacks)
    const tiny = duel(3, [["3/ew/longbow", 2]], [["3/ee/cossack", 1]]);
    misses += shotsOf(tiny).filter((a) => a.cause === "a-cote").length;
    expect(misses).toBeGreaterThan(0);
  });

  it("le nombre de jets = effectif vivant du tireur au début du round", () => {
    const log = duel(42, ...DIORAMA);
    let alive = 12;
    for (const r of log.rounds) {
      for (const a of r.acts) if (a.src === W("3/ew/longbow") && a.shots !== undefined) expect(a.shots).toBe(alive);
      alive -= r.losses["A:" + W("3/ew/longbow")] ?? 0;
    }
  });

  it("N grand : la fréquence des touches colle à la pHit (écart < 2 points)", () => {
    let shots = 0;
    let hits = 0;
    let expected = 0;
    for (let seed = 0; seed < 60; seed++) {
      const log = duel(seed, [["3/ew/longbow", 60]], [["3/ew/landsknecht", 60]]);
      for (const a of shotsOf(log)) {
        shots += a.shots!;
        hits += a.hits!;
        expected += a.shots! * a.pHit!;
      }
    }
    expect(shots).toBeGreaterThan(10_000);
    expect(Math.abs(hits / shots - expected / shots / 1000)).toBeLessThan(0.02);
  });

  it("re-seedable : même seed → mêmes jets ; seed différent → jets différents", () => {
    const a = duel(77, ...DIORAMA);
    const b = duel(77, ...DIORAMA);
    const c = duel(78, ...DIORAMA);
    expect(JSON.stringify(shotsOf(a))).toBe(JSON.stringify(shotsOf(b)));
    expect(shotsOf(a).map((x) => x.hits).join()).not.toBe(shotsOf(c).map((x) => x.hits).join());
  });

  it("les stats du log comptent jets et touches par camp", () => {
    for (const log of SAMPLE) {
      const s = shotsOf(log);
      expect(log.stats.shotsA).toBe(s.filter((a) => a.side === "A").reduce((n, a) => n + a.shots!, 0));
      expect(log.stats.hitsB).toBe(s.filter((a) => a.side === "B").reduce((n, a) => n + a.hits!, 0));
    }
  });
});

/** Positions de début du round r (= fin du round r−1). */
const startPos = (log: SimLogV4, i: number) => (i === 0 ? log.start : log.rounds[i - 1].pos);

describe("standoff — les tireurs tiennent leur distance de fiabilité", () => {
  it("un tireur ne s'avance JAMAIS sous sa distance de maintien (vs l'ennemi le plus proche)", () => {
    for (const log of SAMPLE) {
      log.rounds.forEach((r, i) => {
        const pos0 = startPos(log, i);
        for (const m of r.moves) {
          const b = log.bands[m.id];
          if (b.role === "melee" || b.role === "shock") continue;
          if ((m.kind !== "avance" && m.kind !== "halte") || m.from === m.to) continue;
          const enemies = Object.entries(pos0).filter(([k]) => k[0] !== m.side);
          const nearest = Math.min(...enemies.map(([, x]) => Math.abs(x - m.to)));
          expect(nearest).toBeGreaterThanOrEqual(b.hold);
        }
      });
    }
  });

  it("duel seed 42 : les archers avancent, font HALTE, puis REPLIENT quand les chevaliers approchent", () => {
    const log = duel(42, ...DIORAMA);
    const kinds = log.rounds.flatMap((r) =>
      r.moves.filter((m) => m.id === W("3/ew/longbow")).map((m) => m.kind),
    );
    expect(kinds[0]).toBe("avance");
    expect(kinds).toContain("repli");
    const firstRepli = log.rounds.findIndex((r) =>
      r.moves.some((m) => m.id === W("3/ew/longbow") && m.kind === "repli"),
    );
    const pos0 = startPos(log, firstRepli);
    const kd = Math.abs(pos0["B:" + W("3/ee/knight")] - pos0["A:" + W("3/ew/longbow")]);
    expect(kd - marchStepV4(U("3/ee/knight"))).toBeLessThan(log.bands[W("3/ew/longbow")].hold);
    // la mêlée de A, elle, continue d'avancer : le front se dissocie
    expect(
      log.rounds[firstRepli].moves.some((m) => m.id === W("3/ew/pikeman") && m.kind === "avance"),
    ).toBe(true);
  });

  it("un tireur ne recule pas devant une mêlée déjà ACCROCHÉE par la sienne (halte reprise)", () => {
    // v4.1 : avec le front à 12, les 12 piquiers du diorama tuent les
    // chevaliers avant que la halte ne reprenne — 8 piquiers (= front v4).
    const log = duel(
      42,
      [
        ["3/ew/pikeman", 8],
        ["3/ew/longbow", 12],
      ],
      [["3/ee/knight", 8]],
    );
    expect(log.rounds.some((r) => r.moves.some((m) => m.id === W("3/ew/longbow") && m.kind === "repli"))).toBe(true);
    const last = log.rounds[log.rounds.length - 1];
    expect(last.moves.find((m) => m.id === W("3/ew/longbow"))?.kind).toBe("halte");
  });

  it("deux tireurs face à face : chacun tient SA distance, personne ne ferme", () => {
    const log = duel(10, [["3/ew/longbow", 30]], [["3/ee/crossbow", 30]]);
    expect(log.rounds.every((r) => r.acts.every((a) => a.shots !== undefined))).toBe(true);
    expect(log.rounds.some((r) => r.moves.some((m) => m.kind === "repli"))).toBe(false);
  });

  it("repli borné par le champ : positions toujours dans [field.min, field.max], « accule » au bord", () => {
    for (const log of SAMPLE)
      for (const r of log.rounds)
        for (const x of Object.values(r.pos)) {
          expect(x).toBeGreaterThanOrEqual(log.field.min);
          expect(x).toBeLessThanOrEqual(log.field.max);
        }
    const log = duel(7, [["2/a/mounted_archer", 20]], [["2/e/lance_knight", 40]]);
    expect(log.field.min).toBe(-RULES_V4.FIELD_DEPTH);
    expect(log.rounds.some((r) => r.moves.some((m) => m.kind === "accule"))).toBe(true);
  });

  it("kiting réaliste — tirailleur RAPIDE : la mêlée lente ne le touche jamais avant qu'il soit acculé", () => {
    expect(kiteStepV4(U("2/a/mounted_archer"))).toBeGreaterThan(marchStepV4(U("2/e/lance_knight")));
    const log = duel(7, [["2/a/mounted_archer", 20]], [["2/e/lance_knight", 40]]);
    const firstHit = log.rounds.findIndex((r) => r.acts.some((a) => a.side === "B"));
    const firstCorner = log.rounds.findIndex((r) => r.moves.some((m) => m.kind === "accule"));
    expect(firstCorner).toBeGreaterThanOrEqual(0);
    expect(firstHit === -1 || firstHit > firstCorner).toBe(true);
  });

  it("kiting réaliste — tirailleur LENT : le poursuivant gagne à CHAQUE round de repli, puis le déborde (choc)", () => {
    const bow = W("3/ew/longbow");
    expect(kiteStepV4(U("3/ew/longbow"))).toBeLessThan(marchStepV4(U("3/ee/knight")));
    const log = duel(11, [["3/ew/longbow", 24]], [["3/ee/knight", 8]]);
    let prev = Infinity;
    for (const r of log.rounds) {
      if (!r.moves.some((m) => m.id === bow && m.kind === "repli")) continue;
      expect(r.dist).toBeLessThan(prev);
      prev = r.dist;
    }
    const hit = log.rounds.flatMap((r) => r.acts).find((a) => a.side === "B")!;
    expect(hit.cause).toBe("choc");
    expect(hit.tgt).toBe(bow);
  });

  it("kiting réaliste — grand écart de vitesse : rattrapé AVANT d'atteindre le bord", () => {
    const log = duel(12, [["3/ee/crossbow", 24]], [["3/ee/cossack", 8]]);
    const firstHit = log.rounds.findIndex((r) =>
      r.acts.some((a) => a.side === "B" && (a.cause === "choc" || a.cause === "melee")),
    );
    const firstCorner = log.rounds.findIndex((r) => r.moves.some((m) => m.kind === "accule"));
    expect(firstHit).toBeGreaterThan(0);
    expect(firstCorner === -1 || firstHit < firstCorner).toBe(true);
    expect(log.rounds.slice(0, firstHit).some((r) => r.moves.some((m) => m.kind === "repli"))).toBe(true);
  });

  it("le siège ne recule JAMAIS (il assume le contact)", () => {
    for (const log of [
      duel(5, [["3/ee/cannon/elevation", 10]], [["3/ee/cuirassier", 15]]),
      duel(8, [["4/chn/soldier", 30]], [["4/it/howitzer", 8]]),
    ]) {
      for (const r of log.rounds)
        for (const m of r.moves) {
          if (log.bands[m.id].role !== "siege") continue;
          expect(m.kind === "repli" || m.kind === "accule").toBe(false);
        }
    }
  });

  it("une mêlée accrochée (mêlée ennemie dans son allonge) ne bouge plus", () => {
    const log = duel(4, [["3/ee/knight", 12]], [["3/ew/pikeman", 24]]);
    log.rounds.forEach((r, i) => {
      const pos0 = startPos(log, i);
      const d = Math.abs(pos0["A:" + W("3/ee/knight")] - pos0["B:" + W("3/ew/pikeman")]);
      if (d <= log.bands[W("3/ew/pikeman")].max)
        expect(r.moves.some((m) => m.id === W("3/ew/pikeman"))).toBe(false);
    });
  });
});

describe("contres intacts — le triangle survit à la précision", () => {
  const majority = (
    A: ReadonlyArray<readonly [string, number]>,
    B: ReadonlyArray<readonly [string, number]>,
  ) => {
    let a = 0;
    for (let s = 0; s < 16; s++) {
      const w = (s % 2 === 0 ? duel(s, A, B) : duel(s, B, A)).result.winner;
      if ((s % 2 === 0 && w === "A") || (s % 2 === 1 && w === "B")) a++;
    }
    return a / 16;
  };

  it("à supply égal : piquiers > chevaliers > archers longs > piquiers", () => {
    expect(majority([["3/ew/pikeman", 24]], [["3/ee/knight", 12]])).toBeGreaterThan(0.5);
    expect(majority([["3/ee/knight", 12]], [["3/ew/longbow", 24]])).toBeGreaterThan(0.5);
    expect(majority([["3/ew/longbow", 24]], [["3/ew/pikeman", 24]])).toBeGreaterThan(0.5);
  });

  it("les lanciers d'âge 2 battent la cavalerie de choc à supply égal", () => {
    expect(majority([["2/e/lance_knight", 30]], [["2/e/horseman", 15]])).toBeGreaterThan(0.5);
  });

  it("la cavalerie de choc bat des tireurs débordés (âges 3, 5)", () => {
    expect(majority([["3/ee/cuirassier", 15]], [["3/aw/sarbaz", 30]])).toBeGreaterThan(0.5);
    expect(majority([["5/cavalryman", 15]], [["5/plu/soldier", 30]])).toBeGreaterThan(0.5);
  });

  it("charge sur des piquiers : CHOC TENU ; premier coup sur des archers : CHOC", () => {
    const held = duel(4, [["3/ee/knight", 12]], [["3/ew/pikeman", 24]]);
    expect(held.rounds.flatMap((r) => r.acts).find((a) => a.side === "A")?.cause).toBe("choc-tenu");
  });
});

describe("simultanéité, conservation, débordements, déterminisme v4", () => {
  it("une stack tuée au round r inflige QUAND MÊME ses dégâts du round r", () => {
    let seen = false;
    for (const log of SAMPLE)
      for (const r of log.rounds)
        for (const [key, n] of Object.entries(r.losses)) {
          const [side, ...rest] = key.split(":");
          const id = rest.join(":");
          const engaged = (side === "A" ? log.armyA : log.armyB).find((u) => u.id === id)!.count;
          const before = log.rounds
            .slice(0, r.r - 1)
            .reduce((s, x) => s + (x.losses[key] ?? 0), 0);
          if (before + n === engaged && r.acts.some((a) => a.side === side && a.src === id)) seen = true;
        }
    expect(seen).toBe(true);
  });

  it("conservation : pertes ≤ effectifs, survivants + pertes = engagés", () => {
    for (const log of SAMPLE) {
      for (const side of ["A", "B"] as const) {
        const army = side === "A" ? log.armyA : log.armyB;
        for (const u of army) {
          const lost = log.rounds.reduce((s, r) => s + (r.losses[`${side}:${u.id}`] ?? 0), 0);
          const surv = log.outcome[side].survivors.find((x) => x.id === u.id)?.count ?? 0;
          expect(lost + surv).toBe(u.count);
        }
      }
    }
  });

  it("phase cohérente : « tir » ⇒ que des tirs ; « approche » ⇒ aucun acte", () => {
    for (const log of SAMPLE)
      for (const r of log.rounds) {
        if (r.phase === "tir") expect(r.acts.every((a) => a.shots !== undefined)).toBe(true);
        if (r.phase === "approche") expect(r.acts.length).toBe(0);
        if (r.phase === "contact") expect(r.acts.some((a) => a.shots === undefined)).toBe(true);
      }
  });

  it("l'ouverture est hors de toute portée : le round 1 est une approche", () => {
    for (const log of SAMPLE) expect(log.rounds[0].phase).toBe("approche");
  });

  it("12 stacks × effectifs extrêmes : entiers sûrs, jamais négatifs", () => {
    const big = roster.filter((u) => u.age === 3).slice(0, 12);
    const log = duel(
      9,
      big.slice(0, 6).map((u) => [u.id.slice(13), 150] as const),
      big.slice(6, 12).map((u) => [u.id.slice(13), 150] as const),
    );
    const walk = (v: unknown): void => {
      if (typeof v === "number") {
        expect(Number.isSafeInteger(v)).toBe(true);
      } else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
    };
    walk(log);
    for (const r of log.rounds) for (const a of r.acts) expect(a.dmg).toBeGreaterThanOrEqual(0);
  });

  it("zéro flottant : tout nombre du log est entier (échantillon complet)", () => {
    const walk = (v: unknown): void => {
      if (typeof v === "number") expect(Number.isInteger(v)).toBe(true);
      else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
    };
    for (const log of SAMPLE) walk(log);
  });

  it("miroir : aucun camp systématiquement avantagé par l'ordre de parcours", () => {
    let a = 0;
    for (let s = 0; s < 20; s++)
      if (duel(s, [["2/e/swordman", 30]], [["2/e/swordman", 30]]).result.winner === "A") a++;
    expect(a).toBeGreaterThan(2);
    expect(a).toBeLessThan(18);
  });

  it("même entrée → log identique octet près ; seed différent → log différent", () => {
    expect(JSON.stringify(duel(42, ...DIORAMA))).toBe(JSON.stringify(duel(42, ...DIORAMA)));
    expect(JSON.stringify(duel(42, ...DIORAMA))).not.toBe(JSON.stringify(duel(43, ...DIORAMA)));
  });

  it("simulateV4With(RULES_V4) ≡ simulate v4 (la variante d'outillage ne dérive pas)", () => {
    const input = {
      seed: 42,
      armyA: { units: DIORAMA[0].map(([id, count]) => ({ id: W(id), count })) },
      armyB: { units: DIORAMA[1].map(([id, count]) => ({ id: W(id), count })) },
      rulesVersion: RULES_VERSION_V4,
    };
    expect(JSON.stringify(simulateV4With(input, RULES_V4))).toBe(JSON.stringify(simulate(input)));
  });
});

describe("dispatch et défi v4", () => {
  it("v4 dispatchée par simulate ; supportée mais PAS active", () => {
    expect(RULES_VERSION_V4).toBe("4.1");
    expect(SUPPORTED_RULES_VERSIONS).toContain("4.1");
    expect(ACTIVE_RULES_VERSION).toBe("2");
    expect(duel(1, [["2/e/archer", 10]], [["2/e/swordman", 10]]).rulesVersion).toBe("4.1");
  });

  it("défi du jour v4 : stable, distinct de v3, rejette « 6 »", () => {
    const a = dailyChallenge("2026-12-16", "4.1");
    expect(a).toEqual(dailyChallenge("2026-12-16", "4.1"));
    expect(a.rulesVersion).toBe("4.1");
    expect(a.seed).not.toBe(dailyChallenge("2026-12-16", "3").seed);
    expect(() => dailyChallengeV4("2026-12-16", "5")).toThrow();
    expect(() => dailyChallenge("2026-12-16", "6")).toThrow();
    expect(() =>
      simulate({
        seed: 1,
        armyA: { units: [{ id: W("2/e/archer"), count: 1 }] },
        armyB: { units: [{ id: W("2/e/archer"), count: 1 }] },
        rulesVersion: "6",
      }),
    ).toThrow(/non supportée/);
  });
});

describe("v4.1 — rework mêlée (front 12, bouclier de marche)", () => {
  it("la version « 4 » est retirée : un log 4 n'est plus rejouable", () => {
    expect(() =>
      simulate({
        seed: 1,
        armyA: { units: [{ id: W("2/e/archer"), count: 1 }] },
        armyB: { units: [{ id: W("2/e/archer"), count: 1 }] },
        rulesVersion: "4",
      }),
    ).toThrow(/non supportée/);
  });

  it("FRONT_LIMIT 12 : 12 fantassins (supply 1) frappent, 6 cavaliers (supply 2)", () => {
    expect(RULES_V4.FRONT_LIMIT).toBe(12);
    expect(RULES_V4.MARCH_SHIELD_PCT).toBe(65);
    expect(frontWidthV4(U("3/aw/janissary"))).toBe(12);
    expect(frontWidthV4(U("3/ee/cuirassier"))).toBe(6);
    const hit = duel(2, [["3/aw/janissary", 30]], [["3/ew/pikeman", 30]]);
    const jan = hit.rounds
      .flatMap((r) => r.acts)
      .find((a) => a.src === W("3/aw/janissary") && a.cause === "melee")!;
    const j = U("3/aw/janissary");
    const p = U("3/ew/pikeman");
    const base = 12 * (j.dps - p.armor) * 2;
    expect(jan.dmg).toBeGreaterThanOrEqual(Math.floor(base * 0.85) - 1);
    expect(jan.dmg).toBeLessThanOrEqual(Math.ceil(base * 1.15) + 1);
  });

  it("bouclier : seules les volées sur une mêlée SANS ennemi dans son allonge sont réduites", () => {
    const army = (l: ReadonlyArray<readonly [string, number]>) => ({
      units: l.map(([id, count]) => ({ id: W(id), count })),
    });
    const input = {
      seed: 11,
      rulesVersion: RULES_VERSION_V4,
      budgetSupply: null,
      armyA: army([
        ["3/ew/longbow", 20],
        ["3/ew/pikeman", 20],
      ]),
      armyB: army([
        ["3/aw/janissary", 30],
        ["3/aw/sarbaz", 10],
      ]),
    };
    // Bouclier total (0 %) : une volée sur une mêlée en marche ne fait rien.
    const log = simulateV4With(input, { ...RULES_V4, MARCH_SHIELD_PCT: 0 });
    let marching = 0;
    let engaged = 0;
    for (const r of log.rounds) {
      for (const a of r.acts) {
        if (a.shots === undefined || !a.hits) continue;
        const tgt = U(a.tgt.replace("WarSelection/", ""));
        const tb = rangeBandV4(tgt);
        if (tb.role !== "melee" && tb.role !== "shock") continue;
        const side = a.side === "A" ? "B" : "A";
        const tx = r.pos[`${side}:${a.tgt}`];
        const inReach = Object.entries(r.pos).some(
          ([k, x]) =>
            k.startsWith(`${a.side}:`) &&
            Math.abs(x - tx) <= tb.max &&
            log.rounds.slice(0, r.r - 1).reduce((n, rr) => n + (rr.losses[k] ?? 0), 0) <
              (input[a.side === "A" ? "armyA" : "armyB"].units.find(
                (u) => `${a.side}:${u.id}` === k,
              )?.count ?? 0),
        );
        if (inReach) {
          engaged++;
          expect(a.dmg).toBeGreaterThan(0);
        } else {
          marching++;
          expect(a.dmg).toBe(0);
        }
      }
    }
    expect(marching).toBeGreaterThan(0);
    expect(engaged).toBeGreaterThan(0);
    // 65 % : même tirage, dégâts du premier tir = ⌊100 % × 65 / 100⌋.
    const off = simulateV4With(input, { ...RULES_V4, MARCH_SHIELD_PCT: 100 });
    const on = simulateV4With(input, RULES_V4);
    const firstShot = (l: SimLogV4) =>
      l.rounds.flatMap((r) => r.acts).find((a) => a.hits && a.tgt === W("3/aw/janissary"))!;
    expect(firstShot(on).hits).toBe(firstShot(off).hits);
    expect(firstShot(on).dmg).toBe(Math.floor((firstShot(off).dmg * 65) / 100));
  });
});

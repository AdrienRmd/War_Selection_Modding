/** Tests v4.2 « équilibrage mêlée » (balance-v3, 16/12) — chaque levier
 *  isolé (L1 front par profondeur, L2 armes de zone, L3 choc lourd + ligne
 *  ébranlée, L4 repli des tireurs à pied, L5 armorTyped contre le tir, L7
 *  sprint de charge), leviers coupés en « 4 » (rejeu bit-à-bit), version
 *  4.2 déterministe et entière, objectifs des batailles types. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DATASET_SNAPSHOT,
  getUnit,
  RULES_V4,
  RULES_V4_2,
  RULES_VERSION_V4,
  RULES_VERSION_V4_0,
  simulate,
  type SimLogV4,
  type StackInput,
} from "@ws/sim";
import {
  chargeHeldV4,
  contactStrikersV4,
  frontWidthV4,
  marchStepV4,
  meleeVictimsV4,
  rangeBandV4,
  simulateV4,
  simulateV4With,
  strikeRanksV4,
} from "../../packages/ws-sim/src/v4/combat";
import { relativeFormationEffects } from "../../packages/ws-sim/src/formations";
import type { ParamsV4 } from "../../packages/ws-sim/src/v4/rules";

const W = (s: string) => `WarSelection/${s}`;
const U = (s: string) => getUnit(W(s))!;
const st = (s: string, count: number): StackInput => ({ id: W(s), count });

const battle = (
  seed: number,
  A: StackInput[],
  B: StackInput[],
  p: ParamsV4 = RULES_V4_2,
): SimLogV4 =>
  simulateV4With(
    {
      seed,
      rulesVersion: p === RULES_V4 ? RULES_VERSION_V4_0 : RULES_VERSION_V4,
      budgetSupply: null,
      armyA: { units: A },
      armyB: { units: B },
    },
    p,
  );

const LEVERS = [
  "FRONT_BY_DEPTH",
  "DUP_FRONT_POOL",
  "MELEE_AOE",
  "HEAVY_CHARGE",
  "SHAKEN_PCT",
  "FOOT_KITE_PCT",
  "RANGED_ARMOR_TYPED",
  "CHARGE_SPRINT_CAV_PCT",
] as const;

describe("versions — 4 gelée, 4.2 active pour le labo", () => {
  it("leviers COUPÉS en « 4 », ACTIFS en « 4.2 » ; évalués-écartés à 0 dans les deux", () => {
    for (const k of LEVERS) {
      expect(RULES_V4[k], k).toBe(0);
      expect(RULES_V4_2[k], k).toBeGreaterThan(0);
    }
    expect(RULES_V4.AMMO_VOLLEYS).toBe(0);
    expect(RULES_V4_2.AMMO_VOLLEYS).toBe(0);
    expect(RULES_V4_2.CHARGE_SPRINT_INF_PCT).toBe(0);
    expect(RULES_V4_2.FRONT_WRAP).toBe(0);
    expect(RULES_V4.version).toBe("4");
    expect(RULES_V4_2.version).toBe("4.2");
    // Tout le reste de la v4 est inchangé.
    for (const [k, v] of Object.entries(RULES_V4)) {
      if ((LEVERS as readonly string[]).includes(k) || k === "version" || k === "AOE_PCT") continue;
      expect(RULES_V4_2[k as keyof typeof RULES_V4_2], k).toBe(v);
    }
  });

  it("simulateV4 / simulate dispatchent les paramètres par version", () => {
    const input = {
      seed: 18,
      budgetSupply: null,
      armyA: { units: [st("2/a/archer_light", 60)] },
      armyB: { units: [st("3/aw/elephant", 12)] },
    };
    const v42 = simulate({ ...input, rulesVersion: RULES_VERSION_V4 }) as SimLogV4;
    const v40 = simulate({ ...input, rulesVersion: RULES_VERSION_V4_0 }) as SimLogV4;
    expect(JSON.stringify(v42)).toBe(
      JSON.stringify(simulateV4With({ ...input, rulesVersion: "4.2" }, RULES_V4_2)),
    );
    expect(JSON.stringify(v40)).toBe(
      JSON.stringify(simulateV4With({ ...input, rulesVersion: "4" }, RULES_V4)),
    );
    expect(JSON.stringify(simulateV4({ ...input, rulesVersion: "4.2" }))).toBe(JSON.stringify(v42));
    expect(v42.rulesVersion).toBe("4.2");
    expect(v42.stats.rounds).not.toBe(v40.stats.rounds);
  });

  it("4.2 déterministe octet près et 100 % entière", () => {
    const run = () =>
      battle(
        11,
        [st("3/ee/husaria", 8), st("3/ew/cuirassier", 6), st("3/ew/musketeer", 12)],
        [st("3/ew/pikeman", 16), st("3/ew/halberdier", 8), st("3/aw/elephant", 2)],
      );
    const a = JSON.stringify(run());
    expect(JSON.stringify(run())).toBe(a);
    const walk = (v: unknown): void => {
      if (typeof v === "number") expect(Number.isInteger(v)).toBe(true);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(JSON.parse(a));
  });
});

describe("L1 — front par profondeur (v6 §3.0 chevauchement des fronts)", () => {
  const P = RULES_V4_2;
  const n = 1000; // largeur de formation neutre (‰)

  it("12 éléphants contre 60 archers : 9 frappeurs (v4 : 2 — 8 emplacements / supply 4)", () => {
    expect(frontWidthV4(U("3/aw/elephant"))).toBe(2);
    // 60 archers sur 3 rangs = 20 files × 5 m = 100 m de front ; une file
    // d'éléphants = 11,2 m → ⌈100 / 11,2⌉ = 9 éléphants au contact.
    expect(contactStrikersV4(U("3/aw/elephant"), 12, n, U("2/a/archer_light"), 60, n, P)).toBe(9);
    expect(contactStrikersV4(U("3/aw/elephant"), 6, n, U("2/a/archer_light"), 60, n, P)).toBe(6);
  });

  it("le front v4 reste un PLANCHER (petite stack) ; une grande stack aligne ses files", () => {
    expect(contactStrikersV4(U("2/e/swordman"), 8, n, U("2/e/swordman"), 8, n, P)).toBe(8);
    expect(contactStrikersV4(U("2/e/swordman"), 30, n, U("2/e/swordman"), 30, n, P)).toBe(8);
    expect(contactStrikersV4(U("2/e/swordman"), 60, n, U("2/e/swordman"), 60, n, P)).toBe(15);
  });

  it("le front adverse borne les files (pas d'enveloppement en 4.2)", () => {
    // 60 épéistes (15 files) contre 12 épéistes (3 files) : 3 files ≤ plancher 8
    expect(contactStrikersV4(U("2/e/swordman"), 60, n, U("2/e/swordman"), 12, n, P)).toBe(8);
    // 40 cuirassiers (20 files, 8 m) contre 60 mousquetaires (20 files, 5 m) :
    // front adverse 100 m → ⌈100/8⌉ = 13 files
    expect(contactStrikersV4(U("3/ew/cuirassier"), 40, n, U("3/ew/musketeer"), 60, n, P)).toBe(13);
  });

  it("rangs qui frappent = allonge / (2 × size) : piques 3 (v6/v7 [F] 3–5), hallebarde 2, épée 1", () => {
    expect(strikeRanksV4(U("3/ew/pikeman"), P)).toBe(3);
    expect(strikeRanksV4(U("3/ew/halberdier"), P)).toBe(2);
    expect(strikeRanksV4(U("2/e/swordman"), P)).toBe(1);
    expect(strikeRanksV4(U("3/aw/elephant"), P)).toBe(1);
    expect(strikeRanksV4(U("3/ew/musketeer"), P)).toBe(1); // tireur au contact
    // 16 piquiers = 4 files × 3 rangs = 12 frappeurs (v4 : 8)
    expect(contactStrikersV4(U("3/ew/pikeman"), 16, n, U("2/e/swordman"), 30, n, P)).toBe(12);
  });

  it("la largeur de formation (coin, hérisson…) module encore les files", () => {
    const wedge = relativeFormationEffects(U("2/e/swordman"), "wedge").width;
    expect(wedge).toBeLessThan(1000);
    const base = contactStrikersV4(U("2/e/swordman"), 60, n, U("2/e/swordman"), 60, n, P);
    expect(
      contactStrikersV4(U("2/e/swordman"), 60, wedge, U("2/e/swordman"), 60, n, P),
    ).toBeLessThan(base);
  });
});

describe("L2 — armes de mêlée de zone (dataset areaType/radius)", () => {
  it("victimes 1D = ⌊rayon / size cible⌋, bornées par l'effectif", () => {
    expect(meleeVictimsV4(U("3/aw/elephant"), U("2/a/archer_light"), 60)).toBe(5); // 14 / 2,5
    expect(meleeVictimsV4(U("3/aw/elephant"), U("3/ew/cuirassier"), 10)).toBe(3); // 14 / 4
    expect(meleeVictimsV4(U("3/aw/elephant"), U("2/a/archer_light"), 2)).toBe(2);
    expect(meleeVictimsV4(U("2/e/swordman"), U("2/e/swordman"), 30)).toBe(1); // arme simple
  });

  it("4.2 : contact de l'éléphant amplifié de (v − 1) × AOE_PCT %, sans autre effet", () => {
    const only: ParamsV4 = { ...RULES_V4, MELEE_AOE: 1, AOE_PCT: 50 };
    const A = [st("3/aw/elephant", 4)];
    const B = [st("2/e/swordman", 40)];
    const base = battle(3, A, B, RULES_V4);
    const aoe = battle(3, A, B, only);
    const first = (l: SimLogV4) =>
      l.rounds.flatMap((r) => r.acts).find((a) => a.side === "A" && a.cause === "melee")!;
    // même premier coup (même PRNG, mêmes positions) : 5 victimes → ×3
    expect(first(aoe).dmg).toBe(first(base).dmg + Math.floor((first(base).dmg * 4 * 50) / 100));
  });
});

describe("L3 — choc des gros gabarits, ligne ébranlée (v6 §3.5)", () => {
  it("l'éléphant charge en 4.2 (cause « choc »), jamais en « 4 »", () => {
    const A = [st("3/aw/elephant", 6)];
    const B = [st("2/e/swordman", 30)];
    const causes = (l: SimLogV4) =>
      l.rounds
        .flatMap((r) => r.acts)
        .filter((a) => a.side === "A")
        .map((a) => a.cause);
    expect(causes(battle(5, A, B, RULES_V4))).not.toContain("choc");
    expect(causes(battle(5, A, B, { ...RULES_V4, HEAVY_CHARGE: 1 }))).toContain("choc");
  });

  it("piques arc-boutées : tiennent intactes, CÈDENT ébranlées (≥ 35 % de pertes)", () => {
    const spec = U("3/ew/pikeman");
    const t = (count: number) => ({
      spec,
      band: rangeBandV4(spec),
      fx: relativeFormationEffects(spec, "phalanx"),
      engaged: 20,
      count,
    });
    expect(chargeHeldV4(t(20), RULES_V4_2)).toBe(true);
    expect(chargeHeldV4(t(14), RULES_V4_2)).toBe(true); // 30 %
    expect(chargeHeldV4(t(13), RULES_V4_2)).toBe(false); // 35 %
    expect(chargeHeldV4(t(13), RULES_V4)).toBe(true); // « 4 » : toujours tenue
  });
});

describe("L4 — repli des tireurs à pied à 50 % de la marche (tir parthe = monté)", () => {
  it("archers à pied : pas de repli = ½ pas de marche ; archers montés : pas plein", () => {
    const foot = battle(2, [st("2/e/archer", 20)], [st("2/e/swordman", 20)]);
    const repl = foot.rounds.flatMap((r) => r.moves).filter((m) => m.kind === "repli");
    expect(repl.length).toBeGreaterThan(0);
    const half = Math.floor((marchStepV4(U("2/e/archer")) * 50) / 100);
    // pas plein = ½ marche ; un pas tronqué = bord du champ atteint
    expect(Math.max(...repl.map((m) => Math.abs(m.to - m.from)))).toBe(half);
    for (const m of repl) expect(Math.abs(m.to - m.from)).toBeLessThanOrEqual(half);

    const horse = battle(2, [st("2/a/mounted_archer", 10)], [st("2/e/swordman", 20)]);
    const hr = horse.rounds.flatMap((r) => r.moves).filter((m) => m.kind === "repli");
    expect(hr.length).toBeGreaterThan(0);
    expect(Math.max(...hr.map((m) => Math.abs(m.to - m.from)))).toBe(
      marchStepV4(U("2/a/mounted_archer")),
    );
  });

  it("épéistes contre archers (âge 2) : contact plus tôt qu'en « 4 »", () => {
    const fc = (l: SimLogV4) => l.rounds.find((r) => r.acts.some((a) => a.cause === "melee"))!.r;
    const A = [st("2/e/swordman", 30)];
    const B = [st("2/e/archer", 30)];
    expect(fc(battle(7, A, B))).toBeLessThan(fc(battle(7, A, B, RULES_V4)));
  });
});

describe("L5 — armorTyped « ranged » du dataset (cavalerie, éléphants : ×0,80)", () => {
  it("volée sur éléphants : dégâts = ⌊v4 × 80 / 100⌋, même jet", () => {
    const A = [st("3/ew/longbow", 30)];
    const B = [st("3/aw/elephant", 6)];
    const base = battle(9, A, B, RULES_V4);
    const typed = battle(9, A, B, { ...RULES_V4, RANGED_ARMOR_TYPED: 1 });
    const firstHit = (l: SimLogV4) =>
      l.rounds.flatMap((r) => r.acts).find((a) => a.side === "A" && a.dmg > 0)!;
    expect(firstHit(typed).hits).toBe(firstHit(base).hits);
    expect(firstHit(typed).dmg).toBe(Math.floor((firstHit(base).dmg * 80) / 100));
  });

  it("le siège (dégâts non typés) n'est pas concerné", () => {
    const A = [st("3/ew/cannon/elevation", 2)];
    const B = [st("3/ew/cuirassier", 6)];
    const base = battle(4, A, B, RULES_V4);
    const typed = battle(4, A, B, { ...RULES_V4, RANGED_ARMOR_TYPED: 1 });
    expect(JSON.stringify(typed.rounds.slice(0, 3))).toBe(JSON.stringify(base.rounds.slice(0, 3)));
  });
});

describe("L7 — sprint de charge (galop/trot ×1,87, manuel de 1904)", () => {
  it("la cavalerie couvre plus qu'un pas de marche sur ses ≤ 100 derniers mètres, une fois", () => {
    const l = battle(1, [st("3/ew/cuirassier", 10)], [st("3/ew/musketeer", 20)]);
    const step = marchStepV4(U("3/ew/cuirassier"));
    const adv = l.rounds
      .flatMap((r) => r.moves)
      .filter((m) => m.side === "A" && m.kind === "avance");
    const sprinted = adv.filter((m) => Math.abs(m.to - m.from) > step);
    expect(sprinted.length).toBeGreaterThan(0);
    const total = sprinted.reduce((s, m) => s + Math.abs(m.to - m.from), 0);
    expect(total).toBeLessThanOrEqual(RULES_V4_2.CHARGE_DIST + sprinted.length * step);
    for (const m of adv)
      expect(Math.abs(m.to - m.from)).toBeLessThanOrEqual(Math.floor((step * 187) / 100));
  });

  it("l'infanterie ne sprinte pas en 4.2 (pas rapide = cadence de marche)", () => {
    const l = battle(1, [st("2/e/swordman", 20)], [st("2/e/archer", 20)]);
    const step = marchStepV4(U("2/e/swordman"));
    for (const m of l.rounds
      .flatMap((r) => r.moves)
      .filter((m) => m.side === "A" && m.kind === "avance")) {
      expect(Math.abs(m.to - m.from)).toBeLessThanOrEqual(step);
    }
  });
});

describe("objectifs balance-v3 — batailles types (16 seeds)", () => {
  const wins = (A: StackInput[], B: StackInput[], p: ParamsV4) => {
    let a = 0;
    let rounds = 0;
    for (let s = 1; s <= 16; s++) {
      const l = battle(s, A, B, p);
      if (l.result.winner === "A") a++;
      rounds += l.stats.rounds;
    }
    return { a, rounds: rounds / 16 };
  };

  it("cas Adrien (60 archers légers vs 12 éléphants) : écrasement en < 40 rounds (v4 : 173)", () => {
    const A = [st("2/a/archer_light", 60)];
    const B = [st("3/aw/elephant", 12)];
    const v4 = battle(18, A, B, RULES_V4);
    const v42 = battle(18, A, B);
    expect(v4.stats.rounds).toBe(173);
    expect(v42.result.winner).toBe("B");
    expect(v42.stats.rounds).toBeLessThan(40);
    expect(v42.outcome.B.totalLost).toBe(0);
  });

  it("60 arcs longs vs 12 éléphants : les arcs n'anéantissent plus sans perte", () => {
    const A = [st("3/ew/longbow", 60)];
    const B = [st("3/aw/elephant", 12)];
    expect(battle(18, A, B, RULES_V4).outcome.A.totalLost).toBe(0);
    const l = battle(18, A, B);
    expect(l.outcome.A.totalLost).toBeGreaterThanOrEqual(20);
  });

  it("charge et piques décident contre la ligne de tir, plus vite qu'en « 4 »", () => {
    for (const [A, B] of [
      [[st("3/ew/cuirassier", 15)], [st("3/ew/musketeer", 30)]],
      [[st("3/ew/pikeman", 30)], [st("3/ew/musketeer", 30)]],
    ] as const) {
      const v4 = wins([...A], [...B], RULES_V4);
      const v42 = wins([...A], [...B], RULES_V4_2);
      expect(v42.a).toBe(16);
      expect(v42.rounds).toBeLessThan(v4.rounds);
    }
  });
});

describe("golden 4.2 — mêmes 24 cas que golden v4, sous 4.2", () => {
  const golden = JSON.parse(
    readFileSync(
      new URL("../../packages/ws-sim/src/data/golden-v4.2.json", import.meta.url),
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
  const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

  it("porte rulesVersion 4.2 + le snapshot dataset", () => {
    expect(golden.rulesVersion).toBe("4.2");
    expect(golden.dataset).toBe(DATASET_SNAPSHOT);
    expect(golden.cases.length).toBe(24);
  });

  for (const c of golden.cases) {
    it(`4.2 ${c.name} → outcome et log identiques`, () => {
      const log = simulate(c.input);
      expect(
        sha({
          rulesVersion: log.rulesVersion,
          dataset: (log as { dataset?: string }).dataset,
          result: log.result,
          outcome: log.outcome,
          stats: log.stats,
        }),
      ).toBe(c.outcomeHash);
      expect(sha(log)).toBe(c.logHash);
    });
  }
});

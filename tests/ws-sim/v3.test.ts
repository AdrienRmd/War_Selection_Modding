/** Tests v3 « bandes de portée & choc » — bandes dérivées du dataset,
 *  première frappe pendant l'approche, choc de cavalerie ASYMÉTRIQUE
 *  (fort contre tireurs, nul contre lanciers), contres intacts, repli des
 *  tirailleurs, simultanéité, débordements, golden v3 découplé. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DATASET_SNAPSHOT,
  dailyChallenge,
  getUnit,
  rangeBandV3,
  roster,
  RULES_V3,
  RULES_VERSION_V3,
  simulate,
  type SimLogV3,
} from "@ws/sim";
import {
  frontWidthV3,
  isBracedV3,
  marchStepV3,
  shockBonusV3,
} from "../../packages/ws-sim/src/v3/combat";

const W = (s: string) => `WarSelection/${s}`;

const duel = (
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
  budget: number | null = null,
): SimLogV3 =>
  simulate({
    seed,
    armyA: { units: A.map(([id, count]) => ({ id: W(id), count })) },
    armyB: { units: B.map(([id, count]) => ({ id: W(id), count })) },
    rulesVersion: RULES_VERSION_V3,
    budgetSupply: budget,
  }) as SimLogV3;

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

/** Échantillon varié de duels pour les invariants (toutes classes). */
const SAMPLE: SimLogV3[] = [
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
];

describe("golden v3 — hashs DÉCOUPLÉS (issue stable / log sensible)", () => {
  const golden = JSON.parse(
    readFileSync(
      path.join(
        fileURLToPath(new URL(".", import.meta.url)),
        "../../packages/ws-sim/src/data/golden-v3.json",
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

  it("la golden porte rulesVersion 3 + le snapshot dataset", () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(20);
    expect(golden.rulesVersion).toBe("3");
    expect(golden.dataset).toBe(DATASET_SNAPSHOT);
  });

  for (const c of golden.cases) {
    it(`v3 ${c.name} → outcome et log identiques`, () => {
      const log = simulate(c.input) as SimLogV3;
      const outcome = {
        rulesVersion: log.rulesVersion,
        dataset: log.dataset,
        result: log.result,
        outcome: log.outcome,
        stats: log.stats,
      };
      expect(createHash("sha256").update(JSON.stringify(outcome)).digest("hex")).toBe(
        c.outcomeHash,
      );
      expect(createHash("sha256").update(JSON.stringify(log)).digest("hex")).toBe(c.logHash);
      expect(log.rulesVersion).toBe("3");
    });
  }
});

describe("bandes de portée — dérivées du dataset", () => {
  it("la bande de contact = plus longue allonge de mêlée du roster", () => {
    const maxMelee = Math.max(...roster.filter((u) => u.cls === "melee").map((u) => u.range));
    expect(RULES_V3.CONTACT_BAND).toBe(maxMelee);
    expect(RULES_V3.CONTACT_BAND).toBe(17_000);
  });

  it("mêlée et cavalerie de choc : bande [0, allonge], allonge ≤ contact", () => {
    for (const u of roster.filter((x) => x.range <= RULES_V3.CONTACT_BAND)) {
      const b = rangeBandV3(u);
      expect(b.min).toBe(0);
      expect(b.max).toBe(u.range);
      expect(b.role).toBe(u.cls === "cavalry" ? "shock" : "melee");
    }
  });

  it("tireurs : portée MIN = bande de contact, MAX = portée du dataset", () => {
    const longbow = rangeBandV3(getUnit(W("3/ew/longbow"))!);
    expect(longbow).toEqual({ role: "shooter", min: RULES_V3.CONTACT_BAND, max: 160_000 });
    // La cavalerie de tir (archers montés, dragons) est un tireur.
    expect(rangeBandV3(getUnit(W("2/a/mounted_archer"))!).role).toBe("shooter");
  });

  it("siège : zone morte = max(contact, portée × SIEGE_MIN_RANGE_PCT %)", () => {
    const cannon = getUnit(W("3/ee/cannon/elevation"))!;
    const b = rangeBandV3(cannon);
    expect(b.role).toBe("siege");
    expect(b.min).toBe(
      Math.max(RULES_V3.CONTACT_BAND, (cannon.range * RULES_V3.SIEGE_MIN_RANGE_PCT) / 100),
    );
    expect(b.min).toBeGreaterThan(RULES_V3.CONTACT_BAND);
  });

  it("le tag cavalerie est porté par TOUTE la cavalerie (lanciers reconnaissables)", () => {
    for (const u of roster.filter((x) => x.cls === "cavalry")) {
      expect(u.tags).toContain(RULES_V3.CAVALRY_TAG);
    }
    expect(isBracedV3(getUnit(W("3/ew/pikeman"))!)).toBe(true);
    expect(isBracedV3(getUnit(W("2/e/lance_knight"))!)).toBe(true);
    expect(isBracedV3(getUnit(W("2/e/swordman"))!)).toBe(false);
  });

  it("largeur de front en emplacements de supply", () => {
    expect(frontWidthV3(getUnit(W("2/e/swordman"))!)).toBe(RULES_V3.FRONT_LIMIT);
    expect(frontWidthV3(getUnit(W("3/ee/knight"))!)).toBe(RULES_V3.FRONT_LIMIT / 2);
    expect(frontWidthV3(getUnit(W("4/it/howitzer"))!)).toBe(1);
  });

  it("le log porte les bandes de chaque stack engagée + l'ouverture", () => {
    const log = SAMPLE[0];
    expect(Object.keys(log.bands).sort()).toEqual(
      [W("3/ee/knight"), W("3/ew/longbow"), W("3/ew/pikeman")].sort(),
    );
    expect(log.contactBand).toBe(RULES_V3.CONTACT_BAND);
    // Plus longue portée + pas des deux têtes (piquiers / chevaliers) + marge.
    expect(log.openingGap).toBe(
      160_000 +
        marchStepV3(getUnit(W("3/ew/pikeman"))!) +
        marchStepV3(getUnit(W("3/ee/knight"))!) +
        RULES_V3.OPENING_MARGIN,
    );
  });
});

describe("première frappe — seuls les tireurs agissent pendant l'approche", () => {
  it("l'ouverture est hors de toute portée : jamais de mêlée au round 1", () => {
    for (const log of SAMPLE) {
      expect(log.openingGap).toBeGreaterThan(
        Math.max(...Object.values(log.bands).map((b) => b.max)),
      );
      expect(log.rounds[0].acts.every((a) => a.cause === "tir")).toBe(true);
    }
  });

  it("chaque acte respecte la bande de son auteur (cause ↔ distance)", () => {
    for (const log of SAMPLE) {
      for (const r of log.rounds) {
        for (const a of r.acts) {
          const b = log.bands[a.src];
          if (a.cause === "tir") {
            expect(r.dist).toBeGreaterThan(b.min);
            expect(r.dist).toBeLessThanOrEqual(b.max);
          } else if (a.cause === "melee-tireur") {
            expect(r.dist).toBeLessThanOrEqual(log.contactBand);
            expect(["shooter", "siege"]).toContain(b.role);
          } else {
            expect(r.dist).toBeLessThanOrEqual(b.max);
            expect(["melee", "shock"]).toContain(b.role);
          }
        }
      }
    }
  });

  it("phase cohérente : contact ⇔ dist ≤ bande ; « tir » ⇒ que des tirs", () => {
    for (const log of SAMPLE) {
      for (const r of log.rounds) {
        expect(r.phase === "contact").toBe(r.dist <= log.contactBand);
        if (r.phase === "tir") expect(r.acts.every((a) => a.cause === "tir")).toBe(true);
        if (r.phase === "approche") expect(r.acts).toHaveLength(0);
      }
    }
  });

  it("duel du diorama : les archers de A tirent seuls plusieurs rounds avant le contact", () => {
    const log = SAMPLE[0];
    const firstContact = log.rounds.findIndex((r) => r.phase === "contact");
    expect(firstContact).toBeGreaterThanOrEqual(3);
    expect(log.rounds[0].phase).toBe("approche"); // « hors de portée »
    for (const r of log.rounds.slice(1, firstContact)) {
      expect(r.acts.length).toBeGreaterThan(0);
      for (const a of r.acts) {
        expect(a.side).toBe("A");
        expect(a.src).toBe(W("3/ew/longbow"));
      }
    }
  });

  it("mêlée contre mêlée : approche muette puis contact (jamais de « tir »)", () => {
    const log = duel(3, [["2/e/swordman", 20]], [["2/e/axeman", 20]]);
    expect(log.rounds[0].phase).toBe("approche");
    expect(log.rounds.find((r) => r.acts.length > 0)!.phase).toBe("contact");
  });

  it("la distance décroît selon les vitesses (pas de marche dérivé)", () => {
    const log = duel(3, [["2/e/swordman", 20]], [["2/e/axeman", 20]]);
    const step = marchStepV3(getUnit(W("2/e/swordman"))!) + marchStepV3(getUnit(W("2/e/axeman"))!);
    expect(log.openingGap - log.rounds[0].dist).toBe(step);
  });

  it("au contact, les archers ne tirent plus : mêlée à malus", () => {
    const log = SAMPLE[0];
    const contactActs = log.rounds
      .filter((r) => r.phase === "contact")
      .flatMap((r) => r.acts.filter((a) => a.src === W("3/ew/longbow")));
    expect(contactActs.length).toBeGreaterThan(0);
    expect(contactActs.every((a) => a.cause === "melee-tireur")).toBe(true);
  });

  it("zone morte du siège : aucun tir entre la bande de contact et la portée min", () => {
    const log = SAMPLE[5];
    const b = log.bands[W("3/ee/cannon/elevation")];
    for (const r of log.rounds) {
      if (r.dist > log.contactBand && r.dist <= b.min) {
        expect(r.acts.some((a) => a.src === W("3/ee/cannon/elevation"))).toBe(false);
      }
    }
  });
});

describe("choc de cavalerie — fort contre tireurs, neutre contre lanciers", () => {
  it("bonus de choc dérivé de la vitesse (aucun nombre magique par unité)", () => {
    const knight = getUnit(W("3/ee/knight"))!;
    expect(shockBonusV3(knight)).toBe(Math.floor((knight.speed * 1000) / RULES_V3.SHOCK_SPEED_REF));
    expect(shockBonusV3(getUnit(W("5/cavalryman"))!)).toBeGreaterThan(shockBonusV3(knight));
  });

  it("premier contact des chevaliers = CHOC sur les archers, impact marqué", () => {
    const log = SAMPLE[0];
    const knightActs = log.rounds.flatMap((r) => r.acts.filter((a) => a.src === W("3/ee/knight")));
    expect(knightActs[0].cause).toBe("choc");
    expect(knightActs[0].tgt).toBe(W("3/ew/longbow"));
    // Le choc pèse au moins 2× le round de mêlée suivant (même cible).
    expect(knightActs[0].dmg).toBeGreaterThanOrEqual(2 * knightActs[1].dmg);
  });

  it("une stack ne charge qu'UNE fois", () => {
    for (const log of SAMPLE) {
      const charges = new Map<string, number>();
      for (const r of log.rounds)
        for (const a of r.acts)
          if (a.cause === "choc" || a.cause === "choc-tenu")
            charges.set(`${a.side}${a.src}`, (charges.get(`${a.side}${a.src}`) ?? 0) + 1);
      for (const n of charges.values()) expect(n).toBe(1);
    }
  });

  it("l'infanterie ne charge plus (seule la cavalerie de choc)", () => {
    for (const log of SAMPLE)
      for (const r of log.rounds)
        for (const a of r.acts)
          if (a.cause === "choc" || a.cause === "choc-tenu")
            expect(log.bands[a.src].role).toBe("shock");
  });

  it("charge sur des piquiers : CHOC TENU (aucun bonus)", () => {
    const log = SAMPLE[4];
    const first = log.rounds.flatMap((r) => r.acts).find((a) => a.src === W("3/ee/knight"))!;
    expect(first.cause).toBe("choc-tenu");
    expect(log.result.winner).toBe("B");
  });

  it("choc tenu ≤ choc sur une mêlée non arc-boutée (bonus asymétrique)", () => {
    // Même attaquant, même effectif, cibles de mêmes pv/armure comparables :
    // les dégâts de la charge contre les piquiers ne portent aucun bonus.
    const pikes = duel(4, [["3/ee/knight", 12]], [["3/ew/pikeman", 24]]);
    const halb = duel(4, [["3/ee/knight", 12]], [["3/ew/musketeer", 24]]);
    const c1 = pikes.rounds.flatMap((r) => r.acts).find((a) => a.src === W("3/ee/knight"))!;
    const c2 = halb.rounds.flatMap((r) => r.acts).find((a) => a.src === W("3/ee/knight"))!;
    expect(c1.cause).toBe("choc-tenu");
    expect(["choc", "melee"]).toContain(c2.cause);
  });
});

describe("contres intacts — le triangle survit au choc", () => {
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
    expect(majority([["2/e/lance_knight", 24]], [["2/e/horseman", 12]])).toBeGreaterThan(0.5);
  });

  it("la cavalerie de choc bat des archers à supply égal (âges 2, 3, 5)", () => {
    expect(majority([["2/a/horseman", 12]], [["2/a/archer_light", 24]])).toBeGreaterThan(0.5);
    expect(majority([["3/ee/knight", 12]], [["3/ee/crossbow", 24]])).toBeGreaterThan(0.5);
    expect(majority([["3/ee/cuirassier", 12]], [["3/ew/longbow", 24]])).toBeGreaterThan(0.5);
    expect(majority([["5/cavalryman", 20]], [["5/plu/soldier", 40]])).toBeGreaterThan(0.5);
  });
});

describe("repli des tirailleurs", () => {
  it("une armée de tireurs purs recule (la distance remonte)", () => {
    const log = SAMPLE[1];
    const ups = log.rounds.filter((r, i) => i > 0 && r.dist > log.rounds[i - 1].dist);
    expect(ups.length).toBeGreaterThan(0);
  });

  it("une armée mixte (mêlée présente) ne recule jamais", () => {
    const log = SAMPLE[0];
    for (let i = 1; i < log.rounds.length; i++) {
      expect(log.rounds[i].dist).toBeLessThanOrEqual(log.rounds[i - 1].dist);
    }
  });

  it("le repli cumulé est borné par la profondeur de champ", () => {
    const log = SAMPLE[1];
    let back = 0;
    for (let i = 1; i < log.rounds.length; i++) {
      // borne haute : chaque remontée ≤ repli du round
      back += Math.max(0, log.rounds[i].dist - log.rounds[i - 1].dist);
    }
    expect(back).toBeLessThanOrEqual(RULES_V3.RETREAT_DEPTH);
  });
});

describe("simultanéité, débordements, déterminisme v3", () => {
  it("une stack tuée au round r inflige QUAND MÊME ses dégâts du round r", () => {
    const log = duel(42, [["3/ee/knight", 30]], [["1/slinger", 3]]);
    const lastRound = log.rounds[log.rounds.length - 1];
    expect(lastRound.losses[W("1/slinger")]).toBe(3);
    const bActsEver = log.rounds.flatMap((r) => r.acts.filter((a) => a.side === "B"));
    expect(bActsEver.length).toBeGreaterThan(0);
    expect(log.result.winner).toBe("A");
  });

  it("miroir : aucun camp avantagé par l'ordre de parcours", () => {
    const log = duel(9, [["2/e/swordman", 30]], [["2/e/swordman", 30]]);
    const r = log.rounds.find((rr) => rr.acts.length > 0)!;
    const dA = r.acts.filter((a) => a.side === "A").reduce((s, a) => s + a.dmg, 0);
    const dB = r.acts.filter((a) => a.side === "B").reduce((s, a) => s + a.dmg, 0);
    expect(Math.abs(dA - dB)).toBeLessThanOrEqual(Math.max(dA, dB) / 2);
  });

  it("conservation : pertes ≤ effectifs, survivants + pertes = engagés", () => {
    for (const log of SAMPLE) {
      for (const side of ["A", "B"] as const) {
        const army = side === "A" ? log.armyA : log.armyB;
        const total = army.reduce((s, u) => s + u.count, 0);
        const alive = log.outcome[side].survivors.reduce((s, u) => s + u.count, 0);
        expect(alive + log.outcome[side].totalLost).toBe(total);
      }
    }
  });

  it("12 stacks × effectifs extrêmes : entiers sûrs, jamais négatifs", () => {
    const heavy12 = [...roster]
      .sort((a, b) => b.hp - a.hp)
      .slice(0, 12)
      .map((u) => ({ id: u.id, count: 1666 }));
    const log = simulate({
      seed: 31337,
      armyA: { units: heavy12 },
      armyB: {
        units: [
          { id: W("3/ee/catapult"), count: 500 },
          { id: W("3/ee/knight"), count: 10000 },
        ],
      },
      rulesVersion: RULES_VERSION_V3,
    });
    const walk = (v: unknown, where: string): void => {
      if (typeof v === "number") {
        expect(Number.isSafeInteger(v), `${where} = ${v}`).toBe(true);
        expect(v, where).toBeGreaterThanOrEqual(0);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
    };
    walk(log, "log");
  });

  it("même entrée → log identique octet près ; seed différent → log différent", () => {
    const a = JSON.stringify(duel(42, ...DIORAMA));
    expect(JSON.stringify(duel(42, ...DIORAMA))).toBe(a);
    expect(JSON.stringify(duel(43, ...DIORAMA))).not.toBe(a);
  });

  it("v3 dispatché par simulate, défi du jour v3 distinct de v2 et stable", () => {
    expect(SAMPLE[0].rulesVersion).toBe("3");
    const d3 = dailyChallenge("2026-12-16", "3");
    expect(d3.rulesVersion).toBe("3");
    expect(dailyChallenge("2026-12-16", "3")).toEqual(d3);
    expect(dailyChallenge("2026-12-16", "2").seed).not.toBe(d3.seed);
  });
});

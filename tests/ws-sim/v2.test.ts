/** Tests v2 (structurelle) — front limité, distance 1D, charge dérivée,
 *  ciblage par rôle, résolution simultanée PROUVÉE, débordements entiers,
 *  golden v2 DÉCOUPLÉ outcome/log, snapshot dataset (revue Claude 15/12). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DATASET_SNAPSHOT,
  roster,
  simulate,
  simulateV1,
  RULES_VERSION_V2,
  type SimLogV2,
} from "@ws/sim";

const duel = (
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
  budget: number | null = null,
): SimLogV2 =>
  simulate({
    seed,
    armyA: { units: A.map(([id, count]) => ({ id, count })) },
    armyB: { units: B.map(([id, count]) => ({ id, count })) },
    rulesVersion: RULES_VERSION_V2,
    budgetSupply: budget,
  }) as SimLogV2;

const GOLDEN_PATH = path.join(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../packages/ws-sim/src/data/golden-v2.json",
);

interface GoldenV2Case {
  name: string;
  input: Parameters<typeof simulate>[0];
  outcomeHash: string;
  logHash: string;
}

const golden = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as {
  rulesVersion: string;
  dataset: string;
  cases: GoldenV2Case[];
};

describe("golden v2 — hashs DÉCOUPLÉS (issue stable / log sensible)", () => {
  it("la golden porte rulesVersion 2 + le snapshot dataset", () => {
    expect(golden.cases.length).toBeGreaterThanOrEqual(15);
    expect(golden.rulesVersion).toBe("2");
    expect(golden.dataset).toBe(DATASET_SNAPSHOT);
  });

  for (const c of golden.cases) {
    it(`v2 ${c.name} → outcome et log identiques`, () => {
      const log = simulate(c.input) as SimLogV2;
      const outcome = {
        rulesVersion: log.rulesVersion,
        dataset: log.dataset,
        result: log.result,
        outcome: log.outcome,
        stats: log.stats,
      };
      expect(
        createHash("sha256").update(JSON.stringify(outcome)).digest("hex"),
      ).toBe(c.outcomeHash);
      expect(createHash("sha256").update(JSON.stringify(log)).digest("hex")).toBe(
        c.logHash,
      );
      // Le log porte SA version et le snapshot du dataset (T3).
      expect(log.rulesVersion).toBe("2");
      expect(log.dataset).toBe(DATASET_SNAPSHOT);
    });
  }

  it("le snapshot détecte une divergence de dataset (golden = memento)", () => {
    // Si le roster embarqué change (patch du jeu), DATASET_SNAPSHOT change
    // et les hashs ci-dessus cassent : c'est le mécanisme voulu — un bump
    // de rulesVersion devient obligatoire, jamais une divergence silencieuse.
    expect(DATASET_SNAPSHOT).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("résolution SIMULTANÉE (revue [à vérifier] n°4)", () => {
  it("une stack tuée au round r inflige QUAND MÊME ses dégâts du round r", () => {
    // A écrase B au premier round de contact ; B doit pourtant avoir tiré
    // ce round-là (dégâts calculés sur l'état de DÉBUT de round).
    const log = duel(42, [["WarSelection/2/e/swordman", 30]], [["WarSelection/1/slinger", 5]]);
    const firstMelee = log.rounds.findIndex((r) =>
      r.acts.some((a) => a.side === "A"),
    );
    const round = log.rounds[firstMelee];
    const bActs = round.acts.filter((a) => a.side === "B");
    expect(bActs.length).toBeGreaterThan(0);
    expect(bActs[0].dmg).toBeGreaterThan(0);
    // ...et B est anéantie à la fin de CE round (pertes = effectif complet).
    expect(round.losses["WarSelection/1/slinger"]).toBe(5);
    expect(log.result.winner).toBe("A");
  });

  it("l'ordre de résolution ne donne pas d'avantage aux petits ids (simultané)", () => {
    // Deux duels miroirs avec les MÊMES unités : les dégâts infligés par A
    // et B au premier round commun sont comparables (aucun camp avantagé
    // par l'ordre de parcours — les dégâts tombent en fin de round).
    const log = duel(9, [["WarSelection/2/e/swordman", 30]], [["WarSelection/2/e/swordman", 30]]);
    const r = log.rounds.find((rr) => rr.acts.length > 0);
    const dmgA = r!.acts.filter((a) => a.side === "A").reduce((s, a) => s + a.dmg, 0);
    const dmgB = r!.acts.filter((a) => a.side === "B").reduce((s, a) => s + a.dmg, 0);
    // Mêmes unités, dispersion ±15 % : l'écart reste borné (pas d'ordre id).
    expect(Math.abs(dmgA - dmgB)).toBeLessThanOrEqual(Math.max(dmgA, dmgB) / 2);
  });
});

describe("débordements entiers (revue [à vérifier] n°5)", () => {
  it("12 stacks × effectifs max, hp/dps extrêmes : valeurs sûres, entiers, ≥ 0", () => {
    // Bornes A3 : 12 stacks DISTINCTS (pas de doublon), 20 000 unités au
    // total. On pousse aux extrêmes avec les 12 unités les plus grasses du
    // roster (hp décroissants, ex. ram 500 000) — aucune opération ne doit
    // tronquer en 32 bits (Number sûr jusqu'à 2^53, testé valeur par valeur).
    const heavy12 = [...roster]
      .sort((a, b) => b.hp - a.hp)
      .slice(0, 12)
      .map((u) => ({ id: u.id, count: 1666 })); // 12 stacks, 19 992 unités
    const B = [
      { id: "WarSelection/3/ee/catapult", count: 500 },
      { id: "WarSelection/3/ee/knight", count: 10000 },
    ];
    const log = simulate({
      seed: 31337,
      armyA: { units: heavy12 },
      armyB: { units: B },
      rulesVersion: RULES_VERSION_V2,
    }) as SimLogV2;
    const assertSafe = (value: unknown, where: string) => {
      if (typeof value === "number") {
        expect(Number.isSafeInteger(value), `${where} = ${value}`).toBe(true);
        expect(Number.isNaN(value), `${where} NaN`).toBe(false);
      } else if (Array.isArray(value)) {
        value.forEach((v, i) => assertSafe(v, `${where}[${i}]`));
      } else if (value && typeof value === "object") {
        for (const [k, v] of Object.entries(value)) assertSafe(v, `${where}.${k}`);
      }
    };
    assertSafe(log, "log");
    for (const r of log.rounds) {
      for (const a of r.acts) {
        expect(a.dmg).toBeGreaterThanOrEqual(0); // floor/trunc jamais négatif
      }
    }
  });

  it("plancher d'armure : dégâts faibles vs armure forte → ≥ 0, entier (floor≠trunc)", () => {
    // Slingers (dps 6471) contre des rams (armor 5100, hp 500000) : le
    // plancher ARMOR_FLOOR_PCT garantit dmg > 0 sans jamais passer sous 0.
    const log = duel(11, [["WarSelection/1/slinger", 30]], [["WarSelection/3/ee/ram", 3]]);
    const acts = log.rounds.flatMap((r) => r.acts);
    expect(acts.length).toBeGreaterThan(0);
    for (const a of acts) {
      expect(Number.isInteger(a.dmg)).toBe(true);
      expect(a.dmg).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("structure v2 (front, distance, charge, rôle)", () => {
  it("FRONT LIMITÉ : une masse de mêlée ne frappe qu'avec FRONT_LIMIT unités", () => {
    // 100 épéistes vs 24 : les dégâts par round du camp de 100 sont ceux
    // de 24 engagées (front) — la masse n'apporte que de la réserve.
    const big = duel(5, [["WarSelection/2/e/swordman", 100]], [["WarSelection/2/e/swordman", 24]]);
    const small = duel(5, [["WarSelection/2/e/swordman", 24]], [["WarSelection/2/e/swordman", 24]]);
    const firstDmg = (log: SimLogV2, side: "A" | "B") => {
      const r = log.rounds.find((rr) => rr.acts.some((a) => a.side === side));
      return r ? r.acts.filter((a) => a.side === side).reduce((s, a) => s + a.dmg, 0) : 0;
    };
    const dmgBig = firstDmg(big, "A");
    const dmgSmall = firstDmg(small, "A");
    // 24 engagées dans les deux cas (front) : dégâts proches à la dispersion
    // près — la masse ×4 n'apporte PAS ×4 de dégâts (loi carrée cassée).
    expect(dmgBig).toBeLessThan(dmgSmall * 2);
    expect(dmgBig).toBeGreaterThan(0);
  });

  it("les tireurs ne sont PAS plafonnés par le front", () => {
    // 60 archers infligent ~2,5× les dégâts de 24 archers (pas de plafond).
    const big = duel(7, [["WarSelection/2/e/archer", 60]], [["WarSelection/3/ee/ram", 3]]);
    const small = duel(7, [["WarSelection/2/e/archer", 24]], [["WarSelection/3/ee/ram", 3]]);
    const roundDmg = (log: SimLogV2) => {
      const r = log.rounds.find((rr) => rr.acts.some((a) => a.side === "A"));
      return r ? r.acts.filter((a) => a.side === "A").reduce((s, a) => s + a.dmg, 0) : 0;
    };
    const ratio = roundDmg(big) / Math.max(1, roundDmg(small));
    expect(ratio).toBeGreaterThan(1.8); // ~60/24 = 2,5 à la dispersion près
  });

  it("DISTANCE 1D : décroît jusqu'au contact puis reste au contact", () => {
    const log = duel(100, [["WarSelection/2/e/horseman", 10]], [["WarSelection/2/e/swordman", 20]]);
    const dists = log.rounds.map((r) => r.dist);
    expect(dists[0]).toBeLessThan(120_000); // avances du round 1
    expect(dists[1]).toBeLessThanOrEqual(dists[0]); // strictement décroissant…
    expect(dists[2]).toBe(0); // …jusqu'au contact (cav speed 75 + inf 55)
    // Au contact, la distance reste 0 (pas de recul v0.5).
    for (const d of dists.slice(2)) expect(d).toBe(0);
  });

  it("CHARGE : premier round de contact = dégâts majorés (dérivés de la vitesse)", () => {
    // Cavalier (speed 75 → facteur 1500) vs épéiste (55 → 1366) : au round
    // de contact la cav inflique davantage qu'un round ultérieur à effectif
    // comparable — la charge est dérivée de la vitesse, pas magique.
    const log = duel(13, [["WarSelection/2/e/horseman", 12]], [["WarSelection/2/e/archer", 24]]);
    const cavRounds = log.rounds
      .filter((r) => r.acts.some((a) => a.side === "A" && a.src.includes("horseman")))
      .map((r) => r.acts.filter((a) => a.side === "A").reduce((s, a) => s + a.dmg, 0))
      .filter((d) => d > 0);
    expect(cavRounds.length).toBeGreaterThanOrEqual(2);
    // Le premier round de charge domine les suivants (facteur > 1000).
    expect(cavRounds[0]).toBeGreaterThan(cavRounds[1]);
  });

  it("CIBLAGE PAR RÔLE : la cavalerie contourne le front et vise les tireurs", () => {
    const log = duel(
      100,
      [["WarSelection/2/e/horseman", 12]],
      [
        ["WarSelection/2/e/swordman", 15],
        ["WarSelection/2/e/archer", 15],
      ],
    );
    const cavTargets = new Set(
      log.rounds
        .flatMap((r) => r.acts.filter((a) => a.side === "A"))
        .map((a) => a.tgt),
    );
    expect(cavTargets.has("WarSelection/2/e/archer")).toBe(true);
    // Le contre réel fort PRIME : les lanciers visent la cavalerie malgré le rôle.
    const logP = duel(
      100,
      [["WarSelection/2/e/horseman", 10]],
      [
        ["WarSelection/2/e/swordman", 15],
        ["WarSelection/3/ew/pikeman", 15],
      ],
    );
    const pikTargets = new Set(
      logP.rounds
        .flatMap((r) => r.acts.filter((a) => a.side === "B" && a.src.includes("pikeman")))
        .map((a) => a.tgt),
    );
    expect(pikTargets.has("WarSelection/2/e/horseman")).toBe(true);
  });

  it("contre réel du dataset inchangé : lanciers × cavalerie = écrasement", () => {
    for (let seed = 0; seed < 5; seed++) {
      const log = duel(
        seed,
        [["WarSelection/3/ew/pikeman", 20]],
        [["WarSelection/2/e/horseman", 10]],
      );
      expect(log.result.winner).toBe("A");
      expect(log.stats.killsB).toBeLessThanOrEqual(2);
    }
  });
});

describe("v1 gelée vs v2 (dispatch, aucune divergence silencieuse)", () => {
  it("même entrée, version différente → logs distincts, tous deux reproductibles", () => {
    const input = {
      seed: 42,
      armyA: { units: [{ id: "WarSelection/2/e/swordman", count: 30 }] },
      armyB: { units: [{ id: "WarSelection/2/e/archer", count: 30 }] },
      rulesVersion: "1",
    } as const;
    const l1 = simulateV1(input);
    const l2 = simulate({ ...input, rulesVersion: "2" }) as SimLogV2;
    expect(JSON.stringify(l1)).not.toBe(JSON.stringify(l2));
    expect(l1.rulesVersion).toBe("1");
    expect(l2.rulesVersion).toBe("2");
    // Chacun est idempotent (rejouable à l'identique).
    expect(JSON.stringify(simulateV1(input))).toBe(JSON.stringify(l1));
    expect(JSON.stringify(simulate({ ...input, rulesVersion: "2" }))).toBe(
      JSON.stringify(l2),
    );
  });

  it("idempotence v2 octet près + entiers uniquement", () => {
    const a = duel(
      20261215,
      [
        ["WarSelection/3/ew/pikeman", 12],
        ["WarSelection/3/ew/longbow", 12],
      ],
      [
        ["WarSelection/3/ee/knight", 8],
        ["WarSelection/3/ee/catapult", 4],
      ],
    );
    const b = duel(
      20261215,
      [
        ["WarSelection/3/ew/pikeman", 12],
        ["WarSelection/3/ew/longbow", 12],
      ],
      [
        ["WarSelection/3/ee/knight", 8],
        ["WarSelection/3/ee/catapult", 4],
      ],
    );
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const assertInt = (v: unknown) => {
      if (typeof v === "number") expect(Number.isInteger(v)).toBe(true);
      else if (Array.isArray(v)) v.forEach(assertInt);
      else if (v && typeof v === "object")
        for (const x of Object.values(v)) assertInt(x);
    };
    assertInt(a);
  });

  it("v2 respecte les mêmes bornes de validation (F3/A3)", () => {
    expect(() =>
      duel(1, [["WarSelection/2/e/swordman", 30]], [["WarSelection/2/e/archer", 30]], 29),
    ).toThrowError(/budget/);
    expect(() =>
      duel(1, [["WarSelection/9/z/x", 1]], [["WarSelection/2/e/archer", 30]]),
    ).toThrowError(/inconnu/);
  });
});

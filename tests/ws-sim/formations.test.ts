/** Tests vague 2 (sim-form-v2) — positions initiales libres + formations
 *  par troupe, moteur v4 :
 *  - CONTRAT inter-lanes : clés figées, familles, défauts de rôle, mapping ;
 *  - table FORMATIONS : entiers, bornes, rapports relatifs ;
 *  - RÉTROCOMPATIBILITÉ bit-à-bit (golden v4 historiques rejouées avec
 *    formation/x nuls, formation par défaut explicite, x = placement auto) ;
 *  - validation : hors champ / hors camp / formation hors famille refusés ;
 *  - effets attendus (vitesse, charge tenue, tir, armure de tortue…) ;
 *  - golden v4-form (positions + formations) ;
 *  - rétrocompatibilité des liens du labo (hash sans formation ni x). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  campBoundsV4,
  DEFAULT_FORMATION,
  defaultFormationOf,
  FORMATIONS,
  formationFamilyOf,
  formationsOf,
  atypicalKindOf,
  getUnit,
  NO_MANS_LAND,
  openingGapV4,
  relativeFormationEffects,
  resolveFormation,
  roster,
  RULES_VERSION_V4,
  RULES_VERSION_V4_0,
  simulate,
  SimError,
  SUPPORTED_RULES_VERSIONS,
  type SimLogV4,
  type SimulateInput,
} from "@ws/sim";
import { CONTACT_BAND } from "../../packages/ws-sim/src/v4/rules";
import { MOUNTED_SHOOTER_MIN_RANGE } from "../../packages/ws-sim/src/formations";
import { decodeLab, encodeLab, toSimInput } from "../../packages/ws-sim/lab/battle-lab";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const W = (s: string) => `WarSelection/${s}`;
const U = (s: string) => getUnit(W(s))!;
const v4 = (input: SimulateInput) => simulate(input) as SimLogV4;
const sha = (o: unknown) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
const outcomeOf = (log: SimLogV4) => ({
  rulesVersion: log.rulesVersion,
  dataset: log.dataset,
  result: log.result,
  outcome: log.outcome,
  stats: log.stats,
});
const one = (
  seed: number,
  a: [string, number, string | null, number | null],
  b: [string, number, string | null, number | null],
): SimulateInput => ({
  seed,
  rulesVersion: RULES_VERSION_V4_0,
  armyA: { units: [{ id: W(a[0]), count: a[1], formation: a[2], x: a[3] }] },
  armyB: { units: [{ id: W(b[0]), count: b[1], formation: b[2], x: b[3] }] },
});
const codeOf = (fn: () => unknown): string | null => {
  try {
    fn();
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(SimError);
    return (e as SimError).code;
  }
};

type GoldenCase = { name: string; input: SimulateInput; outcomeHash: string; logHash: string };
const readGolden = (file: string) =>
  JSON.parse(readFileSync(path.join(HERE, "../../packages/ws-sim/src/data", file), "utf8")) as {
    rulesVersion: string;
    cases: GoldenCase[];
  };
const GOLDEN_V4 = readGolden("golden-v4.json");
const GOLDEN_FORM = readGolden("golden-v4-form.json");

describe("CONTRAT — clés, familles, défauts de rôle", () => {
  it("clés de formation figées par famille (contrat inter-lanes)", () => {
    const keys = Object.fromEntries(
      Object.entries(FORMATIONS).map(([f, t]) => [f, Object.keys(t).sort()]),
    );
    expect(keys).toEqual({
      pike: ["column", "hedgehog", "phalanx"],
      archer: ["deep_ranks", "loose_line"],
      gunpowder: ["assault_column", "fire_line", "square"],
      melee: ["shield_wall", "testudo", "wedge"],
      cavalry: ["cavalry_line", "column", "wedge"],
      light_cav: ["skirmish"],
      siege: ["battery_grouped", "battery_spread"],
      unformed: ["none"],
    });
  });

  it("défaut de rôle (formation null) conforme au contrat et présent dans sa famille", () => {
    expect(DEFAULT_FORMATION).toEqual({
      pike: "phalanx",
      archer: "loose_line",
      gunpowder: "fire_line",
      melee: "shield_wall",
      cavalry: "wedge",
      light_cav: "skirmish",
      siege: "battery_grouped",
      unformed: "none",
    });
    for (const [fam, key] of Object.entries(DEFAULT_FORMATION)) {
      expect(FORMATIONS[fam as keyof typeof FORMATIONS][key]).toBeDefined();
    }
  });

  it("mapping unité → famille : exemples du contrat", () => {
    const cases: Array<[string, string]> = [
      ["3/ee/catapult", "siege"],
      ["3/ee/ram", "unformed"],
      ["3/aw/ballista", "siege"],
      ["4/ps/camel_cannon", "siege"],
      ["2/a/mounted_archer", "light_cav"],
      ["3/ew/mounted_crossbow", "light_cav"],
      ["3/ee/dragoon", "light_cav"],
      ["3/aw/oglan", "light_cav"],
      ["4/ps/camel_machinegun", "light_cav"],
      ["3/ee/knight", "cavalry"],
      ["2/e/horseman", "cavalry"],
      ["3/ee/cuirassier", "cavalry"],
      ["3/ew/musketeer", "gunpowder"],
      ["3/ae/arquebusier", "gunpowder"],
      ["3/ew/grenadier", "gunpowder"],
      ["3/aw/sarbaz", "gunpowder"],
      ["3/ee/strelets", "gunpowder"],
      ["2/e/archer", "archer"],
      ["3/ae/bowman", "archer"],
      ["3/ew/longbow", "archer"],
      ["3/ee/crossbow", "archer"],
      ["3/ae/chokonu", "archer"],
      ["1/slinger", "archer"],
      ["3/ew/pikeman", "pike"],
      ["3/ee/halberdier", "pike"],
      ["3/ew/landsknecht", "pike"],
      ["3/ae/asigaru-yari", "pike"],
      ["2/e/swordman", "melee"],
      ["2/e/legioneer", "melee"],
      ["2/e/lance_knight", "melee"],
      ["3/aw/elephant_archer", "unformed"],
      ["3/aw/janissary", "melee"],
      ["4/it/semovente", "gunpowder"],
    ];
    for (const [id, fam] of cases) expect(formationFamilyOf(U(id)), id).toBe(fam);
  });

  it("M1 — atypiques (5 éléphants, 5 chars de l'âge 4, bélier) : famille unformed, formation UNIQUE « Sans formation »", () => {
    const ATYP = [
      ...["elephant", "elephant_archer", "elephant_armored", "elephant_basibozuk", "elephant_taran"].map((k) => [`3/aw/${k}`, "elephant"]),
      ...["4/chn/tank_mark", "4/fr/tank_heavy", "4/gb/tank_mark", "4/pl/tank_heavy", "4/pl/tank_light"].map((k) => [k, "tank"]),
      ["3/ee/ram", "ram"],
    ] as const;
    for (const [id, kind] of ATYP) {
      const u = U(id);
      expect(atypicalKindOf(u), id).toBe(kind);
      expect(formationFamilyOf(u), id).toBe("unformed");
      expect(formationsOf(u), id).toEqual(["none"]);
      expect(defaultFormationOf(u), id).toBe("none");
      expect(resolveFormation(u, null), id).toBe("none");
      // plus aucune formation de mêlée / tir / batterie
      for (const k of ["shield_wall", "testudo", "wedge", "fire_line", "square", "assault_column", "battery_grouped", "battery_spread"])
        expect(resolveFormation(u, k), id + " " + k).toBeNull();
    }
    expect(FORMATIONS.unformed.none.label).toBe("Sans formation");
    // exactement ces 11 unités dans le roster HISTORIQUE, + 10 de l'extension
    // roster-v3 (même règle : chars de l'âge 4, éléphants, bélier) —
    // intégration vague 3, 16/12/2026.
    const EXT = [
      "4/chn/tank_ft", "4/chn/tank_light", "4/de/tank_heavy", "4/de/tank_medium", "4/fr/tank_light",
      "4/ind/elephant", "4/ind/elephant_armored", "4/it/tank_light", "4/it/tank_medium", "4/ps/ram",
    ];
    for (const id of EXT) expect(resolveFormation(U(id), null), id).toBe("none");
    expect(roster.filter((u) => formationFamilyOf(u) === "unformed").map((u) => u.id).sort()).toEqual(
      [...ATYP.map(([id]) => W(id)), ...EXT.map(W)].sort(),
    );
  });

  it("tout le roster a une famille, et la portée « tir monté » = CONTACT_BAND v4", () => {
    expect(MOUNTED_SHOOTER_MIN_RANGE).toBe(CONTACT_BAND);
    for (const u of roster) {
      expect(Object.keys(FORMATIONS)).toContain(formationFamilyOf(u));
      // cavalerie : light_cav ⇔ tire (portée au-delà de la bande de contact)
      if (u.cls === "cavalry") {
        expect(formationFamilyOf(u) === "light_cav", u.id).toBe(u.range > CONTACT_BAND);
      }
    }
  });

  it("resolveFormation : null/absent → défaut ; clé hors famille → null ; formationsOf = clés de la famille", () => {
    const pike = U("3/ew/pikeman");
    expect(resolveFormation(pike, null)).toBe("phalanx");
    expect(resolveFormation(pike, undefined)).toBe("phalanx");
    expect(resolveFormation(pike, "hedgehog")).toBe("hedgehog");
    expect(resolveFormation(pike, "square")).toBeNull();
    expect(resolveFormation(pike, "toString")).toBeNull();
    expect(defaultFormationOf(U("3/ee/knight"))).toBe("wedge");
    expect(formationsOf(U("3/ee/knight"))).toEqual(["wedge", "cavalry_line", "column"]);
  });
});

describe("table FORMATIONS — entiers, bornes, rapports relatifs", () => {
  it("toutes les valeurs numériques sont des entiers positifs (‰, degrés, mm)", () => {
    for (const fam of Object.values(FORMATIONS))
      for (const f of Object.values(fam))
        for (const [k, val] of Object.entries(f)) {
          if (k === "label") continue;
          expect(Number.isInteger(val), `${f.label}.${k}`).toBe(true);
          expect(val as number).toBeGreaterThan(0);
        }
  });

  it("formation par défaut : effets NEUTRES (tous les facteurs = 1000)", () => {
    for (const u of roster) {
      const fx = relativeFormationEffects(u, defaultFormationOf(u));
      expect(fx.neutral).toBe(true);
      for (const k of ["width", "speed", "atk", "def", "flank", "missile", "art", "brace", "impact", "fire", "accuracy", "focus"] as const)
        expect(fx[k], `${u.id}.${k}`).toBe(1000);
    }
  });

  it("rapports bornés à [250 ; 4000] et fraction de tir ≤ 1000", () => {
    for (const u of roster)
      for (const key of formationsOf(u)) {
        const fx = relativeFormationEffects(u, key);
        for (const k of ["width", "speed", "atk", "def", "flank", "missile", "art", "brace", "impact", "fire", "accuracy", "focus"] as const) {
          expect(fx[k]).toBeGreaterThanOrEqual(250);
          expect(fx[k]).toBeLessThanOrEqual(4000);
        }
        expect(fx.fire).toBeLessThanOrEqual(1000);
      }
  });

  it("exemples de rapports : hérisson ×0,25 de vitesse, carré 1/3 de tireurs, arbalète en rangs serrés ≈ 0,53", () => {
    expect(relativeFormationEffects(U("3/ew/pikeman"), "hedgehog").speed).toBe(250);
    expect(relativeFormationEffects(U("3/ew/musketeer"), "square").fire).toBe(333);
    expect(relativeFormationEffects(U("3/ee/crossbow"), "deep_ranks").fire).toBe(526);
    expect(relativeFormationEffects(U("3/ew/longbow"), "deep_ranks").fire).toBe(900);
    expect(relativeFormationEffects(U("2/e/legioneer"), "testudo").missile).toBe(454);
  });

  it("flanc : 360° = le flanc est une face (hérisson, carré, tortue mieux couverts que leur défaut)", () => {
    expect(relativeFormationEffects(U("3/ew/pikeman"), "hedgehog").flank).toBe(357); // 1,0 / 2,8
    expect(relativeFormationEffects(U("3/ew/musketeer"), "square").flank).toBe(434); // 1,0 / 2,3
    expect(relativeFormationEffects(U("2/e/legioneer"), "testudo").flank).toBe(416); // (1/1,2) / 2,0
    expect(relativeFormationEffects(U("3/ew/pikeman"), "column").flank).toBe(892); // 2,5 / 2,8
  });

  it("flanc dans le moteur : 2e attaquant de contact du round = flanc (hérisson mieux protégé que la colonne)", () => {
    const taken = (f: string) => {
      const l = v4({
        seed: 77,
        rulesVersion: RULES_VERSION_V4_0,
        armyA: {
          units: [
            { id: W("2/e/swordman"), count: 20 },
            { id: W("2/e/axeman"), count: 20 },
          ],
        },
        armyB: { units: [{ id: W("3/ew/pikeman"), count: 40, formation: f }] },
      });
      // round où les DEUX stacks A frappent les piquiers : le 2e (axeman,
      // ordre de résolution par id) frappe de flanc.
      const r = l.rounds.find((x) => x.acts.filter((a) => a.side === "A").length === 2)!;
      const [front, flank] = r.acts.filter((a) => a.side === "A");
      return { front: front.dmg, flank: flank.dmg, src: flank.src };
    };
    const he = taken("hedgehog");
    const co = taken("column");
    expect(he.src).toBe(W("2/e/swordman"));
    // ratio flanc/face : hérisson (flanc = face) < colonne (flanc 2,5)
    expect(he.flank * co.front).toBeLessThan(co.flank * he.front);
  });
});

describe("RÉTROCOMPATIBILITÉ STRICTE — sans x ni formation : bit-à-bit", () => {
  it("golden v4 historiques présentes (≥ 20 cas)", () => {
    expect(GOLDEN_V4.cases.length).toBeGreaterThanOrEqual(20);
  });

  for (const c of GOLDEN_V4.cases) {
    it(`${c.name} : formation/x NULS explicites → log identique (logHash)`, () => {
      const withNulls: SimulateInput = {
        ...c.input,
        armyA: { units: c.input.armyA.units.map((u) => ({ ...u, formation: null, x: null })) },
        armyB: { units: c.input.armyB.units.map((u) => ({ ...u, formation: null, x: null })) },
      };
      expect(sha(v4(withNulls))).toBe(c.logHash);
    });

    it(`${c.name} : formation par DÉFAUT explicite + x = placement auto → même bataille`, () => {
      const g = openingGapV4(c.input.armyA, c.input.armyB);
      const explicit: SimulateInput = {
        ...c.input,
        armyA: {
          units: c.input.armyA.units.map((u) => ({ ...u, formation: defaultFormationOf(getUnit(u.id)!), x: 0 })),
        },
        armyB: {
          units: c.input.armyB.units.map((u) => ({ ...u, formation: defaultFormationOf(getUnit(u.id)!), x: g / 1000 })),
        },
      };
      const log = v4(explicit);
      expect(sha(outcomeOf(log))).toBe(c.outcomeHash);
      // seul l'écho de l'entrée diffère : rounds, départ, bandes identiques
      const ref = v4(c.input);
      expect(log.rounds).toEqual(ref.rounds);
      expect(log.start).toEqual(ref.start);
      expect(log.openingGap).toBe(ref.openingGap);
    });
  }

  it("l'écho du log ne porte formation/x QUE s'ils sont fournis non nuls", () => {
    const log = v4(one(1, ["2/e/swordman", 10, null, null], ["2/e/archer", 10, "deep_ranks", 100]));
    expect(log.armyA[0]).toEqual({ id: W("2/e/swordman"), count: 10 });
    expect(log.armyB[0]).toEqual({ id: W("2/e/archer"), count: 10, formation: "deep_ranks", x: 100 });
  });
});

describe("positions initiales libres — validation (SimError invalid-position, jamais de clamp)", () => {
  const A = (x: number | null) => one(3, ["2/e/swordman", 20, null, x], ["2/e/archer", 20, null, null]);
  const B = (x: number | null) => one(3, ["2/e/swordman", 20, null, null], ["2/e/archer", 20, null, x]);
  const g = openingGapV4(A(null).armyA, A(null).armyB); // 146 000 mm
  const camps = campBoundsV4(g);

  it("ouverture et camps : A ∈ [0, g/2 − 5 m], B ∈ [g/2 + 5 m, g]", () => {
    expect(g).toBe(146_000);
    expect(camps).toEqual({ A: { min: 0, max: 68_000 }, B: { min: 78_000, max: 146_000 } });
    expect(camps.B.min - camps.A.max).toBe(NO_MANS_LAND);
  });

  it("bornes inclusives acceptées, position réelle dans `start`", () => {
    expect(v4(A(0)).start[`A:${W("2/e/swordman")}`]).toBe(0);
    expect(v4(A(68)).start[`A:${W("2/e/swordman")}`]).toBe(68_000);
    expect(v4(B(78)).start[`B:${W("2/e/archer")}`]).toBe(78_000);
    expect(v4(B(146)).start[`B:${W("2/e/archer")}`]).toBe(146_000);
    expect(v4(A(12.5)).start[`A:${W("2/e/swordman")}`]).toBe(12_500);
  });

  it("hors camp (no man's land, camp adverse) refusé", () => {
    expect(codeOf(() => v4(A(68.001)))).toBe("invalid-position");
    expect(codeOf(() => v4(A(73)))).toBe("invalid-position");
    expect(codeOf(() => v4(A(100)))).toBe("invalid-position");
    expect(codeOf(() => v4(B(77.999)))).toBe("invalid-position");
    expect(codeOf(() => v4(B(10)))).toBe("invalid-position");
  });

  it("hors champ [0, g] et valeurs non finies refusées", () => {
    expect(codeOf(() => v4(A(-1)))).toBe("invalid-position");
    expect(codeOf(() => v4(B(146.001)))).toBe("invalid-position");
    expect(codeOf(() => v4(A(Number.NaN)))).toBe("invalid-position");
    expect(codeOf(() => v4(A(Number.POSITIVE_INFINITY)))).toBe("invalid-position");
    expect(codeOf(() => v4(A("10" as unknown as number)))).toBe("invalid-position");
  });

  it("x ne remplace l'autoPlacement QUE pour sa stack", () => {
    const log = v4({
      seed: 5,
      rulesVersion: RULES_VERSION_V4_0,
      armyA: {
        units: [
          { id: W("2/e/swordman"), count: 10, x: 40 },
          { id: W("2/e/archer"), count: 10 },
        ],
      },
      armyB: { units: [{ id: W("2/e/axeman"), count: 10 }] },
    });
    expect(log.start[`A:${W("2/e/swordman")}`]).toBe(40_000);
    expect(log.start[`A:${W("2/e/archer")}`]).toBe(0);
    expect(log.start[`B:${W("2/e/axeman")}`]).toBe(log.openingGap);
  });

  it("des archers placés plus près du front tirent plus tôt", () => {
    const firstShot = (x: number) =>
      v4(one(9, ["3/ew/longbow", 20, null, x], ["3/ee/knight", 6, null, null])).rounds.find((r) =>
        r.acts.some((a) => a.side === "A" && a.shots !== undefined),
      )!.r;
    expect(firstShot(100)).toBeLessThan(firstShot(0));
  });
});

describe("formations — validation", () => {
  it("formation inconnue ou d'une autre famille → SimError invalid-formation", () => {
    expect(codeOf(() => v4(one(1, ["3/ew/pikeman", 10, "square", null], ["2/e/archer", 10, null, null])))).toBe("invalid-formation");
    expect(codeOf(() => v4(one(1, ["3/ew/pikeman", 10, "turtle", null], ["2/e/archer", 10, null, null])))).toBe("invalid-formation");
    expect(codeOf(() => v4(one(1, ["2/e/swordman", 10, null, null], ["2/e/archer", 10, "skirmish", null])))).toBe("invalid-formation");
    // même clé, familles différentes : wedge existe en melee ET cavalry
    expect(codeOf(() => v4(one(1, ["2/e/axeman", 10, "wedge", null], ["3/ee/knight", 5, "wedge", null])))).toBeNull();
    // M1 : formations de mêlée / tir / batterie refusées aux atypiques
    expect(codeOf(() => v4(one(1, ["3/aw/elephant", 4, "testudo", null], ["2/e/archer", 10, null, null])))).toBe("invalid-formation");
    expect(codeOf(() => v4(one(1, ["4/fr/tank_heavy", 2, "square", null], ["5/soldier", 10, null, null])))).toBe("invalid-formation");
    expect(codeOf(() => v4(one(1, ["3/ee/ram", 2, "battery_spread", null], ["2/e/swordman", 10, null, null])))).toBe("invalid-formation");
    // « none » réservé aux atypiques
    expect(codeOf(() => v4(one(1, ["2/e/swordman", 10, "none", null], ["2/e/archer", 10, null, null])))).toBe("invalid-formation");
  });

  it("M1 — atypiques NEUTRES au moteur : effets ×1 exacts, log identique avec « none » explicite ou null", () => {
    for (const u of roster.filter((r) => formationFamilyOf(r) === "unformed")) {
      const fx = relativeFormationEffects(u, "none");
      expect(fx.neutral, u.id).toBe(true);
      for (const k of ["width", "speed", "atk", "def", "flank", "missile", "art", "brace", "impact", "fire", "accuracy", "focus"] as const)
        expect(fx[k], u.id + " " + k).toBe(1000);
    }
    for (const [a, b] of [
      [["3/aw/elephant_archer", 4], ["2/e/archer", 30]],
      [["4/gb/tank_mark", 2], ["4/chn/soldier", 20]],
      [["3/ee/ram", 3], ["2/e/swordman", 20]],
    ] as const) {
      const base = v4(one(7, [a[0], a[1], null, null], [b[0], b[1], null, null]));
      const expl = v4(one(7, [a[0], a[1], "none", null], [b[0], b[1], null, null]));
      expect(sha({ ...expl, armyA: base.armyA }), a[0]).toBe(sha(base));
      expect(expl.armyA[0].formation).toBe("none");
    }
  });

  it("formation / x refusés (unsupported-option) par les versions ≠ 4 ; nuls acceptés", () => {
    for (const ver of SUPPORTED_RULES_VERSIONS) {
      if (ver === RULES_VERSION_V4 || ver === RULES_VERSION_V4_0) continue;
      const base = one(1, ["2/e/swordman", 10, null, null], ["2/e/archer", 10, null, null]);
      expect(codeOf(() => simulate({ ...base, rulesVersion: ver }))).toBeNull();
      const withF = one(1, ["2/e/swordman", 10, "testudo", null], ["2/e/archer", 10, null, null]);
      expect(codeOf(() => simulate({ ...withF, rulesVersion: ver }))).toBe("unsupported-option");
      const withX = one(1, ["2/e/swordman", 10, null, 5], ["2/e/archer", 10, null, null]);
      expect(codeOf(() => simulate({ ...withX, rulesVersion: ver }))).toBe("unsupported-option");
    }
  });
});

describe("formations — effets dans le moteur v4", () => {
  const moveOf = (log: SimLogV4, side: "A" | "B", id: string) =>
    log.rounds[0].moves.find((m) => m.side === side && m.id === W(id));

  it("vitesse : le hérisson avance 4× moins vite que la phalange (round 1)", () => {
    const ph = v4(one(1, ["3/ew/pikeman", 20, null, null], ["3/ee/knight", 8, null, null]));
    const he = v4(one(1, ["3/ew/pikeman", 20, "hedgehog", null], ["3/ee/knight", 8, null, null]));
    const d = (l: SimLogV4) => Math.abs(moveOf(l, "A", "3/ew/pikeman")!.to - moveOf(l, "A", "3/ew/pikeman")!.from);
    expect(d(he)).toBe(Math.floor(d(ph) / 4));
  });

  it("charge TENUE par le carré (mousquetaires) ; la ligne de feu la subit", () => {
    const causesB = (f: string | null) =>
      v4(one(1815, ["3/ew/musketeer", 30, f, null], ["3/ee/cuirassier", 15, null, null]))
        .rounds.flatMap((r) => r.acts.filter((a) => a.side === "B").map((a) => a.cause));
    expect(causesB("square")).toContain("choc-tenu");
    expect(causesB("square")).not.toContain("choc");
    expect(causesB(null)).toContain("choc");
  });

  it("piques en COLONNE (levées) : la charge n'est plus tenue et le carnage s'inverse", () => {
    const run = (f: string | null) => v4(one(8, ["3/ee/knight", 12, null, null], ["3/ew/pikeman", 24, f, null]));
    const causes = (l: SimLogV4) => l.rounds.flatMap((r) => r.acts.filter((a) => a.side === "A").map((a) => a.cause));
    expect(causes(run(null))).toContain("choc-tenu");
    expect(causes(run("column"))).toContain("choc");
    expect(run("column").stats.killsA).toBeGreaterThan(run(null).stats.killsA);
    // hérisson : charge tenue aussi, mais moins solide de FACE que la
    // phalange (def 1,0 contre 1,4, doc v7) — son atout est le flanc.
    expect(causes(run("hedgehog"))).toContain("choc-tenu");
    expect(run("hedgehog").stats.killsA).toBeGreaterThan(run(null).stats.killsA);
  });

  it("fraction de tir : moins de jets en rangs serrés (arbalète) et en carré, PRNG un tirage par tireur TIRANT", () => {
    const volley = (l: SimLogV4) => l.rounds.flatMap((r) => r.acts).find((a) => a.side === "A" && a.shots !== undefined)!;
    const loose = volley(v4(one(1, ["3/ee/crossbow", 30, null, null], ["2/e/swordman", 30, null, null])));
    const deep = volley(v4(one(1, ["3/ee/crossbow", 30, "deep_ranks", null], ["2/e/swordman", 30, null, null])));
    expect(loose.shots).toBe(30);
    expect(deep.shots).toBe(15); // ⌊30 × 526 / 1000⌋
    expect(deep.hits! + deep.misses!).toBe(deep.shots);
  });

  it("tortue : dégâts de tir subis réduits (même seed, mêmes premières touches)", () => {
    const firstDmg = (f: string | null) => {
      const l = v4(one(53, ["2/e/legioneer", 30, f, null], ["2/e/archer", 30, null, null]));
      return l.rounds.flatMap((r) => r.acts).find((a) => a.side === "B" && a.dmg > 0)!;
    };
    const base = firstDmg(null);
    const tortue = firstDmg("testudo");
    expect(tortue.dmg).toBeLessThan(base.dmg);
  });

  it("déterminisme : même entrée (positions + formations) → log identique ; entiers partout", () => {
    const c = GOLDEN_FORM.cases[GOLDEN_FORM.cases.length - 1];
    expect(JSON.stringify(v4(c.input))).toBe(JSON.stringify(v4(c.input)));
    const walk = (o: unknown): void => {
      if (typeof o === "number") expect(Number.isInteger(o)).toBe(true);
      else if (o && typeof o === "object") for (const x of Object.values(o)) walk(x);
    };
    walk(v4(c.input));
  });

  it("conservation : pertes ≤ effectifs sur tous les cas golden v4-form", () => {
    for (const c of GOLDEN_FORM.cases) {
      const l = v4(c.input);
      for (const side of ["A", "B"] as const)
        for (const s of l.outcome[side].survivors) expect(s.count).toBeGreaterThan(0);
      const engaged = (army: SimulateInput["armyA"]) => army.units.reduce((s, u) => s + u.count, 0);
      expect(l.stats.killsA).toBeLessThanOrEqual(engaged(c.input.armyB));
      expect(l.stats.killsB).toBeLessThanOrEqual(engaged(c.input.armyA));
    }
  });
});

describe("golden v4-form — positions + formations (hashs découplés)", () => {
  it("rulesVersion 4, ≥ 12 cas, chaque cas utilise x ou une formation", () => {
    expect(GOLDEN_FORM.rulesVersion).toBe("4");
    expect(GOLDEN_FORM.cases.length).toBeGreaterThanOrEqual(12);
    for (const c of GOLDEN_FORM.cases) {
      const units = [...c.input.armyA.units, ...c.input.armyB.units];
      expect(units.some((u) => u.formation != null || u.x != null), c.name).toBe(true);
    }
  });
  for (const c of GOLDEN_FORM.cases) {
    it(`v4-form ${c.name} → outcome et log identiques`, () => {
      const log = v4(c.input);
      expect(sha(outcomeOf(log))).toBe(c.outcomeHash);
      expect(sha(log)).toBe(c.logHash);
    });
  }
});

describe("liens du labo — rétrocompatibilité de l'encodage", () => {
  const supply = (id: string) => getUnit(id)?.supply;

  it("un lien historique (sans formation ni x) se décode et rejoue la MÊME bataille", () => {
    const hash = "#s=42&b=0&A=3/ew/pikeman*12,3/ew/longbow*12&B=3/ee/knight*8";
    const dec = decodeLab(hash, supply);
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    const input = toSimInput(dec.lab, RULES_VERSION_V4_0);
    for (const u of [...input.armyA.units, ...input.armyB.units]) {
      expect(Object.keys(u).sort()).toEqual(["count", "id"]);
    }
    const ref = GOLDEN_V4.cases.find((c) => c.name === "repris-v3-duel-diorama-seed42-lanciers-archers-vs-chevaliers")!;
    expect(sha(outcomeOf(v4(input)))).toBe(ref.outcomeHash);
    expect(encodeLab(dec.lab)).toBe(hash);
  });
});

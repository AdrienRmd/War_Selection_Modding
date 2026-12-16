/** roster-v3 — toutes les unités de combat terrestres du jeu dans le lab.
 *
 *  Contrats : (1) roster historique (115) octet-identique → DATASET_SNAPSHOT,
 *  goldens et pools du défi inchangés ; (2) extension = complétude vis-à-vis
 *  de lib/units-index.json (exclusions explicites et justifiées) ; (3) stats
 *  conformes au dataset ; (4) chaque nouvelle unité simulable sur v1-v5,
 *  par âge, logs entiers ; (5) rang d'âge du jeu (7 âges) documenté. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DATASET_SNAPSHOT,
  DATASET_SNAPSHOT_EXT,
  DATASET_SNAPSHOT_V5,
  MAX_STACKS_PER_ARMY,
  RULES_VERSION_V1,
  RULES_VERSION_V2,
  RULES_VERSION_V3,
  RULES_VERSION_V4,
  RULES_VERSION_V5,
  allIdsOfAge,
  gameAgeOf,
  getUnit,
  getUnitV5,
  idsOfAge,
  roster,
  rosterAges,
  rosterExtMeta,
  rosterMeta,
  rosterV5,
  simulate,
  type UnitSpec,
} from "@ws/sim";

const ROOT = path.join(fileURLToPath(new URL(".", import.meta.url)), "../..");
type IndexUnit = {
  id: string;
  faction: string;
  nationId: number;
  s: {
    health?: number;
    controllable: boolean;
    category: string;
    armorZonal?: [number, number][];
    tags: string[];
    weapons?: { type: string; recharge: number; max?: number; damage?: [string, number][] }[];
  };
};
const INDEX = JSON.parse(readFileSync(path.join(ROOT, "lib/units-index.json"), "utf8")) as {
  units: IndexUnit[];
};
const W = (id: string) => `WarSelection/${id}`;
const EXT = roster.slice(rosterMeta.count);

/** Unités terrestres contrôlables des âges 1-5 VOLONTAIREMENT hors roster :
 *  aucune arme (éclaireurs, opérateurs, forme mobile d'une arme déployée)
 *  ou posture immobile (vitesse 0). Toute autre absence = régression. */
const EXCLUDED_LAND: Record<string, string> = {
  "1/pathfinder": "sans arme (éclaireur)",
  "3/ew/scout": "sans arme (éclaireur)",
  "4/de/agent_placer": "sans arme (opérateur de Goliath, capacité)",
  "4/hu/cannon_move": "sans arme (forme de transport de Wonder Emma)",
  "4/ind/truck": "sans arme (capacité Furie de Durga)",
  "4/pl/saboteur": "arme sans attaque auto ni dégâts (capacité)",
  "5/tutu/sniper/in_position": "posture déployée vitesse 0 (forme mobile au roster)",
};

describe("roster-v3 : roster historique intact", () => {
  it("les 115 unités historiques et leurs hashs sont inchangés", () => {
    expect(rosterMeta.count).toBe(115);
    expect(DATASET_SNAPSHOT).toBe("728031f5");
    expect(DATASET_SNAPSHOT_V5).toBe("9b0ddaf6");
    expect(DATASET_SNAPSHOT_EXT).toMatch(/^[0-9a-f]{8}$/);
  });

  it("pool du défi = roster historique seulement (défi d'un jour publié stable)", () => {
    for (const age of rosterAges()) {
      const core = idsOfAge(age);
      const all = allIdsOfAge(age);
      expect(core.every((id) => all.includes(id))).toBe(true);
      expect(core.every((id) => roster.findIndex((u) => u.id === id) < rosterMeta.count)).toBe(true);
    }
    expect(idsOfAge(2)).toHaveLength(13);
    expect(allIdsOfAge(2)).toHaveLength(14); // + bélier à main
  });
});

describe("roster-v3 : complétude vs lib/units-index.json", () => {
  it("toute unité terrestre contrôlable des âges 1-5 est au roster ou exclue (motif)", () => {
    const ids = new Set(roster.map((u) => u.id));
    const missing: string[] = [];
    for (const u of INDEX.units) {
      if (!/^[1-5]$/.test(u.faction)) continue; // faune, décor, horde : hors âges
      if (u.s.category !== "unitCategoryLand" || !u.s.controllable) continue;
      if (!ids.has(W(u.id)) && !(u.id in EXCLUDED_LAND)) missing.push(u.id);
    }
    expect(missing).toEqual([]);
    for (const id of Object.keys(EXCLUDED_LAND)) expect(ids.has(W(id)), id).toBe(false);
  });

  it("extension : 44 unités, ids uniques, roster v5 aligné", () => {
    expect(rosterExtMeta.count).toBe(44);
    expect(EXT).toHaveLength(44);
    expect(rosterExtMeta.byAge).toEqual({ "2": 1, "3": 1, "4": 25, "5": 17 });
    expect(new Set(roster.map((u) => u.id)).size).toBe(roster.length);
    expect(rosterV5.map((u) => u.id)).toEqual(roster.map((u) => u.id));
    for (const u of roster) {
      const v = getUnitV5(u.id)!;
      expect(v.supply, u.id).toBe(u.supply);
      expect(v.health, u.id).toBe(u.hp);
      expect(v.weapons.length, u.id).toBeGreaterThan(0);
    }
  });

  it("stats conformes au dataset (hp, armure, tags, nation ; arme de coque)", () => {
    const by = new Map(INDEX.units.map((u) => [W(u.id), u]));
    const tagNum = (t: string) =>
      t === "genericUnitTag" ? 0 : Number(/<\*unitTag#(\d+)>/.exec(t)![1]);
    for (const u of roster) {
      const x = by.get(u.id)!;
      expect(x, u.id).toBeDefined();
      expect(u.hp, u.id).toBe(Math.round(x.s.health! * 1000));
      const z = x.s.armorZonal ?? [];
      const armor = z.length
        ? Math.floor(z.reduce((n, [v, p]) => n + Math.round(v * 1000) * p, 0) / 100)
        : 0;
      expect(u.armor, u.id).toBe(armor);
      expect(u.tags, u.id).toEqual(x.s.tags.map(tagNum).sort((a, b) => a - b));
      expect(u.nation, u.id).toBe(x.nationId);
      // L'index n'expose que les armes de COQUE : contrôle portée/dps dessus.
      const ws = (x.s.weapons ?? []).filter((w) => Math.round((w.max ?? 0) * 1000) === u.range);
      if ((x.s.weapons ?? []).length === 0) continue; // tourelle : fiche complète
      expect(ws.length, u.id).toBeGreaterThan(0);
      const dpsOk = ws.some((w) => {
        const base = (w.damage ?? []).find((d) => d[0] === "damageTypeBase")?.[1] ?? 0;
        return Math.round((base * 1000) / w.recharge) === u.dps;
      });
      expect(dpsOk, u.id).toBe(true);
    }
  });

  it("chaque unité de l'extension inflige des dégâts (base ou bonus) et bouge", () => {
    for (const u of EXT) {
      const best = Math.max(u.dps, ...Object.values(u.dpsByTag));
      expect(best, u.id).toBeGreaterThan(0);
      expect(u.speed, u.id).toBeGreaterThan(0);
      expect(u.supply, u.id).toBeGreaterThan(0);
    }
  });
});

describe("roster-v3 : âges du jeu (7) ↔ buckets du lab (5)", () => {
  it("mapping 1→0, 2→{1,2}, 3→{2,3,4}, 4→5, 5→6 sur tout le roster", () => {
    // 3→2 : le bélier d'Europe de l'Est (3/ee/ram) est débloqué à l'âge du
    // fer d'après le graphe de prérequis (unit-age.json, note « 7 âges »).
    const allowed: Record<number, number[]> = { 1: [0], 2: [1, 2], 3: [2, 3, 4], 4: [5], 5: [6] };
    const seen = new Set<number>();
    for (const u of roster) {
      const r = gameAgeOf(u.id);
      expect(allowed[u.age], u.id).toContain(r);
      seen.add(r!);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(gameAgeOf("WarSelection/2/e/swordman")).toBe(2); // fer
    expect(gameAgeOf("WarSelection/3/ew/musketeer")).toBe(4); // Moyen Âge tardif
    expect(gameAgeOf("WarSelection/3/ee/ram")).toBe(2); // fer (dossier 3)
  });
});

/** Adversaire de référence de l'âge : première unité historique triée. */
const peerOf = (u: UnitSpec) => idsOfAge(u.age)[0];

function assertIntegers(v: unknown, where: string): void {
  if (typeof v === "number") {
    expect(Number.isSafeInteger(v), where).toBe(true);
  } else if (Array.isArray(v)) v.forEach((x, i) => assertIntegers(x, `${where}[${i}]`));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) assertIntegers(x, `${where}.${k}`);
}

const VERSIONS = [RULES_VERSION_V1, RULES_VERSION_V2, RULES_VERSION_V3, RULES_VERSION_V4, RULES_VERSION_V5];

describe("roster-v3 : nouvelles unités simulables (par âge, v1-v5)", () => {
  for (const age of [2, 3, 4, 5]) {
    const units = EXT.filter((u) => u.age === age);
    it(`âge ${age} : ${units.length} unité(s) × v1-v5, déterministe, entiers`, () => {
      expect(units.length).toBeGreaterThan(0);
      for (const u of units) {
        const peer = peerOf(u);
        expect(getUnit(peer)).toBeDefined();
        for (const rulesVersion of VERSIONS) {
          const input = {
            seed: 7,
            armyA: { units: [{ id: u.id, count: 6 }] },
            armyB: { units: [{ id: peer, count: 10 }] },
            rulesVersion,
          };
          const log = simulate(input);
          expect(["A", "B", "draw"], `${u.id} v${rulesVersion}`).toContain(log.result.winner);
          assertIntegers(log.result, `${u.id} v${rulesVersion}`);
          expect(JSON.stringify(simulate(input))).toBe(JSON.stringify(log));
        }
      }
    });
  }

  it("bornes : 12 stacks des unités les plus lourdes × 10 000 — entiers sûrs", () => {
    const heavy = [...roster].sort((a, b) => b.hp - a.hp || (a.id < b.id ? -1 : 1));
    const A = heavy.slice(0, MAX_STACKS_PER_ARMY).map((u) => ({ id: u.id, count: 1000 }));
    const B = heavy.slice(MAX_STACKS_PER_ARMY, 2 * MAX_STACKS_PER_ARMY).map((u) => ({ id: u.id, count: 1000 }));
    expect(A.some((s) => EXT.some((u) => u.id === s.id))).toBe(true);
    for (const rulesVersion of VERSIONS) {
      const log = simulate({ seed: 3, armyA: { units: A }, armyB: { units: B }, rulesVersion });
      assertIntegers(log.result, `heavy v${rulesVersion}`);
    }
  });
});

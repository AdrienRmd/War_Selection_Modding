/** Tests v5 « stats exactes » — roster brut (traçable au dataset), dégâts
 *  par tag additifs + armorTyped, armure zonale TIRÉE PAR COUP (le log
 *  permet de recalculer chaque dégât), cycle d'attaque réel (délai, volées,
 *  recharge), temps de vol, pas de tir principal pendant la marche, tourelles
 *  qui tirent en marchant, régénération, impacts perdus, déterminisme,
 *  contrat (SimError, dispatch, défi), golden v5. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_RULES_VERSION,
  DATASET_SNAPSHOT_V5,
  GAME_VERSION_V5,
  SimError,
  cycleMsV5,
  dailyChallenge,
  dailyChallengeV4,
  dailyChallengeV5,
  getUnit,
  getUnitV5,
  hitDamageV5,
  idsOfAge,
  rangeBandV5,
  rawDamageV5,
  roster,
  rosterV5,
  RULES_V5,
  RULES_VERSION_V5,
  shotTimesV5,
  simulate,
  SUPPORTED_RULES_VERSIONS,
  victimsV5,
  type SimLogV5,
  type UnitSpecV5,
  type WeaponSpecV5,
} from "@ws/sim";
import {
  flightMsV5,
  isUsableWeaponV5,
  meleeStrikersV5,
  simulateV5With,
  stepPerRoundV5,
  travelMsV5,
} from "../../packages/ws-sim/src/v5/combat";

const W = (s: string) => `WarSelection/${s}`;
const U = (s: string): UnitSpecV5 => getUnitV5(W(s))!;
const weapon = (s: string, wid = "W0"): WeaponSpecV5 => U(s).weapons.find((w) => w.wid === wid)!;

const duel = (
  seed: number,
  A: ReadonlyArray<readonly [string, number]>,
  B: ReadonlyArray<readonly [string, number]>,
  budget: number | null = null,
): SimLogV5 =>
  simulate({
    seed,
    armyA: { units: A.map(([id, count]) => ({ id: W(id), count })) },
    armyB: { units: B.map(([id, count]) => ({ id: W(id), count })) },
    rulesVersion: RULES_VERSION_V5,
    budgetSupply: budget,
  }) as SimLogV5;

const golden = JSON.parse(
  readFileSync(
    path.join(
      fileURLToPath(new URL(".", import.meta.url)),
      "../../packages/ws-sim/src/data/golden-v5.json",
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
const goldenLogs = golden.cases.map((c) => ({ name: c.name, log: simulate(c.input) as SimLogV5 }));

describe("roster v5 — champs bruts, mêmes unités que v1-v4", () => {
  it("mêmes ids, même ordre, mêmes âge/classe/tags/supply que le roster v1-v4", () => {
    expect(rosterV5.map((u) => u.id)).toEqual(roster.map((u) => u.id));
    for (const u of rosterV5) {
      const v1 = getUnit(u.id)!;
      expect([u.age, u.cls, u.supply, u.nation]).toEqual([v1.age, v1.cls, v1.supply, v1.nation]);
      expect(u.tags).toEqual(v1.tags);
      expect(u.health).toBe(v1.hp);
      expect(u.speed).toBe(v1.speed);
    }
  });

  it("armure : DISTRIBUTION complète ; l'armure aplatie v1-v4 en est l'espérance", () => {
    const mace = U("1/maceman");
    expect(mace.armorZonal).toEqual([[0, 60], [2000, 20], [8000, 20]]);
    expect(getUnit(W("1/maceman"))!.armor).toBe(2000);
    for (const u of rosterV5) {
      const total = u.armorZonal.reduce((s, [, w]) => s + w, 0);
      if (total !== 100) continue; // poids ≠ 100 : v1 suppose des % (écart signalé)
      const exp = Math.floor(u.armorZonal.reduce((s, [th, w]) => s + th * w, 0) / 100);
      expect(getUnit(u.id)!.armor, u.id).toBe(exp);
    }
  });

  it("massier : chaque champ v5 = champ du dataset ×1000 (aucune agrégation)", () => {
    const m = U("1/maceman");
    expect([m.health, m.regen, m.speed, m.moveSpeed, m.size, m.viewRange]).toEqual([
      80000, 200, 38000, 608, 2500, 100000,
    ]);
    expect(m.weapons).toHaveLength(1);
    expect(m.weapons[0]).toMatchObject({
      wid: "W0",
      turret: -1,
      kind: "melee",
      min: 0,
      max: 5000,
      stop: 20000,
      recharge: 2300,
      delay: 500,
      time: 500,
      apa: 1,
      apx: 1,
      dcount: 1,
      area: "frontal",
      radius: 9000,
      angle: 300000,
      dmgType: "",
      damages: { "0": 12000, "2": 11000 },
    });
  });

  it("tourelles, volées et types de dégâts conservés", () => {
    const ea = U("3/aw/elephant_archer");
    expect(ea.weapons.map((w) => w.wid)).toEqual(["W0", "T0W0", "T1W0", "T2W0", "T3W0"]);
    expect(ea.weapons.slice(1).map((w) => w.recharge)).toEqual([1600, 1800, 1400, 2000]);
    expect(weapon("5/machinegunner")).toMatchObject({ apx: 20, delay: 0, time: 1161 });
    expect(U("2/e/horseman").armorTyped).toEqual({ ranged: 80 });
    expect(weapon("2/e/archer")).toMatchObject({ dmgType: "ranged", projSpeed: 217600 });
    expect(weapon("4/de/firewatch_heavy").dmgType).toBe("fire");
    expect(U("4/de/firewatch_heavy").armorTyped).toEqual({ fire: 0 });
  });

  it("armes inertes exclues (désactivées / sans attaque auto), armes anti-aériennes inutilisables", () => {
    expect(U("4/chn/soldier").weapons.map((w) => w.wid)).toEqual(["W0", "W1", "W2"]);
    expect(U("4/pl/horseman").weapons.map((w) => w.wid)).toEqual(["W0"]);
    expect(isUsableWeaponV5(weapon("3/ae/arquebusier", "W1"))).toBe(false);
    expect(isUsableWeaponV5(weapon("3/ae/arquebusier", "W0"))).toBe(true);
  });

  it("entiers uniquement", () => {
    const check = (v: unknown, where: string): void => {
      if (typeof v === "number") expect(Number.isSafeInteger(v), `${where} = ${v}`).toBe(true);
      else if (Array.isArray(v)) v.forEach((x, i) => check(x, `${where}[${i}]`));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) check(x, `${where}.${k}`);
    };
    for (const u of rosterV5) check(u, u.id);
  });

  const DATASET = path.join(
    process.env.HOME ?? "",
    "War-Selection/datasets/served/content/units",
  );
  it.skipIf(!existsSync(DATASET))("traçabilité : chaque unité relue dans le dataset servi", () => {
    for (const u of rosterV5) {
      const f = JSON.parse(readFileSync(path.join(DATASET, `${u.id}.json`), "utf8"));
      expect(u.health, u.id).toBe(Math.round(f.health * 1000));
      expect(u.regen, u.id).toBe(Math.round((f.regenerationSpeed ?? 0) * 1000));
      expect(u.moveSpeed, u.id).toBe(Math.round(f.movement.speed * 16));
      expect(u.size, u.id).toBe(Math.round(f.size * 1000));
      expect(u.armorZonal, u.id).toEqual(
        f.armorZonal.map((z: { value: number; probability: number }) => [
          Math.round(z.value * 1000),
          z.probability,
        ]),
      );
      const fw = [
        ...(f.weapons ?? []),
        ...(f.turrets ?? []).flatMap((t: { weapons?: unknown[] }) => t.weapons ?? []),
      ].filter((w: { enabled?: boolean; autoAttack?: boolean }) => w.enabled !== false && w.autoAttack !== false);
      for (const w of u.weapons) {
        const src = fw.find(
          (x: { weaponId: number; rechargePeriod: number; distance: { max: number } }) =>
            `W${x.weaponId}` === w.wid.replace(/^T\d+/, "") &&
            Math.round(x.rechargePeriod * 1000) === w.recharge &&
            Math.round(x.distance.max * 1000) === w.max,
        );
        expect(src, `${u.id} ${w.wid}`).toBeDefined();
      }
    }
  });
});

describe("fonctions pures v5 — dégâts, armure, zone, cycle, marche", () => {
  it("dégâts par tag ADDITIFS (base + bonus) et contres réels", () => {
    const pike = weapon("3/ew/pikeman");
    expect(U("2/e/horseman").tags).toContain(25);
    expect(rawDamageV5(pike, U("2/e/horseman"))).toBe(10000 + 15000);
    expect(rawDamageV5(pike, U("2/e/swordman"))).toBe(10000);
    expect(rawDamageV5(weapon("1/maceman"), U("1/maceman"))).toBe(12000);
  });

  it("armorTyped : flèches ×80 % sur la cavalerie, ×40 % sur le bélier, feu ×0", () => {
    expect(rawDamageV5(weapon("2/e/archer"), U("2/e/horseman"))).toBe(8800);
    expect(rawDamageV5(weapon("2/e/archer"), U("3/ee/ram"))).toBe(4400);
    expect(rawDamageV5(weapon("2/e/archer"), U("2/e/swordman"))).toBe(11000);
    expect(rawDamageV5(weapon("4/de/firewatch_heavy"), U("4/de/godofhellfire"))).toBe(0);
    // la mêlée n'a pas de type de dégâts : pas de modulation
    expect(rawDamageV5(weapon("2/e/swordman"), U("2/e/horseman"))).toBe(14000);
  });

  it("H-armure : coup = max(0, brut − épaisseur tirée)", () => {
    expect(hitDamageV5(12000, 0)).toBe(12000);
    expect(hitDamageV5(12000, 8000)).toBe(4000);
    expect(hitDamageV5(12000, 15000)).toBe(0);
    expect(RULES_V5.MIN_DAMAGE_PER_HIT).toBe(0);
  });

  it("H-zone : victimes = (rayon / taille)², frontal × secteur, bornées [1, effectif]", () => {
    expect(victimsV5(weapon("2/e/archer"), U("2/e/swordman"), 30)).toBe(1);
    expect(victimsV5(weapon("3/ee/cannon/elevation"), U("3/ew/musketeer"), 30)).toBe(2);
    expect(victimsV5(weapon("1/maceman"), U("1/maceman"), 30)).toBe(6);
    expect(victimsV5(weapon("4/de/cannon/big_bertha"), U("3/ew/pikeman"), 100)).toBe(23);
    expect(victimsV5(weapon("4/de/cannon/big_bertha"), U("3/ew/pikeman"), 5)).toBe(5);
    expect(victimsV5(weapon("3/aw/elephant"), U("3/ew/pikeman"), 0)).toBe(0);
  });

  it("H-cycle : période = max(rechargePeriod, attackTime) ; tirs répartis de delay à time", () => {
    expect(cycleMsV5(weapon("1/maceman"))).toBe(2300);
    expect(cycleMsV5(weapon("3/ew/longbow"))).toBe(4462);
    expect(cycleMsV5(weapon("3/ae/chokonu"))).toBe(8365);
    expect(shotTimesV5(weapon("1/maceman"))).toEqual([500]);
    const mg = shotTimesV5(weapon("5/gb/machinegunner"));
    expect(mg).toHaveLength(10);
    expect(mg[0]).toBe(253);
    expect(mg[9]).toBe(825);
    for (let i = 1; i < mg.length; i++) expect(mg[i]).toBeGreaterThanOrEqual(mg[i - 1]);
  });

  it("H-vitesse / H-projectile : pas par round, durée de marche, temps de vol", () => {
    expect(stepPerRoundV5(U("1/maceman"))).toBe(608 * 40);
    expect(travelMsV5(U("1/maceman"), 608 * 40)).toBe(2000);
    expect(travelMsV5(U("1/maceman"), 609)).toBe(100);
    expect(travelMsV5(U("1/maceman"), 0)).toBe(0);
    expect(flightMsV5(weapon("2/e/archer"), 100_000)).toBe(459);
    expect(flightMsV5(weapon("1/maceman"), 5000)).toBe(0);
  });

  it("H-front : frappeurs au contact = front (taille) × rangs (allonge)", () => {
    expect(meleeStrikersV5(U("3/ew/pikeman"), weapon("3/ew/pikeman"), 100)).toBe(8 * 3);
    expect(meleeStrikersV5(U("1/maceman"), weapon("1/maceman"), 100)).toBe(8);
    expect(meleeStrikersV5(U("3/ee/knight"), weapon("3/ee/knight"), 100)).toBe(4);
    expect(meleeStrikersV5(U("3/ew/pikeman"), weapon("3/ew/pikeman"), 5)).toBe(5);
  });

  it("bande v5 : rôle par l'arme principale réelle (pas la classe du site)", () => {
    expect(rangeBandV5(U("3/ew/longbow"))).toEqual({
      role: "shooter", min: 30000, max: 160000, stop: 190000, hold: 160000,
    });
    expect(rangeBandV5(U("1/maceman")).role).toBe("melee");
    expect(rangeBandV5(U("3/aw/elephant_archer"))).toMatchObject({ role: "melee", max: 14500 });
    expect(rangeBandV5(U("3/ee/strelets"))).toMatchObject({ role: "shooter", max: 110000 });
    // classé « melee » par le roster v1 (arme de plus gros dégât = W3 inerte)
    expect(getUnit(W("4/chn/soldier"))!.cls).toBe("melee");
    expect(rangeBandV5(U("4/chn/soldier")).role).toBe("shooter");
  });
});

describe("combat v5 — chaque dégât du log se recalcule depuis le dataset", () => {
  it("toute action : Σ zones = coups ; brut/coup = rawDamageV5 ; dmg = Σ zone × max(0, brut − épaisseur)", () => {
    let checked = 0;
    for (const { log } of goldenLogs) {
      for (const r of log.rounds) {
        for (const a of r.acts) {
          const src = getUnitV5(a.src)!;
          const tgt = getUnitV5(a.tgt)!;
          const w = src.weapons.find((x) => x.wid === a.wid)!;
          expect(a.zones.reduce((s, n) => s + n, 0)).toBe(a.hits);
          const perHit = rawDamageV5(w, tgt);
          expect(a.raw).toBe(perHit * a.hits);
          const dmg = a.zones.reduce((s, n, i) => s + n * hitDamageV5(perHit, tgt.armorZonal[i][0]), 0);
          expect(dmg).toBe(a.dmg);
          expect(a.hits % a.impacts === 0 || a.hits >= a.impacts).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it("tirage zonal par coup : fréquences ≈ poids du dataset (écart < 3 points)", () => {
    const log = duel(11, [["5/gb/machinegunner", 60]], [["5/cavalryman", 200]]);
    const cav = U("5/cavalryman");
    const tally = cav.armorZonal.map(() => 0);
    for (const r of log.rounds)
      for (const a of r.acts) if (a.tgt === cav.id) a.zones.forEach((n, i) => (tally[i] += n));
    const n = tally.reduce((s, x) => s + x, 0);
    expect(n).toBeGreaterThan(3000);
    cav.armorZonal.forEach(([, weight], i) => {
      expect(Math.abs((100 * tally[i]) / n - weight)).toBeLessThan(3);
    });
  });

  it("pas de tir principal pendant la marche : 1er impact de mêlée ≥ fin de marche + attackDelay", () => {
    let checked = 0;
    for (const { log } of goldenLogs) {
      for (const r of log.rounds) {
        for (const a of r.acts) {
          if (a.cause !== "melee") continue;
          const mv = r.moves.find((m) => m.side === a.side && m.id === a.src);
          if (!mv) continue;
          const w = getUnitV5(a.src)!.weapons.find((x) => x.wid === a.wid)!;
          expect(a.t).toBeGreaterThanOrEqual(mv.ms + w.delay);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("les tourelles tirent en marchant (éléphant archer en marche tout le round)", () => {
    const log = goldenLogs.find((g) => g.name === "v5-elephants-archers-tourelles")!.log;
    const r = log.rounds.find((x) =>
      x.moves.some((m) => m.side === "A" && m.ms === RULES_V5.ROUND_MS) &&
      x.acts.some((a) => a.side === "A" && a.wid.startsWith("T")),
    );
    expect(r).toBeDefined();
  });

  it("cadence exacte : piquiers au contact d'un canon (zone morte) frappent toutes les 700 ms", () => {
    const log = duel(5, [["3/ew/pikeman", 200]], [["4/de/cannon/big_bertha", 1]]);
    const w = weapon("3/ew/pikeman");
    const cycle = cycleMsV5(w);
    const melee = log.rounds.filter((r) => r.acts.some((a) => a.side === "A"));
    expect(melee.length).toBeGreaterThan(5);
    const first = (melee[0].r - 1) * RULES_V5.ROUND_MS + melee[0].acts.find((a) => a.side === "A")!.t;
    for (const r of melee.slice(0, -1)) {
      const a = r.acts.find((x) => x.side === "A")!;
      const t0 = (r.r - 1) * RULES_V5.ROUND_MS;
      // impacts attendus dans [t0, t0 + ROUND_MS) : first + k × cycle
      const kMin = Math.max(0, Math.ceil((t0 - first) / cycle));
      const kMax = Math.ceil((t0 + RULES_V5.ROUND_MS - first) / cycle) - 1;
      expect(a.t).toBe(first + kMin * cycle - t0);
      const strikers = meleeStrikersV5(U("3/ew/pikeman"), w, 200);
      expect(a.impacts).toBe((kMax - kMin + 1) * strikers);
    }
    // au contact, le canon (min 80) ne riposte plus : aucune action B
    for (const r of melee) expect(r.acts.some((a) => a.side === "B")).toBe(false);
  });

  it("régénération : ≤ regenerationSpeed × durée du round, jamais pour une unité sans régén", () => {
    let healed = 0;
    for (const { log } of goldenLogs) {
      for (const r of log.rounds) {
        for (const [key, v] of Object.entries(r.regen)) {
          const spec = getUnitV5(key.slice(2))!;
          expect(spec.regen).toBeGreaterThan(0);
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThanOrEqual(Math.floor((spec.regen * RULES_V5.ROUND_MS) / 1000));
          healed += v;
        }
      }
    }
    expect(healed).toBeGreaterThan(0);
  });

  it("impacts perdus : les tirs suivants d'une rafale sur une cible anéantie sont perdus", () => {
    const log = duel(3, [["5/gb/machinegunner", 20]], [["5/cavalryman", 1]]);
    expect(log.result.winner).toBe("A");
    expect(log.rounds.reduce((s, r) => s + r.lost.A, 0)).toBeGreaterThan(0);
  });

  it("tireurs : s'arrêtent à leur portée max de l'ennemi le plus proche, jamais en deçà", () => {
    for (const { log } of goldenLogs) {
      let prev = log.start;
      const alive = new Map<string, number>([
        ...log.armyA.map((u) => [`A:${u.id}`, u.count] as const),
        ...log.armyB.map((u) => [`B:${u.id}`, u.count] as const),
      ]);
      for (const r of log.rounds) {
        for (const m of r.moves) {
          const band = log.bands[m.id];
          if (band.role !== "shooter" || m.to === m.from) continue;
          const foes = Object.entries(prev).filter(
            ([k]) => !k.startsWith(m.side) && (alive.get(k) ?? 0) > 0,
          );
          const near = Math.min(...foes.map(([, x]) => Math.abs(x - m.to)));
          expect(near).toBeGreaterThanOrEqual(band.hold);
        }
        for (const [k, n] of Object.entries(r.losses)) alive.set(k, (alive.get(k) ?? 0) - n);
        prev = r.pos;
      }
    }
  });

  it("pas de marche réel : déplacement ≤ moveSpeed × ticks du round ; durée = ticks entiers", () => {
    for (const { log } of goldenLogs) {
      for (const r of log.rounds) {
        for (const m of r.moves) {
          const spec = getUnitV5(m.id)!;
          const d = Math.abs(m.to - m.from);
          expect(d).toBeLessThanOrEqual(stepPerRoundV5(spec));
          expect(m.ms).toBe(travelMsV5(spec, d));
          expect(m.ms % RULES_V5.TICK_MS).toBe(0);
        }
      }
    }
  });

  it("temps : tout impact loggé tombe dans son round", () => {
    for (const { log } of goldenLogs)
      for (const r of log.rounds)
        for (const a of r.acts) {
          expect(a.t).toBeGreaterThanOrEqual(0);
          expect(a.t).toBeLessThan(RULES_V5.ROUND_MS);
        }
  });

  it("conservation : morts ≤ engagés, survivants + pertes = effectifs", () => {
    for (const { log } of goldenLogs) {
      for (const side of ["A", "B"] as const) {
        const army = side === "A" ? log.armyA : log.armyB;
        const total = army.reduce((s, u) => s + u.count, 0);
        const alive = log.outcome[side].survivors.reduce((s, u) => s + u.count, 0);
        expect(alive + log.outcome[side].totalLost).toBe(total);
      }
      const lossesA = log.rounds.reduce(
        (s, r) => s + Object.entries(r.losses).filter(([k]) => k.startsWith("A:")).reduce((t, [, v]) => t + v, 0),
        0,
      );
      expect(lossesA).toBe(log.outcome.A.totalLost);
    }
  });

  it("contres et stats exactes visibles : piquiers > cavaliers, chars immunisés aux fusils", () => {
    expect(duel(7, [["3/ew/pikeman", 20]], [["2/e/horseman", 10]]).result.winner).toBe("A");
    const tank = duel(504, [["4/fr/tank_heavy", 1]], [["5/soldier", 20]]);
    expect(tank.result.winner).toBe("A");
    // fusil 22 contre épaisseurs 0/17/40/55 : seules les zones 0 et 17 passent
    for (const r of tank.rounds)
      for (const a of r.acts)
        if (a.side === "B") expect(a.dmg).toBeLessThanOrEqual(a.zones[0] * 22000 + a.zones[1] * 5000);
  });
});

describe("déterminisme & contrat v5", () => {
  const input = {
    seed: 42,
    armyA: { units: [{ id: W("3/ew/pikeman"), count: 30 }, { id: W("3/ew/musketeer"), count: 20 }] },
    armyB: { units: [{ id: W("3/ee/cuirassier"), count: 12 }, { id: W("3/ee/crossbow"), count: 20 }] },
    rulesVersion: RULES_VERSION_V5,
  };

  it("mêmes entrées → même log, octet près ; simulateV5With(RULES_V5) ≡ simulate", () => {
    const a = JSON.stringify(simulate(input));
    expect(JSON.stringify(simulate(input))).toBe(a);
    expect(JSON.stringify(simulateV5With(input, RULES_V5))).toBe(a);
  });

  it("le seed ne change que les tirages d'armure", () => {
    const a = simulate(input) as SimLogV5;
    const b = simulate({ ...input, seed: 43 }) as SimLogV5;
    expect(JSON.stringify(a.rounds[0].moves)).toBe(JSON.stringify(b.rounds[0].moves));
    expect(JSON.stringify(a.rounds)).not.toBe(JSON.stringify(b.rounds));
  });

  it("log entier (aucun flottant), porte version, snapshot et version du jeu", () => {
    const log = simulate(input) as SimLogV5;
    const check = (v: unknown, where: string): void => {
      if (typeof v === "number") expect(Number.isSafeInteger(v), `${where} = ${v}`).toBe(true);
      else if (Array.isArray(v)) v.forEach((x, i) => check(x, `${where}[${i}]`));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) check(x, `${where}.${k}`);
    };
    check(log, "log");
    expect(log.rulesVersion).toBe("5");
    expect(log.dataset).toBe(DATASET_SNAPSHOT_V5);
    expect(log.gameVersion).toBe(GAME_VERSION_V5);
    expect(log.gameVersion).toMatch(/^\d+\.\d+_\d+$/);
  });

  it("entrées invalides → SimError (unité inconnue, effectif, budget, version)", () => {
    const bad = (patch: object) => () => simulate({ ...input, ...patch });
    expect(bad({ armyA: { units: [{ id: "WarSelection/9/x", count: 1 }] } })).toThrowError(SimError);
    expect(bad({ armyA: { units: [{ id: W("3/ew/pikeman"), count: 0 }] } })).toThrowError(SimError);
    expect(bad({ budgetSupply: 10 })).toThrowError(SimError);
    expect(bad({ rulesVersion: "6" })).toThrowError(SimError);
    expect(bad({ seed: -1 })).toThrowError(SimError);
  });

  it("dispatch : v5 supportée, PAS active (v2 reste la version active)", () => {
    expect(SUPPORTED_RULES_VERSIONS).toContain("5");
    expect(ACTIVE_RULES_VERSION).toBe("2");
  });

  it("défi quotidien v5 : même mécanique et même pool que v4, sel propre, stable", () => {
    const d = "2026-12-16";
    const v5 = dailyChallengeV5(d);
    expect(dailyChallenge(d, "5")).toEqual(v5);
    expect(dailyChallengeV5(d)).toEqual(v5);
    expect(v5.rulesVersion).toBe("5");
    expect(v5.pool).toEqual(dailyChallengeV4(d).pool);
    expect(v5.pool).toEqual(idsOfAge(2));
    expect(v5.seed).not.toBe(dailyChallengeV4(d).seed);
    expect(v5.supplyBudget).toBeGreaterThanOrEqual(60);
    expect(v5.supplyBudget).toBeLessThanOrEqual(120);
    const cost = v5.enemy.reduce((s, e) => s + getUnit(e.id)!.supply * e.count, 0);
    expect(cost).toBeLessThanOrEqual(v5.supplyBudget);
  });
});

describe("golden v5 — hashs DÉCOUPLÉS (issue stable / log sensible)", () => {
  it("la golden porte rulesVersion 5 + le snapshot du roster brut", () => {
    expect(golden.rulesVersion).toBe("5");
    expect(golden.dataset).toBe(DATASET_SNAPSHOT_V5);
    expect(golden.cases.length).toBeGreaterThanOrEqual(15);
  });

  for (const c of golden.cases) {
    it(`v5 ${c.name} → outcome et log identiques`, () => {
      const log = simulate(c.input);
      const outcome = {
        rulesVersion: log.rulesVersion,
        dataset: (log as { dataset?: string }).dataset,
        result: log.result,
        outcome: log.outcome,
        stats: log.stats,
      };
      expect(createHash("sha256").update(JSON.stringify(outcome)).digest("hex")).toBe(c.outcomeHash);
      expect(createHash("sha256").update(JSON.stringify(log)).digest("hex")).toBe(c.logHash);
    });
  }
});

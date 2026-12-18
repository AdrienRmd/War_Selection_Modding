/** Laboratoire de bataille (BÊTA) — briques page hors moteur :
 *  lien de partage, bilan par escouade, état vivant, presets, compteurs
 *  de dégâts effectifs EN DIRECT (squadReportAt). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES_VERSION_V4, RULES_VERSION_V4_0, getUnit, rangeBandV4, roster, simulateV4 } from "@ws/sim";
import { CAVALRY_TAG, STRONG_COUNTER_RATIO } from "../../packages/ws-sim/src/v4/rules";
import type { SimLogV4 } from "@ws/sim";
import {
  FORMATIONS,
  LAB_LIMITS,
  LAB_PRESETS,
  checkPlacement,
  defaultFormation,
  deployZone,
  familyOf,
  ageLevel,
  aliveSeries,
  autoPlacement,
  checkLab,
  decodeLab,
  encodeLab,
  labOfLog,
  sameBattle,
  squadReport,
  squadReportAt,
  stackStateAt,
  toSimInput,
  unitProfile,
  type LabSetup,
} from "../../packages/ws-sim/lab/battle-lab";

const supply = (id: string) => getUnit(id)?.supply;
const DUEL = JSON.parse(
  readFileSync(new URL("../../packages/ws-sim/diorama/data/duel.json", import.meta.url), "utf8"),
) as SimLogV4;
const run = (lab: LabSetup) => simulateV4(toSimInput(lab, RULES_VERSION_V4));

describe("lien de partage (hash)", () => {
  const lab: LabSetup = {
    seed: 18,
    budget: 79,
    A: [
      { id: "WarSelection/3/ee/pikeman", count: 23 },
      { id: "WarSelection/3/ew/cannon/elevation", count: 2 },
    ],
    B: [{ id: "WarSelection/3/aw/janissary", count: 21 }],
  };

  it("aller-retour exact, ordre (placement) conservé", () => {
    const h = encodeLab(lab);
    expect(h).toBe("#s=18&b=79&A=3/ee/pikeman*23,3/ew/cannon/elevation*2&B=3/aw/janissary*21");
    expect(decodeLab(h, supply)).toEqual({ ok: true, lab });
  });

  it("budget absent = libre (b=0)", () => {
    const h = encodeLab({ ...lab, budget: null });
    expect(h).toContain("&b=0&");
    const r = decodeLab(h, supply);
    expect(r.ok && r.lab.budget).toBe(null);
  });

  it("hash vide ou sans composition → contenu par défaut, sans erreur", () => {
    expect(decodeLab("", supply)).toEqual({ ok: false, error: null });
    expect(decodeLab("#", supply)).toEqual({ ok: false, error: null });
    expect(decodeLab("#aide", supply)).toEqual({ ok: false, error: null });
  });

  it("refuse proprement les liens invalides", () => {
    const bad = (h: string) => {
      const r = decodeLab(h, supply);
      expect(r.ok).toBe(false);
      return r.ok ? "" : r.error;
    };
    expect(bad("#A=3/ee/pikeman*3&B=3/aw/azap*3")).toMatch(/seed/);
    expect(bad("#s=1&A=3/ee/pikeman*x&B=3/aw/azap*3")).toMatch(/illisible/);
    expect(bad("#s=1&A=3/ee/nope*3&B=3/aw/azap*3")).toMatch(/inconnue/);
    // limits-v3 : doublon ADMIS (tests/ws-sim/limits-v3.test.ts) ; effectif
    // borné par le seuil technique (1 000), plus par l'ancien 60.
    expect(decodeLab("#s=1&A=3/ee/pikeman*3,3/ee/pikeman*2&B=3/aw/azap*3", supply).ok).toBe(true);
    expect(decodeLab("#s=1&A=3/ee/pikeman*61&B=3/aw/azap*3", supply).ok).toBe(true);
    expect(bad("#s=1&A=3/ee/pikeman*1001&B=3/aw/azap*3")).toMatch(/effectif/);
    expect(bad("#s=1&A=3/ee/pikeman*3&B=")).toMatch(/aucune/);
    expect(bad("#s=1&b=10&A=3/ee/pikeman*11&B=3/aw/azap*3")).toMatch(/budget/);
    expect(bad("#s=1&A=3/ee/pikeman*3&B=3/aw/azap*3;alert(1)")).toMatch(/illisible/);
  });

  it("bornes du composeur jamais plus larges que celles du moteur", () => {
    // doublons admis : 65 troupes (> 64) d'une poignée d'unités
    const many = Array.from({ length: LAB_LIMITS.maxStacks + 1 }, (_, i) => ({
      id: getIdOfIndex(i % 9),
      count: 1,
    }));
    expect(
      checkLab(
        { seed: 1, budget: null, A: many, B: [{ id: "WarSelection/3/aw/azap", count: 1 }] },
        supply,
      ),
    ).toMatch(/escouades/);
    const big = Array.from({ length: 11 }, (_, i) => ({ id: getIdOfIndex(i % 9), count: 1_000 }));
    expect(checkLab({ seed: 1, budget: null, A: big, B: big }, supply)).toMatch(/soldats/);
  });

  it("même lien → même bataille (rejeu identique)", () => {
    const r = decodeLab(encodeLab(lab), supply);
    if (!r.ok) throw new Error("décodage");
    expect(JSON.stringify(run(r.lab))).toBe(JSON.stringify(run(lab)));
  });
});

function getIdOfIndex(i: number): string {
  const ids = [
    "pikeman",
    "crossbow",
    "grenadier",
    "cuirassier",
    "catapult",
    "knight",
    "halberdier",
    "landsknecht",
    "militiaman",
  ];
  return "WarSelection/3/ee/" + ids[i];
}

describe("presets", () => {
  it("Grande bataille = duel.json embarqué, au caractère près", () => {
    const p = LAB_PRESETS.find((x) => x.key === "grande-bataille")!;
    expect(JSON.stringify(run(p.lab))).toBe(JSON.stringify(DUEL));
    expect(sameBattle(p.lab, labOfLog(DUEL))).toBe(true);
  });

  it("tous valides et jouables (v4 tel quel)", () => {
    for (const p of LAB_PRESETS) {
      expect(checkLab(p.lab, supply), p.key).toBe(null);
      const log = run(p.lab);
      expect(log.rulesVersion).toBe(RULES_VERSION_V4);
      expect(log.rounds.length).toBeGreaterThan(5);
    }
  });

  it("m30 : 11 presets, clés uniques, duels répartis sur les âges 1 à 5", () => {
    expect(LAB_PRESETS.length).toBe(11);
    expect(new Set(LAB_PRESETS.map((p) => p.key)).size).toBe(LAB_PRESETS.length);
    const ageOf = (p: (typeof LAB_PRESETS)[number]) =>
      Math.max(...[...p.lab.A, ...p.lab.B].map((u) => getUnit(u.id)!.age));
    expect([...new Set(LAB_PRESETS.map(ageOf))].sort()).toEqual([1, 2, 3, 4, 5]);
    // les 5 historiques restent en tête, dans l'ordre
    expect(LAB_PRESETS.slice(0, 5).map((p) => p.key)).toEqual([
      "grande-bataille",
      "duel-42",
      "charge-piques",
      "canons-samourais",
      "pluie-de-fleches",
    ]);
  });

  it("le placement ne change pas l'issue (moteur 1D, stacks triées par id)", () => {
    const p = LAB_PRESETS[0].lab;
    const shuffled = { ...p, A: [...p.A].reverse(), B: [...p.B].reverse() };
    expect(sameBattle(p, shuffled)).toBe(true);
    const a = run(p),
      b = run(shuffled);
    expect(JSON.stringify(a.rounds)).toBe(JSON.stringify(b.rounds));
    expect(a.result).toEqual(b.result);
  });

  it("placement auto : mêlée/choc au centre, siège aux ailes", () => {
    const role = (id: string) => rangeBandV4(getUnit(id)!).role;
    const order = autoPlacement(LAB_PRESETS[0].lab.A, role).map((u) => u.id.split("/").pop());
    expect(order).toEqual([
      "grenadier",
      "crossbow",
      "pikeman",
      "cuirassier",
      "longbow",
      "catapult",
    ]);
  });
});

describe("bilan de fin par escouade", () => {
  const rep = squadReport(DUEL);

  it("une ligne par stack, pertes = outcome du moteur", () => {
    expect(rep).toHaveLength(DUEL.armyA.length + DUEL.armyB.length);
    for (const side of ["A", "B"] as const) {
      const lost = rep.filter((r) => r.side === side).reduce((s, r) => s + r.lost, 0);
      expect(lost).toBe(DUEL.outcome[side].totalLost);
    }
    // duel.json (4.2, seed 18) : A anéanti, la baliste de B intacte.
    const bal = rep.find((r) => r.key === "B:WarSelection/3/aw/ballista")!;
    expect(bal.lost).toBe(0);
    expect(bal.wipedAt).toBe(null);
  });

  it("dégâts : infligés d'un camp = reçus de l'autre = stats du log", () => {
    const sum = (side: "A" | "B", k: "dealt" | "taken") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r[k], 0);
    expect(sum("A", "dealt")).toBe(DUEL.stats.dmgA);
    expect(sum("B", "dealt")).toBe(DUEL.stats.dmgB);
    expect(sum("A", "dealt")).toBe(sum("B", "taken"));
    expect(sum("B", "dealt")).toBe(sum("A", "taken"));
  });

  it("précision : jets / touches = stats du log ; portée tenue dans la bande", () => {
    const shots = (side: "A" | "B") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r.shots, 0);
    const hits = (side: "A" | "B") =>
      rep.filter((r) => r.side === side).reduce((s, r) => s + r.hits, 0);
    expect(shots("A")).toBe(DUEL.stats.shotsA);
    expect(hits("A")).toBe(DUEL.stats.hitsA);
    expect(shots("B")).toBe(DUEL.stats.shotsB);
    expect(hits("B")).toBe(DUEL.stats.hitsB);
    for (const r of rep) {
      expect(r.hits + r.misses).toBe(r.shots);
      if (r.meanDist === null) continue;
      const band = DUEL.bands[r.id];
      expect(r.meanDist).toBeGreaterThan(band.min);
      expect(r.meanDist).toBeLessThanOrEqual(band.max);
      expect(r.minDist!).toBeLessThanOrEqual(r.meanDist);
      expect(r.maxDist!).toBeGreaterThanOrEqual(r.meanDist);
    }
    const melee = rep.find((r) => r.key === "B:WarSelection/3/aw/janissary")!;
    expect(melee.shots).toBe(0);
    expect(melee.meanDist).toBe(null);
  });

  it("effectifs par round : départ, décroissance, fin = survivants", () => {
    const s = aliveSeries(DUEL);
    expect(s.A).toHaveLength(DUEL.rounds.length + 1);
    expect(s.A[0]).toBe(67);
    expect(s.B[0]).toBe(58);
    expect(s.A.at(-1)).toBe(0);
    expect(s.B.at(-1)).toBe(18);
    for (let i = 1; i < s.A.length; i++) expect(s.A[i]).toBeLessThanOrEqual(s.A[i - 1]);
  });
});

describe("état vivant d'une stack (inspection)", () => {
  it("report des dégâts = règle du moteur : pertes recalculées = pertes du log", () => {
    for (const [side, army] of [
      ["A", DUEL.armyA],
      ["B", DUEL.armyB],
    ] as const) {
      for (const u of army) {
        const key = side + ":" + u.id;
        const hp = getUnit(u.id)!.hp;
        let prev = stackStateAt(DUEL, key, 0, hp);
        expect(prev.alive).toBe(u.count);
        expect(prev.hp).toBe(prev.hpMax);
        for (let r = 1; r <= DUEL.rounds.length; r++) {
          const st = stackStateAt(DUEL, key, r, hp);
          // PV restants cohérents avec l'effectif : (alive − 1)·hp < PV ≤ alive·hp
          expect(st.hp).toBeLessThanOrEqual(st.alive * hp);
          if (st.alive > 0) expect(st.hp).toBeGreaterThan((st.alive - 1) * hp);
          else expect(st.hp).toBe(0);
          // les PV qui disparaissent en un round = dégâts reçus ce round (hors anéantissement)
          const inc = DUEL.rounds[r - 1].acts
            .filter((a) => a.side !== side && a.tgt === u.id)
            .reduce((s, a) => s + a.dmg, 0);
          if (st.alive > 0) expect(prev.hp - st.hp).toBe(inc);
          prev = st;
        }
      }
    }
  });

  it("position, distance à l'ennemi, mouvement du round", () => {
    const key = "A:WarSelection/3/ee/catapult";
    const st0 = stackStateAt(DUEL, key, 0, getUnit("WarSelection/3/ee/catapult")!.hp);
    expect(st0.pos).toBe(DUEL.start[key]);
    expect(st0.nearest).toBe(DUEL.openingGap);
    expect(st0.move).toBe(null);
    const halt = DUEL.rounds.findIndex((R) =>
      R.moves.some((m) => m.side === "A" && m.id.endsWith("catapult") && m.kind === "halte"),
    );
    const st = stackStateAt(DUEL, key, halt + 1, 1);
    expect(st.move).toBe("halte");
    expect(st.pos).toBe(DUEL.rounds[halt].pos[key]);
  });
});

describe("compteurs EN DIRECT : dégâts effectifs (squadReportAt)", () => {
  const hpOf = (id: string) => getUnit(id)?.hp;
  const logs = LAB_PRESETS.map((p) => ({ key: p.key, log: run(p.lab) }));
  const sum = (rows: { side: string }[], side: "A" | "B", k: string) =>
    rows.filter((r) => r.side === side).reduce((s, r) => s + (r as never)[k], 0);

  it("fin du log = bilan final ; champs bruts identiques à squadReport", () => {
    for (const { key, log } of logs) {
      const fin = squadReportAt(log, log.rounds.length, hpOf);
      const raw = squadReport(log);
      const bruts = fin.map((r) => ({ ...r, dealtEff: undefined, takenEff: undefined }));
      expect(bruts, key).toEqual(raw);
      expect(
        raw.every((r) => !("dealtEff" in r)),
        key,
      ).toBe(true);
      // au-delà du log : borné, même résultat
      expect(squadReportAt(log, log.rounds.length + 5, hpOf), key).toEqual(fin);
    }
  });

  it("départ : tout à zéro, aucun spoiler", () => {
    for (const { key, log } of logs) {
      for (const r of squadReportAt(log, 0, hpOf)) {
        expect([r.dealt, r.taken, r.dealtEff, r.takenEff, r.lost, r.shots], key).toEqual([
          0, 0, 0, 0, 0, 0,
        ]);
        expect(r.wipedAt, key).toBe(null);
      }
    }
  });

  it("sommes croisées A↔B à CHAQUE round (effectifs et bruts) ; effectifs ≤ bruts", () => {
    for (const { key, log } of logs) {
      for (let n = 0; n <= log.rounds.length; n++) {
        const rep = squadReportAt(log, n, hpOf);
        expect(sum(rep, "A", "dealtEff"), key + " r" + n).toBe(sum(rep, "B", "takenEff"));
        expect(sum(rep, "B", "dealtEff"), key + " r" + n).toBe(sum(rep, "A", "takenEff"));
        expect(sum(rep, "A", "dealt"), key + " r" + n).toBe(sum(rep, "B", "taken"));
        for (const r of rep) {
          expect(r.dealtEff).toBeLessThanOrEqual(r.dealt);
          expect(r.takenEff).toBeLessThanOrEqual(r.taken);
        }
      }
    }
  });

  it("effectifs reçus ≤ PV totaux ; anéantie ⇒ reçus = PV totaux exactement", () => {
    for (const { key, log } of logs) {
      for (const r of squadReportAt(log, log.rounds.length, hpOf)) {
        const hpMax = r.count * hpOf(r.id)!;
        expect(r.takenEff, key + " " + r.key).toBeLessThanOrEqual(hpMax);
        if (r.lost >= r.count) expect(r.takenEff, key + " " + r.key).toBe(hpMax);
      }
    }
  });

  it("cohérence round par round : monotone, reçus effectifs = PV perdus (même horloge que stackStateAt)", () => {
    for (const { key, log } of logs) {
      let prev = squadReportAt(log, 0, hpOf);
      for (let n = 1; n <= log.rounds.length; n++) {
        const rep = squadReportAt(log, n, hpOf);
        rep.forEach((r, i) => {
          const p = prev[i];
          for (const k of ["dealt", "taken", "dealtEff", "takenEff", "lost", "shots"] as const)
            expect(r[k], key + " r" + n + " " + r.key + " " + k).toBeGreaterThanOrEqual(p[k]);
          const st = stackStateAt(log, r.key, n, hpOf(r.id)!);
          expect(r.takenEff, key + " r" + n + " " + r.key).toBe(st.hpMax - st.hp);
          expect(r.count - r.lost).toBe(st.alive);
          if (r.wipedAt !== null) expect(r.wipedAt).toBeLessThanOrEqual(n);
        });
        prev = rep;
      }
    }
  });

  it("Charge contre piques (seed 11) : overkill avéré, corrigé par les effectifs", () => {
    // Capture du cadrage : log v4 d'ORIGINE (« 4 », gelée) — teste la tenue
    // de compte (bruts / effectifs), pas l'équilibrage.
    const pr = LAB_PRESETS.find((x) => x.key === "charge-piques")!;
    const log = simulateV4(toSimInput(pr.lab, RULES_VERSION_V4_0));
    const fin = squadReportAt(log, log.rounds.length, hpOf);
    const by = (id: string) => fin.find((r) => r.id.endsWith(id))!;
    const musk = by("ew/musketeer");
    expect(musk.side).toBe("A");
    // bruts : 731 reçus pour 12 × 55 = 660 PV (capture 2 du cadrage)
    expect(Math.round(musk.taken / 1000)).toBe(731);
    expect(musk.count * hpOf(musk.id)!).toBe(660_000);
    expect(musk.lost).toBe(12);
    expect(musk.takenEff).toBe(660_000);
    // overkill total de la bataille : 642 PV bruts non effectifs
    const over = fin.reduce((s, r) => s + (r.taken - r.takenEff), 0);
    expect(Math.round(over / 1000)).toBe(642);
    // au round 6 (capture 3), la fiche ne montre plus le total final
    const r6 = squadReportAt(log, 6, hpOf).find((r) => r.key === musk.key)!;
    expect(r6.dealtEff).toBeLessThan(musk.dealtEff);
    expect(r6.takenEff).toBeLessThan(musk.takenEff);
  });

  it("plafond réparti par round : 0 ≤ Δeffectif ≤ Δbrut pour chaque escouade, rejeu identique", () => {
    for (const { key, log } of logs) {
      let prev = squadReportAt(log, 0, hpOf);
      let capped = 0;
      for (let n = 1; n <= log.rounds.length; n++) {
        const rep = squadReportAt(log, n, hpOf);
        rep.forEach((r, i) => {
          const dEff = r.dealtEff - prev[i].dealtEff,
            dRaw = r.dealt - prev[i].dealt;
          expect(dEff, key + " r" + n + " " + r.key).toBeGreaterThanOrEqual(0);
          expect(dEff, key + " r" + n + " " + r.key).toBeLessThanOrEqual(dRaw);
          if (dEff < dRaw) capped++;
        });
        prev = rep;
      }
      expect(capped, key + " : au moins un round plafonné").toBeGreaterThan(0);
      expect(squadReportAt(log, log.rounds.length, hpOf)).toEqual(
        squadReportAt(log, log.rounds.length, hpOf),
      );
    }
  });

  it("PV inconnus refusés", () => {
    expect(() => squadReportAt(DUEL, 1, () => undefined)).toThrow(/PV inconnus/);
  });
});

describe("unitProfile — fiche épurée (L2) : jauges relatives à l'âge, portée en mots, contres v4", () => {
  const RULES = { cavalryTag: CAVALRY_TAG, strongRatio: STRONG_COUNTER_RATIO };
  const roleOf = (u: { id: string }) => rangeBandV4(getUnit(u.id)!).role;
  const prof = (id: string) => unitProfile(getUnit(id)!, roleOf(getUnit(id)!), roster, roleOf, RULES);
  const byName = (re: RegExp) => roster.find((u) => re.test(u.id))!;

  it("ageLevel : quintiles du rang médian, bornés 1–5, pool vide = 3", () => {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(ageLevel(1, pool)).toBe(1);
    expect(ageLevel(10, pool)).toBe(5);
    expect(ageLevel(5, pool)).toBe(3);
    expect(ageLevel(7, [7, 7, 7])).toBe(3);
    expect(ageLevel(42, [])).toBe(3);
  });

  it("toutes les unités : jauges entières 1–5, portée cohérente avec le rôle moteur", () => {
    for (const u of roster) {
      const p = prof(u.id);
      for (const v of [p.attack, p.protection, p.speed]) expect(Number.isInteger(v) && v >= 1 && v <= 5).toBe(true);
      const role = roleOf(u);
      if (role === "melee" || role === "shock") expect(p.reach).toBe("contact");
      else expect(["courte", "moyenne", "longue"]).toContain(p.reach);
      // tireur / engin : toujours faible au contact (dps réduit en mêlée, v4)
      if (role === "shooter" || role === "siege") expect(p.weak).toContain("contact");
      else expect(p.weak).not.toContain("contact");
    }
  });

  it("échelle cohérente : dans un âge, plus de dps ⇒ jauge Attaque ≥ ; plus rapide ⇒ Vitesse ≥", () => {
    for (const age of [1, 2, 3, 4, 5]) {
      const pool = roster.filter((u) => u.age === age);
      for (const a of pool)
        for (const b of pool) {
          if (a.dps > b.dps) expect(prof(a.id).attack).toBeGreaterThanOrEqual(prof(b.id).attack);
          if (a.speed > b.speed) expect(prof(a.id).speed).toBeGreaterThanOrEqual(prof(b.id).speed);
        }
    }
  });

  it("piquiers : fort contre la cavalerie (règle « mêlée arc-boutée ») ; cavalerie de choc : faible contre eux", () => {
    const pike = roster.find((u) => {
      const v = u.dpsByTag[String(CAVALRY_TAG)];
      return roleOf(u) === "melee" && v !== undefined && v >= u.dps * STRONG_COUNTER_RATIO;
    })!;
    expect(pike).toBeDefined();
    expect(prof(pike.id).strong).toContain("cavalerie");
    const shock = roster.find((u) => u.age === pike.age && roleOf(u) === "shock")!;
    expect(prof(shock.id).strong).toEqual(expect.arrayContaining(["tireurs", "engins"]));
    expect(prof(shock.id).weak).toContain("anti-cavalerie");
  });

  it("portées en mots : arbalétrier courte, mousquetaire moyenne, arc long et siège longue", () => {
    expect(prof(byName(/\/crossbow$/).id).reach).toBe("courte");
    expect(prof(byName(/musket/).id).reach).toBe("moyenne");
    for (const u of roster.filter((x) => roleOf(x) === "siege")) expect(prof(u.id).reach).toBe("longue");
  });

  it("déterministe : même entrée, même profil", () => {
    for (const u of roster.slice(0, 20)) expect(prof(u.id)).toEqual(prof(u.id));
  });
});

/* ── compose-v2 : stack étendu du CONTRAT (formation, x en mètres) ───── */
describe("lien étendu compose-v2 (formations + positions)", () => {
  const base: LabSetup = {
    seed: 11,
    budget: null,
    A: [
      { id: "WarSelection/3/ee/husaria", count: 8 },
      { id: "WarSelection/3/ew/musketeer", count: 12 },
    ],
    B: [{ id: "WarSelection/3/ew/pikeman", count: 16 }],
  };
  const famOf = (id: string) => {
    const u = getUnit(id);
    return u ? familyOf(u, rangeBandV4(u).role) : undefined;
  };

  it("sans placement : hash STRICTEMENT identique à l'ancien format", () => {
    expect(encodeLab(base)).toBe("#s=11&b=0&A=3/ee/husaria*8,3/ew/musketeer*12&B=3/ew/pikeman*16");
    const withNulls: LabSetup = { ...base, A: base.A.map((u) => ({ ...u, formation: null, x: null })) };
    expect(encodeLab(withNulls)).toBe(encodeLab(base));
  });

  it("aller-retour exact avec formations et x (listes alignées, vides = null)", () => {
    const lab: LabSetup = {
      ...base,
      A: [
        { id: "WarSelection/3/ee/husaria", count: 8, formation: "cavalry_line", x: 40 },
        { id: "WarSelection/3/ew/musketeer", count: 12 },
      ],
      B: [{ id: "WarSelection/3/ew/pikeman", count: 16, formation: "hedgehog" }],
    };
    const h = encodeLab(lab);
    expect(h).toBe(encodeLab(base) + "&fA=cavalry_line,&xA=40,&fB=hedgehog");
    expect(decodeLab(h, supply)).toEqual({ ok: true, lab });
  });

  it("un ancien lien se décode et se simule EXACTEMENT comme avant", () => {
    const old = "#s=11&b=0&A=3/ee/husaria*8,3/ew/musketeer*12&B=3/ew/pikeman*16";
    const r = decodeLab(old, supply);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const u of [...r.lab.A, ...r.lab.B]) {
      expect(u.formation).toBeUndefined();
      expect(u.x).toBeUndefined();
    }
    const input = toSimInput(r.lab, RULES_VERSION_V4);
    expect(JSON.stringify(input.armyA.units)).toBe(
      JSON.stringify([
        { id: "WarSelection/3/ee/husaria", count: 8 },
        { id: "WarSelection/3/ew/musketeer", count: 12 },
      ]),
    );
    expect(JSON.stringify(run(r.lab))).toBe(JSON.stringify(run(base)));
  });

  it("toSimInput ne transmet formation / x que s'ils sont posés", () => {
    const input = toSimInput(
      { ...base, A: [{ id: "WarSelection/3/ee/husaria", count: 8, formation: "wedge", x: 30 }, base.A[1]] },
      RULES_VERSION_V4,
    );
    expect(input.armyA.units[0]).toEqual({ id: "WarSelection/3/ee/husaria", count: 8, formation: "wedge", x: 30 });
    expect(Object.keys(input.armyA.units[1])).toEqual(["id", "count"]);
  });

  it("refuse les extensions illisibles", () => {
    const h = encodeLab(base);
    const err = (x: string) => {
      const r = decodeLab(h + x, supply);
      return r.ok ? "" : r.error;
    };
    expect(err("&fA=wedge")).toMatch(/placement/); // longueur ≠ 2
    expect(err("&fA=tortue,")).toMatch(/formation inconnue/);
    expect(err("&xA=-3,")).toMatch(/position/);
    expect(err("&xA=1.5,")).toMatch(/position/);
  });

  it("familles du contrat sur le roster réel", () => {
    const fam = (id: string) => famOf("WarSelection/" + id);
    expect(fam("3/ee/pikeman")).toBe("pike");
    expect(fam("3/ew/halberdier")).toBe("pike");
    expect(fam("3/ee/landsknecht")).toBe("pike");
    expect(fam("3/ae/asigaru-yari")).toBe("pike");
    expect(fam("3/aw/janissary")).toBe("melee");
    expect(fam("2/e/swordman")).toBe("melee");
    expect(fam("3/ew/longbow")).toBe("archer");
    expect(fam("3/ee/crossbow")).toBe("archer");
    expect(fam("3/ae/chokonu")).toBe("archer");
    expect(fam("1/slinger")).toBe("archer");
    expect(fam("3/ew/musketeer")).toBe("gunpowder");
    expect(fam("3/ae/arquebusier")).toBe("gunpowder");
    expect(fam("3/ee/grenadier")).toBe("gunpowder");
    expect(fam("3/aw/sarbaz")).toBe("gunpowder");
    expect(fam("3/ee/strelets")).toBe("gunpowder");
    expect(fam("3/ee/husaria")).toBe("cavalry");
    expect(fam("3/ew/knight")).toBe("cavalry");
    expect(fam("3/aw/oglan")).toBe("light_cav");
    expect(fam("2/a/mounted_archer")).toBe("light_cav");
    expect(fam("3/ew/mounted_crossbow")).toBe("light_cav");
    expect(fam("3/ee/dragoon")).toBe("light_cav");
    expect(fam("4/ps/camel_machinegun")).toBe("light_cav");
    expect(fam("3/ee/catapult")).toBe("siege");
    expect(fam("3/ew/cannon/elevation")).toBe("siege");
    // tout le roster a une famille, et 1 à 3 formations (défaut = première)
    for (const u of roster) {
      const f = familyOf(u, rangeBandV4(u).role);
      expect(FORMATIONS[f].length).toBeGreaterThan(0);
      expect(defaultFormation(f)).toBe(FORMATIONS[f][0]);
    }
  });

  it("défauts de rôle du contrat", () => {
    expect(defaultFormation("pike")).toBe("phalanx");
    expect(defaultFormation("archer")).toBe("loose_line");
    expect(defaultFormation("gunpowder")).toBe("fire_line");
    expect(defaultFormation("melee")).toBe("shield_wall");
    expect(defaultFormation("cavalry")).toBe("wedge");
    expect(defaultFormation("light_cav")).toBe("skirmish");
    expect(defaultFormation("siege")).toBe("battery_grouped");
    expect(defaultFormation("unformed")).toBe("none");
  });

  it("M1 — atypiques : formation unique « Sans formation », formations de mêlée/tir refusées au placement", () => {
    const ids = [
      "3/aw/elephant", "3/aw/elephant_archer", "3/aw/elephant_armored", "3/aw/elephant_basibozuk", "3/aw/elephant_taran",
      "4/chn/tank_mark", "4/fr/tank_heavy", "4/gb/tank_mark", "4/pl/tank_heavy", "4/pl/tank_light", "3/ee/ram",
    ].map((s) => "WarSelection/" + s);
    for (const id of ids) {
      expect(famOf(id), id).toBe("unformed");
      expect(FORMATIONS[famOf(id)!], id).toEqual(["none"]);
    }
    const lab = (id: string, formation: string | null): LabSetup => ({
      seed: 3, budget: null, A: [{ id, count: 3, formation, x: null }], B: [{ id: "WarSelection/2/e/archer", count: 20 }],
    });
    const g = 150;
    expect(checkPlacement(lab(ids[1], "testudo"), g, famOf)).toEqual({ side: "A", index: 0, why: "formation" });
    expect(checkPlacement(lab(ids[0], "shield_wall"), g, famOf)).toEqual({ side: "A", index: 0, why: "formation" });
    expect(checkPlacement(lab(ids[6], "square"), g, famOf)).toEqual({ side: "A", index: 0, why: "formation" });
    expect(checkPlacement(lab(ids[10], "battery_spread"), g, famOf)).toEqual({ side: "A", index: 0, why: "formation" });
    expect(checkPlacement(lab(ids[1], "none"), g, famOf)).toBe(null);
    expect(checkPlacement(lab(ids[1], null), g, famOf)).toBe(null);
    // lien : « none » explicite rejoue EXACTEMENT la bataille par défaut
    const run0 = simulateV4(toSimInput(lab(ids[1], null), RULES_VERSION_V4) as never);
    const run1 = simulateV4(toSimInput(lab(ids[1], "none"), RULES_VERSION_V4) as never);
    expect(JSON.stringify(run1.rounds)).toBe(JSON.stringify(run0.rounds));
    expect(run1.result).toEqual(run0.result);
  });

  it("zones de déploiement : no man's land de 10 m centré sur g/2", () => {
    expect(deployZone("A", 200)).toEqual([0, 95]);
    expect(deployZone("B", 200)).toEqual([105, 200]);
    const g = run(base).openingGap / 1000;
    const at = (xA: number | null, xB: number | null, fA: string | null = null): LabSetup => ({
      ...base,
      A: [{ ...base.A[0], x: xA, formation: fA }, base.A[1]],
      B: [{ ...base.B[0], x: xB }],
    });
    expect(checkPlacement(at(null, null), g, famOf)).toBe(null);
    expect(checkPlacement(at(0, g), g, famOf)).toBe(null);
    expect(checkPlacement(at(g / 2 - 5, g / 2 + 5), g, famOf)).toBe(null);
    expect(checkPlacement(at(g / 2 - 4, null), g, famOf)).toEqual({ side: "A", index: 0, why: "zone" });
    expect(checkPlacement(at(null, g / 2 + 4), g, famOf)).toEqual({ side: "B", index: 0, why: "zone" });
    expect(checkPlacement(at(null, g + 1), g, famOf)).toEqual({ side: "B", index: 0, why: "zone" });
    expect(checkPlacement(at(null, null, "hedgehog"), g, famOf)).toEqual({ side: "A", index: 0, why: "formation" });
    expect(checkPlacement(at(null, null, "cavalry_line"), g, famOf)).toBe(null);
  });
});

/* ── Intégration compose-v2 × sim-form-v2 (16/12) : cohérence du CONTRAT ── */
import {
  FORMATIONS as ENGINE_FORMATIONS,
  DEFAULT_FORMATION as ENGINE_DEFAULT,
  formationFamilyOf,
} from "../../packages/ws-sim/src/formations";

describe("contrat inter-lanes — UI ≡ moteur", () => {
  it("mapping unité → famille identique sur tout le roster (source unique = moteur)", () => {
    for (const u of roster) expect(familyOf(u, rangeBandV4(u).role), u.id).toBe(formationFamilyOf(u));
    // arbitrage intégration : springald (pré-poudre) → archer
    expect(familyOf(getUnit("WarSelection/3/ae/springald")!)).toBe("archer");
  });

  it("clés de formation : UI (sélecteur + textes) = table du moteur, défaut en tête", () => {
    const src = readFileSync("packages/ws-sim/diorama3d/compose/compose.js", "utf8");
    const formBlock = src.slice(src.indexOf("const FORM = {"), src.indexOf("const formKeyOf"));
    for (const fam of Object.keys(ENGINE_FORMATIONS) as (keyof typeof ENGINE_FORMATIONS)[]) {
      const keys = Object.keys(ENGINE_FORMATIONS[fam]);
      expect([...FORMATIONS[fam]].sort(), fam).toEqual([...keys].sort());
      expect(FORMATIONS[fam][0]).toBe(ENGINE_DEFAULT[fam]);
      const famBlock = formBlock.slice(formBlock.indexOf(`  ${fam}: {`));
      const body = famBlock.slice(0, famBlock.indexOf("\n    },"));
      const uiKeys = [...body.matchAll(/^ {6}([a-z_]+): \{/gm)].map((m) => m[1]);
      expect(uiKeys.sort(), fam).toEqual([...keys].sort());
    }
  });

  it("M1 — tiroir : famille « Éléphants » (icône éléphant) ; chars et bélier avec les machines ; aucune puce +/− pour « Sans formation »", () => {
    const src = readFileSync("packages/ws-sim/diorama3d/compose/compose.js", "utf8");
    const html = readFileSync("packages/ws-sim/diorama3d/compose/compose.html", "utf8");
    expect(src).toContain(`["elephant", "Éléphants", ["elephant"]]`);
    expect(src).toContain(`["siege", "Machines", ["siege", "tank", "ram"]]`);
    expect(src).toMatch(/KIND_ICON = \{ elephant: "wi-elephant"/);
    expect(html).toContain(`<symbol id="wi-elephant"`);
    const none = src.slice(src.indexOf("    unformed: {"), src.indexOf("const formKeyOf"));
    expect(none).not.toMatch(/\bp: "|\bm: "|\bref: "/);
    // form-visuelles : nom + géométrie dans la table PARTAGÉE (build.mjs)
    const build = readFileSync("packages/ws-sim/diorama3d/build.mjs", "utf8");
    expect(build).toContain(`unformed: { none: { nom: "Sans formation", lay: "ligne", r: 1 } }`);
    // le tiroir range par sorte d'atypique, lue au moteur
    expect(src).toContain("const catOfId = (id) => kindOfId(id) || familyOfId(id);");
    expect(src).toContain("fams.includes(catOfId(u.id))");
  });

  /* form-visuelles : la géométrie visuelle (scène 3D + aperçu étape 3) vient
     d'UNE table, FORM_GEO, dans le module de la scène (build.mjs). */
  const geoSrc = () => {
    const b = readFileSync("packages/ws-sim/diorama3d/build.mjs", "utf8");
    return b.slice(b.indexOf("const FORM_GEO = {"), b.indexOf("/* ── Formations : couloirs (z)"));
  };
  it("FORM_GEO (build.mjs) : mêmes clés que le moteur, chaque entrée a nom + lay valide", () => {
    const FORM_GEO = new Function(geoSrc().slice(0, geoSrc().indexOf("const FORM_NONE_RANKS")) + "; return FORM_GEO;")();
    for (const fam of Object.keys(ENGINE_FORMATIONS) as (keyof typeof ENGINE_FORMATIONS)[]) {
      expect(Object.keys(FORM_GEO[fam]).sort(), fam).toEqual(Object.keys(ENGINE_FORMATIONS[fam]).sort());
      for (const [k, g] of Object.entries(FORM_GEO[fam]) as [string, { nom: string; lay: string; r?: number; f?: number }][]) {
        expect(g.nom, `${fam}/${k}`).toBeTruthy();
        expect(["ligne", "plein", "creux", "coin", "colonne"], `${fam}/${k}`).toContain(g.lay);
        if (g.lay === "ligne") expect(g.r, `${fam}/${k}`).toBeGreaterThan(0);
        if (g.lay === "colonne") expect(g.f, `${fam}/${k}`).toBeGreaterThan(0);
      }
    }
    // le composeur ne redéfinit plus la géométrie : il la fusionne
    const compose = readFileSync("packages/ws-sim/diorama3d/compose/compose.js", "utf8");
    expect(compose).toContain("Object.assign(v, FORM_GEO[fam][k])");
    expect(compose).not.toMatch(/lay: "(ligne|plein|creux|coin|colonne)"/);
    expect(compose).toContain("formBox(t.id, formKeyOf(t), t.count)");
  });
  it("mise en rang (formSlots) : n soldats, emplacements distincts dans la grille, premier rang d'abord", () => {
    const src = geoSrc();
    const fns = src.slice(src.indexOf("function formGrid"), src.indexOf("/* Emprise au sol"));
    const { formGrid, formSlots } = new Function(fns + "; return { formGrid, formSlots };")();
    const shapes = [{ lay: "ligne", r: 4 }, { lay: "ligne", r: 1 }, { lay: "plein" }, { lay: "creux" }, { lay: "coin" }, { lay: "colonne", f: 2 }, { lay: "colonne", f: 3 }];
    for (const F of shapes) for (const n of [1, 2, 3, 7, 12, 48, 60, 61, 200]) {
      const { front, ranks, slots } = formSlots(F, n);
      expect({ front, ranks }).toEqual(formGrid(F, n));
      expect(slots.length, `${F.lay} ${n}`).toBe(n);
      expect(new Set(slots.map((s: number[]) => s.join(","))).size, `${F.lay} ${n} distincts`).toBe(n);
      for (const [c, r] of slots) {
        expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(front - 1);
        expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(ranks - 1);
      }
      for (let i = 1; i < n; i++) if (F.lay !== "creux") expect(slots[i][1]).toBeGreaterThanOrEqual(slots[i - 1][1]);
      expect(slots[0][1]).toBe(0);
    }
    // formes attendues (piquiers ×60) : phalange 15×4, hérisson 8×8, colonne 2×30 ; coin : pointe = 1 soldat
    expect(formGrid({ lay: "ligne", r: 4 }, 60)).toEqual({ front: 15, ranks: 4 });
    expect(formGrid({ lay: "plein" }, 60)).toEqual({ front: 8, ranks: 8 });
    expect(formGrid({ lay: "colonne", f: 2 }, 60)).toEqual({ front: 2, ranks: 30 });
    expect(formSlots({ lay: "coin" }, 40).slots.filter((s: number[]) => s[1] === 0)).toHaveLength(1);
    // carré creux : intérieur vide
    const sq = formSlots({ lay: "creux" }, 48);
    expect(sq.slots.every(([c, r]: number[]) => c === 0 || r === 0 || c === sq.front - 1 || r === sq.ranks - 1)).toBe(true);
  });

  it("toute formation proposée par l'UI est acceptée par le moteur ; x posé = start moteur", () => {
    for (const fam of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
      const u = roster.find((r) => familyOf(r) === fam);
      if (!u) continue;
      for (const k of FORMATIONS[fam]) {
        const lab: LabSetup = { seed: 1, budget: null, A: [{ id: u.id, count: 1, formation: k, x: 0 }], B: [{ id: u.id, count: 1 }] };
        const log = simulateV4(toSimInput(lab, RULES_VERSION_V4) as never);
        expect(log.start[Object.keys(log.start)[0]], `${fam}/${k}`).toBe(0);
      }
    }
  });
});

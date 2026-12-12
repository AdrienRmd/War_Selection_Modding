import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));

// Les 7 âges du jeu (12/12/2026, bug « il manque 2 âges dans Unités
// favorites par âge ») : rangs de getAgeNation (port du mod lua), libellés
// du dataset (lib/researches-index.json), classement des unités des
// dossiers 2-3 depuis le graphe de prérequis (lib/replay/unit-age.json).

import getAgeNation from "@/lib/replay/age-nation";
import { AGE_RANK_RESEARCH, BUCKET_MIN_RANK } from "@/lib/units-by-age-communities";
import { UNIT_AGE_BUCKETS, researchDisplayName, unitAgeBucket } from "@/lib/replay/wsva-view";
import { DIGEST_AGES_SPLIT_VERSION, DIGEST_VERSION } from "@/lib/replay/digest";
import { unitsByAgeVersion } from "@/lib/replay-stats";

/** Timeline [temps, recherche] (toutes passées à t = 0). */
const tl = (...ids: number[]) => ids.map((id) => [0, id] as const);

describe("getAgeNation : 7 âges (rangs 0-6)", () => {
  it("pierre → bronze → fer → Moyen Âge → Moyen Âge tardif → RI1 → RI2 (Europe de l'Ouest)", () => {
    expect(getAgeNation(0, tl())).toEqual([0, 1]);
    expect(getAgeNation(0, tl(3))).toEqual([1, 2]); // bronze d'Europe
    expect(getAgeNation(0, tl(3, 1))).toEqual([2, 2]); // fer d'Europe
    expect(getAgeNation(0, tl(3, 1, 5))).toEqual([3, 4]); // Moyen Âge d'Europe de l'Ouest
    expect(getAgeNation(0, tl(3, 1, 5, 15))).toEqual([4, 4]); // Moyen Âge tardif
    expect(getAgeNation(0, tl(3, 1, 5, 15, 63))).toEqual([5, 12]); // Allemagne RI1
    expect(getAgeNation(0, tl(3, 1, 5, 15, 63, 118))).toEqual([6, 12]); // Allemagne RI2
  });

  it("branches d'Asie : Moyen Âge (7/8) puis tardif (16/17)", () => {
    expect(getAgeNation(0, tl(4, 2, 7))).toEqual([3, 6]);
    expect(getAgeNation(0, tl(4, 2, 7, 16))).toEqual([4, 6]);
    expect(getAgeNation(0, tl(4, 2, 8))).toEqual([3, 7]);
    expect(getAgeNation(0, tl(4, 2, 8, 17))).toEqual([4, 7]);
    expect(getAgeNation(0, tl(3, 1, 6, 9))).toEqual([4, 5]);
  });

  it("AGE_RANK_RESEARCH = rangs de getAgeNation pour chaque transition", () => {
    // Chemin menant à chaque recherche de transition (prérequis du mod).
    const before: Record<number, number[]> = {
      3: [], 4: [], 90: [], 91: [],
      1: [3], 2: [4],
      5: [3, 1], 6: [3, 1], 7: [4, 2], 8: [4, 2],
      15: [3, 1, 5], 9: [3, 1, 6], 16: [4, 2, 7], 17: [4, 2, 8],
    };
    for (const [rank, ids] of AGE_RANK_RESEARCH) {
      for (const id of ids) {
        // 66 « Pays suivant », 90/91 (bronze Amériques/Afrique) : hors du
        // mapping du mod (comptés au rang via last_age_research seulement).
        if (id === 66 || id === 90 || id === 91) continue;
        const path = rank >= 5 ? [3, 1, 5, 15] : before[id];
        expect([id, getAgeNation(0, tl(...path, id))[0]]).toEqual([id, rank]);
      }
    }
  });

  it("buckets d'unités alignés sur les rangs ; rang minimal = rang de l'âge", () => {
    expect(UNIT_AGE_BUCKETS.map((b) => [b.key, b.rank])).toEqual([
      ["stone", 0],
      ["bronze", 1],
      ["iron", 2],
      ["medieval", 3],
      ["lateMedieval", 4],
      ["industrial1", 5],
      ["industrial2", 6],
    ]);
    expect(BUCKET_MIN_RANK).toEqual({
      stone: 0,
      bronze: 1,
      iron: 2,
      medieval: 3,
      lateMedieval: 4,
      industrial1: 5,
      industrial2: 6,
    });
  });

  it("libellés des âges = noms officiels du dataset (recherches de transition)", () => {
    expect(researchDisplayName(5, "en")).toBe("Middle Ages of Western Europe");
    expect(researchDisplayName(15, "en")).toBe("Late Middle Ages of Western Europe");
    expect(researchDisplayName(5, "fr")).toContain("Moyen-Age");
    expect(researchDisplayName(15, "fr")).toContain("Moyen-Age Tardif");
    expect(researchDisplayName(1, "en")).toBe("Iron Age of Europe");
  });
});

describe("âge des unités (dossiers 2-3 → graphe de prérequis)", () => {
  it("dossiers 1/4/5 inchangés", () => {
    expect(unitAgeBucket("WarSelection/1/worker")).toBe("stone");
    expect(unitAgeBucket("WarSelection/4/ger/rifleman")).toBe("industrial1");
    expect(unitAgeBucket("WarSelection/5/worker")).toBe("industrial2");
    expect(unitAgeBucket("WarSelection/animals/bear")).toBeNull();
    expect(unitAgeBucket("bogus")).toBeNull();
  });

  it("dossier 2 = bronze + fer ; dossier 3 = Moyen Âge + tardif (exemples sourcés)", () => {
    // Bronze : archer, cavalier (aucune recherche de fer requise).
    expect(unitAgeBucket("WarSelection/2/e/archer")).toBe("bronze");
    expect(unitAgeBucket("WarSelection/2/a/horseman")).toBe("bronze");
    // Fer : « Metal Sword » (40) requiert « Iron Age of Europe » (1).
    expect(unitAgeBucket("WarSelection/2/e/swordman")).toBe("iron");
    expect(unitAgeBucket("WarSelection/2/e/legioneer")).toBe("iron");
    expect(unitAgeBucket("WarSelection/2/a/archer_heavy")).toBe("iron");
    // Bélier : dossier 3 mais écurie du bronze + recherche 1 ⇒ fer.
    expect(unitAgeBucket("WarSelection/3/ee/ram")).toBe("iron");
    // Moyen Âge (recherches 5-8).
    expect(unitAgeBucket("WarSelection/3/ew/knight")).toBe("medieval");
    expect(unitAgeBucket("WarSelection/3/ae/samurai")).toBe("medieval");
    expect(unitAgeBucket("WarSelection/2/aw/fisher")).toBe("medieval");
    // Moyen Âge tardif (recherches 9/15/16/17) : poudre à canon.
    expect(unitAgeBucket("WarSelection/3/ew/musketeer")).toBe("lateMedieval");
    expect(unitAgeBucket("WarSelection/3/ee/strelets")).toBe("lateMedieval");
    expect(unitAgeBucket("WarSelection/3/aw/janissary")).toBe("lateMedieval");
    expect(unitAgeBucket("WarSelection/3/ae/arquebusier")).toBe("lateMedieval");
  });

  it("unité absente du dataset : rang minimal de son dossier", () => {
    expect(unitAgeBucket("WarSelection/2/e/inconnue")).toBe("bronze");
    expect(unitAgeBucket("WarSelection/3/a/archer")).toBe("medieval");
  });

  it("lib/replay/unit-age.json à jour du dataset (scripts/gen-unit-age.mjs --check)", () => {
    const out = execFileSync(process.execPath, ["scripts/gen-unit-age.mjs", "--check"], { encoding: "utf8" });
    expect(out).toContain("à jour");
  });
});

describe("format units_by_age (migration 0032)", () => {
  it("digest ≥ v6 ⇒ version stockée ; ≤ v5 ou absente ⇒ NULL (historique)", () => {
    expect(DIGEST_VERSION).toBeGreaterThanOrEqual(DIGEST_AGES_SPLIT_VERSION);
    expect(unitsByAgeVersion({ v: DIGEST_VERSION })).toBe(DIGEST_VERSION);
    expect(unitsByAgeVersion({ v: 5 })).toBeNull();
    expect(unitsByAgeVersion({})).toBeNull();
  });
});

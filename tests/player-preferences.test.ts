import { describe, expect, it } from "vitest";
import type { PeriodView } from "@/lib/player-profile";
import { translateKey } from "@/lib/i18n/catalog";
import { prefNoteKey } from "@/lib/preferences-basis";
import {
  disambiguateUnitNames,
  hasPreferences,
  profilePreferences,
  topChoices,
} from "@/lib/player-preferences";

// Section « Préférences de jeu » du profil (09/12/2026) : projection pure de
// la PeriodView (pays, nations, unités par âge, médailles) — tri, bornes,
// parts, état vide.

const view = (o: Partial<PeriodView> = {}): PeriodView => ({
  key: "all",
  games: 10,
  wins: 6,
  losses: 4,
  winRatePct: 60,
  points: 300,
  pointsCurve: [],
  medianImpactPct: 30,
  mmr: null,
  topTeamCount: 2,
  bestStreak: 3,
  medals: [],
  recentGames: [],
  bronzeNations: [],
  countries: [],
  fastest: [],
  favouriteUnits: [],
  ...o,
});

describe("topChoices", () => {
  it("trie, borne à 5, part des parties et barre relative au premier", () => {
    const choices = [
      { id: 9, label: "B", count: 2 },
      { id: 10, label: "A", count: 4 },
      { id: 11, label: "C", count: 2 },
      { id: 12, label: "D", count: 1 },
      { id: 13, label: "E", count: 1 },
      { id: 14, label: "F", count: 1 },
    ];
    const top = topChoices(choices, 10);
    expect(top.map((c) => c.label)).toEqual(["A", "B", "C", "D", "E"]);
    expect(top[0]).toMatchObject({ count: 4, sharePct: 40, barPct: 100 });
    expect(top[1]).toMatchObject({ sharePct: 20, barPct: 50 });
  });
  it("ignore les comptes nuls, borne la part à 100 et garde une barre visible", () => {
    const top = topChoices(
      [
        { id: 9, label: "A", count: 100 },
        { id: 10, label: "B", count: 1 },
        { id: 11, label: "Z", count: 0 },
      ],
      50,
    );
    expect(top).toHaveLength(2);
    expect(top[0].sharePct).toBe(100);
    expect(top[1].barPct).toBe(4);
  });
  it("0 partie → parts nulles, pas de NaN", () => {
    expect(topChoices([{ id: 9, label: "A", count: 1 }], 0)[0].sharePct).toBe(0);
  });
});

describe("profilePreferences", () => {
  it("vue vide → aucune préférence (état vide gracieux)", () => {
    const p = profilePreferences(view({ games: 3 }), "fr");
    expect(p).toMatchObject({
      games: 3,
      countries: [],
      bronzeNations: [],
      ages: [],
      medals: [],
      totalMedals: 0,
    });
    expect(hasPreferences(p)).toBe(false);
  });
  it("unités : âges vides retirés, ordre des âges conservé, icônes et noms jeu", () => {
    const p = profilePreferences(
      view({
        favouriteUnits: [
          { bucket: "stone", units: [] },
          { bucket: "bronze", units: [{ gameId: "WarSelection/2/spearman", games: 4, avg: 12.5 }] },
          { bucket: "iron", units: [{ gameId: "WarSelection/3/ew/knight", games: 2, avg: 1 }] },
        ],
      }),
      "en",
    );
    expect(p.ages.map((a) => a.bucket)).toEqual(["bronze", "iron"]);
    const u = p.ages[0].units[0];
    expect(u.games).toBe(4);
    // Mission C (11/12) : la quantité moyenne produite est transportée.
    expect(u.avg).toBe(12.5);
    expect(u.icon).toBe("/wus-data/content/images/unit/WarSelection/2/spearman.png");
    expect(u.name.length).toBeGreaterThan(0);
    expect(p.ages[0].icon.length).toBeGreaterThan(0);
    expect(hasPreferences(p)).toBe(true);
  });
  it("médailles : clés inconnues filtrées, top 6, total, tier/icône", () => {
    const p = profilePreferences(
      view({
        medals: [
          { key: "champion", count: 5 },
          { key: "bogus" as never, count: 9 },
          { key: "farmer", count: 3 },
          { key: "ghost", count: 2 },
          { key: "deserter", count: 2 },
          { key: "first-blade", count: 1 },
          { key: "last-stand", count: 1 },
          { key: "cannon-fodder", count: 1 },
        ],
      }),
      "fr",
    );
    expect(p.medals).toHaveLength(6);
    expect(p.medals[0]).toMatchObject({
      key: "champion",
      tier: "gold",
      icon: "/icons/medal-champion-of-the-war.png",
    });
    expect(p.medals.some((m) => (m.key as string) === "bogus")).toBe(false);
    expect(p.totalMedals).toBe(15);
  });
});

describe("disambiguateUnitNames", () => {
  it("suffixe la nation officielle des homonymes d'un même âge, laisse les autres", () => {
    const units = [
      { gameId: "WarSelection/3/aw/worker", name: "Ouvrier", icon: "", games: 18, avg: 20 },
      { gameId: "WarSelection/3/ae/worker", name: "Ouvrier", icon: "", games: 12, avg: 9.5 },
      { gameId: "WarSelection/3/aw/sarbaz", name: "Sarbaz", icon: "", games: 12, avg: 4 },
    ];
    const out = profilePreferences(
      view({
        favouriteUnits: [
          { bucket: "iron", units: units.map((u) => ({ gameId: u.gameId, games: u.games, avg: u.avg })) },
        ],
      }),
      "fr",
    ).ages[0].units;
    expect(out[0].name).toMatch(/^Ouvrier \(Asie de l.Ouest\)$/);
    expect(out[1].name).toMatch(/^Ouvrier \(Asie de l.Est\)$/);
    expect(out[2].name).toBe("Sarbaz");
    expect(out.map((u) => u.games)).toEqual([18, 12, 12]);
    expect(disambiguateUnitNames([units[2]], "fr")[0].name).toBe("Sarbaz");
  });
});

describe("base des préférences (annuelle / repli) et libellé", () => {
  it("vue year → basis year ; toute autre vue → basis all", () => {
    expect(profilePreferences(view({ key: "year", games: 7 }), "fr")).toMatchObject({
      basis: "year",
      games: 7,
    });
    expect(profilePreferences(view({ key: "all" }), "fr").basis).toBe("all");
    expect(profilePreferences(view({ key: "2026-11" }), "fr").basis).toBe("all");
  });

  it("libellé selon la base, 3 locales", () => {
    expect(prefNoteKey("year")).toBe("players.profile.pref.noteYear");
    expect(prefNoteKey("all")).toBe("players.profile.pref.note");
    const n = { n: 12 };
    expect(translateKey("fr", prefNoteKey("year"), n)).toBe(
      "Sur les 12 parties de l'année (depuis le 1ᵉʳ janvier)",
    );
    expect(translateKey("en", prefNoteKey("year"), n)).toBe(
      "Across the 12 games this year (since January 1)",
    );
    expect(translateKey("zh", prefNoteKey("year"), n)).toBe("基于今年 12 场对局（自 1 月 1 日起）");
    expect(translateKey("fr", prefNoteKey("all"), n)).toBe(
      "Sur l'ensemble des 12 parties enregistrées",
    );
  });
});

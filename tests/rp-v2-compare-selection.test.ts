import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGameContext } from "@/lib/replay/context";
import { ReplayInfoParser } from "@/lib/replay/parser";
import { isReplaySuccess } from "@/lib/replay/structure";
import { buildReplayAnalysis } from "@/lib/replay/analysis";
import { buildMatchSheet, type MatchSheet, type PlayerSheet } from "@/components/replay-v2/model";
import { rateMatch } from "@/components/replay-v2/rate";
import {
  COMPARE_COLORS,
  MAX_COMPARED,
  ME_COLOR,
  addToSlots,
  availablePresets,
  capByScore,
  colorOfSlot,
  emptySlots,
  isFull,
  presetActive,
  readVs,
  removeFromSlots,
  slotNames,
  slotsFrom,
  withVs,
} from "@/components/replay-v2/compare-selection";

// « Se mesurer à » multi-sélection (m15) — logique pure.

function fake(
  name: string,
  side: 0 | 1 | null,
  squad: number | null,
  teamId: number | null = side,
): PlayerSheet {
  return { name, side, squad, teamId } as PlayerSheet;
}
const sheetOf = (players: PlayerSheet[]) => ({ players }) as MatchSheet;
const noScore = () => null;

describe("emplacements", () => {
  const valid = new Set(["a", "b", "c", "d", "e", "f", "g"]);

  it("slotsFrom : dédoublonne, filtre les inconnus, plafonne à MAX", () => {
    const s = slotsFrom(["a", "zz", "a", "b", "c", "d", "e", "f", "g"], valid);
    expect(s).toHaveLength(MAX_COMPARED);
    expect(slotNames(s)).toEqual(["a", "b", "c", "d", "e"]);
    expect(isFull(s)).toBe(true);
  });

  it("une couleur reste attachée à son joueur quand on en retire un autre", () => {
    let s = slotsFrom(["a", "b", "c"], valid);
    s = removeFromSlots(s, "a");
    expect(s.indexOf("b")).toBe(1);
    expect(s.indexOf("c")).toBe(2);
    // Le prochain ajout reprend le 1er emplacement libre (couleur viz-1).
    const r = addToSlots(s, "d");
    expect(r.ok).toBe(true);
    expect(r.slots.indexOf("d")).toBe(0);
  });

  it("ajout refusé au-delà de la limite, sans modifier la sélection", () => {
    const full = slotsFrom(["a", "b", "c", "d", "e"], valid);
    const r = addToSlots(full, "f");
    expect(r.ok).toBe(false);
    expect(r.slots).toBe(full);
    // Ré-ajouter un joueur déjà présent est un no-op accepté.
    expect(addToSlots(full, "a")).toEqual({ slots: full, ok: true });
  });

  it("couleurs : ordre fixe DS viz-1 → viz-5, moi en ambre", () => {
    expect(COMPARE_COLORS).toEqual(["viz-1", "viz-2", "viz-3", "viz-4", "viz-5"]);
    expect(COMPARE_COLORS).toHaveLength(MAX_COMPARED);
    expect(colorOfSlot(0)).toBe("viz-1");
    expect(colorOfSlot(4)).toBe("viz-5");
    expect(ME_COLOR).toBe("amber");
    expect(slotNames(emptySlots())).toEqual([]);
  });
});

describe("presets", () => {
  const me = fake("me", 0, 1);
  const players = [
    me,
    fake("sq1", 0, 1),
    fake("sq2", 0, 1),
    fake("tm1", 0, 2),
    fake("tm2", 0, null),
    fake("en1", 1, 3),
    fake("en2", 1, null),
  ];

  it("escouade ⊂ équipe ⊂ groupe, joueur courant exclu", () => {
    const p = availablePresets(sheetOf(players), me, noScore);
    expect(p.map((x) => x.id)).toEqual(["squad", "team", "group"]);
    expect(p[0].members).toEqual(["sq1", "sq2"]);
    expect(p[1].members).toEqual(["sq1", "sq2", "tm1", "tm2"]);
    expect(p[2].members).toEqual(["sq1", "sq2", "tm1", "tm2", "en1", "en2"]);
    expect(p[2].picked).toHaveLength(MAX_COMPARED);
  });

  it("pas d'escouade → preset absent ; équipe identique à l'escouade → dédoublonnée", () => {
    const solo = fake("solo", 0, null);
    expect(
      availablePresets(sheetOf([solo, fake("x", 0, 1), fake("y", 1, 2)]), solo, noScore).map(
        (x) => x.id,
      ),
    ).toEqual(["team", "group"]);
    const a = fake("a", 0, 1);
    const ids = availablePresets(sheetOf([a, fake("b", 0, 1), fake("c", 1, 2)]), a, noScore).map(
      (x) => x.id,
    );
    expect(ids).toEqual(["squad", "group"]);
  });

  it("hors duel d'équipes : l'équipe retombe sur teamId", () => {
    const a = fake("a", null, null, 7);
    const p = availablePresets(sheetOf([a, fake("b", null, null, 7), fake("c", null, null, 8)]), a, noScore);
    expect(p.find((x) => x.id === "team")?.members).toEqual(["b"]);
  });

  it("plafond : les meilleures notes d'abord, note absente en dernier", () => {
    const scores: Record<string, number | null> = { a: 3, b: null, c: 9, d: 5, e: 7, f: 1 };
    expect(capByScore(["a", "b", "c", "d", "e", "f"], (n) => scores[n])).toEqual([
      "c",
      "e",
      "d",
      "a",
      "f",
    ]);
    expect(capByScore(["b", "a"], (n) => scores[n])).toEqual(["b", "a"]);
  });

  it("presetActive : vrai seulement si la sélection est exactement le preset", () => {
    const [squad] = availablePresets(sheetOf(players), me, noScore);
    const valid = new Set(players.map((p) => p.name));
    expect(presetActive(squad, slotsFrom(["sq2", "sq1"], valid))).toBe(true);
    expect(presetActive(squad, slotsFrom(["sq1", "sq2", "tm1"], valid))).toBe(false);
    expect(presetActive(squad, slotsFrom(["sq1"], valid))).toBe(false);
  });
});

describe("URL (liens profonds)", () => {
  it("readVs lit les paramètres répétés, bornés", () => {
    expect(readVs("?code=X&p=me&vs=A&vs=B%2C%20C")).toEqual(["A", "B, C"]);
    expect(readVs(`?${Array.from({ length: 30 }, (_, i) => `vs=p${i}`).join("&")}`)).toHaveLength(
      MAX_COMPARED * 2,
    );
    expect(readVs(`?vs=${"x".repeat(100)}`)[0]).toHaveLength(60);
    expect(readVs("?vs=")).toEqual([]);
  });

  it("withVs remplace les vs et garde le reste ; aller-retour sans perte", () => {
    const href = withVs("/replay?code=Xx&p=moi&vs=old", ["Мразотный Гусь™", "a,b"]);
    expect(href.startsWith("/replay?code=Xx&p=moi&vs=")).toBe(true);
    expect(readVs(href.slice(href.indexOf("?")))).toEqual(["Мразотный Гусь™", "a,b"]);
    expect(withVs("/replay?code=Xx&vs=a", [])).toBe("/replay?code=Xx");
    expect(withVs("/replay", [])).toBe("/replay");
  });
});

// Fixture réelle 8v8 (VPS ; skip ailleurs, comme rp-v2-model.test.ts).
const REPLAYS_DIR = "/home/ubuntu/War-Selection/datasets/replays";
const CONTEXT_PATH = "/home/ubuntu/War-Selection/datasets/served/content/context.json";
const FIXTURE = "Jd894wx6so9";
let real: MatchSheet | null = null;
if (existsSync(CONTEXT_PATH) && existsSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`)) {
  const context = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
  const json = JSON.parse(readFileSync(`${REPLAYS_DIR}/wsva-${FIXTURE}.json`, "utf8"));
  const result = new ReplayInfoParser(context, FIXTURE).parse(json);
  if (isReplaySuccess(result)) real = buildMatchSheet(result, buildReplayAnalysis(result));
}

(real ? describe : describe.skip)("presets — fixture réelle 8v8", () => {
  it("Basiorek : escouade 2, équipe 7, groupe 15 plafonné aux 5 mieux notés", () => {
    const me = real!.players.find((p) => p.name === "Basiorek")!;
    const rated = rateMatch(real!, null);
    const score = (n: string) => rated.get(n)?.rating.score ?? null;
    const p = availablePresets(real!, me, score);
    expect(p.map((x) => [x.id, x.members.length])).toEqual([
      ["squad", 2],
      ["team", 7],
      ["group", 15],
    ]);
    expect(p[0].members.sort()).toEqual(["FakeKurier", "diabol982"]);
    const group = p[2];
    expect(group.picked).toHaveLength(MAX_COMPARED);
    const pickedMin = Math.min(...group.picked.map((n) => score(n) ?? -1));
    const leftMax = Math.max(
      ...group.members.filter((n) => !group.picked.includes(n)).map((n) => score(n) ?? -1),
    );
    expect(pickedMin).toBeGreaterThanOrEqual(leftMax);
  });

  it("joueur sans escouade : pas de preset escouade", () => {
    const me = real!.players.find((p) => p.squad === null)!;
    expect(availablePresets(real!, me, noScore).map((x) => x.id)).not.toContain("squad");
  });
});

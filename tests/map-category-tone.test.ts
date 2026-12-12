import { describe, expect, it } from "vitest";
import { collectionCategories } from "@/lib/collection";
import { mapCategoryTone, mapCategoryToneClass } from "@/lib/map-category-tone";

describe("mapCategoryTone", () => {
  it("couvre toutes les catégories de la collection, ≤ 6 tonalités", () => {
    const tones = new Set(collectionCategories.map((c) => mapCategoryTone(c)));
    expect(tones.size).toBeLessThanOrEqual(6);
    expect(mapCategoryTone("PVP")).toBe("pvp");
    expect(mapCategoryTone("PVE")).toBe("pve");
    expect(mapCategoryTone("historical")).toBe("historical");
    expect(mapCategoryTone("survival")).toBe("survival");
    expect(mapCategoryTone("unknown")).toBe("neutral");
    expect(mapCategoryTone("other")).toBe("neutral");
  });
  it("mappe les catégories des soumissions joueurs (libellés chinois)", () => {
    expect(mapCategoryTone("团队对抗")).toBe("pvp");
    expect(mapCategoryTone("历史战役")).toBe("historical");
    expect(mapCategoryTone("生存合作")).toBe("survival");
    expect(mapCategoryTone("自定义玩法")).toBe("neutral");
  });
  it("replie toute valeur inattendue sur le neutre", () => {
    expect(mapCategoryTone("")).toBe("neutral");
    expect(mapCategoryTone(null)).toBe("neutral");
    expect(mapCategoryTone(undefined)).toBe("neutral");
    expect(mapCategoryTone(" pvp ")).toBe("pvp");
    expect(mapCategoryTone("Zombies")).toBe("neutral");
    expect(mapCategoryToneClass("PVE")).toBe("pg-cat--pve");
  });
});

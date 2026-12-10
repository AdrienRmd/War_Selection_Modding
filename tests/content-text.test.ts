import { describe, expect, it } from "vitest";
import { pickContent } from "@/lib/bilingual";

// Fiches mod : texte d'origine + EN facultatif (rempli au besoin par la
// traduction automatique nocturne, scripts/translate-en.mjs).
describe("pickContent", () => {
  it("zh garde toujours l'origine", () => {
    expect(pickContent("原文", "Original", "zh")).toBeNull();
  });
  it("en affiche l'EN, sinon l'origine", () => {
    expect(pickContent("Carte Europe", "Europe map", "en")).toBe("Europe map");
    expect(pickContent("Carte Europe", "", "en")).toBeNull();
    expect(pickContent("Carte Europe", undefined, "en")).toBeNull();
  });
  it("fr garde l'origine d'auteur non chinoise même si l'EN est rempli", () => {
    expect(pickContent("Carte Europe", "Europe map", "fr")).toBeNull();
  });
  it("fr replie sur l'EN quand l'origine est en chinois (fiches historiques)", () => {
    expect(pickContent("外交", "Diplomacy", "fr")).toBe("Diplomacy");
    expect(pickContent("外交", "", "fr")).toBeNull();
  });
});
